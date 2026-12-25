import type { ToolContext, ToolImplementation, ToolResult } from '@/types/ai-chat';
import { KNOWLEDGE_MAX_DOC_BYTES, KNOWLEDGE_USER_DIR } from '@/types/knowledge';
import {
  deleteKnowledgeDoc,
  importSystemDoc,
  isEditableDoc,
  normalizeDocName,
  normalizeKnowledgeDocPath,
  readDocRecord,
  writeKnowledgeDoc,
} from '@/utils/knowledge';
import { buildKnowledgeIndex, resetKnowledgeIndex } from '../knowledge';

/** 文档路径解析结果：通过携带库内 doc_path，失败携带错误工具结果 */
type PathVerdict =
  | { ok: true; path: string }
  | { ok: false; error: ToolResult };

/** 文档写操作的执行上下文（模块内部使用） */
type DocCall = {
  action: string;
  path: string;
  args: Record<string, unknown>;
};

/**
 * 读取字符串参数并去首尾空白
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串
 */
const trimmedText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 读取字符串参数（保留原文，不去空白）
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串
 */
const rawText = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * 校验 Markdown 正文大小
 * @param {string} content - 文档正文
 * @returns {string | null} 错误信息，合法时返回 null
 */
const validateContent = (content: string): string | null => {
  if (!content.trim()) return 'content 不能为空';
  const bytes = Buffer.byteLength(content, 'utf-8');
  if (bytes > KNOWLEDGE_MAX_DOC_BYTES) {
    return `content 超过单文档上限（${bytes} > ${KNOWLEDGE_MAX_DOC_BYTES} 字节）`;
  }
  return null;
};

/**
 * 写入用户文档后立即重建 RAG 索引，保证本轮回答里新内容可检索
 * @returns {Promise<number>} 重建后的片段数
 */
const refreshIndex = async (): Promise<number> => {
  resetKnowledgeIndex();
  return (await buildKnowledgeIndex()).length;
};

/**
 * 读取 action（去首尾空白）
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {string} 归一化后的 action
 */
const parseAction = (args: Record<string, unknown>): string => trimmedText(args.action);

/**
 * 校验知识库编辑权限
 * @param {ToolContext} ctx - 工具执行上下文
 * @returns {ToolResult | null} 无权时返回错误结果，有权返回 null
 */
const validatePermission = (ctx: ToolContext): ToolResult | null => {
  const canEdit = (ctx.userPermissions ?? []).includes('knowledge-base:edit');
  if (!canEdit) {
    return { ok: false, data: '当前用户没有知识库编辑权限，无法执行写操作' };
  }
  return null;
};

/**
 * 校验路径长度与 hp_knowledge_docs 列宽对齐
 * @param {string} docPath - 规范化后的相对路径
 * @returns {PathVerdict} 超长时返回错误结果，否则返回路径
 */
const checkedPath = (docPath: string): PathVerdict => {
  const name = docPath.split('/').pop() ?? '';
  const dir = docPath.slice(0, docPath.length - name.length).replace(/\/$/, '');
  if (name.length > 191 || dir.length > 64) {
    return { ok: false, error: { ok: false, data: '文档路径超长（文件名最多 191、目录最多 64 字符）' } };
  }
  return { ok: true, path: docPath };
};

/**
 * 解析并校验文档路径
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {PathVerdict} 校验结果
 * @description name 可传文档名（落到 knowledge/）或完整相对路径（导入后仍在原目录的系统文档）
 */
const resolvePath = (args: Record<string, unknown>): PathVerdict => {
  const rawName = trimmedText(args.name);
  if (rawName.includes('/') || rawName.includes('\\')) {
    const docPath = normalizeKnowledgeDocPath(rawName);
    if (!docPath) {
      return { ok: false, error: { ok: false, data: `非法文档路径：${rawName}` } };
    }
    return checkedPath(docPath);
  }
  const name = normalizeDocName(rawName);
  if (!name) {
    return { ok: false, error: { ok: false, data: `非法文档名：${rawName || '(空)'}；不能含路径分隔符、.. 或控制字符` } };
  }
  return checkedPath(`${KNOWLEDGE_USER_DIR}/${name}.md`);
};

/**
 * import：把系统文档原地改为可编辑状态并重建索引
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {Promise<ToolResult>} 工具结果
 */
const handleImport = async (args: Record<string, unknown>): Promise<ToolResult> => {
  const docPath = trimmedText(args.path);
  if (!docPath) return { ok: false, data: 'path 不能为空' };
  if (isEditableDoc(docPath)) {
    return { ok: false, data: 'import 只用于只读系统文档；该文档已是可编辑状态' };
  }
  const doc = await importSystemDoc(docPath);
  if (!doc) return { ok: false, data: `导入失败：${docPath} 不存在或已是可编辑状态` };
  const chunkCount = await refreshIndex();
  return {
    ok: true,
    data: { doc, chunkCount },
    summary: `已将系统文档 ${doc.path} 改为可编辑状态（原地改状态，未新增文档），索引已重建（${chunkCount} 个片段）`,
  };
};

/**
 * delete：删除可编辑文档并重建索引
 * @param {DocCall} call - 执行上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const handleDelete = async (call: DocCall): Promise<ToolResult> => {
  if (!isEditableDoc(call.path)) return { ok: false, data: `可编辑文档不存在：${call.path}` };
  await deleteKnowledgeDoc(call.path);
  const chunkCount = await refreshIndex();
  return {
    ok: true,
    data: { path: call.path, chunkCount },
    summary: `已删除文档 ${call.path}，索引已重建（${chunkCount} 个片段）`,
  };
};

/**
 * create / update 与文档是否已存在的交叉校验
 * @param {string} action - 归一化后的 action
 * @param {string} docPath - 文档相对路径
 * @param {boolean} exists - 文档是否已存在
 * @returns {ToolResult | null} 冲突时返回错误结果，否则返回 null
 */
const validateExistence = (action: string, docPath: string, exists: boolean): ToolResult | null => {
  if (action === 'create' && exists) {
    return { ok: false, data: `文档已存在：${docPath}；如需覆盖请改用 update` };
  }
  if (action === 'update' && !exists) {
    return { ok: false, data: `文档不存在：${docPath}；如需新建请改用 create` };
  }
  return null;
};

/**
 * 组装 create / update 的 summary
 * @param {string} action - 归一化后的 action
 * @param {string} docPath - 文档相对路径
 * @param {number} chunkCount - 重建后的片段数
 * @returns {string} summary 文案
 */
const buildWriteSummary = (action: string, docPath: string, chunkCount: number): string =>
  `${action === 'create' ? '已新建' : '已更新'}文档 ${docPath}，索引已重建（${chunkCount} 个片段）`;

/**
 * create / update：写入可编辑文档并重建索引
 * @param {DocCall} call - 执行上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const handleWrite = async (call: DocCall): Promise<ToolResult> => {
  const content = rawText(call.args.content);
  const invalid = validateContent(content);
  if (invalid) return { ok: false, data: invalid };
  const record = readDocRecord(call.path);
  if (record?.is_system === 1) {
    return { ok: false, data: `系统文档只读：${call.path}；请先 import 改为可编辑状态` };
  }
  const existenceError = validateExistence(call.action, call.path, record !== null);
  if (existenceError) return existenceError;
  await writeKnowledgeDoc(call.path, content);
  const chunkCount = await refreshIndex();
  return {
    ok: true,
    data: { path: call.path, bytes: Buffer.byteLength(content, 'utf-8'), chunkCount },
    summary: buildWriteSummary(call.action, call.path, chunkCount),
  };
};

/** action → 文档写操作处理函数映射（create / update 共用一个实现） */
const DOC_HANDLERS: Record<string, (call: DocCall) => Promise<ToolResult>> = {
  delete: handleDelete,
  create: handleWrite,
  update: handleWrite,
};

/**
 * 按 action 分发文档写操作
 * @param {DocCall} call - 执行上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const dispatchDoc = async (call: DocCall): Promise<ToolResult> => {
  const handler = DOC_HANDLERS[call.action];
  if (!handler) return { ok: false, data: `不支持的 action：${call.action}` };
  return handler(call);
};

/**
 * manage_knowledge 工具实现（RAG 知识库写入）
 * @description 只负责 create/update/delete/import 四类写操作；list/read/reindex 已拆到 query_knowledge_docs。
 *   docs/ 下的系统文档只读，import 只把 is_system 置 0 原地转为可编辑，不复制副本。
 *   本工具在 MUTATION_TOOLS 白名单里，严格模式下由 agent-loop 自动建审批单，不当场执行。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "把刚才的结论写入知识库，名字叫 Web自动主题规范" → { action: 'create', name: 'Web自动主题规范', content: '# ...' }
 *   - "把这份文档导入后编辑"                           → { action: 'import', path: 'docs/12-扩展开发.md' }
 */
export const manageKnowledgeTool: ToolImplementation = {
  invoke: async (args, ctx: ToolContext): Promise<ToolResult> => {
    const action = parseAction(args);
    const denied = validatePermission(ctx);
    if (denied) return denied;
    if (action === 'import') return handleImport(args);
    const verdict = resolvePath(args);
    if (!verdict.ok) return verdict.error;
    return dispatchDoc({ action, path: verdict.path, args });
  },
};
