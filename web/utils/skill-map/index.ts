import type { AmapJsConfig, AmapRecentPlace } from '@/types/skill-map';
import { readEnvFile } from '@/utils/env';
import { getPool } from '@/utils/database/connection';
import type { RowDataPacket } from 'mysql2';

/** 高德 JS 配置缓存与有效期（配置不常变，5 分钟内复用，避免频繁读 .env） */
let cachedJsConfig: { at: number; config: AmapJsConfig } | null = null;
const JS_CONFIG_TTL_MS = 5 * 60 * 1000;

/** 「常用地点」最多返回条数（避免缓存膨胀后下拉过长） */
const MAX_RECENT_PLACES = 20;

/**
 * 读取地理编码缓存作为「常用地点」候选
 * @returns {Promise<AmapRecentPlace[]>} 地点名 + 坐标列表；读失败返回空数组
 * @description 直连 hp_cache_amap_geocode 的扁平行，按更新时间取最近 20 条
 */
const listRecentPlaces = async (): Promise<AmapRecentPlace[]> => {
  try {
    const rows = (await getPool().query<RowDataPacket[]>(
      'SELECT section AS name, data AS location FROM hp_cache_amap_geocode WHERE row_key = ? ORDER BY cache_updated_at ASC, section ASC',
      [''],
    ))[0];
    return rows
      .map((row) => ({ name: String(row.name ?? ''), location: String(row.location ?? '') }))
      .filter((item) => item.name && /^\d+(\.\d+)?,\d+(\.\d+)?$/.test(item.location))
      .slice(-MAX_RECENT_PLACES);
  } catch {
    // 常用地点只是候选，读失败返回空列表（与旧版容错一致）
    return [];
  }
};

/**
 * 读取高德地图 JS API 的前端配置
 * @returns {Promise<AmapJsConfig>} JS Key / 安全密钥 / 默认城市 / 常用地点
 * @description
 *   - 进程环境变量优先，为空时回退 readEnvFile() 读 web/.env，避免刚写入配置还没重启就不可用
 *   - configured=false 时前端地图选点不可用，降级为普通文本输入
 */
export const getAmapJsConfig = async (): Promise<AmapJsConfig> => {
  const now = Date.now();
  if (cachedJsConfig && now - cachedJsConfig.at < JS_CONFIG_TTL_MS) return cachedJsConfig.config;

  const env = readEnvFile();
  const pick = (key: string): string => {
    const fromProcess = (process.env[key] ?? '').trim();
    const raw = fromProcess || (env[key] ?? '');
    return raw.trim().replace(/^["']|["']$/g, '');
  };

  const jsKey = pick('AMAP_JS_KEY');
  const config: AmapJsConfig = {
    configured: jsKey.length > 0,
    jsKey,
    securityCode: pick('AMAP_JS_SECRET'),
    city: pick('WEATHER_CITY_NAME') || '深圳',
    recentPlaces: await listRecentPlaces(),
  };
  cachedJsConfig = { at: now, config };
  return config;
};
