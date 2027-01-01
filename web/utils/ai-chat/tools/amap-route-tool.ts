import type { ToolImplementation, ToolResult } from '@/types/ai-chat';
import {
  AMAP_BASE,
  NO_AMAP_KEY_MSG,
  getAmapKey,
  getAmapJson,
  toCoord,
} from './_amap-shared';

/** 归一化后的路线入参（模块内部使用，不对外暴露） */
type RouteParams = {
  originRaw: string;
  destRaw: string;
  mode: string;
  city: string;
};

/** 已解析出的起终点坐标（模块内部使用，不对外暴露） */
type RouteCoords = {
  origin: string;
  destination: string;
};

/** 支持的出行方式（非法值统一回退 driving） */
const ROUTE_MODES = ['driving', 'transit', 'walking', 'bicycling'];

/** 折线抽样上限：静态地图 URL 与模型上下文都不适合塞整条路线 */
const MAX_PATH_POINTS = 60;

/** 折线坐标串最大长度（字符） */
const MAX_PATH_CHARS = 2000;

/**
 * 秒 → 「x 小时 y 分钟」中文文案
 * @param {number} seconds - 秒数
 * @returns {string} 人类可读时长
 */
const humanDuration = (seconds: number): string => {
  const min = Math.round(seconds / 60);
  if (min < 60) return `${min} 分钟`;
  return `${Math.floor(min / 60)} 小时 ${min % 60} 分钟`;
};

/**
 * 米 → 「x.x 公里」中文文案
 * @param {number} meters - 米
 * @returns {string} 人类可读距离
 */
const humanDistance = (meters: number): string => `${(meters / 1000).toFixed(1)} 公里`;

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
 * 读取数值字段
 * @param {Record<string, unknown>} record - 接口返回对象
 * @param {string} key - 字段名
 * @returns {number} 缺失字段按 0 处理
 */
const fieldNumber = (record: Record<string, unknown>, key: string): number => Number(record[key] ?? 0);

/**
 * 归一化出行方式：去空白、转小写，非法值回退 driving
 * @param {unknown} value - 原始 mode 参数
 * @returns {string} 归一化后的出行方式
 */
const normalizeMode = (value: unknown): string => {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : 'driving';
  return ROUTE_MODES.includes(raw) ? raw : 'driving';
};

/**
 * 解析入参：去首尾空白 + 归一化出行方式
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {RouteParams} 归一化参数
 */
const parseParams = (args: Record<string, unknown>): RouteParams => ({
  originRaw: paramText(args.origin),
  destRaw: paramText(args.destination),
  mode: normalizeMode(args.mode),
  city: paramText(args.city),
});

/**
 * 校验入参
 * @param {RouteParams} params - 归一化参数
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateParams = (params: RouteParams): ToolResult | null => {
  if (!params.originRaw || !params.destRaw) {
    return { ok: false, data: '缺少起点或终点' };
  }
  if (params.mode === 'transit' && !params.city) {
    return { ok: false, data: '公交模式需要 city 参数（如"深圳"）' };
  }
  return null;
};

/**
 * 组装路线规划请求地址
 * @param {string} key - 高德 Key
 * @param {RouteParams} params - 归一化参数
 * @param {RouteCoords} coords - 起终点坐标
 * @returns {string} 请求地址
 */
const buildRouteUrl = (key: string, params: RouteParams, coords: RouteCoords): string => {
  const base = `${AMAP_BASE}/direction/${params.mode}?key=${key}&origin=${coords.origin}&destination=${coords.destination}`;
  // extensions=all 才返回 steps[].polyline，供静态地图画真实道路折线
  return params.mode === 'transit'
    ? `${base}&city=${encodeURIComponent(params.city)}&strategy=0&nightflag=0`
    : `${base}&extensions=all`;
};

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
const buildApiError = (info: string): ToolResult => {
  // 公交路径规划是单独的权限包，免费 Key 常见 INSUFFICIENT_PRIVILEGES
  if (info.includes('INSUFFICIENT_PRIVILEGES')) {
    return { ok: false, data: '当前高德 Key 未开通该出行方式的权限（公交/地铁需要单独开通）。可改用 driving / walking / bicycling' };
  }
  return { ok: false, data: `高德路线规划失败：${info}` };
};

/**
 * 收集公交方案里的换乘线路名
 * @param {Record<string, unknown>} first - 首条公交方案
 * @returns {string[]} 线路名列表
 */
const collectTransitLines = (first: Record<string, unknown>): string[] => {
  const lines: string[] = [];
  const segments = (first.segments ?? []) as Array<Record<string, unknown>>;
  segments.forEach((seg) => {
    const bus = seg.bus as Record<string, unknown> | undefined;
    const buslines = (bus?.buslines ?? []) as Array<Record<string, unknown>>;
    buslines.forEach((line) => {
      const name = fieldText(line, 'name');
      if (name) lines.push(name);
    });
  });
  return lines;
};

/**
 * 组装公交结果摘要
 * @param {number} duration - 耗时（秒）
 * @param {number} distance - 距离（米）
 * @param {string[]} lines - 换乘线路名
 * @returns {string} 摘要文案
 */
const buildTransitSummary = (duration: number, distance: number, lines: string[]): string =>
  `公交/地铁约 ${humanDuration(duration)}，全程 ${humanDistance(distance)}`
    + (lines.length ? `，换乘线路：${lines.slice(0, 4).join(' → ')}` : '');

/**
 * 组装公交/地铁方案结果
 * @param {Record<string, unknown>} route - 高德 route 对象
 * @param {RouteCoords} coords - 起终点坐标
 * @returns {ToolResult} 工具结果
 */
const buildTransitResult = (route: Record<string, unknown>, coords: RouteCoords): ToolResult => {
  const transits = (route.transits ?? []) as Array<Record<string, unknown>>;
  if (transits.length === 0) return { ok: false, data: '未找到公交/地铁方案' };
  const first = transits[0];
  const duration = fieldNumber(first, 'duration');
  const distance = fieldNumber(first, 'distance');
  const lines = collectTransitLines(first);
  return {
    ok: true,
    data: {
      mode: 'transit',
      origin: coords.origin,
      destination: coords.destination,
      distance_m: distance,
      duration_s: duration,
      transit_lines: lines,
      walking_distance_m: fieldNumber(first, 'walking_distance'),
      cost: fieldText(first, 'cost'),
    },
    summary: buildTransitSummary(duration, distance, lines),
  };
};

/**
 * 提取前几步导航指令
 * @param {Record<string, unknown>} first - 首条路径
 * @returns {string[]} 非空指令列表
 */
const collectInstructions = (first: Record<string, unknown>): string[] => {
  const steps = (first.steps ?? []) as Array<{ instruction?: string }>;
  return steps.slice(0, 6).map((s) => s.instruction ?? '').filter(Boolean);
};

/**
 * 出行方式中文名
 * @param {string} mode - 归一化出行方式
 * @returns {string} 中文名
 */
const modeLabel = (mode: string): string =>
  mode === 'driving' ? '驾车' : mode === 'walking' ? '步行' : '骑行';

/**
 * 收集并抽样路线折线坐标
 * @param {Record<string, unknown>} first - 首条路径
 * @returns {string} "经度,纬度;经度,纬度;..."；无 polyline 返回空串
 * @description extensions=all 时 steps[].polyline 是分段坐标串；均匀抽样并限长，
 *   结果可直接交给 amap_static_map 的 path 参数画真实道路折线
 */
const collectPolyline = (first: Record<string, unknown>): string => {
  const steps = (first.steps ?? []) as Array<{ polyline?: string }>;
  const points: string[] = [];
  for (const step of steps) {
    for (const raw of String(step.polyline ?? '').split(';')) {
      const point = raw.trim();
      if (/^\d{1,3}(\.\d+)?,\d{1,3}(\.\d+)?$/.test(point)) points.push(point);
    }
  }
  const stride = Math.max(1, Math.ceil(points.length / MAX_PATH_POINTS));
  const sampled = points.filter((_, i) => i % stride === 0 || i === points.length - 1);
  let out = '';
  for (const point of sampled) {
    const next = out ? `${out};${point}` : point;
    if (next.length > MAX_PATH_CHARS) break;
    out = next;
  }
  return out;
};

/**
 * 组装驾车/步行/骑行结果摘要
 * @param {string} mode - 归一化出行方式
 * @param {number} distance - 距离（米）
 * @param {number} duration - 耗时（秒）
 * @param {string} taxiCost - 打车费
 * @param {string[]} instructions - 导航指令
 * @returns {string} 摘要文案
 */
const buildPathSummary = (
  mode: string,
  distance: number,
  duration: number,
  taxiCost: string,
  instructions: string[],
): string => `${modeLabel(mode)} ${humanDistance(distance)}，`
  + `约 ${humanDuration(duration)}`
  + (taxiCost ? `，打车约 ${taxiCost} 元` : '')
  + (instructions.length ? `；前几步：${instructions.slice(0, 3).join('；')}` : '');

/**
 * 组装驾车/步行/骑行结果
 * @param {Record<string, unknown>} route - 高德 route 对象
 * @param {RouteParams} params - 归一化参数
 * @param {RouteCoords} coords - 起终点坐标
 * @returns {ToolResult} 工具结果
 */
const buildPathResult = (
  route: Record<string, unknown>,
  params: RouteParams,
  coords: RouteCoords,
): ToolResult => {
  const paths = (route.paths ?? []) as Array<Record<string, unknown>>;
  if (paths.length === 0) return { ok: false, data: '未找到路线' };
  const first = paths[0];
  const distance = fieldNumber(first, 'distance');
  const duration = fieldNumber(first, 'duration');
  const instructions = collectInstructions(first);
  const taxiCost = params.mode === 'driving' ? fieldText(route, 'taxi_cost') : '';
  const mapPath = collectPolyline(first);
  return {
    ok: true,
    data: {
      mode: params.mode,
      origin: coords.origin,
      destination: coords.destination,
      distance_m: distance,
      duration_s: duration,
      taxi_cost: taxiCost,
      steps: instructions,
      map_path: mapPath,
    },
    summary: buildPathSummary(params.mode, distance, duration, taxiCost, instructions)
      + (mapPath ? '；可用 map_path 传给 amap_static_map 的 path 出路线图' : ''),
  };
};

/**
 * 按出行方式分派结果组装
 * @param {Record<string, unknown>} route - 高德 route 对象
 * @param {RouteParams} params - 归一化参数
 * @param {RouteCoords} coords - 起终点坐标
 * @returns {ToolResult} 工具结果
 */
const buildResult = (
  route: Record<string, unknown>,
  params: RouteParams,
  coords: RouteCoords,
): ToolResult => {
  // 公交：transits 数组；其余模式：paths 数组
  return params.mode === 'transit'
    ? buildTransitResult(route, coords)
    : buildPathResult(route, params, coords);
};

/**
 * 路线规划主流程：解析坐标 → 请求接口 → 组装结果
 * @param {string} key - 高德 Key
 * @param {RouteParams} params - 归一化参数
 * @returns {Promise<ToolResult>} 工具结果
 */
const planRoute = async (key: string, params: RouteParams): Promise<ToolResult> => {
  const origin = await toCoord(params.originRaw, params.city);
  const destination = await toCoord(params.destRaw, params.city);
  if (!origin || !destination) {
    return { ok: false, data: `地址解析失败：起点「${params.originRaw}」或终点「${params.destRaw}」没能解析出坐标，可改用"经度,纬度"或补上 city` };
  }
  const coords: RouteCoords = { origin, destination };
  const data = await getAmapJson(buildRouteUrl(key, params, coords));
  if (!data || data.status !== '1') {
    return buildApiError(readApiInfo(data));
  }
  const route = data.route as Record<string, unknown> | undefined;
  if (!route) return { ok: false, data: '高德未返回路线（起终点可能过近或不支持该方式）' };
  return buildResult(route, params, coords);
};

/**
 * amap_route 工具实现
 * @description 高德路线规划（驾车 / 公交 / 步行 / 骑行），起点终点可写中文地址或坐标。
 *              问"从 A 到 B 多久""怎么坐地铁去""开车多少公里"时用本工具，
 *              不要用模型知识估算路程与耗时。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "从公司到宝安机场开车要多久"      → { origin: '公司', destination: '深圳宝安机场', mode: 'driving' }
 *   - "怎么坐地铁去市民中心"           → { origin: '...', destination: '市民中心', mode: 'transit', city: '深圳' }
 *   - "113.9,22.5 到 114.0,22.6 骑单车" → { origin: '113.9,22.5', destination: '114.0,22.6', mode: 'bicycling' }
 */
export const amapRouteTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const key = getAmapKey();
    if (!key) {
      return { ok: false, data: NO_AMAP_KEY_MSG };
    }

    const params = parseParams(args);
    const invalid = validateParams(params);
    if (invalid) return invalid;

    return planRoute(key, params);
  },
};
