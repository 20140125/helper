import type { ToolContext, ToolImplementation, ToolResult } from '@/types/ai-chat';
import { KNOWLEDGE_MAX_DOC_BYTES } from '@/types/knowledge';
import {
  deleteKnowledgeDoc,
  importSystemDoc,
  isUserDocPath,
  normalizeDocName,
  readKnowledgeDoc,
  writeKnowledgeDoc,
} from '@/utils/knowledge';
import { buildKnowledgeIndex, resetKnowledgeIndex } from '../knowledge';

/** 文档名解析结果：通过携带归一化文档名，失败携带错误工具结果 */
type NameVerdict =
  | { ok: true; name: string }
  | { ok: false; error: ToolResult };

/** 文档写操作的执行上下文（模块内部使用） */
type DocCall = {
  action: string;
  name: string;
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
 * 解析 action（去首尾空白）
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
 * 解析并校验文档名
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {NameVerdict} 校验结果
 */
const resolveName = (args: Record<string, unknown>): NameVerdict => {
  const rawName = trimmedText(args.name);
  const name = normalizeDocName(rawName);
  if (!name) {
    return { ok: false, error: { ok: false, data: `非法文档名：${rawName || '(空)'}；不能含路径分隔符、.. 或控制字符` } };
  }
  return { ok: true, name };
};

/**
 * import：导入系统文档副本并重建索引
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {Promise<ToolResult>} 工具结果
 */
const handleImport = async (args: Record<string, unknown>): Promise<ToolResult> => {
  const docPath = trimmedText(args.path);
  if (!docPath) return { ok: false, data: 'path 不能为空' };
  if (isUserDocPath(docPath)) {
    return { ok: false, data: 'import 只能导入系统文档；用户文档无需导入' };
  }
  const doc = await importSystemDoc(docPath);
  if (!doc) return { ok: false, data: `导入失败：${docPath} 不存在、不可访问或 knowledge/ 下已有同名文档` };
  const chunkCount = await refreshIndex();
  return {
    ok: true,
    data: { doc, chunkCount },
    summary: `已导入系统文档副本 ${doc.path}，索引已重建（${chunkCount} 个片段）`,
  };
};

/**
 * delete：删除用户文档并重建索引
 * @param {DocCall} call - 执行上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const handleDelete = async (call: DocCall): Promise<ToolResult> => {
  const existed = readKnowledgeDoc(call.name) !== null;
  if (!existed) return { ok: false, data: `用户文档不存在：${call.name}.md` };
  await deleteKnowledgeDoc(call.name);
  const chunkCount = await refreshIndex();
  return {
    ok: true,
    data: { name: call.name, chunkCount },
    summary: `已删除用户文档 ${call.name}.md，索引已重建（${chunkCount} 个片段）`,
  };
};

/**
 * create / update 与文档是否已存在的交叉校验
 * @param {string} action - 归一化后的 action
 * @param {string} name - 归一化后的文档名
 * @param {boolean} exists - 文档是否已存在
 * @returns {ToolResult | null} 冲突时返回错误结果，否则返回 null
 */
const validateExistence = (action: string, name: string, exists: boolean): ToolResult | null => {
  if (action === 'create' && exists) {
    return { ok: false, data: `用户文档已存在：${name}.md；如需覆盖请改用 update` };
  }
  if (action === 'update' && !exists) {
    return { ok: false, data: `用户文档不存在：${name}.md；如需新建请改用 create` };
  }
  return null;
};

/**
 * 组装 create / update 的 summary
 * @param {string} action - 归一化后的 action
 * @param {string} name - 归一化后的文档名
 * @param {number} chunkCount - 重建后的片段数
 * @returns {string} summary 文案
 */
const buildWriteSummary = (action: string, name: string, chunkCount: number): string =>
  `${action === 'create' ? '已新建' : '已更新'}用户文档 knowledge/${name}.md，索引已重建（${chunkCount} 个片段）`;

/**
 * create / update：写入用户文档并重建索引
 * @param {DocCall} call - 执行上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const handleWrite = async (call: DocCall): Promise<ToolResult> => {
  const content = rawText(call.args.content);
  const invalid = validateContent(content);
  if (invalid) return { ok: false, data: invalid };
  const exists = readKnowledgeDoc(call.name) !== null;
  const existenceError = validateExistence(call.action, call.name, exists);
  if (existenceError) return existenceError;
  await writeKnowledgeDoc(call.name, content);
  const chunkCount = await refreshIndex();
  return {
    ok: true,
    data: { name: call.name, path: `knowledge/${call.name}.md`, bytes: Buffer.byteLength(content, 'utf-8'), chunkCount },
    summary: buildWriteSummary(call.action, call.name, chunkCount),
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
 *   docs/ 下的系统文档只读，只能通过 import 复制成 knowledge/ 用户文档后修改。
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
    const verdict = resolveName(args);
    if (!verdict.ok) return verdict.error;
    return dispatchDoc({ action, name: verdict.name, args });
  },
};
