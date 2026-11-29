import path from 'path';
import { KNOWLEDGE_USER_DIR } from '@/types/knowledge';

/** 文档名合法格式：中文、字母、数字、下划线、横线，可带 .md 后缀 */
const DOC_NAME_PATTERN = /^[\w\u4e00-\u9fa5-]+(\.md)?$/i;

/** 文档名最大长度 */
const MAX_DOC_NAME_LENGTH = 80;

/**
 * 校验并规范化文档名
 * @param {string} raw - 原始文档名
 * @returns {string | null} 不含 .md 后缀的安全文件名；非法时返回 null
 * @description 拒绝路径分隔符、上级目录引用与控制字符
 */
export const normalizeDocName = (raw: string): string | null => {
  const name = (raw ?? '').trim();
  if (!name || name.length > MAX_DOC_NAME_LENGTH) return null;
  if (name.includes('/') || name.includes('\\') || name.includes('..') || name.includes('\0')) return null;
  if (!DOC_NAME_PATTERN.test(name)) return null;
  return name.toLowerCase().endsWith('.md') ? name.slice(0, -3) : name;
};

/**
 * 判断文档相对路径是否属于用户维护目录
 * @param {string} relativePath - 相对项目根的文档路径
 * @returns {boolean} 位于 knowledge/ 目录时返回 true
 */
export const isUserDocPath = (relativePath: string): boolean =>
  relativePath.replace(/\\/g, '/').startsWith(`${KNOWLEDGE_USER_DIR}/`);

/**
 * 校验并规范化知识文档相对路径
 * @param {string} relativePath - 相对项目根的文档路径
 * @returns {string | null} 规范化后的相对路径；越界或非 Markdown 路径返回 null
 * @description 只做路径安全校验，正文由数据库快照按路径精确匹配，不访问文件系统
 */
export const normalizeKnowledgeDocPath = (relativePath: string): string | null => {
  const normalized = (relativePath ?? '').replace(/\\/g, '/').replace(/^\.\//, '').trim();
  if (!normalized || path.isAbsolute(normalized) || normalized.includes('..') || normalized.includes('\0')) return null;
  if (!normalized.toLowerCase().endsWith('.md')) return null;
  return normalized;
};

/**
 * 获取文档内容字节数
 * @param {string} content - 文档正文
 * @returns {number} UTF-8 字节数
 */
export const getDocContentBytes = (content: string): number => Buffer.byteLength(content, 'utf-8');
