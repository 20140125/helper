/**
 * 业务状态 KV 访问层
 * @description 业务数据已由各领域模块直连对应的 MySQL 业务表；本模块只负责
 *   hp_kv_state 里的杂项状态键（oil_price_last.json / watchdog_ensure.stamp /
 *   api_responses/.last_prune 等）与 message_templates.json 的 /raw 全文保真。
 *   Web 经底部的缓存访问函数、shell 经 web/scripts/cache-table-cli.ts 的 6 个底层函数读写，
 *   另由 db_query / db_exec 提供业务表的只读查询与事务写入通道。
 */

import type { CacheEntryInfo } from '@/types/cache';
import type { RowDataPacket } from 'mysql2';
import { getPool } from './connection';

/** 无对应业务表时的状态 KV 表（asset_key 存完整缓存键，DDL 由 sql/state/47_kv_state.sql 维护） */
const OTHER_TABLE = 'hp_kv_state';
/** 执行查询并返回行 */
const query = async (sql: string, params: unknown[] = []): Promise<RowDataPacket[]> =>
  (await getPool().query<RowDataPacket[]>(sql, params))[0];

/**
 * 判断是否为「状态 KV 表尚未建好」
 * @description hp_kv_state 的 DDL 由 sql/state/47_kv_state.sql 维护，与代码并行上线；
 *   初始化脚本尚未执行时读侧降级为空结果，避免业务键通道（含 cache_db_list）整体失败
 */
const isMissingKvTable = (err: unknown): boolean =>
  (err as { code?: string }).code === 'ER_NO_SUCH_TABLE';

/** 把值规范化为 mysql2 可绑定的标量 */
/** 读取业务状态 KV 条目（完整键） */
const readOther = async (key: string): Promise<string | null> => {
  try {
    const [rows] = await getPool().query<RowDataPacket[]>(
      `SELECT body FROM \`${OTHER_TABLE}\` WHERE asset_key = ?`, [key],
    );
    return rows.length === 0 ? null : String(rows[0].body ?? '');
  } catch (err) {
    if (isMissingKvTable(err)) return null;
    throw err;
  }
};

/**
 * 写入业务状态 KV 条目
 * @description hp_kv_state 的 period_type / period_key 有 DDL 默认值，KV 状态不按时间粒度归档，
 *   故只写三列；不再调用分类表建表逻辑
 */
const writeOther = async (key: string, body: string): Promise<void> => {
  await getPool().execute(
    `INSERT INTO \`${OTHER_TABLE}\` (asset_key, body, cache_updated_at)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE body = VALUES(body), cache_updated_at = VALUES(cache_updated_at)`,
    [key, body, Date.now()],
  );
};

/**
 * 读取缓存键全文
 * @param {string} key - 缓存键
 * @returns {Promise<string | null>} 全文
 */
export const readTableBody = async (key: string): Promise<string | null> => {
  return readOther(key);
};

/**
 * 写入缓存键全文
 * @param {string} key - 缓存键
 * @param {string} body - 全文
 * @returns {Promise<void>}
 */
export const writeTableBody = async (key: string, body: string): Promise<void> => {
  await writeOther(key, body);
};

/**
 * 判断缓存键是否存在
 * @param {string} key - 缓存键
 * @returns {Promise<boolean>} 存在返回 true
 */
export const tableKeyExists = async (key: string): Promise<boolean> =>
  (await readTableBody(key)) !== null;

/**
 * 删除缓存键
 * @param {string} key - 缓存键
 * @returns {Promise<void>}
 */
export const deleteTableKey = async (key: string): Promise<void> => {
  await getPool().execute(`DELETE FROM \`${OTHER_TABLE}\` WHERE asset_key = ?`, [key]);
};

/**
 * 列出全部缓存键信息
 * @description 汇总 hp_kv_state 里的杂项状态键与 /raw 全文键；
 *   业务表数据由各领域模块直连，不再通过缓存键汇总。
 * @returns {Promise<Array<{ key: string; size: number; updatedAt: number }>>} 条目清单
 */
export const listTableEntries = async (): Promise<Array<{ key: string; size: number; updatedAt: number }>> => {
  let kvRows: RowDataPacket[] = [];
  try {
    kvRows = await query(
      `SELECT asset_key AS file_key, LENGTH(body) AS size, cache_updated_at AS updated_at FROM \`${OTHER_TABLE}\``,
    );
  } catch (err) {
    if (!isMissingKvTable(err)) throw err;
  }
  const entries: Array<{ key: string; size: number; updatedAt: number }> = kvRows.map((row) => ({
    key: String(row.file_key), size: Number(row.size ?? 0), updatedAt: Number(row.updated_at ?? 0),
  }));
  const seen = new Set<string>();
  return entries.filter((item) => {
    if (seen.has(item.key)) return false;
    seen.add(item.key);
    return true;
  });
};

/**
 * 读取缓存键的更新时间（毫秒）
 * @param {string} key - 缓存键
 * @returns {Promise<number>} 时间戳
 */
export const tableKeyMtime = async (key: string): Promise<number> => {
  const entry = (await listTableEntries()).find((item) => item.key === key);
  return entry?.updatedAt ?? 0;
};

// ==============================
// Web 侧 KV 访问入口
// @description 只服务 hp_kv_state 的杂项键与 /raw 全文；业务数据由各领域模块直连对应表。
//   shell CLI 使用上面的 6 个底层函数与 db_query / db_exec。
// ==============================

/**
 * 校验并规范化缓存键
 * @param {string} key - 缓存键
 * @returns {string} 规范化后的键
 * @description 拒绝空值、路径穿越、绝对路径与反斜杠
 */
export const normalizeCacheKey = (key: string): string => {
  if (!key || key.includes('..') || key.startsWith('/') || key.includes('\\')) {
    throw new Error('非法缓存键');
  }
  return key.replace(/^\.\//, '');
};

/** 读取缓存条目原始全文 */
export const readCacheBody = async (key: string): Promise<string | null> => {
  normalizeCacheKey(key);
  return readTableBody(key);
};

/** 读取并解析缓存 JSON，不存在或格式错误时返回 null */
export const readCacheJson = async <T>(key: string): Promise<T | null> => {
  const body = await readCacheBody(key);
  if (body === null || body === '') return null;
  try {
    return JSON.parse(body) as T;
  } catch {
    return null;
  }
};

/** 写入缓存条目原始全文 */
export const writeCacheBody = async (key: string, body: string): Promise<void> => {
  normalizeCacheKey(key);
  await writeTableBody(key, body);
};

/** 写入缓存 JSON，序列化格式与旧版一致（2 空格缩进） */
export const writeCacheJson = async (key: string, value: unknown): Promise<void> =>
  writeCacheBody(key, JSON.stringify(value, null, 2));

/** 删除缓存条目 */
export const deleteCacheKey = async (key: string): Promise<void> => {
  normalizeCacheKey(key);
  await deleteTableKey(key);
};

/** 判断缓存条目是否存在 */
export const cacheKeyExists = async (key: string): Promise<boolean> => {
  normalizeCacheKey(key);
  return tableKeyExists(key);
};

/** 列出指定前缀的缓存键，按字典序排序 */
export const listCacheKeys = async (prefix: string = ''): Promise<string[]> =>
  (await listTableEntries())
    .map((item) => item.key)
    .filter((key) => key.startsWith(prefix))
    .sort();

/** 列出全部缓存条目信息，按更新时间倒序 */
export const listCacheEntries = async (): Promise<CacheEntryInfo[]> =>
  (await listTableEntries() as CacheEntryInfo[]).sort((a, b) => b.updatedAt - a.updatedAt);
