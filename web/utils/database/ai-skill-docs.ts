// ==============================
// md 技能说明书读写（hp_ai_skill_docs）
// @description 数据库是技能文档唯一真源；管理页写库，运行时由 skill-docs.ts 载入内存快照
// ==============================
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { getPool } from './connection';
import {
  AI_SKILL_DOCS_DDL,
  AI_SKILL_DOCS_TABLE,
} from '@/types/ai-skill-doc';
import type { AiSkillDocRecord, AiSkillDocWriteBody } from '@/types/ai-skill-doc';
import type { AiSkillEffect } from '@/types/ai-chat-skill';

/** 技能文档查询结果行（JSON 列在不同 MySQL/MariaDB 版本可能返回数组或字符串） */
interface AiSkillDocDbRow extends RowDataPacket {
  /** 自增主键 */
  id: number;
  /** 技能名 */
  name: string;
  /** 一句话说明 */
  description: string;
  /** 副作用等级 */
  effect: string;
  /** 本技能说明的工具名（JSON） */
  tools: unknown;
  /** Markdown 正文 */
  content: string;
  /** 是否启用 */
  enabled: number;
  /** 是否种子导入 */
  is_system: number;
  /** 创建时间（已转文本） */
  created_at: string;
  /** 更新时间（已转文本） */
  updated_at: string;
}

/** 变更签名查询行 */
interface AiSkillDocRevisionRow extends RowDataPacket {
  /** 记录数 */
  cnt: number;
  /** 最近更新时间 */
  rev: string;
  /** 正文总字符数（内容指纹，兜底同秒更新） */
  chars: number;
}

/**
 * 把 JSON 列规范化为字符串数组
 * @param {unknown} value - 数据库返回的原始值
 * @returns {string[]} 去重去空后的字符串数组
 * @description MySQL 8 会直接返回已解析数组，MariaDB 返回 JSON 文本；解析失败时按逗号分隔兜底
 */
export const normalizeSkillJsonList = (value: unknown): string[] => {
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      parsed = value.split(',');
    }
  }
  if (!Array.isArray(parsed)) return [];
  return Array.from(new Set(
    parsed.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean),
  ));
};

/**
 * 读取副作用等级
 * @param {string} value - 数据库原值
 * @returns {AiSkillEffect} 合法等级，空值回落 read
 * @description 合法值集合由 hp_ai_skill_dict 维护，写入时已校验；这里不再在代码里硬编码枚举清单
 */
const normalizeEffect = (value: string): AiSkillEffect => (value || 'read') as AiSkillEffect;

/**
 * 把数据库行映射为技能文档记录
 * @param {AiSkillDocDbRow} row - 数据库行
 * @returns {AiSkillDocRecord} 规范化记录
 */
const toRecord = (row: AiSkillDocDbRow): AiSkillDocRecord => ({
  id: Number(row.id),
  name: row.name,
  description: row.description ?? '',
  effect: normalizeEffect(row.effect),
  tools: normalizeSkillJsonList(row.tools),
  content: row.content ?? '',
  enabled: Number(row.enabled) === 1,
  isSystem: Number(row.is_system) === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/**
 * 确保技能文档表结构就绪
 * @returns {Promise<void>}
 * @description 与 48 号种子脚本共用 DDL；重复执行安全，不会删除或覆盖已有数据
 */
export const ensureAiSkillDocSchema = async (): Promise<void> => {
  await getPool().query(AI_SKILL_DOCS_DDL);
};

/**
 * 读取全部技能文档（含停用项，供管理页展示）
 * @returns {Promise<AiSkillDocRecord[]>} 按技能名排序的记录列表
 */
export const listAiSkillDocRows = async (): Promise<AiSkillDocRecord[]> => {
  const [rows] = await getPool().query<AiSkillDocDbRow[]>(
    `SELECT \`id\`, \`name\`, \`description\`, \`effect\`, \`tools\`, \`content\`,
            \`enabled\`, \`is_system\`,
            DATE_FORMAT(\`created_at\`, '%Y-%m-%d %H:%i:%s') AS \`created_at\`,
            DATE_FORMAT(\`updated_at\`, '%Y-%m-%d %H:%i:%s') AS \`updated_at\`
     FROM \`${AI_SKILL_DOCS_TABLE}\` ORDER BY \`name\``,
  );
  return rows.map(toRecord);
};

/**
 * 按技能名读取单条记录
 * @param {string} name - 技能名
 * @returns {Promise<AiSkillDocRecord | null>} 找不到返回 null
 */
export const getAiSkillDocRow = async (name: string): Promise<AiSkillDocRecord | null> => {
  const [rows] = await getPool().query<AiSkillDocDbRow[]>(
    `SELECT \`id\`, \`name\`, \`description\`, \`effect\`, \`tools\`, \`content\`,
            \`enabled\`, \`is_system\`,
            DATE_FORMAT(\`created_at\`, '%Y-%m-%d %H:%i:%s') AS \`created_at\`,
            DATE_FORMAT(\`updated_at\`, '%Y-%m-%d %H:%i:%s') AS \`updated_at\`
     FROM \`${AI_SKILL_DOCS_TABLE}\` WHERE \`name\` = ? LIMIT 1`,
    [name],
  );
  return rows.length > 0 ? toRecord(rows[0]) : null;
};

/**
 * 读取技能文档变更签名
 * @returns {Promise<string>} 「记录数 | 最近更新时间 | 正文总字符数」
 * @description 轮询时先比对这个轻量签名，变化才拉全量；管理页写入会主动刷新，不依赖它
 */
export const getAiSkillDocRevision = async (): Promise<string> => {
  const [rows] = await getPool().query<AiSkillDocRevisionRow[]>(
    `SELECT COUNT(*) AS \`cnt\`, COALESCE(MAX(\`updated_at\`), '') AS \`rev\`,
            COALESCE(SUM(CHAR_LENGTH(\`content\`)), 0) AS \`chars\`
     FROM \`${AI_SKILL_DOCS_TABLE}\``,
  );
  const row = rows[0];
  return `${row?.cnt ?? 0}|${row?.rev ?? ''}|${row?.chars ?? 0}`;
};

/**
 * 构造写入参数
 * @param {AiSkillDocWriteBody} body - 已校验的写入体
 * @returns {Array<string | number>} 参数化查询的值
 */
const toWriteParams = (body: AiSkillDocWriteBody): Array<string | number> => [
  body.description,
  body.effect,
  JSON.stringify(body.tools),
  body.content,
  body.enabled ? 1 : 0,
];

/**
 * 新建技能文档
 * @param {AiSkillDocWriteBody} body - 已校验的写入体
 * @param {string} name - 技能名
 * @returns {Promise<void>}
 * @description 技能名重复时由唯一键抛错，路由层转成 400
 */
export const insertAiSkillDocRow = async (name: string, body: AiSkillDocWriteBody): Promise<void> => {
  await getPool().query(
    `INSERT INTO \`${AI_SKILL_DOCS_TABLE}\`
       (\`name\`, \`description\`, \`effect\`, \`tools\`, \`content\`, \`enabled\`, \`is_system\`)
     VALUES (?, ?, ?, ?, ?, ?, 0)`,
    [name, ...toWriteParams(body)],
  );
};

/**
 * 更新技能文档
 * @param {string} name - 技能名（业务主键，不允许改名）
 * @param {AiSkillDocWriteBody} body - 已校验的写入体
 * @returns {Promise<boolean>} 记录不存在返回 false
 */
export const updateAiSkillDocRow = async (name: string, body: AiSkillDocWriteBody): Promise<boolean> => {
  const [result] = await getPool().query<ResultSetHeader>(
    `UPDATE \`${AI_SKILL_DOCS_TABLE}\`
     SET \`description\` = ?, \`effect\` = ?, \`tools\` = ?,
         \`content\` = ?, \`enabled\` = ?
     WHERE \`name\` = ?`,
    [...toWriteParams(body), name],
  );
  return result.affectedRows > 0;
};

/**
 * 删除技能文档
 * @param {string} name - 技能名
 * @returns {Promise<boolean>} 记录不存在返回 false
 */
export const deleteAiSkillDocRow = async (name: string): Promise<boolean> => {
  const [result] = await getPool().query<ResultSetHeader>(
    `DELETE FROM \`${AI_SKILL_DOCS_TABLE}\` WHERE \`name\` = ?`,
    [name],
  );
  return result.affectedRows > 0;
};

/**
 * 启停用户安装的技能说明书
 * @param {string} name - 技能名
 * @param {boolean} enabled - true=安装（启用），false=卸载（停用）
 * @returns {Promise<void>}
 * @description 技能库与本表共用一份数据：安装 / 卸载只是切换 enabled，正文不复制；
 *   内置说明书（is_system=1）可在「技能库」页编辑，但不能安装 / 卸载。
 */
export const setAiSkillDocEnabled = async (name: string, enabled: boolean): Promise<void> => {
  await getPool().query(
    `UPDATE \`${AI_SKILL_DOCS_TABLE}\` SET \`enabled\` = ? WHERE \`name\` = ? AND \`is_system\` = 0`,
    [enabled ? 1 : 0, name],
  );
};

/**
 * 只更新技能说明与正文
 * @param {string} name - 技能名
 * @param {string} description - 一句话说明
 * @param {string} content - Markdown 正文
 * @returns {Promise<boolean>} 命中行数
 * @description 只碰 description / content 两列：工具定义依赖的 name / effect / tools /
 *   parameters / required_permissions / enabled 一律不改，人工编辑不会影响工具调用
 */
export const updateAiSkillDocText = async (
  name: string,
  description: string,
  content: string,
): Promise<boolean> => {
  const [result] = await getPool().query<ResultSetHeader>(
    `UPDATE \`${AI_SKILL_DOCS_TABLE}\` SET \`description\` = ?, \`content\` = ? WHERE \`name\` = ?`,
    [description, content, name],
  );
  return result.affectedRows > 0;
};
