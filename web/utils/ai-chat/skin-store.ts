import type { RowDataPacket } from 'mysql2';
import { getPool } from '@/utils/database/connection';
import {
  AI_CHAT_SKIN_MAX_DATA_URL_CHARS,
  DEFAULT_AI_CHAT_SKIN,
} from '@/types/ai-chat-skin';
import type { AiChatSkin, AiChatSkinBody, AiChatSkinPreset } from '@/types/ai-chat-skin';
import { listAiChatSkinPresets } from './skin-preset-store';

/**
 * 背景图短地址白名单：只允许站内 /card-images/<asset>?v=<md5>
 * @description 图片本体存 hp_card_images，配置里只留短地址；值会拼进 CSS url()，
 *              禁止外链、协议、引号与路径穿越字符
 */
const BACKGROUND_URL_PATTERN = /^\/card-images\/[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp|gif)\?v=[a-f0-9]{32}$/i;

/** 历史 data URL（旧版本把图片本体存进配置列），仅供读取兼容 */
const LEGACY_DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i;

/**
 * 校验保存皮肤配置的请求体
 * @param {AiChatSkinBody} raw - 请求体
 * @returns {Promise<string | null>} 校验错误文案；通过时返回 null
 * @description 皮肤 ID 改为查 hp_ai_chat_skin_presets 校验（支持后台新增预设），
 *   背景图只接受站内短地址或空串；不再接受 MB 级 base64 写入配置列
 */
export const validateAiChatSkinBody = async (raw: AiChatSkinBody): Promise<string | null> => {
  const presets = await listAiChatSkinPresets();
  if (typeof raw.skinId !== 'string' || !presets.some((item) => item.skinKey === raw.skinId && item.enabled)) {
    return 'skinId 不在已启用的皮肤预设中';
  }
  if (typeof raw.backgroundUrl !== 'string') {
    return 'backgroundUrl 必须是字符串';
  }
  if (raw.backgroundUrl.length > AI_CHAT_SKIN_MAX_DATA_URL_CHARS) {
    return '背景图地址超过长度限制';
  }
  if (raw.backgroundUrl && !BACKGROUND_URL_PATTERN.test(raw.backgroundUrl)) {
    return 'backgroundUrl 必须是 /card-images/... 站内短地址';
  }
  return null;
};

/**
 * 把数据库行规范化为皮肤配置
 * @param {string} skinId - 库内皮肤 ID
 * @param {string} backgroundUrl - 库内背景图地址
 * @param {AiChatSkinPreset[]} presets - 已启用的预设列表
 * @returns {AiChatSkin} 合法皮肤配置
 * @description 历史 data URL 仍放行（前端有 Blob 兼容逻辑），其余脏值按默认皮肤兜底
 */
const normalizeAiChatSkinRow = (
  skinId: string,
  backgroundUrl: string,
  presets: AiChatSkinPreset[],
): AiChatSkin => ({
  skinId: presets.some((item) => item.skinKey === skinId && item.enabled)
    ? skinId
    : DEFAULT_AI_CHAT_SKIN.skinId,
  backgroundUrl: BACKGROUND_URL_PATTERN.test(backgroundUrl) || LEGACY_DATA_URL_PATTERN.test(backgroundUrl)
    ? backgroundUrl
    : '',
});

/**
 * 读取指定用户的皮肤配置
 * @param {string} email - 用户邮箱（JWT req.userEmail）
 * @returns {Promise<AiChatSkin>} 皮肤配置；无记录或数据库不可用时返回默认皮肤
 * @description 配置列只读短地址；皮肤是非关键外观配置，异常只告警并降级
 */
export const readAiChatSkin = async (email: string): Promise<AiChatSkin> => {
  const presets = await listAiChatSkinPresets();
  try {
    const [rows] = await getPool().query<RowDataPacket[]>(
      'SELECT skin_id, background_url FROM hp_ai_chat_skins WHERE user = ? LIMIT 1',
      [email],
    );
    const row = rows[0];
    if (!row) {
      return { ...DEFAULT_AI_CHAT_SKIN };
    }
    return normalizeAiChatSkinRow(String(row.skin_id), String(row.background_url ?? ''), presets);
  } catch (err) {
    console.warn('[ai-chat-skin] 读取皮肤配置失败，回退默认皮肤：', (err as Error).message);
    return { ...DEFAULT_AI_CHAT_SKIN };
  }
};

/**
 * 保存（UPSERT）指定用户的皮肤配置
 * @param {string} email - 用户邮箱
 * @param {AiChatSkin} skin - 已校验的皮肤配置
 * @returns {Promise<void>}
 * @description 一个用户一行；图片本体在 hp_card_images，配置列只写短地址
 */
export const upsertAiChatSkin = async (email: string, skin: AiChatSkin): Promise<void> => {
  await getPool().execute(
    `INSERT INTO hp_ai_chat_skins (user, skin_id, background_url) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE skin_id = VALUES(skin_id), background_url = VALUES(background_url)`,
    [email, skin.skinId, skin.backgroundUrl],
  );
};
