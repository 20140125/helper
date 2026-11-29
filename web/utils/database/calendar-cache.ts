/**
 * 业务键 / 外部抓取结果的查询薄封装
 *
 * 设计说明：
 *   - 每日数据直连 hp_daily_data，其余杂项状态键走 hp_kv_state；
 *   - 原 api_responses/ 下的「API 原始响应归档」已随 11 张 hp_cache_res_* 分类表下线，
 *     这里改为读外部数据最终结构层 hp_external_batch / hp_external_item：
 *     每个抓取批次映射为一个「文件」，正文是该批次的最终条目，时间取 fetched_at；
 *   - 对外函数名与返回结构保持不变，query_cache / query_api_responses 工具无需改动引用。
 */
import type { RowDataPacket } from 'mysql2';
import { readCacheJson, listCacheKeys } from './cache-tables';
import { getPool } from './connection';

/** 原 API 响应归档的键前缀，现作为外部数据批次清单的虚拟前缀 */
const API_PREFIX = 'api_responses/';
/** 每日数据文件的键前缀 */
const DAILY_PREFIX = 'daily_data_';
/** 单次最多列出的抓取批次，避免清单模式撑爆上下文 */
const MAX_BATCHES = 200;

/**
 * 读取指定日期的每日数据（直连 hp_daily_data）
 * @param {string} date - YYYY-MM-DD
 * @returns {Promise<Record<string, string> | null>} 每日数据对象，不存在返回 null
 */
export const readDailyData = async (date: string): Promise<Record<string, string> | null> => {
  const rows = (await getPool().query<RowDataPacket[]>(
    `SELECT DATE_FORMAT(date, '%Y-%m-%d') AS date_text,
       DATE_FORMAT(fetch_time, '%Y-%m-%d %H:%i:%S') AS fetch_time,
       weather, history, almanac, horoscope, inspirational_quote
     FROM hp_daily_data WHERE date = ?`,
    [date],
  ))[0];
  if (rows.length === 0) return null;
  const row = rows[0];
  return {
    date: String(row.date_text ?? ''), fetch_time: String(row.fetch_time ?? ''),
    weather: String(row.weather ?? ''), history: String(row.history ?? ''),
    almanac: String(row.almanac ?? ''), horoscope: String(row.horoscope ?? ''),
    inspirational_quote: String(row.inspirational_quote ?? ''),
  };
};

/** 列出全部每日数据键（daily_data_YYYY-MM-DD.json） */
export const listDailyDataKeys = async (): Promise<string[]> => {
  const rows = (await getPool().query<RowDataPacket[]>(
    "SELECT DATE_FORMAT(date, '%Y-%m-%d') AS date_text FROM hp_daily_data ORDER BY date",
  ))[0];
  return rows.map((row) => `${DAILY_PREFIX}${String(row.date_text)}.json`);
};

/** 抓取批次行 */
interface BatchRow extends RowDataPacket {
  source: string;
  channel: string;
  slot: string;
  fetched_at: Date | string;
  item_count: number;
}

/** 抓取结果条目行 */
interface ItemRow extends RowDataPacket {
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
}

/** 清单条目（沿用原归档查询的返回结构） */
interface ExternalEntry {
  filename: string;
  body: string;
  updatedAt: number;
}

/** 批次三元组拼接，作为内存分组键 */
const batchKey = (source: string, channel: string, slot: string): string =>
  `${String(source)}\u0000${String(channel)}\u0000${String(slot)}`;

/** 把批次里的路径危险字符替换为安全字符，避免文件名校验拒绝 */
const safePart = (value: string): string =>
  String(value ?? '').replace(/[/\s\\]+/g, '-').replace(/\.\./g, '.');

/** 批次 → 清单虚拟文件名：source__channel__slot.json */
const batchFilename = (source: string, channel: string, slot: string): string =>
  `${safePart(source)}__${safePart(channel || 'all')}__${safePart(slot)}.json`;

/** DATETIME / Date 转毫秒时间戳 */
const toMillis = (value: Date | string): number => {
  const millis = value instanceof Date ? value.getTime() : Date.parse(String(value).replace(' ', 'T'));
  return Number.isNaN(millis) ? 0 : millis;
};

/** 把 extra_json 原文解析为对象，失败时返回空对象 */
const parseExtra = (raw: string | null): Record<string, unknown> => {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
};

/** 把条目行整理成可读对象（通用列 + 原生字段） */
const toItem = (item: ItemRow): Record<string, unknown> => ({
  rank_no: item.rank_no,
  title: item.title,
  subtitle: item.subtitle,
  value_text: item.value_text,
  value_num: item.value_num,
  trend: item.trend,
  item_id: item.item_id,
  item_type: item.item_type,
  item_url: item.item_url,
  image_url: item.image_url,
  ...parseExtra(item.extra_json),
});

/**
 * 读取外部数据抓取批次，映射为「清单文件」
 * @returns {Promise<ExternalEntry[]>} 批次清单
 * @description 用两条固定 SQL 取批次与条目，按三元组在内存分组；表为空时返回空数组，不报错
 */
const readExternalEntries = async (): Promise<ExternalEntry[]> => {
  const pool = getPool();
  const [batches] = await pool.query<BatchRow[]>(
    `SELECT source, channel, slot, fetched_at, item_count FROM \`hp_external_batch\`
     ORDER BY fetched_at DESC, id DESC LIMIT ?`, [MAX_BATCHES],
  );
  if (batches.length === 0) return [];
  const [items] = await pool.query<ItemRow[]>(
    `SELECT source, channel, slot, rank_no, title, subtitle, value_text, value_num, trend,
       item_id, item_type, item_url, image_url, CAST(extra_json AS CHAR) AS extra_json
     FROM \`hp_external_item\``,
  );
  const grouped = new Map<string, ItemRow[]>();
  for (const item of items) {
    const key = batchKey(item.source, item.channel, item.slot);
    const list = grouped.get(key);
    if (list) list.push(item);
    else grouped.set(key, [item]);
  }
  return batches.map((batch) => {
    const entries: Record<string, unknown> = {};
    for (const item of grouped.get(batchKey(batch.source, batch.channel, batch.slot)) ?? []) {
      entries[String(item.rank_no)] = toItem(item);
    }
    return {
      filename: batchFilename(batch.source, batch.channel, batch.slot),
      body: JSON.stringify({
        source: batch.source,
        channel: batch.channel,
        slot: batch.slot,
        fetched_at: batch.fetched_at instanceof Date
          ? batch.fetched_at.toISOString() : String(batch.fetched_at ?? ''),
        item_count: Number(batch.item_count ?? 0),
        entries,
      }),
      updatedAt: toMillis(batch.fetched_at),
    };
  });
};

/**
 * 读取 KV 里的 JSON 文件
 * @param {string} key - 缓存键（api_responses/ 前缀读外部数据批次，其余读业务键）
 * @returns {Promise<unknown | null>} 解析结果，键不存在或解析失败时返回 null
 */
export const readCalendarCacheJson = async (key: string): Promise<unknown | null> => {
  if (key.startsWith(DAILY_PREFIX)) {
    return await readDailyData(key.slice(DAILY_PREFIX.length, -5));
  }
  if (key.startsWith(API_PREFIX)) {
    const wanted = key.slice(API_PREFIX.length);
    const found = (await readExternalEntries()).find((entry) => entry.filename === wanted);
    if (!found) return null;
    try {
      return JSON.parse(found.body) as unknown;
    } catch {
      return null;
    }
  }
  return readCacheJson<unknown>(key);
};

/**
 * 列出 KV 里指定前缀的文件键
 * @param {string} prefix - 键前缀
 * @returns {Promise<string[]>} 排序后的键列表
 */
export const listCalendarCacheKeys = async (prefix: string): Promise<string[]> => {
  if (prefix.startsWith(API_PREFIX)) {
    const wanted = prefix.slice(API_PREFIX.length);
    return (await listApiResponseFilesFromDb())
      .filter((file) => file.startsWith(wanted))
      .map((file) => `${API_PREFIX}${file}`)
      .sort();
  }
  if (prefix.startsWith(DAILY_PREFIX)) {
    return (await listDailyDataKeys()).filter((key) => key.startsWith(prefix)).sort();
  }
  return listCacheKeys(prefix);
};

/**
 * 列出外部数据批次文件名（不含目录前缀）
 * @returns {Promise<string[]>} 排序后的文件名列表
 */
export const listApiResponseFilesFromDb = async (): Promise<string[]> =>
  (await readExternalEntries()).map((entry) => entry.filename).sort();

/**
 * 列出每日数据文件名
 * @returns {Promise<string[]>} 排序后的文件名列表
 */
export const listDailyDataFilesFromDb = async (): Promise<string[]> =>
  listDailyDataKeys();

/**
 * 一次读出全部外部数据批次条目（供清单模式计算大小与时间）
 * @returns {Promise<ExternalEntry[]>} 条目列表
 */
export const readApiResponseEntriesFromDb = async (): Promise<ExternalEntry[]> =>
  readExternalEntries();
