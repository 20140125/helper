import type { ToolImplementation, ToolResult } from '@/types/ai-chat';
import { NO_AMAP_KEY_MSG, getAmapKey, isCoord, toCoord } from './_amap-shared';

/** 代理地址前缀（同源相对路径，聊天里可直接当图片渲染，且不暴露 AMAP_KEY） */
const PROXY_PATH = '/api/amap-static-map';

/** 尺寸上限（与服务端白名单一致） */
const MAX_SIZE = 1024;

/** 归一化后的入参（模块内部使用，不对外暴露） */
type StaticMapParams = {
  location: string;
  zoomRaw: number;
  size: string;
  markers: string;
  traffic: boolean;
};

/**
 * 读取字符串参数
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串，字符串去首尾空白
 */
const paramText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 解析入参：字符串去空白，zoom 保留原始数值、其余给默认值
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {StaticMapParams} 归一化参数
 */
const parseParams = (args: Record<string, unknown>): StaticMapParams => ({
  location: paramText(args.location),
  zoomRaw: typeof args.zoom === 'number' ? args.zoom : 12,
  size: paramText(args.size),
  markers: paramText(args.markers),
  traffic: args.traffic === true,
});

/**
 * 校验入参
 * @param {StaticMapParams} params - 归一化参数
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateParams = (params: StaticMapParams): ToolResult | null => {
  if (!params.location) {
    return { ok: false, data: '缺少 location（要标注的地点或坐标）' };
  }
  return null;
};

/**
 * 地址 → 坐标：多段逐个解析，结果写入 resolved，任一段失败返回错误结果
 * @param {string} location - 原始地点/坐标（多段用 | 分隔）
 * @param {string[]} resolved - 解析出的坐标累加数组
 * @returns {Promise<ToolResult | null>} 失败返回错误结果，成功返回 null
 */
const resolveCoords = async (location: string, resolved: string[]): Promise<ToolResult | null> => {
  // 地址 → 坐标（坐标原样保留）；多段逐个解析，任一段失败即报错，避免出张错位地图
  const parts = location.split('|').map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    if (isCoord(part)) {
      resolved.push(part.replace(/\s/g, ''));
      continue;
    }
    const coord = await toCoord(part, '');
    if (!coord) {
      return { ok: false, data: `「${part}」没能解析成坐标，请改用"经度,纬度"或更完整的地址` };
    }
    resolved.push(coord);
  }
  return null;
};

/**
 * 组装查询串：zoom / size / markers / traffic
 * @param {URLSearchParams} query - 待填充的查询串
 * @param {StaticMapParams} params - 归一化参数
 * @returns {ToolResult | null} size 非法返回错误结果，否则返回 null
 */
const applyOptions = (query: URLSearchParams, params: StaticMapParams): ToolResult | null => {
  if (Number.isFinite(params.zoomRaw)) {
    query.set('zoom', String(Math.min(20, Math.max(1, Math.trunc(params.zoomRaw)))));
  }
  if (params.size) {
    const m = /^(\d{1,4})\*(\d{1,4})$/.exec(params.size);
    if (!m) return { ok: false, data: 'size 格式应为 "宽*高"，如 600*400' };
    query.set('size', `${Math.min(MAX_SIZE, Number(m[1]))}*${Math.min(MAX_SIZE, Number(m[2]))}`);
  }
  if (params.markers) {
    query.set('markers', params.markers.slice(0, 300));
  }
  if (params.traffic) query.set('traffic', '1');
  return null;
};

/**
 * 组装成功结果（图片地址 + 摘要）
 * @param {string[]} resolved - 解析出的坐标
 * @param {StaticMapParams} params - 归一化参数
 * @param {string} url - 代理图片地址
 * @returns {ToolResult} 工具结果
 */
const buildSuccess = (resolved: string[], params: StaticMapParams, url: string): ToolResult => ({
  ok: true,
  data: { image_url: url, location: resolved.join('|'), zoom: Number(params.zoomRaw) || 12 },
  summary: `已生成地图（${resolved.join(' / ')}）：${url}`,
});

/**
 * 出图主流程：解析坐标 → 组装查询串 → 结果
 * @param {StaticMapParams} params - 归一化参数
 * @returns {Promise<ToolResult>} 工具结果
 */
const buildMapResult = async (params: StaticMapParams): Promise<ToolResult> => {
  const resolved: string[] = [];
  const resolveError = await resolveCoords(params.location, resolved);
  if (resolveError) return resolveError;
  const query = new URLSearchParams({ location: resolved.join('|') });
  const optionError = applyOptions(query, params);
  if (optionError) return optionError;
  const url = `${PROXY_PATH}?${query.toString()}`;
  return buildSuccess(resolved, params, url);
};

/**
 * amap_static_map 工具实现（静态地图出图）
 * @description 返回一张标注了位置的静态地图图片地址（走本站代理 /api/amap-static-map，
 *   由服务端补 AMAP_KEY，回答里不会出现密钥）。对应高德 JS API 的地图可视化能力。
 *   用户想"看看在哪 / 出张地图"时用；只给坐标能出图，给地址会先解析成坐标。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "看看深圳北站的位置"      → { location: '深圳北站' }
 *   - "出一张市民中心的地图"     → { location: '深圳市民中心', zoom: 15 }
 *   - "标出公司与家的位置"       → { location: '113.93,22.53|114.02,22.60', markers: '...' }
 */
export const amapStaticMapTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    if (!getAmapKey()) {
      return { ok: false, data: NO_AMAP_KEY_MSG };
    }

    const params = parseParams(args);
    const invalid = validateParams(params);
    if (invalid) return invalid;

    return buildMapResult(params);
  },
};
