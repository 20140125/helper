// ==============================
// 知识库运行时状态（数据库快照）
// @description 启动时从 hp_knowledge_docs 全量加载内存快照；数据库异常直接向上返回
// ==============================
import {
  type KnowledgeDoc,
  type KnowledgeDocEntry,
  type KnowledgeDocRecord,
} from '@/types/knowledge';
import { listKnowledgeDocRows } from '@/utils/database';
import { normalizeKnowledgeDocPath } from './files';

/** 从数据库加载的知识文档快照 */
let snapshot: KnowledgeDocRecord[] = [];

/**
 * 把数据库记录转换为管理页展示的文档元信息
 * @param {KnowledgeDocRecord} row - 数据库记录
 * @returns {KnowledgeDoc} 文档元信息
 */
const toKnowledgeDoc = (row: KnowledgeDocRecord): KnowledgeDoc => ({
  name: row.name,
  path: row.doc_path,
  source_dir: row.source_dir,
  readonly: row.is_system === 1,
  size: row.size_bytes,
  updated_at: row.updated_at,
});

/**
 * 初始化知识库：加载数据库快照
 * @returns {Promise<number>} 载入的文档数；数据库不可用时错误直接向上抛出
 * @description 文档真源是 hp_knowledge_docs；表结构与种子由 sql/knowledge/38_knowledge_docs.sql
 *   一次性初始化，运行时只做只读加载，不再执行 DDL 自检
 */
export const initKnowledgeDocs = async (): Promise<number> => {
  snapshot = await listKnowledgeDocRows();
  return snapshot.length;
};

/**
 * 刷新知识库快照（重建索引前调用）
 * @returns {Promise<number>} 载入的文档数
 * @description 兼顾外部直接改库与数据库恢复后的快照刷新
 */
export const refreshKnowledgeDocs = async (): Promise<number> => initKnowledgeDocs();

/**
 * 获取参与 BM25 索引的文档条目
 * @returns {Promise<KnowledgeDocEntry[]>} 文档路径与全文
 * @description 数据全部来自数据库快照，库中所有文档都参与索引
 */
export const getKnowledgeDocEntries = async (): Promise<KnowledgeDocEntry[]> =>
  snapshot.map((row) => ({ path: row.doc_path, content: row.content }));

/**
 * 列出知识文档
 * @returns {Promise<KnowledgeDoc[]>} 用户文档在前、系统文档在后，各自按路径排序
 * @description 数据全部来自数据库快照，不做目录过滤
 */
export const listKnowledgeDocs = async (): Promise<KnowledgeDoc[]> =>
  snapshot
    .map(toKnowledgeDoc)
    .sort((a, b) => {
      if (a.readonly !== b.readonly) return a.readonly ? 1 : -1;
      return a.path.localeCompare(b.path);
    });

/**
 * 按相对路径读取文档正文
 * @param {string} relativePath - 相对项目根的文档路径
 * @returns {Promise<string | null>} 文档内容；路径非法或不存在时返回 null
 * @description 只查数据库快照，文件是否存在不再影响读取结果
 */
export const readDocByPath = async (relativePath: string): Promise<string | null> => {
  const normalized = normalizeKnowledgeDocPath(relativePath);
  if (!normalized) return null;
  return snapshot.find((row) => row.doc_path === normalized)?.content ?? null;
};

/**
 * 按路径读取快照中的文档记录
 * @param {string} docPath - 相对项目根的文档路径
 * @returns {KnowledgeDocRecord | null} 数据库记录；路径非法或不存在时返回 null
 * @description 可编辑与否由 is_system 决定，不再按 knowledge/ 目录前缀判断
 */
export const readDocRecord = (docPath: string): KnowledgeDocRecord | null => {
  const normalized = normalizeKnowledgeDocPath(docPath);
  if (!normalized) return null;
  return snapshot.find((row) => row.doc_path === normalized) ?? null;
};

/**
 * 判断文档是否可编辑
 * @param {string} docPath - 相对项目根的文档路径
 * @returns {boolean} 记录存在且 is_system=0 时返回 true
 */
export const isEditableDoc = (docPath: string): boolean => readDocRecord(docPath)?.is_system === 0;

/**
 * 导入成功后原地更新快照状态
 * @param {string} docPath - 相对项目根的文档路径
 * @returns {void}
 */
export const setSnapshotEditable = (docPath: string): void => {
  const row = snapshot.find((item) => item.doc_path === docPath);
  if (row) row.is_system = 0;
};

/**
 * 写操作后立即更新内存快照
 * @param {KnowledgeDocRecord} row - 已写入数据库的记录
 * @returns {void}
 */
export const setSnapshotRow = (row: KnowledgeDocRecord): void => {
  const index = snapshot.findIndex((item) => item.doc_path === row.doc_path);
  if (index >= 0) snapshot[index] = row;
  else snapshot.push(row);
};

/**
 * 删除操作后立即更新内存快照
 * @param {string} docPath - 相对项目根的文档路径
 * @returns {void}
 */
export const removeSnapshotRow = (docPath: string): void => {
  snapshot = snapshot.filter((row) => row.doc_path !== docPath);
};
