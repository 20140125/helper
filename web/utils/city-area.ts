import type { RowDataPacket } from 'mysql2';
import { cachedQuery } from '@/utils/query-cache';
import { getPool } from '@/utils/database/connection';
import type { CityArea, CityAreaQuery, CityAreaSearchItem } from '@/types/city-area';

/** 单次查询最大返回行数（前三级合计 3351 行；村级必须按父级懒加载） */
const MAX_ROWS = 5000;

/** 单次地名搜索最多返回条数，避免常见词命中过多 */
const SEARCH_LIMIT = 30;

/** 五级行政区代码的位长，用于由 code 推导祖先 */
const LEVEL_CODE_LENGTHS = [2, 4, 6, 9, 12];

/** 缓存命名空间，与 /api/city-areas 的查询形态一一对应 */
const CITY_AREA_CACHE_PREFIX = 'city-areas:';

/** 把库表行转为接口节点 */
const toCityArea = (row: RowDataPacket): CityArea => ({
  code: String(row.code),
  name: String(row.name),
  level: Number(row.level),
  parentCode: String(row.parent_code ?? ''),
});

/**
 * 从 hp_city_areas 查询行政区划节点
 * @param {CityAreaQuery} query - parent 为直接子级查询，maxLevel 为前 N 级批量查询
 * @returns {Promise<CityArea[]>} 按 code 升序的节点列表
 */
const loadCityAreasFromDb = async (query: CityAreaQuery): Promise<CityArea[]> => {
  const pool = getPool();
  const useMaxLevel = query.maxLevel !== undefined;
  const sql = useMaxLevel
    ? 'SELECT code, name, level, parent_code FROM hp_city_areas WHERE level <= ? ORDER BY code LIMIT ?'
    : 'SELECT code, name, level, parent_code FROM hp_city_areas WHERE parent_code = ? ORDER BY code LIMIT ?';
  const params = useMaxLevel ? [query.maxLevel, MAX_ROWS] : [query.parent ?? '', MAX_ROWS];
  const [rows] = await pool.query<RowDataPacket[]>(sql, params);
  return rows.map(toCityArea);
};

/**
 * 按层级或父级查询行政区划节点（进程内 TTL 缓存）
 * @param {CityAreaQuery} query - parent 为直接子级查询，maxLevel 为前 N 级批量查询（二选一）
 * @returns {Promise<CityArea[]>} 按 code 升序的节点列表
 * @description 行政区划是读多写少的低时效数据：命中 cachedQuery 不查库，并发同 key 只跑一次加载器；
 *   maxLevel 只允许 1~3，避免把 60 万村级节点一次性拉出。外部直连改库由默认 60 秒 TTL 兜底，
 *   重新导入数据后可用 invalidateQueryCache('city-areas:') 主动失效。
 */
export const listCityAreas = async (query: CityAreaQuery): Promise<CityArea[]> => {
  const suffix = query.maxLevel === undefined
    ? `parent:${query.parent ?? ''}`
    : `initial:${query.maxLevel}`;
  return cachedQuery(`${CITY_AREA_CACHE_PREFIX}${suffix}`, () => loadCityAreasFromDb(query));
};

/** 转义 LIKE 通配符，避免用户输入 % / _ 变成全表匹配 */
const escapeLike = (keyword: string): string => keyword.replace(/[\\%_]/g, '\\$&');

/**
 * 按名称模糊匹配并补全祖先链（查库）
 * @param {string} keyword - 地名关键字
 * @returns {Promise<CityAreaSearchItem[]>} 匹配节点及其省级到自身的链路，按层级、代码排序
 * @description 结果不做 SQL 排序：常见词（如「社区」）命中极大，LIMIT 提前收尾避免 filesort；
 *   祖先 code 由匹配节点按 2/4/6/9/12 位前缀推导，再一次 IN 查询批量取回
 */
const loadCityAreaSearchFromDb = async (keyword: string): Promise<CityAreaSearchItem[]> => {
  const pool = getPool();
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT code, name, level, parent_code FROM hp_city_areas WHERE name LIKE ? ESCAPE '\\\\' LIMIT ?",
    [`%${escapeLike(keyword)}%`, SEARCH_LIMIT],
  );
  const matched = rows.map(toCityArea);
  if (matched.length === 0) return [];

  const ancestorCodes = new Set<string>();
  matched.forEach((area) => {
    LEVEL_CODE_LENGTHS.filter((len) => len < area.code.length)
      .forEach((len) => ancestorCodes.add(area.code.slice(0, len)));
  });
  let ancestors: CityArea[] = [];
  if (ancestorCodes.size > 0) {
    const codes = [...ancestorCodes];
    const [parentRows] = await pool.query<RowDataPacket[]>(
      `SELECT code, name, level, parent_code FROM hp_city_areas WHERE code IN (${codes.map(() => '?').join(',')})`,
      codes,
    );
    ancestors = parentRows.map(toCityArea);
  }

  const byCode = new Map<string, CityArea>(
    [...ancestors, ...matched].map((area) => [area.code, area]),
  );
  return matched
    .map((area) => ({
      ...area,
      path: LEVEL_CODE_LENGTHS.slice(0, area.level)
        .map((len) => byCode.get(area.code.slice(0, len)))
        .filter((node): node is CityArea => !!node),
    }))
    .sort((a, b) => a.level - b.level || a.code.localeCompare(b.code));
};

/**
 * 按名称模糊搜索五级行政区划（进程内 TTL 缓存）
 * @param {string} keyword - 地名关键字（由路由校验长度）
 * @returns {Promise<CityAreaSearchItem[]>} 匹配节点及其完整链路
 * @description 供配置页「快速定位」输入框使用；同一关键字 60 秒内命中 cachedQuery 不查库
 */
export const searchCityAreas = async (keyword: string): Promise<CityAreaSearchItem[]> =>
  cachedQuery(`${CITY_AREA_CACHE_PREFIX}search:${keyword}`, () => loadCityAreaSearchFromDb(keyword));
