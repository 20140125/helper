import fs from 'fs';
import path from 'path';
import { TOOLS_IMAGES_DIR } from '@/types/skill-map';
import type { AmapJsConfig, AmapRecentPlace } from '@/types/skill-map';
import type { ScriptRunContext } from '@/types/trigger-run';
import { runScript } from '@/utils/script';
import { saveCardImage, parseCardImageMeta } from '@/utils/card-images';
import { readEnvFile } from '@/utils/env';
import { getPool } from '@/utils/database/connection';
import type { RowDataPacket } from 'mysql2';

/**
 * 从脚本 stdout 末行解析 PNG 绝对路径，转存数据库后返回 Web URL
 * @param stdout - runScript 返回的 stdout（已去 ANSI）
 * @returns {Promise<string>} 库内图片地址；无法定位或入库失败时返回空串
 * @description
 *   - 契约：卡片脚本成功时 stdout 末行是 PNG 绝对路径（见 .codebuddy/skills/info-cards/references/card-spec.md）
 *   - 合法目录白名单：仅 TOOLS_IMAGES_DIR（防止通过 stdout 注入任意路径泄漏文件）
 *   - 写库成功后由 saveCardImage 删除本地文件；入库失败也删除，保证图片以数据库为唯一真源
 */
const resolveCardImageUrl = async (stdout: string): Promise<string> => {
  const lines = stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return '';

  const lastLine = lines[lines.length - 1];
  if (!lastLine || !path.isAbsolute(lastLine) || !lastLine.toLowerCase().endsWith('.png')) {
    return '';
  }

  // 合法目录白名单：仅允许 TOOLS_IMAGES_DIR（防止通过 stdout 注入任意路径泄漏文件）
  const normalized = path.normalize(lastLine);
  if (!normalized.startsWith(TOOLS_IMAGES_DIR + path.sep)) {
    return '';
  }

  if (!fs.existsSync(normalized)) {
    return '';
  }

  const fileName = path.basename(normalized);
  try {
    return await saveCardImage(fileName, normalized, parseCardImageMeta(stdout));
  } catch {
    // 图片以数据库为唯一真源：入库失败也不在项目目录留文件
    await fs.promises.unlink(normalized).catch(() => undefined);
    return '';
  }
};

/**
 * 执行脚本文件并在产出 PNG 卡片时入库
 * @param relScriptPath - 相对 PROJECT_DIR 的脚本路径
 * @param args - 透传给脚本的位置参数
 * @param context - 执行记录上下文（来源 / 触发人 / 脚本标识）
 * @returns {Promise<{stdout: string; stderr: string; imageUrl: string}>} 脚本输出与库内图片地址
 * @description trigger_script 的脚本执行入口：注入 PUSH_CARD_IMAGE=1 让卡片脚本渲染 PNG，
 *              随后转存 hp_card_images 并删除本地临时文件；入库失败也不在项目目录留图。
 *              非卡片脚本没有 PNG 输出时 imageUrl 为空串，stdout / stderr 原样返回。
 */
export const runScriptWithCard = async (
  relScriptPath: string,
  args: string[] = [],
  context?: ScriptRunContext,
): Promise<{ stdout: string; stderr: string; imageUrl: string }> => {
  const result = await runScript(relScriptPath, args, { PUSH_CARD_IMAGE: '1' }, 30000, context);
  const imageUrl = await resolveCardImageUrl(result.stdout);
  const lastLine = result.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() ?? '';
  const cardFailed = !imageUrl && path.isAbsolute(lastLine) && lastLine.toLowerCase().endsWith('.png');
  return {
    stdout: result.stdout,
    stderr: cardFailed
      ? `${result.stderr}\n[卡片入库失败] 数据库不可用或图片无效，本地临时 PNG 已清理`
      : result.stderr,
    imageUrl,
  };
};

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
