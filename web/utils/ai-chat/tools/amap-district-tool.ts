import type { ToolImplementation, ToolResult } from '@/types/ai-chat';
import { AMAP_BASE, NO_AMAP_KEY_MSG, getAmapKey, getAmapJson } from './_amap-shared';

/** 行政区条目 */
interface DistrictItem {
  name: string;
  adcode: string;
  level: string;
  center: string;
}

/** 归一化后的入参（模块内部使用，不对外暴露） */
type DistrictParams = {
  keywords: string;
  subdistrict: number;
};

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
 * 解析入参：keywords 去空白，subdistrict 仅接受 0/1/2
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {DistrictParams} 归一化参数
 */
const parseParams = (args: Record<string, unknown>): DistrictParams => {
  const rawLevel = typeof args.subdistrict === 'number' ? args.subdistrict : 0;
  return {
    keywords: paramText(args.keywords),
    subdistrict: [0, 1, 2].includes(rawLevel) ? rawLevel : 0,
  };
};

/**
 * 校验入参
 * @param {DistrictParams} params - 归一化参数
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateParams = (params: DistrictParams): ToolResult | null => {
  if (!params.keywords) {
    return { ok: false, data: '缺少 keywords（要查询的行政区名称或 adcode）' };
  }
  return null;
};

/**
 * 组装接口地址
 * @param {string} key - 高德 Key
 * @param {DistrictParams} params - 归一化参数
 * @returns {string} 请求地址
 */
const buildUrl = (key: string, params: DistrictParams): string =>
  `${AMAP_BASE}/config/district?key=${key}&keywords=${encodeURIComponent(params.keywords)}`
    + `&subdistrict=${params.subdistrict}&extensions=base`;

/**
 * 条目字段映射
 * @param {Record<string, unknown>} d - 单条行政区记录
 * @returns {DistrictItem} 只保留回答用得到的字段
 */
const mapItem = (d: Record<string, unknown>): DistrictItem => ({
  name: fieldText(d, 'name'),
  adcode: fieldText(d, 'adcode'),
  level: fieldText(d, 'level'),
  center: fieldText(d, 'center'),
});

/**
 * 单个行政区：subdistrict=0 不带子级
 * @param {Record<string, unknown>} d - 单条行政区记录
 * @param {number} subdistrict - 下级层级
 * @returns {DistrictItem & { children?: DistrictItem[] }} 带可选子级的条目
 */
const mapDistrict = (
  d: Record<string, unknown>,
  subdistrict: number,
): DistrictItem & { children?: DistrictItem[] } => {
  const item = mapItem(d);
  if (subdistrict === 0) return item;
  const children = ((d.districts ?? []) as Array<Record<string, unknown>>).map(mapItem);
  return children.length > 0 ? { ...item, children } : item;
};

/**
 * 组装成功结果（含摘要）
 * @param {string} keywords - 原始查询关键字
 * @param {Array<DistrictItem & { children?: DistrictItem[] }>} districts - 结果列表
 * @returns {ToolResult} 工具结果
 */
const buildDistrictResult = (
  keywords: string,
  districts: Array<DistrictItem & { children?: DistrictItem[] }>,
): ToolResult => {
  const first = districts[0];
  const childNames = first.children?.map((c) => c.name) ?? [];
  return {
    ok: true,
    data: { keyword: keywords, districts },
    summary: `${first.name}（adcode ${first.adcode}，级别 ${first.level}）`
      + (childNames.length ? `，下辖 ${childNames.length} 项：${childNames.slice(0, 8).join('、')}` : ''),
  };
};

/**
 * 行政区划查询主流程
 * @param {string} key - 高德 Key
 * @param {DistrictParams} params - 归一化参数
 * @returns {Promise<ToolResult>} 工具结果
 */
const queryDistrict = async (key: string, params: DistrictParams): Promise<ToolResult> => {
  const data = await getAmapJson(buildUrl(key, params));
  if (!data || data.status !== '1') {
    return { ok: false, data: `行政区划查询失败：${(data?.info as string) ?? '接口无响应'}` };
  }
  const list = (data.districts ?? []) as Array<Record<string, unknown>>;
  if (list.length === 0) {
    return { ok: false, data: `没有查到「${params.keywords}」对应的行政区，可换全称（如"深圳市"）` };
  }
  const districts = list.map((d) => mapDistrict(d, params.subdistrict));
  return buildDistrictResult(params.keywords, districts);
};

/**
 * amap_district 工具实现（行政区划查询）
 * @description 查省 / 市 / 区的行政编码（adcode）与中心坐标，对应高德 JS API 的 DistrictSearch。
 *   adcode 是后续天气、区划统计等接口的入参；用户问"XX 属于哪个区""深圳的 adcode"时用。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "深圳的行政区划编码"        → { keywords: '深圳' }
 *   - "深圳南山区下面有哪些街道"  → { keywords: '南山区', subdistrict: 1 }
 */
export const amapDistrictTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const key = getAmapKey();
    if (!key) {
      return { ok: false, data: NO_AMAP_KEY_MSG };
    }

    const params = parseParams(args);
    const invalid = validateParams(params);
    if (invalid) return invalid;

    return queryDistrict(key, params);
  },
};
