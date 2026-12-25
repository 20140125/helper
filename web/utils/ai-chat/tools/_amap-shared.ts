/**
 * 高德 Web 服务 API 共享层（内部模块，下划线开头不会被注册为工具）
 * @description 原先 amap_poi 与 amap_route 各抄了一份 Key 读取 / 节流 / 地理编码实现，
 *   新增工具若再抄一份就是三份。这里统一收口：
 *   - Key 读取（进程变量优先 → .env 回退，5 分钟缓存）
 *   - 请求节流 + 超时的 GET（免费 Key 有 QPS 限制）
 *   - 坐标判定与地址 → 坐标解析（直连 hp_cache_amap_geocode，与通勤脚本、独立管理页共用一张表）
 */

import { readEnvFile } from '@/routes/utils';
import type { RowDataPacket } from 'mysql2';
import { getPool } from '@/utils/database/connection';
import { AMAP_GEOCODE_ADDRESS_MAX_LENGTH } from '@/types/amap-geocode';

/** 高德 Web 服务 API 基础地址 */
export const AMAP_BASE = 'https://restapi.amap.com/v3';

/** 单次请求超时（毫秒） */
const TIMEOUT_MS = 8000;

/** Key 缓存与有效期（避免每次调用都读 .env） */
let cachedKey = '';
let cachedKeyAt = 0;
const KEY_TTL_MS = 5 * 60 * 1000;

/** 未配置 Key 时的统一提示（各工具复用，避免文案不一致） */
export const NO_AMAP_KEY_MSG = '未配置高德 Key：请在 Web 系统配置页的高德地图分区设置 AMAP_KEY（Web 服务 API 类型）';

/**
 * 读取高德 Web 服务 Key
 * @returns {string} Key；未配置返回空串
 * @description 进程环境变量优先（启动时 dotenv 已载入），为空时回退 readEnvFile() 读 web/.env，
 *              这样刚把 Key 写进 .env 还没重启服务也能立刻用
 */
export const getAmapKey = (): string => {
  const now = Date.now();
  if (cachedKey && now - cachedKeyAt < KEY_TTL_MS) return cachedKey;

  const fromProcess = (process.env.AMAP_KEY ?? '').trim();
  // 注意：进程变量可能是空串（而非 undefined），所以这里用 || 而不是 ?? 兜底
  const raw = fromProcess || (readEnvFile().AMAP_KEY ?? '');
  cachedKey = raw.trim().replace(/^["']|["']$/g, '');
  cachedKeyAt = now;
  return cachedKey;
};

/** 两次请求之间的最小间隔：免费 Key 有 QPS 限制，连发会被拒 */
const MIN_REQUEST_INTERVAL_MS = 250;

/** 上次请求时间戳（节流用） */
let lastRequestAt = 0;

/**
 * 请求节流：保证与上一次请求至少间隔 MIN_REQUEST_INTERVAL_MS
 * @returns {Promise<void>} 需要等待时先等待
 */
const throttle = async (): Promise<void> => {
  const wait = MIN_REQUEST_INTERVAL_MS - (Date.now() - lastRequestAt);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt = Date.now();
};

/**
 * 带超时与节流的 GET，返回解析后的 JSON
 * @param {string} url - 完整请求地址
 * @returns {Promise<Record<string, unknown> | null>} 解析结果；请求或解析失败返回 null
 */
export const getAmapJson = async (url: string): Promise<Record<string, unknown> | null> => {
  await throttle();
  try {
    const resp = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!resp.ok) return null;
    return await resp.json() as Record<string, unknown>;
  } catch {
    return null;
  }
};

/** 判断字符串是否已是「经度,纬度」坐标 */
export const isCoord = (v: string): boolean => /^\d+(\.\d+)?\s*,\s*\d+(\.\d+)?$/.test(v.trim());

/**
 * 地点别名 → 系统配置中的地址或坐标
 * @param {string} place - 用户/模型给出的地点
 * @returns {string} 解析后的地址或坐标；未命中别名或配置为空时原样返回
 * @description 家/公司取自 hp_env_config 的 AMAP_HOME_ADDR / AMAP_WORK_ADDR（启动时已注入 process.env）；
 *   配置值允许「地名|经度,纬度」，取管道后的坐标直接复用，避免再把地名送去地理编码
 */
export const resolvePlaceAlias = (place: string): string => {
  const raw = place.trim();
  const key = raw.toLowerCase();
  const config = ['home', '家', '家里', '我家'].includes(key)
    ? (process.env.AMAP_HOME_ADDR ?? '')
    : ['work', '公司', 'company', '单位'].includes(key)
      ? (process.env.AMAP_WORK_ADDR ?? '')
      : '';
  const value = config.trim();
  if (!value) return raw;
  return value.includes('|') ? (value.split('|').pop() ?? '').trim() : value;
};

/** 缓存最多保留条数：地址解析结果常年累积，超了按更新时间淘汰最旧的 */
const MAX_CACHE_ENTRIES = 200;

/** 扁平行的 row_key 恒为空串（地址本身就是 section） */
const FLAT_ROW_KEY = '';

/**
 * 读取地理编码缓存
 * @returns {Promise<Record<string, string>>} 地址 → 坐标；读失败返回空对象
 * @description 真源为 hp_cache_amap_geocode 的扁平行，与独立管理页共用同一张表
 */
export const readGeocodeCache = async (): Promise<Record<string, string>> => {
  try {
    const rows = (await getPool().query<RowDataPacket[]>(
      'SELECT section, data FROM hp_cache_amap_geocode WHERE row_key = ?',
      [FLAT_ROW_KEY],
    ))[0];
    const out: Record<string, string> = {};
    for (const row of rows) {
      const address = String(row.section ?? '');
      const coord = String(row.data ?? '');
      if (address && coord) out[address] = coord;
    }
    return out;
  } catch {
    // 缓存只是省额度，读失败不影响主流程（与旧版容错一致）
    return {};
  }
};

/**
 * 写入一条地理编码缓存
 * @param {string} address - 地址文本
 * @param {string} coord - 坐标 "经度,纬度"
 * @returns {Promise<void>}
 * @description 单条 UPSERT（与独立管理页一致，不再整表覆盖）；超出上限时按更新时间淘汰最旧的。
 *   写失败静默跳过（缓存只是省额度，不该影响主流程）
 */
export const writeGeocodeCache = async (address: string, coord: string): Promise<void> => {
  // section 是 VARCHAR(64)：超长地址不写缓存，避免 Data too long（与管理页校验口径一致）
  if (!address || address.length > AMAP_GEOCODE_ADDRESS_MAX_LENGTH) return;
  try {
    const pool = getPool();
    await pool.execute(
      `INSERT INTO hp_cache_amap_geocode (section, row_key, data, cache_updated_at)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE data = VALUES(data), cache_updated_at = VALUES(cache_updated_at)`,
      [address, FLAT_ROW_KEY, coord, Date.now()],
    );
    const all = (await pool.query<RowDataPacket[]>(
      'SELECT section FROM hp_cache_amap_geocode WHERE row_key = ? ORDER BY cache_updated_at DESC, section ASC',
      [FLAT_ROW_KEY],
    ))[0];
    for (const row of all.slice(MAX_CACHE_ENTRIES)) {
      await pool.execute(
        'DELETE FROM hp_cache_amap_geocode WHERE section = ? AND row_key = ?',
        [String(row.section), FLAT_ROW_KEY],
      );
    }
  } catch {
    // 忽略：缓存写失败不影响查询结果
  }
};

/**
 * 把地址解析成「经度,纬度」；本身是坐标则原样返回
 * @param {string} place - 地址文本或坐标
 * @param {string} city - 城市名（提高地理编码准确度，可空）
 * @returns {Promise<string>} 坐标字符串；解析失败返回空串
 * @description 先查本地缓存（与通勤脚本共用），命中就不打接口，省额度
 */
export const toCoord = async (place: string, city: string): Promise<string> => {
  // 「家 / 公司」等别名先解析成配置里的地址或坐标，后续仍走缓存 / 地理编码的同一套逻辑
  const trimmed = resolvePlaceAlias(place).trim();
  if (isCoord(trimmed)) return trimmed.replace(/\s/g, '');

  const cache = await readGeocodeCache();
  const cached = cache[trimmed];
  if (cached) return cached;

  const key = getAmapKey();
  if (!key) return '';
  const url = `${AMAP_BASE}/geocode/geo?key=${key}&address=${encodeURIComponent(trimmed)}`
    + (city ? `&city=${encodeURIComponent(city)}` : '');
  const data = await getAmapJson(url);
  const list = data?.geocodes as Array<{ location?: string }> | undefined;
  const coord = list?.[0]?.location ?? '';
  if (coord) await writeGeocodeCache(trimmed, coord);
  return coord;
};
