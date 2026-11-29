import type { ToolImplementation, ToolResult } from '@/types/ai-chat';
import {
  AMAP_BASE,
  NO_AMAP_KEY_MSG,
  getAmapKey,
  getAmapJson,
  toCoord,
} from './_amap-shared';

/** POI 条目（只取卡片与回答用得到的字段） */
interface PoiItem {
  name: string;
  address: string;
  distance: string;
  type: string;
  location: string;
  tel: string;
}

/** 归一化后的 POI 入参（模块内部使用，不对外暴露） */
type PoiParams = {
  keywords: string;
  city: string;
  locationRaw: string;
  types: string;
  radius: number;
  offset: number;
};

/** 搜索模式 */
type PoiMode = 'around' | 'text';

/** 搜索模式对应的处理函数 */
type PoiHandler = (key: string, params: PoiParams) => Promise<ToolResult>;

/**
 * 读取字符串参数
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串，字符串去首尾空白
 */
const paramText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 读取接口返回字段
 * @param {Record<string, unknown>} record - 接口返回对象
 * @param {string} key - 字段名
 * @returns {string} 缺失字段统一转空串
 */
const fieldText = (record: Record<string, unknown>, key: string): string => String(record[key] ?? '');

/**
 * 数值参数截断并夹到区间
 * @param {unknown} value - 原始参数
 * @param {number} fallback - 非数值时的默认值
 * @param {number} min - 下限
 * @param {number} max - 上限
 * @returns {number} 归一化后的整数
 */
const clampInt = (value: unknown, fallback: number, min: number, max: number): number => {
  const raw = typeof value === 'number' ? value : fallback;
  return Math.min(Math.max(Math.trunc(raw), min), max);
};

/**
 * 解析入参：去首尾空白 + 归一化半径与条数
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {PoiParams} 归一化参数
 */
const parseParams = (args: Record<string, unknown>): PoiParams => ({
  keywords: paramText(args.keywords),
  city: paramText(args.city),
  locationRaw: paramText(args.location),
  types: paramText(args.types),
  radius: clampInt(args.radius, 1000, 100, 50000),
  offset: clampInt(args.offset, 8, 1, 25),
});

/**
 * 校验入参
 * @param {PoiParams} params - 归一化参数
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateParams = (params: PoiParams): ToolResult | null => {
  if (!params.keywords) return { ok: false, data: '缺少搜索关键字' };
  return null;
};

/**
 * 判定搜索模式
 * @param {PoiParams} params - 归一化参数
 * @returns {PoiMode} 给了周边点走 around，否则 text
 */
const searchMode = (params: PoiParams): PoiMode => (params.locationRaw ? 'around' : 'text');

/**
 * 半径字段：仅周边搜索携带
 * @param {PoiParams} params - 归一化参数
 * @returns {number | undefined} 半径或 undefined
 */
const radiusFor = (params: PoiParams): number | undefined =>
  params.locationRaw ? params.radius : undefined;

/**
 * 组装周边搜索 URL
 * @param {string} key - 高德 Key
 * @param {PoiParams} params - 归一化参数
 * @param {string} center - 中心点坐标
 * @returns {string} 请求地址
 */
const buildAroundUrl = (key: string, params: PoiParams, center: string): string =>
  `${AMAP_BASE}/place/around?key=${key}&location=${center}&radius=${params.radius}&offset=${params.offset}`
    + `&keywords=${encodeURIComponent(params.keywords)}`
    + (params.types ? `&types=${encodeURIComponent(params.types)}` : '');

/**
 * 组装关键字搜索 URL
 * @param {string} key - 高德 Key
 * @param {PoiParams} params - 归一化参数
 * @returns {string} 请求地址
 */
const buildTextUrl = (key: string, params: PoiParams): string =>
  `${AMAP_BASE}/place/text?key=${key}&keywords=${encodeURIComponent(params.keywords)}&offset=${params.offset}`
    + (params.city ? `&city=${encodeURIComponent(params.city)}` : '')
    + (params.types ? `&types=${encodeURIComponent(params.types)}` : '');

/**
 * 读取接口失败提示
 * @param {Record<string, unknown> | null} data - 接口返回（可能为空）
 * @returns {string} 提示文案，缺省时兜底
 */
const readApiInfo = (data: Record<string, unknown> | null): string => (data?.info as string) ?? '接口无响应';

/**
 * 组装接口失败结果
 * @param {string} info - 接口提示
 * @returns {ToolResult} 工具结果
 */
const buildApiError = (info: string): ToolResult => ({ ok: false, data: `高德 POI 搜索失败：${info}` });

/**
 * 组装空结果
 * @param {PoiParams} params - 归一化参数
 * @param {string} center - 中心点坐标
 * @returns {ToolResult} 工具结果
 */
const buildEmptyResult = (params: PoiParams, center: string): ToolResult => ({
  ok: true,
  data: { mode: searchMode(params), center, total: 0, pois: [] },
  summary: '没有找到匹配地点',
});

/**
 * 裁剪 POI 条目字段
 * @param {Array<Record<string, unknown>>} pois - 高德 POI 列表
 * @param {number} offset - 返回条数上限
 * @returns {PoiItem[]} 卡片字段列表
 */
const buildPoiItems = (pois: Array<Record<string, unknown>>, offset: number): PoiItem[] =>
  pois.slice(0, offset).map((p) => ({
    name: fieldText(p, 'name'),
    address: fieldText(p, 'address'),
    distance: p.distance ? `${p.distance} 米` : '',
    type: fieldText(p, 'type'),
    location: fieldText(p, 'location'),
    tel: fieldText(p, 'tel'),
  }));

/**
 * 组装 POI 搜索摘要
 * @param {PoiItem[]} items - POI 列表
 * @returns {string} 摘要文案
 */
const buildPoiSummary = (items: PoiItem[]): string => {
  const first = items[0];
  return `找到 ${items.length} 个地点，最近的是「${first.name}」`
    + (first.address ? `（${first.address}）` : '')
    + (first.distance ? `，距中心 ${first.distance}` : '');
};

/**
 * 组装 POI 列表结果
 * @param {Record<string, unknown>} data - 高德响应
 * @param {Array<Record<string, unknown>>} pois - POI 列表
 * @param {PoiParams} params - 归一化参数
 * @param {string} center - 中心点坐标
 * @returns {ToolResult} 工具结果
 */
const buildPoiResult = (
  data: Record<string, unknown>,
  pois: Array<Record<string, unknown>>,
  params: PoiParams,
  center: string,
): ToolResult => {
  const items = buildPoiItems(pois, params.offset);
  return {
    ok: true,
    data: {
      mode: searchMode(params),
      center,
      radius_m: radiusFor(params),
      keywords: params.keywords,
      total: Number(data.count ?? pois.length),
      pois: items,
    },
    summary: buildPoiSummary(items),
  };
};

/**
 * 请求高德 POI 接口并组装结果
 * @param {string} url - 请求地址
 * @param {PoiParams} params - 归一化参数
 * @param {string} center - 中心点坐标
 * @returns {Promise<ToolResult>} 工具结果
 */
const fetchPoi = async (url: string, params: PoiParams, center: string): Promise<ToolResult> => {
  const data = await getAmapJson(url);
  if (!data || data.status !== '1') {
    return buildApiError(readApiInfo(data));
  }
  const pois = (data.pois ?? []) as Array<Record<string, unknown>>;
  if (pois.length === 0) return buildEmptyResult(params, center);
  return buildPoiResult(data, pois, params, center);
};

/**
 * 周边搜索：先解析中心点坐标，再请求接口
 * @param {string} key - 高德 Key
 * @param {PoiParams} params - 归一化参数
 * @returns {Promise<ToolResult>} 工具结果
 */
const searchAround = async (key: string, params: PoiParams): Promise<ToolResult> => {
  const center = await toCoord(params.locationRaw, params.city);
  if (!center) {
    return { ok: false, data: `中心点解析失败：「${params.locationRaw}」，可改用"经度,纬度"或补上 city` };
  }
  return fetchPoi(buildAroundUrl(key, params, center), params, center);
};

/**
 * 关键字搜索：直接请求接口
 * @param {string} key - 高德 Key
 * @param {PoiParams} params - 归一化参数
 * @returns {Promise<ToolResult>} 工具结果
 */
const searchText = async (key: string, params: PoiParams): Promise<ToolResult> =>
  fetchPoi(buildTextUrl(key, params), params, '');

// 给了周边点就走周边搜索（around），否则走关键字搜索（text）
const POI_HANDLERS: Record<PoiMode, PoiHandler> = {
  around: searchAround,
  text: searchText,
};

/**
 * amap_poi 工具实现
 * @description 高德 POI 搜索：给 location 走「周边搜索」，不给则走「关键字搜索」。
 *              问"附近有什么吃的""最近的加油站/充电桩/停车场在哪""某商场怎么走"时用本工具，
 *              不要用模型知识编造商户名称与地址。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "公司附近有什么川菜"          → { keywords: '川菜', location: '公司' }
 *   - "深圳南山区的充电桩"          → { keywords: '充电桩', city: '深圳' }
 *   - "113.93,22.53 一公里内的咖啡" → { keywords: '咖啡', location: '113.93,22.53', radius: 1000 }
 */
export const amapPoiTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const key = getAmapKey();
    if (!key) {
      return { ok: false, data: NO_AMAP_KEY_MSG };
    }

    const params = parseParams(args);
    const invalid = validateParams(params);
    if (invalid) return invalid;

    return POI_HANDLERS[searchMode(params)](key, params);
  },
};
