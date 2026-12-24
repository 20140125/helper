import { AI_CHAT_DRAFT_KEY_PREFIX } from '@/constants/ai-chat';

/**
 * 按用户隔离的草稿 key
 * @param {string} email - 当前登录邮箱
 * @returns {string} localStorage key
 */
const draftKey = (email: string): string => `${AI_CHAT_DRAFT_KEY_PREFIX}${email || 'guest'}`;

/**
 * 读取上次未发送的输入草稿
 * @param {string} email - 当前登录邮箱
 * @returns {string} 草稿内容，无草稿或存储不可用时返回空串
 * @description 只在客户端调用；localStorage 被禁用时静默降级，不影响聊天初始化
 */
export const readAiChatDraft = (email: string): string => {
  try {
    return localStorage.getItem(draftKey(email)) ?? '';
  } catch {
    return '';
  }
};

/**
 * 写入 / 清除输入草稿
 * @param {string} email - 当前登录邮箱
 * @param {string} text - 当前输入内容；空串表示清除
 * @returns {void}
 */
export const writeAiChatDraft = (email: string, text: string): void => {
  try {
    if (text) localStorage.setItem(draftKey(email), text);
    else localStorage.removeItem(draftKey(email));
  } catch {
    // localStorage 不可用时不影响发送流程
  }
};
