import { marked } from 'marked';
import { escapeHtmlText, sanitizeHtml } from '@/utils/sanitize-html';

/**
 * 将完整 Markdown 渲染为净化后的 HTML
 * @param {string} content - 原始 Markdown 内容
 * @returns {string} 净化后的 HTML（开启 breaks，单个换行渲染为 <br>）
 * @description 全站 Markdown 渲染的唯一出口：marked 解析 + sanitizeHtml 净化
 */
export const renderMarkdownHtml = (content: string): string =>
  sanitizeHtml(marked.parse(content, { breaks: true }) as string);

/**
 * 将 Markdown 正文渲染为已净化的 HTML（空内容或解析异常返回空串）
 * @param {string} content - Markdown 源码
 * @returns {string} 可安全用于 v-html 的 HTML
 */
export const renderMarkdownSafe = (content: string): string => {
  if (!content.trim()) return '';
  try {
    return renderMarkdownHtml(content);
  } catch {
    return '';
  }
};

/**
 * 聊天正文：转义 → Markdown → 净化，异常时退化为换行转 <br>
 * @param {string} content - 消息正文
 * @returns {string} 可安全用于 v-html 的 HTML
 */
export const renderChatContentHtml = (content: string): string => {
  if (!content.trim()) return '';
  const safe = escapeHtmlText(content);
  try {
    return renderMarkdownHtml(safe);
  } catch {
    return sanitizeHtml(safe.replace(/\n/g, '<br>'));
  }
};
