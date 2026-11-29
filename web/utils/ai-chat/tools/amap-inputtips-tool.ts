import type { ToolImplementation, ToolResult } from '@/types/ai-chat';
import { AMAP_BASE, NO_AMAP_KEY_MSG, getAmapKey, getAmapJson } from './_amap-shared';

/** 单条输入提示（只保留回答用得到的字段） */
interface TipItem {
  name: string;
  district: string;
  address: string;
  location: string;
}

/** 归一化后的入参（模块内部使用，不对外暴露） */
type InputtipsParams = {
  keywords: string;
  city: string;
  limit: number;
};

/**
 * 读取字符串参数
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串，字符串去首尾空白
 */
const paramText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 归一化 limit：非数值默认 8，夹到 [1,10]
 * @param {unknown} value - 原始 limit 参数
 * @returns {number} 归一化后的条数上限
 */
const normalizeLimit = (value: unknown): number => {
  const rawLimit = typeof value === 'number' ? value : 8;
  return Math.min(10, Math.max(1, Math.floor(rawLimit)));
};

/**
 * 解析入参
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {InputtipsParams} 归一化参数
 */
const parseParams = (args: Record<string, unknown>): InputtipsParams => ({
  keywords: paramText(args.keywords),
  city: paramText(args.city),
  limit: normalizeLimit(args.limit),
});

/**
 * 校验入参
 * @param {InputtipsParams} params - 归一化参数
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateParams = (params: InputtipsParams): ToolResult | null => {
  if (!params.keywords) {
    return { ok: false, data: '缺少 keywords（要查询的地点关键字）' };
  }
  return null;
};

/**
 * 组装接口地址（city 可选）
 * @param {string} key - 高德 Key
 * @param {InputtipsParams} params - 归一化参数
 * @returns {string} 请求地址
 */
const buildUrl = (key: string, params: InputtipsParams): string =>
  `${AMAP_BASE}/assistant/inputtips?key=${key}&keywords=${encodeURIComponent(params.keywords)}`
    + `&datatype=all&limit=${params.limit}`
    + (params.city ? `&city=${encodeURIComponent(params.city)}` : '');

/**
 * 过滤条件：只保留 name 为非空字符串的候选
 * @param {Record<string, unknown>} t - 单条提示
 * @returns {boolean} 合法返回 true
 */
const hasName = (t: Record<string, unknown>): boolean => typeof t.name === 'string' && !!t.name;

/**
 * 映射单条提示，只保留回答用得到的字段
 * @param {Record<string, unknown>} t - 单条提示
 * @returns {TipItem} 归一化条目
 */
const mapTip = (t: Record<string, unknown>): TipItem => ({
  name: String(t.name ?? ''),
  district: String(t.district ?? ''),
  address: typeof t.address === 'string' ? String(t.address) : '',
  location: typeof t.location === 'string' ? String(t.location) : '',
});

/**
 * 组装成功结果（候选列表 + 摘要）
 * @param {InputtipsParams} params - 归一化参数
 * @param {TipItem[]} items - 候选列表
 * @returns {ToolResult} 工具结果
 */
const buildTipsResult = (params: InputtipsParams, items: TipItem[]): ToolResult => {
  const first = items[0];
  return {
    ok: true,
    data: { keyword: params.keywords, city: params.city, tips: items, total: items.length },
    summary: `「${params.keywords}」候选 ${items.length} 个：${items.slice(0, 5).map((i) => i.name).join('、')}`
      + (first.address ? `；首选 ${first.name}（${first.address}）` : ''),
  };
};

/**
 * 输入提示查询主流程
 * @param {string} key - 高德 Key
 * @param {InputtipsParams} params - 归一化参数
 * @returns {Promise<ToolResult>} 工具结果
 */
const queryTips = async (key: string, params: InputtipsParams): Promise<ToolResult> => {
  const data = await getAmapJson(buildUrl(key, params));
  if (!data || data.status !== '1') {
    return { ok: false, data: `输入提示查询失败：${(data?.info as string) ?? '接口无响应'}` };
  }
  const tips = (data.tips ?? []) as Array<Record<string, unknown>>;
  const items: TipItem[] = tips.filter(hasName).slice(0, params.limit).map(mapTip);
  if (items.length === 0) {
    return { ok: false, data: `「${params.keywords}」没有候选地点，可换个关键字或指定 city` };
  }
  return buildTipsResult(params, items);
};

/**
 * amap_inputtips 工具实现（地点输入提示）
 * @description 输入关键字给出候选地点（名称 + 所属区 + 详细地址），对应高德 JS API 的 AutoComplete。
 *   适合「帮我确认这个地点叫什么 / 有哪些候选」这类场景；要具体商户详情走 amap_poi。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "深圳有哪些叫市民中心的地方"  → { keywords: '市民中心', city: '深圳' }
 *   - "孝感站的候选地点"            → { keywords: '孝感站' }
 */
export const amapInputtipsTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const key = getAmapKey();
    if (!key) {
      return { ok: false, data: NO_AMAP_KEY_MSG };
    }

    const params = parseParams(args);
    const invalid = validateParams(params);
    if (invalid) return invalid;

    return queryTips(key, params);
  },
};
