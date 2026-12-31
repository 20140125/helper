/**
 * 聊天文档附件
 * @description 读取本地 md 文件正文作为本轮对话上下文；不上传服务器文件、不写知识库
 */

import type { ChatDocument } from '@/types/ai-chat';

/** 单条消息最多附带文档数（与后端 MAX_DOCUMENTS_PER_MESSAGE 一致） */
export const MAX_ATTACHED_DOCUMENTS = 2;

/** 单个文档正文最大字符数（与后端 MAX_DOCUMENT_CHARS 一致） */
export const MAX_DOCUMENT_CHARS = 60_000;

/** 允许的文件扩展名 */
const DOCUMENT_EXTENSIONS = ['.md', '.markdown'];

/**
 * 过滤出合法的 Markdown 文件
 * @param {File[]} files - 用户选择 / 拖入的文件列表
 */
export const pickDocumentFiles = (files: File[]): File[] => files.filter((file) =>
  DOCUMENT_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext)));

/**
 * 读取单个文档正文
 * @param {File} file - Markdown 文件
 * @returns {Promise<ChatDocument>} 文件名与规范化后的正文
 * @description 去 BOM、统一 CRLF、拒绝二进制内容并截断到上限，避免撑爆上下文
 */
export const readDocumentFile = async (file: File): Promise<ChatDocument> => {
  const raw = await file.text();
  if (raw.includes('\0')) throw new Error('binary');
  const content = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').slice(0, MAX_DOCUMENT_CHARS).trim();
  if (!content) throw new Error('empty');
  return { name: file.name.slice(0, 120), content };
};
