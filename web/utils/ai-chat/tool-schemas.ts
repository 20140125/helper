/**
 * 贾维斯工具注册表内存快照
 * @description name / description / required_permissions / parameters 的唯一真源是 `hp_ai_skill_docs`：
 *   启动时从库载入，外部直连改库由轮询兜底；工具文件只保留 invoke。
 *   保持同步 getter 是有意为之：巡检 / 子 Agent / 群消息 / 评测都在同步上下文构建工具定义。
 * @note 文案里的 {{APPROVABLE_TOOLS}} / {{MUTATION_TOOLS}} 在载入快照时按代码常量填充，
 *   新增工具只需改 types/ai-chat.ts 的清单，不用同步改说明书。
 */
import type { RowDataPacket } from 'mysql2';
import type { ToolDefinition } from '@/types/ai-chat';
import { getPool } from '@/utils/database/connection';
import { fillToolListPlaceholders } from './tool-list-placeholders';

/** 工具入参 Schema（与 OpenAI function calling 协议一致） */
export type ToolParameters = ToolDefinition['function']['parameters'];

/** 工具注册表的一行 */
export interface ToolRecord {
  /** 工具名 */
  name: string;
  /** 给模型看的说明 */
  description: string;
  /** 说明书正文（含「何时使用」触发语义，供工具清单路由用） */
  body: string;
  /** 所需权限码 */
  requiredPermissions: string[];
  /** 入参 Schema */
  parameters: ToolParameters | null;
}

/**
 * 技能库管理工具没有对应说明书行，是唯一没有入库的工具：
 * 参数与权限在此兜底，其余工具全部来自 hp_ai_skill_docs。
 */
const SKILL_STORE_FALLBACK: ToolRecord = {
  name: 'skill_store',
  description: "技能库（安装 / 卸载 / 列出 / 发布技能）。action=list 不传 name，返回全部技能及其安装状态；action=install 传 name 安装技能，安装后贾维斯立即可以使用该技能（技能索引即时生效）；action=uninstall 传 name 卸载用户安装的技能，卸载后该技能及其能力一并消失，仍可再次安装；action=publish 传 name 确认说明书已登记在技能库（技能与说明书共用一张表，无需复制）。内置说明书（is_system=1）不允许卸载；严格模式下写动作需先用 request_approval 建单（tool=\"skill_store\"）。",
  requiredPermissions: ["ai-skill-docs:edit"],
  parameters: {"type":"object","required":["action"],"properties":{"name":{"type":"string","description":"技能名（技能库清单里的 name）；list 时不必传"},"action":{"enum":["list","install","uninstall","publish"],"type":"string","description":"list 列出 / install 安装 / uninstall 卸载 / publish 发布"}}},
  body: '',
};

/** 轮询间隔下限（毫秒） */
const MIN_REFRESH_INTERVAL_MS = 2000;

/** 默认轮询间隔（毫秒） */
const DEFAULT_REFRESH_INTERVAL_MS = 10000;

/** 进程内快照：工具名 → 注册记录 */
let cached: Map<string, ToolRecord> = new Map();

/** 后台轮询定时器 */
let autoRefreshTimer: ReturnType<typeof setInterval> | null = null;

const asJson = <T,>(v: unknown, fallback: T): T => {
  if (v == null) return fallback;
  try { return (typeof v === 'string' ? JSON.parse(v) : v) as T; }
  catch { return fallback; }
};

/**
 * 填充参数 Schema 各字符串字段里的工具清单占位符
 * @param {ToolParameters | null} params - 库里的参数 Schema
 * @returns {ToolParameters | null} 填充后的 Schema
 * @description Schema 来自 JSON 解析，序列化后整体替换再解析即可覆盖任意层级的 description；
 *   无占位符时直接返回原对象，避免多余开销
 */
const hydrateParameters = (params: ToolParameters | null): ToolParameters | null => {
  if (!params) return null;
  const raw = JSON.stringify(params);
  if (!raw.includes('{{')) return params;
  return JSON.parse(fillToolListPlaceholders(raw)) as ToolParameters;
};

/**
 * 从数据库全量刷新工具注册记录
 * @returns {Promise<number>} 载入的记录数
 * @description 只载入启用的工具；单行解析失败跳过并告警
 */
export const refreshToolSchemas = async (): Promise<number> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT `name`, `description`, `content`, `required_permissions`, `parameters` FROM `hp_ai_skill_docs` WHERE `enabled` = 1 AND `parameters` IS NOT NULL',
  );
  const next = new Map<string, ToolRecord>();
  rows.forEach((row) => {
    const name = String(row.name);
    try {
      next.set(name, {
        name,
        description: fillToolListPlaceholders(String(row.description ?? '')),
        body: String(row.content ?? ''),
        requiredPermissions: asJson<string[]>(row.required_permissions, []),
        parameters: hydrateParameters(row.parameters == null ? null : asJson<ToolParameters | null>(row.parameters, null)),
      });
    } catch (err) {
      console.warn(`[DB] 工具 ${name} 注册记录解析失败：`, (err as Error).message);
    }
  });
  next.set(SKILL_STORE_FALLBACK.name, SKILL_STORE_FALLBACK);
  cached = next;
  return cached.size;
};

/**
 * 按工具名读取注册记录
 * @param {string} name - 工具名
 * @returns {ToolRecord | undefined} 未登记时返回 undefined
 */
export const getToolRecord = (name: string): ToolRecord | undefined => cached.get(name);

/**
 * 按工具名读取参数 Schema
 * @param {string} name - 工具名
 * @returns {ToolParameters | undefined} 未登记时返回 undefined
 */
export const getToolSchema = (name: string): ToolParameters | undefined => cached.get(name)?.parameters ?? undefined;

/**
 * 列出全部注册记录
 * @returns {Map<string, ToolRecord>} 当前快照的副本
 */
export const listToolRecords = (): Map<string, ToolRecord> => new Map(cached);

/**
 * 启动初始化：载入一次全量快照
 * @returns {Promise<number>} 载入的记录数
 */
export const initToolSchemas = async (): Promise<number> => refreshToolSchemas();

/**
 * 开启定时刷新（外部直连改库后兜底）
 * @param {number} [intervalMs] - 轮询间隔，默认 10 秒
 * @returns {void}
 */
export const startToolSchemasAutoRefresh = (intervalMs: number = DEFAULT_REFRESH_INTERVAL_MS): void => {
  if (autoRefreshTimer) return;
  autoRefreshTimer = setInterval(() => {
    void refreshToolSchemas().catch((err: unknown) => {
      console.warn('[DB] 工具注册表轮询失败：', (err as Error).message);
    });
  }, Math.max(intervalMs, MIN_REFRESH_INTERVAL_MS));
};

/**
 * 停止定时刷新
 * @returns {void}
 */
export const stopToolSchemasAutoRefresh = (): void => {
  if (autoRefreshTimer) clearInterval(autoRefreshTimer);
  autoRefreshTimer = null;
};
