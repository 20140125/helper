import type { ToolImplementation, ToolResult } from '@/types/ai-chat';
import {
  AMAP_BASE,
  NO_AMAP_KEY_MSG,
  getAmapKey,
  getAmapJson,
  isCoord,
  readGeocodeCache,
  writeGeocodeCache,
  resolvePlaceAlias,
} from './_amap-shared';

/** 归一化后的入参（模块内部使用，不对外暴露） */
type GeocodeParams = {
  address: string;
  location: string;
  city: string;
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
 * 解析入参：去空白 + 去掉坐标中的空格
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {GeocodeParams} 归一化参数
 */
const parseParams = (args: Record<string, unknown>): GeocodeParams => ({
  // 「家 / 公司」别名先解析成系统配置中的地址或坐标
  address: resolvePlaceAlias(paramText(args.address)),
  location: paramText(args.location).replace(/\s/g, ''),
  city: paramText(args.city),
});

/**
 * 校验入参
 * @param {GeocodeParams} params - 归一化参数
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateParams = (params: GeocodeParams): ToolResult | null => {
  if (!params.address && !params.location) {
    return { ok: false, data: '需要 address（地址→坐标）或 location（坐标→地址），两者都未提供' };
  }
  if (params.location && !isCoord(params.location)) {
    return { ok: false, data: `坐标格式不正确：${params.location}，应为"经度,纬度"，如 113.93,22.53` };
  }
  return null;
};

/**
 * 组装逆地理编码结果
 * @param {Record<string, unknown>} data - 高德响应
 * @param {string} location - 原始坐标
 * @returns {ToolResult} 工具结果
 */
const buildReverseResult = (data: Record<string, unknown>, location: string): ToolResult => {
  const regeo = (data.regeocode ?? {}) as Record<string, unknown>;
  const comp = (regeo.addressComponent ?? {}) as Record<string, unknown>;
  const formatted = fieldText(regeo, 'formatted_address');
  if (!formatted) return { ok: false, data: '该坐标没有解析到地址（可能在海域或境外）' };
  return {
    ok: true,
    data: {
      location,
      formatted_address: formatted,
      province: fieldText(comp, 'province'),
      city: String(comp.city ?? comp.province ?? ''),
      district: fieldText(comp, 'district'),
      adcode: fieldText(comp, 'adcode'),
    },
    summary: `${location} → ${formatted}`,
  };
};

/**
 * 逆地理编码：坐标 → 地址
 * @param {string} key - 高德 Key
 * @param {string} location - 坐标
 * @returns {Promise<ToolResult>} 工具结果
 */
const reverseGeocode = async (key: string, location: string): Promise<ToolResult> => {
  const url = `${AMAP_BASE}/geocode/regeo?key=${key}&location=${encodeURIComponent(location)}&extensions=base`;
  const data = await getAmapJson(url);
  if (!data || data.status !== '1') {
    return { ok: false, data: `逆地理编码失败：${(data?.info as string) ?? '接口无响应'}` };
  }
  return buildReverseResult(data, location);
};

/**
 * 组装正向地理编码 URL
 * @param {string} key - 高德 Key
 * @param {GeocodeParams} params - 归一化参数
 * @returns {string} 请求地址
 */
const buildGeoUrl = (key: string, params: GeocodeParams): string => {
  const base = `${AMAP_BASE}/geocode/geo?key=${key}&address=${encodeURIComponent(params.address)}`;
  return params.city ? `${base}&city=${encodeURIComponent(params.city)}` : base;
};

/**
 * 组装正向地理编码结果
 * @param {Record<string, unknown>} first - 首条解析结果
 * @param {string} address - 原始地址
 * @param {string} coord - 解析出的坐标
 * @returns {ToolResult} 工具结果
 */
const buildForwardResult = (
  first: Record<string, unknown>,
  address: string,
  coord: string,
): ToolResult => ({
  ok: true,
  data: {
    address,
    location: coord,
    level: fieldText(first, 'level'),
    formatted_address: fieldText(first, 'formatted_address'),
    province: fieldText(first, 'province'),
    city: fieldText(first, 'city'),
    district: fieldText(first, 'district'),
    adcode: fieldText(first, 'adcode'),
    from_cache: false,
  },
  summary: `${address} → ${coord}（${fieldText(first, 'formatted_address')}）`,
});

/**
 * 正向地理编码：地址 → 坐标（先查缓存）
 * @param {string} key - 高德 Key
 * @param {GeocodeParams} params - 归一化参数
 * @returns {Promise<ToolResult>} 工具结果
 */
const forwardGeocode = async (key: string, params: GeocodeParams): Promise<ToolResult> => {
  // 原实现 `city ? `${address}` : address` 与 address 等价，缓存键保持不变
  const cacheKey = params.address;
  // 别名解析后可能直接是坐标（家/公司配置为「地名|经度,纬度」），不必再打地理编码接口
  if (isCoord(cacheKey)) {
    const coord = cacheKey.replace(/\s/g, '');
    return {
      ok: true,
      data: { address: params.address, location: coord, from_cache: true },
      summary: `${params.address} → ${coord}（系统配置）`,
    };
  }
  const cached = (await readGeocodeCache())[cacheKey];
  if (cached) {
    return {
      ok: true,
      data: { address: params.address, location: cached, from_cache: true },
      summary: `${params.address} → ${cached}（本地缓存）`,
    };
  }

  const data = await getAmapJson(buildGeoUrl(key, params));
  if (!data || data.status !== '1') {
    return { ok: false, data: `地理编码失败：${(data?.info as string) ?? '接口无响应'}` };
  }
  const list = (data.geocodes ?? []) as Array<Record<string, unknown>>;
  if (list.length === 0) {
    return { ok: false, data: `没能解析出「${params.address}」的坐标，可补充 city 参数或换个更完整的地址` };
  }
  const first = list[0];
  const coord = fieldText(first, 'location');
  if (!coord) {
    return { ok: false, data: `「${params.address}」返回的结果里没有坐标` };
  }
  await writeGeocodeCache(cacheKey, coord);
  return buildForwardResult(first, params.address, coord);
};

/**
 * amap_geocode 工具实现（地址 ↔ 坐标）
 * @description 正向（地址→坐标）与逆地理（坐标→地址）二合一：
 *   - "XX 的经纬度是多少""把这个地址转成坐标" → address
 *   - "113.93,22.53 是哪儿""这个坐标对应什么地址" → location
 *   正向结果写入 hp_cache_amap_geocode（单条 UPSERT，与通勤脚本、独立管理页共用，命中缓存不再打接口，省额度）。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "深圳北站的坐标"              → { address: '深圳北站' }
 *   - "113.93,22.53 是什么地方"     → { location: '113.93,22.53' }
 *   - "深圳市民中心在哪（要坐标）"   → { address: '深圳市民中心', city: '深圳' }
 */
export const amapGeocodeTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const key = getAmapKey();
    if (!key) {
      return { ok: false, data: NO_AMAP_KEY_MSG };
    }

    const params = parseParams(args);
    const invalid = validateParams(params);
    if (invalid) return invalid;

    return params.location
      ? reverseGeocode(key, params.location)
      : forwardGeocode(key, params);
  },
};
