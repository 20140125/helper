/**
 * 「全部能力」最近使用记录
 * @description 只保存在浏览器 localStorage，纯前端偏好，不写库、不参与权限判断；
 *   用于把用户点过的工具排到场景分组前面，避免每次都要在长清单里找。
 */

/** localStorage 键名 */
const STORAGE_KEY = 'helper_ai_chat_recent_tools';

/** 最多记住的工具数 */
const MAX_RECENT = 10;

/**
 * 读取最近使用过的工具名（最近在前）
 * @returns {string[]} 工具名列表；无记录或存储不可用时返回空数组
 */
export const readRecentTools = (): string[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string').slice(0, MAX_RECENT);
  } catch {
    return [];
  }
};

/**
 * 记一次工具使用
 * @param {string} name - 工具名
 * @returns {void}
 */
export const markToolUsed = (name: string): void => {
  if (!name) return;
  const next = [name, ...readRecentTools().filter((item) => item !== name)].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 隐私模式 / 配额不足时静默降级，不影响指定工具的主流程
  }
};
