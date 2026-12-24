// ==============================
// 知识库写操作（新建 / 编辑 / 删除 / 导入）
// @description 库为唯一真源：写入成功后更新内存快照；数据库异常直接向上返回
// ==============================
import crypto from 'crypto';
import path from 'path';
import type { KnowledgeDoc, KnowledgeDocRecord } from '@/types/knowledge';
import { deleteKnowledgeDocRow, markKnowledgeDocEditable, saveUserKnowledgeDoc } from '@/utils/database';
import { formatTimestamp } from './time';
import { normalizeKnowledgeDocPath } from './files';
import {
  isEditableDoc,
  listKnowledgeDocs,
  removeSnapshotRow,
  setSnapshotEditable,
  setSnapshotRow,
} from './state';

/**
 * 构造可编辑文档的数据库记录
 * @param {string} docPath - 相对项目根的文档路径
 * @param {string} content - Markdown 正文
 * @returns {KnowledgeDocRecord} 待写入记录
 * @description 目录与文件名直接从 doc_path 派生，导入后的系统文档仍在原目录
 */
const buildRow = (docPath: string, content: string): KnowledgeDocRecord => {
  const now = formatTimestamp(new Date());
  return {
    doc_path: docPath,
    name: path.basename(docPath),
    source_dir: path.dirname(docPath),
    is_system: 0,
    content,
    content_hash: crypto.createHash('sha256').update(content, 'utf-8').digest('hex'),
    size_bytes: Buffer.byteLength(content, 'utf-8'),
    file_mtime: now,
    updated_at: now,
  };
};

/**
 * 写入可编辑文档（新建或覆盖）
 * @param {string} docPath - 相对项目根的文档路径
 * @param {string} content - Markdown 正文
 * @returns {Promise<void>} 无返回值
 * @description 先写库再更新内存快照，写库失败不会改动快照
 */
export const writeKnowledgeDoc = async (docPath: string, content: string): Promise<void> => {
  const row = buildRow(docPath, content);
  await saveUserKnowledgeDoc(row);
  setSnapshotRow(row);
};

/**
 * 删除可编辑文档
 * @param {string} docPath - 相对项目根的文档路径
 * @returns {Promise<boolean>} 文档存在且可编辑并已删除时返回 true
 */
export const deleteKnowledgeDoc = async (docPath: string): Promise<boolean> => {
  if (!isEditableDoc(docPath)) return false;
  await deleteKnowledgeDocRow(docPath);
  removeSnapshotRow(docPath);
  return true;
};

/**
 * 导入系统文档：原地改为可编辑状态
 * @param {string} relativePath - 系统文档的相对路径
 * @returns {Promise<KnowledgeDoc | null>} 状态变更后的文档元信息；失败时返回 null
 * @description 只把 is_system 置 0，不复制正文、不新增记录，重复导入也不会产生重复数据
 */
export const importSystemDoc = async (relativePath: string): Promise<KnowledgeDoc | null> => {
  const normalized = normalizeKnowledgeDocPath(relativePath);
  if (!normalized) return null;
  if (!(await markKnowledgeDocEditable(normalized))) return null;
  setSnapshotEditable(normalized);
  return (await listKnowledgeDocs()).find((doc) => doc.path === normalized) ?? null;
};
