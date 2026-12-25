/**
 * 外部数据管理访问层
 * @description 读写 hp_external_batch / hp_external_item 两张表：按批次分页检索、
 *   按 (source, channel, slot) 检索条目、在事务内先删条目再删批次；不新建任何表。
 *   所有表名 / 字段名 / 排序列都来自本文件常量与白名单，用户输入只作为参数值进入 SQL。
 */
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { getPool } from './connection';
import { toDateText } from './datetime';
import {
  EXTERNAL_DATA_PAGE_SIZE,
  EXTERNAL_DATA_MAX_PAGE_SIZE,
  EXTERNAL_DATA_SOURCE_MAX_LENGTH,
  EXTERNAL_DATA_CHANNEL_MAX_LENGTH,
  EXTERNAL_DATA_SLOT_MAX_LENGTH,
  EXTERNAL_DATA_SLOT_DATE_LENGTH,
  EXTERNAL_DATA_KEYWORD_MAX_LENGTH,
} from '@/types/external-data';
import type {
  ExternalBatchQuery,
  ExternalBatchItem,
  ExternalBatchList,
  ExternalItemQuery,
  ExternalItem,
  ExternalItemList,
  ExternalBatchDeleteResult,
} from '@/types/external-data';

/** 固定表名白名单：SQL 只允许引用这两个常量，禁止把请求参数拼进表名 */
const BATCH_TABLE = 'hp_external_batch';
const ITEM_TABLE = 'hp_external_item';

/** 允许参与筛选的字段白名单：业务参数名 → 固定 SQL 列片段，列名不取自请求 */
const FILTER_COLUMNS: Readonly<Record<string, string>> = {
  source: '`source`',
  channel: '`channel`',
  slot: '`slot`',
  title: '`title`',
  subtitle: '`subtitle`',
};

/** 批次列表固定查询列 */
const BATCH_COLUMNS = '`source`, `channel`, `slot`, `fetched_at`, `item_count`';

/** 条目列表固定查询列：extra_json 用 CAST 保留 JSON 原文，避免 mysql2 反序列化成对象 */
const ITEM_COLUMNS = '`id`, `source`, `channel`, `slot`, `rank_no`, `title`, `subtitle`, '
  + '`value_text`, `value_num`, `trend`, `item_id`, `item_type`, `item_url`, `image_url`, '
  + 'CAST(`extra_json` AS CHAR) AS `extra_json`, `created_at`';

/** 批次行 */
interface BatchRow extends RowDataPacket {
  source: string;
  channel: string;
  slot: string;
  fetched_at: Date | string;
  item_count: number;
}

/** 条目行 */
interface ItemRow extends RowDataPacket {
  id: number;
  source: string;
  channel: string;
  slot: string;
  rank_no: number;
  title: string | null;
  subtitle: string | null;
  value_text: string | null;
  value_num: string | null;
  trend: number | null;
  item_id: string | null;
  item_type: string | null;
  item_url: string | null;
  image_url: string | null;
  extra_json: string | null;
  created_at: Date | string;
}

/** 计数行 */
interface CountRow extends RowDataPacket {
  total: number;
}

/** 下拉选项行 */
interface OptionRow extends RowDataPacket {
  value: string;
}

/**
 * 规整可选筛选值
 * @param {string | undefined} value - 请求参数
 * @param {number} maxLength - 允许的最大长度
 * @param {string} label - 字段中文名
 * @returns {string} trim 后的值，空串表示不过滤
 * @description 值只用于参数化占位符，不进入 SQL 结构；超长直接拒绝
 */
const normalizeFilter = (value: string | undefined, maxLength: number, label: string): string => {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (trimmed.length > maxLength) throw new Error(`${label}超长（最多 ${maxLength} 字符）`);
  return trimmed;
};

/**
 * 校验时间槽日期筛选参数
 * @param {string | undefined} value - 日期组件产出的 YYYY-MM-DD
 * @returns {string | null} 错误说明，合法或空值时返回 null
 * @description 只允许固定 YYYY-MM-DD 格式，避免通配符进入 LIKE 语义
 */
export const validateExternalSlotDate = (value?: string): string | null => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const trimmed = value.trim();
  if (trimmed.length > EXTERNAL_DATA_SLOT_DATE_LENGTH) {
    return `时间槽日期超长（最多 ${EXTERNAL_DATA_SLOT_DATE_LENGTH} 字符）`;
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? null : '时间槽日期格式须为 YYYY-MM-DD';
};

/**
 * 规整时间槽日期筛选值
 * @param {string | undefined} value - 日期组件产出的 YYYY-MM-DD
 * @returns {string} 合法日期串，空串表示不过滤
 * @description 路由层已先校验，这里再次兜底；值仍走参数化占位符
 */
const normalizeSlotDate = (value: string | undefined): string => {
  const validationError = validateExternalSlotDate(value);
  if (validationError) throw new Error(validationError);
  return normalizeFilter(value, EXTERNAL_DATA_SLOT_DATE_LENGTH, '时间槽日期');
};

/**
 * 规整分页参数
 * @param {number | undefined} limit - 每页条数
 * @param {number | undefined} offset - 偏移量
 * @returns {[number, number]} 合法的 [limit, offset]
 * @description limit 限制在 1..MAX 之间，非法值回落到默认值；offset 不允许为负
 */
const normalizePaging = (limit?: number, offset?: number): [number, number] => {
  const parsedLimit = Math.trunc(Number(limit));
  const parsedOffset = Math.trunc(Number(offset));
  const safeLimit = Number.isFinite(parsedLimit) && parsedLimit > 0
    ? Math.min(parsedLimit, EXTERNAL_DATA_MAX_PAGE_SIZE)
    : EXTERNAL_DATA_PAGE_SIZE;
  const safeOffset = Number.isFinite(parsedOffset) && parsedOffset > 0 ? parsedOffset : 0;
  return [safeLimit, safeOffset];
};

/** 可空文本统一转换 */
const toNullableText = (value: unknown): string | null =>
  value === null || value === undefined ? null : String(value);

/** 把批次行转成响应条目 */
const toBatchItem = (row: BatchRow): ExternalBatchItem => ({
  source: String(row.source ?? ''),
  channel: String(row.channel ?? ''),
  slot: String(row.slot ?? ''),
  fetched_at: toDateText(row.fetched_at),
  item_count: Number(row.item_count ?? 0),
});

/** 把条目行转成响应条目 */
const toExternalItem = (row: ItemRow): ExternalItem => ({
  id: Number(row.id ?? 0),
  source: String(row.source ?? ''),
  channel: String(row.channel ?? ''),
  slot: String(row.slot ?? ''),
  rank_no: Number(row.rank_no ?? 0),
  title: toNullableText(row.title),
  subtitle: toNullableText(row.subtitle),
  value_text: toNullableText(row.value_text),
  value_num: toNullableText(row.value_num),
  trend: row.trend === null || row.trend === undefined ? null : Number(row.trend),
  item_id: toNullableText(row.item_id),
  item_type: toNullableText(row.item_type),
  item_url: toNullableText(row.item_url),
  image_url: toNullableText(row.image_url),
  extra_json: toNullableText(row.extra_json),
  created_at: toDateText(row.created_at),
});

/**
 * 校验批次主键三元组
 * @param {string | undefined} source - 数据源
 * @param {string | undefined} channel - 榜单 / 子分类（允许空串，DDL 默认值）
 * @param {string | undefined} slot - 抓取时间槽
 * @returns {string | null} 错误说明，合法时返回 null
 * @description source / slot 必须非空；channel 必须提供但可为空串，以兼容「无子分类留空」的数据
 */
export const validateExternalBatchKey = (
  source?: string,
  channel?: string,
  slot?: string,
): string | null => {
  if (typeof source !== 'string' || !source.trim()) return '缺少必填参数：source';
  if (typeof channel !== 'string') return '缺少必填参数：channel';
  if (typeof slot !== 'string' || !slot.trim()) return '缺少必填参数：slot';
  if (source.trim().length > EXTERNAL_DATA_SOURCE_MAX_LENGTH) {
    return `source 超长（最多 ${EXTERNAL_DATA_SOURCE_MAX_LENGTH} 字符）`;
  }
  if (channel.trim().length > EXTERNAL_DATA_CHANNEL_MAX_LENGTH) {
    return `channel 超长（最多 ${EXTERNAL_DATA_CHANNEL_MAX_LENGTH} 字符）`;
  }
  if (slot.trim().length > EXTERNAL_DATA_SLOT_MAX_LENGTH) {
    return `slot 超长（最多 ${EXTERNAL_DATA_SLOT_MAX_LENGTH} 字符）`;
  }
  return null;
};

/**
 * 分页检索抓取批次
 * @param {ExternalBatchQuery} query - source / channel / slotDate / keyword 与分页参数
 * @returns {Promise<ExternalBatchList>} 当前页批次、总数与去重下拉选项
 * @description 按 fetched_at 倒序（同秒按 id 倒序稳定排序）；筛选条件全部参数化，
 *   slotDate 前缀匹配 YYYY-MM-DD 与 YYYY-MM-DDTHH 两种槽位；keyword 模糊匹配
 *   source / channel / slot；sources / channels 取全表去重值
 */
export const listExternalBatches = async (query: ExternalBatchQuery): Promise<ExternalBatchList> => {
  const source = normalizeFilter(query.source, EXTERNAL_DATA_SOURCE_MAX_LENGTH, 'source');
  const channel = normalizeFilter(query.channel, EXTERNAL_DATA_CHANNEL_MAX_LENGTH, 'channel');
  const slotDate = normalizeSlotDate(query.slotDate);
  const keyword = normalizeFilter(query.keyword, EXTERNAL_DATA_KEYWORD_MAX_LENGTH, '关键字');
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (source) {
    where.push(`${FILTER_COLUMNS.source} = ?`);
    params.push(source);
  }
  if (channel) {
    where.push(`${FILTER_COLUMNS.channel} = ?`);
    params.push(channel);
  }
  if (slotDate) {
    where.push(`${FILTER_COLUMNS.slot} LIKE ?`);
    params.push(`${slotDate}%`);
  }
  if (keyword) {
    where.push(`(${FILTER_COLUMNS.source} LIKE ? OR ${FILTER_COLUMNS.channel} LIKE ? OR ${FILTER_COLUMNS.slot} LIKE ?)`);
    const like = `%${keyword}%`;
    params.push(like, like, like);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const [limit, offset] = normalizePaging(query.limit, query.offset);
  const pool = getPool();
  const [countRows] = await pool.query<CountRow[]>(
    `SELECT COUNT(*) AS \`total\` FROM \`${BATCH_TABLE}\` ${whereSql}`,
    params,
  );
  const [rows] = await pool.query<BatchRow[]>(
    `SELECT ${BATCH_COLUMNS} FROM \`${BATCH_TABLE}\` ${whereSql}
     ORDER BY \`fetched_at\` DESC, \`id\` DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const [sourceRows] = await pool.query<OptionRow[]>(
    `SELECT DISTINCT \`source\` AS \`value\` FROM \`${BATCH_TABLE}\` ORDER BY \`value\``,
  );
  const [channelRows] = await pool.query<OptionRow[]>(
    `SELECT DISTINCT \`channel\` AS \`value\` FROM \`${BATCH_TABLE}\` ORDER BY \`value\``,
  );
  return {
    items: rows.map(toBatchItem),
    total: Number(countRows[0]?.total ?? 0),
    sources: sourceRows.map((row) => String(row.value ?? '')),
    channels: channelRows.map((row) => String(row.value ?? '')),
  };
};

/**
 * 分页检索某个批次的条目
 * @param {ExternalItemQuery} query - 批次主键、关键字与分页参数
 * @returns {Promise<ExternalItemList>} 当前页条目与总数
 * @description 按 rank_no 升序（同名次按 id 升序稳定排序）；keyword 模糊匹配 title / subtitle；
 *   extra_json 以 CAST(... AS CHAR) 返回 JSON 原文
 */
export const listExternalItems = async (query: ExternalItemQuery): Promise<ExternalItemList> => {
  const validationError = validateExternalBatchKey(query.source, query.channel, query.slot);
  if (validationError) throw new Error(validationError);
  const source = String(query.source).trim();
  const channel = String(query.channel).trim();
  const slot = String(query.slot).trim();
  const keyword = normalizeFilter(query.keyword, EXTERNAL_DATA_KEYWORD_MAX_LENGTH, '关键字');
  const where = [
    `${FILTER_COLUMNS.source} = ?`,
    `${FILTER_COLUMNS.channel} = ?`,
    `${FILTER_COLUMNS.slot} = ?`,
  ];
  const params: Array<string | number> = [source, channel, slot];
  if (keyword) {
    where.push(`(${FILTER_COLUMNS.title} LIKE ? OR ${FILTER_COLUMNS.subtitle} LIKE ?)`);
    const like = `%${keyword}%`;
    params.push(like, like);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const [limit, offset] = normalizePaging(query.limit, query.offset);
  const pool = getPool();
  const [countRows] = await pool.query<CountRow[]>(
    `SELECT COUNT(*) AS \`total\` FROM \`${ITEM_TABLE}\` ${whereSql}`,
    params,
  );
  const [rows] = await pool.query<ItemRow[]>(
    `SELECT ${ITEM_COLUMNS} FROM \`${ITEM_TABLE}\` ${whereSql}
     ORDER BY \`rank_no\` ASC, \`id\` ASC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  return {
    items: rows.map(toExternalItem),
    total: Number(countRows[0]?.total ?? 0),
  };
};

/**
 * 删除整批外部数据
 * @param {string} source - 数据源
 * @param {string} channel - 榜单 / 子分类（可为空串）
 * @param {string} slot - 抓取时间槽
 * @returns {Promise<ExternalBatchDeleteResult>} 事务内两次 DELETE 的影响行数之和
 * @description 同一事务内先删 hp_external_item 再删 hp_external_batch，任一步失败整体回滚
 */
export const deleteExternalBatch = async (
  source: string,
  channel: string,
  slot: string,
): Promise<ExternalBatchDeleteResult> => {
  const validationError = validateExternalBatchKey(source, channel, slot);
  if (validationError) throw new Error(validationError);
  const key = [source.trim(), channel.trim(), slot.trim()];
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const [itemResult] = await conn.execute<ResultSetHeader>(
      `DELETE FROM \`${ITEM_TABLE}\` WHERE \`source\` = ? AND \`channel\` = ? AND \`slot\` = ?`,
      key,
    );
    const [batchResult] = await conn.execute<ResultSetHeader>(
      `DELETE FROM \`${BATCH_TABLE}\` WHERE \`source\` = ? AND \`channel\` = ? AND \`slot\` = ?`,
      key,
    );
    await conn.commit();
    return { affectedRows: itemResult.affectedRows + batchResult.affectedRows };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};
