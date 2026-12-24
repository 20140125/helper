/**
 * md 技能（SKILL.md）加载器
 * @description 技能正文与 frontmatter 元数据的唯一真源是 `hp_ai_skill_docs`：
 *   启动时从库载入内存快照，管理页写库后主动刷新，轮询兜底外部直改库。
 *   对外产出「索引（name/description）」供提示词常驻，以及「全文」供 load_skill 按需取回。
 *
 * @note 技能正文与元数据全部入库，仓库里不再保留 SKILL.md 副本，运行时零文件依赖，
 *   因此改技能无需改代码、无需发版、无需重启服务。
 * @note 保持同步 getter 是有意为之：巡检 / 子 Agent / 群消息 / 单测都在同步上下文里构建提示词，
 *   异步刷新只在启动、管理页写入与后台轮询发生，避免把整条调用链改成 async。
 * @note 正文里的 {{APPROVABLE_TOOLS}} / {{MUTATION_TOOLS}} 在载入快照时按代码常量填充。
 */
import type {
  AiSkillDoc,
  AiSkillEffect,
  AiSkillFrontmatter,
  AiSkillMeta,
} from '@/types/ai-chat-skill';
import {
  getAiSkillDocRevision,
  listAiSkillDocRows,
} from '@/utils/database/ai-skill-docs';
import { fillToolListPlaceholders } from './tool-list-placeholders';

/** 单个技能描述的最大长度（字符）；描述由数据库维护，上限覆盖完整工具说明 */
const MAX_DESCRIPTION_CHARS = 1000;

/** 轮询间隔下限（毫秒），避免配置过小打爆数据库 */
const MIN_REFRESH_INTERVAL_MS = 2000;

/** 默认轮询间隔（毫秒） */
const DEFAULT_REFRESH_INTERVAL_MS = 10000;

/**
 * 解析 SKILL.md 的 frontmatter
 * @param {string} raw - 文件全文
 * @returns {{ front: AiSkillFrontmatter; body: string }} frontmatter 与正文
 * @description 只支持两种写法：`key: value` 与 `key:` 换行后 `- item` 列表。
 *   没有 frontmatter 或格式不合法时，整篇当正文，不报错——技能文档写错了不该让 Agent 挂掉。
 *   运行时已从数据库读结构化字段，此函数用于「粘贴 SKILL.md 导入」与兼容单测。
 */
export const parseSkillFrontmatter = (
  raw: string,
): { front: AiSkillFrontmatter; body: string } => {
  const lines = raw.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') return { front: {}, body: raw.trim() };
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end === -1) return { front: {}, body: raw.trim() };

  const fields: Record<string, string | string[]> = {};
  let currentKey = '';
  for (let i = 1; i < end; i += 1) {
    const line = lines[i];
    const item = line.match(/^\s*-\s+(.*)$/);
    if (item && currentKey) {
      const prev = fields[currentKey];
      const arr = Array.isArray(prev) ? prev : (typeof prev === 'string' && prev ? [prev] : []);
      arr.push(item[1].trim());
      fields[currentKey] = arr;
      continue;
    }
    const kv = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
    if (!kv) continue;
    currentKey = kv[1];
    fields[currentKey] = kv[2].trim() ? kv[2].trim() : [];
  }

  const asString = (v: string | string[] | undefined): string | undefined =>
    (typeof v === 'string' && v ? v : undefined);
  const asArray = (v: string | string[] | undefined): string[] => {
    if (Array.isArray(v)) return v.filter(Boolean);
    if (typeof v === 'string' && v) return v.split(',').map((s) => s.trim()).filter(Boolean);
    return [];
  };

  return {
    front: {
      name: asString(fields.name),
      description: asString(fields.description),
      effect: asString(fields.effect),
      tools: asArray(fields.tools),
    },
    body: lines.slice(end + 1).join('\n').trim(),
  };
};

/** 内存快照（只保留启用技能，由数据库全量刷新时原子替换） */
let cached: AiSkillDoc[] = [];

/** 当前快照对应的数据库变更签名 */
let revision = '';

/** 后台轮询定时器 */
let autoRefreshTimer: ReturnType<typeof setInterval> | null = null;

/** 进行中的刷新 Promise（并发合并，避免同一时刻重复全量拉取） */
let refreshPromise: Promise<number> | null = null;

/**
 * 把数据库记录转换为运行时技能文档
 * @param {import('@/types/ai-skill-doc').AiSkillDocRecord} row - 数据库记录
 * @returns {AiSkillDoc} 技能全文
 */
const toSkillDoc = (row: import('@/types/ai-skill-doc').AiSkillDocRecord): AiSkillDoc => ({
  name: row.name,
  description: fillToolListPlaceholders(row.description.slice(0, MAX_DESCRIPTION_CHARS)),
  effect: row.effect,
  tools: row.tools,
  source: `db:hp_ai_skill_docs/${row.name}`,
  body: fillToolListPlaceholders(row.content.trim()),
});

/**
 * 从数据库全量刷新内存快照
 * @returns {Promise<number>} 启用技能数量
 * @description 原子替换快照：库不可用时保留上一份可用快照并抛错，不让 Agent 因一次查询失败失去全部技能
 */
export const refreshAiSkillDocs = async (): Promise<number> => {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    // 必须先读签名再拉全量：保证内存 revision 不超前于 cached 数据。若改成并发，
    // 出现「新签名 + 旧数据」时轮询 next !== revision 恒为 false，缓存会永久陈旧。
    const nextRevision = await getAiSkillDocRevision();
    const rows = await listAiSkillDocRows();
    cached = rows
      .filter((row) => row.enabled && row.content.trim())
      .map(toSkillDoc)
      .sort((a, b) => a.name.localeCompare(b.name));
    revision = nextRevision;
    return cached.length;
  })().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
};

/**
 * 初始化技能文档（兼容评测脚本入口）
 * @returns {Promise<number>} 启用技能数量
 * @description 表结构由 sql/ai/48_ai_skill_docs.sql 初始化，这里只做只读快照加载
 */
export const initAiSkillDocs = async (): Promise<number> => refreshAiSkillDocs();

/**
 * 启动后台轮询（兜底其它进程 / 直连数据库改动）
 * @param {number} [intervalMs] - 轮询间隔，默认 10 秒，最小 2 秒
 * @returns {void}
 * @description 先比对轻量变更签名，变化才拉全量；定时器 unref，不阻塞进程退出
 */
export const startAiSkillDocsAutoRefresh = (intervalMs: number = DEFAULT_REFRESH_INTERVAL_MS): void => {
  if (autoRefreshTimer) return;
  autoRefreshTimer = setInterval(() => {
    void (async () => {
      try {
        const next = await getAiSkillDocRevision();
        if (next !== revision) await refreshAiSkillDocs();
      } catch (err) {
        console.warn('[ai-chat] 技能文档轮询失败，沿用上一次快照：', (err as Error).message);
      }
    })();
  }, Math.max(MIN_REFRESH_INTERVAL_MS, intervalMs));
  autoRefreshTimer.unref();
};

/**
 * 停止后台轮询
 * @returns {void}
 */
export const stopAiSkillDocsAutoRefresh = (): void => {
  if (!autoRefreshTimer) return;
  clearInterval(autoRefreshTimer);
  autoRefreshTimer = null;
};

/**
 * 标记快照过期（兼容旧调用方）
 * @returns {void}
 * @description 不清空当前快照，只让下一轮轮询强制重拉；管理页写入会直接调用 refreshAiSkillDocs
 */
export const resetSkillDocsCache = (): void => {
  revision = '';
};

/**
 * 读取全部启用技能全文
 * @returns {AiSkillDoc[]} 按技能名排序的技能全文列表
 */
export const listSkillDocs = (): AiSkillDoc[] => cached;

/**
 * 列出可注入提示词的技能索引
 * @param {AiSkillEffect} [effect] - 只看某一副作用等级的技能（如巡检只传 'read'）
 * @returns {AiSkillMeta[]} 技能索引列表（不含正文）
 */
export const listSkillMetas = (effect?: AiSkillEffect): AiSkillMeta[] => {
  return listSkillDocs()
    .filter((d) => (effect ? d.effect === effect : true))
    .map(({ body: _body, ...meta }) => meta);
};

/**
 * 按名字查找技能全文
 * @param {string} name - 技能名
 * @returns {AiSkillDoc | undefined} 技能全文，找不到返回 undefined
 * @description 名称匹配大小写不敏感、忽略连字符差异，避免模型直译出 `Business_Query` 这类变体查不到
 */
export const findSkillDoc = (name: string): AiSkillDoc | undefined => {
  const target = name.trim().toLowerCase().replace(/[\s_-]/g, '');
  if (!target) return undefined;
  return listSkillDocs().find((d) => d.name.toLowerCase().replace(/[\s_-]/g, '') === target);
};

/**
 * 按工具名反查说明它的技能
 * @param {string} toolName - 工具名（如 create_rule）
 * @returns {AiSkillDoc | undefined} 技能全文，没有技能声明该工具时返回 undefined
 * @description 用于工具 description 精简后的兜底：锁定单个工具、或模型拿不到 load_skill 时，
 *   由调用方把这份正文直接拼进提示词
 */
export const findSkillDocByTool = (toolName: string): AiSkillDoc | undefined => {
  const target = toolName.trim();
  if (!target) return undefined;
  return listSkillDocs().find((d) => d.tools.includes(target));
};
