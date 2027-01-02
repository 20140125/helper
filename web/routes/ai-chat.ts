import { Router } from 'express';
import { getToolRecord, listToolRecords } from './utils';
import { BASE_TOOL_NAMES, type ToolScopeResult, type ToolTriggerDoc } from './utils';
import type { Request, Response } from 'express';
import {
  returnResponse,
  ErrorCode,
  listConversations,
  readConversation,
  readConversationPage,
  createConversation,
  deleteConversation,
  writeConversation,
  replaceMessages,
  validateLlmConfig,
  getAvailableModels,
  isVisionModel,
  sanitizeImageDataUrls,
  sanitizeChatDocuments,
  buildUserContent,
  getAvailableTools,
  ALL_TOOLS,
  buildSystemPrompt,
  rankToolMatches,
  rerankTools,
  selectToolsByScenario,
  runAgentLoop,
  handleGenerativeModel,
  isGenerativeModel,
  appendRunTrace,
  listRunTraces,
  summarizeTraces,
  startInspectionNow,
  getInspectorStatus,
  handleIncomingMessage,
  verifyWebhookToken,
  readMemory,
  clearMemory,
  pickMemoryForPrompt,
  rememberFromTurn,
  isMemoryEnabled,
  extractMessageText,
  listApprovals,
  updateApproval,
  executeApproval,
  deleteFailedApproval,
  notifyApprovalResult,
  isAdminEmail,
  listSkillMetas,
  findSkillDocByTool,
  validateAiChatSkinBody,
  readAiChatSkin,
  upsertAiChatSkin,
  handleSkinBackgroundUpload,
  isValidAiChatSkinKey,
  AI_CHAT_SHARE_MAX_CONTENT_CHARS,
  AI_CHAT_SHARE_MAX_TITLE_CHARS,
  isSafeAiChatShareToken,
  createAiChatShare,
  readAiChatShare,
  validateAiChatSkinPresetBody,
  normalizeAiChatSkinPresetVars,
  listAiChatSkinPresets,
  upsertAiChatSkinPreset,
  parseModelKey,
} from './utils';
import {
  DEFAULT_IMAGE_QUESTION,
  DEFAULT_DOCUMENT_QUESTION,
  MAX_IMAGE_DATA_URL_CHARS,
  MAX_IMAGES_PER_MESSAGE,
  LLM_CONTEXT_MESSAGE_LIMIT,
  CHAT_HISTORY_PAGE_SIZE,
  AI_CHAT_ENTRY_SOURCES,
} from '@/types/ai-chat';
import type {
  AgentRunTrace,
  ChatMessage,
  ChatConversation,
  ChatDocument,
  CreateConversationBody,
  SendMessageBody,
  ToolImpl,
} from '@/types/ai-chat';
import type {
  AiChatSkinBody,
  AiChatSkinPreset,
  AiChatSkinPresetBody,
} from '@/types/ai-chat-skin';

const router = Router();

/**
 * 外部渠道消息入口路由器
 * @description 单独一个 Router：它不能被 withPermission 包裹（外部渠道没有登录态与权限），
 *   安全性由 AI_CHAT_WEBHOOK_TOKEN 令牌校验保证，且在 server.ts 中于鉴权中间件白名单放行。
 */
export const aiWebhookRouter = Router();

/**
 * 外部渠道消息入口（群内 @机器人 → 跑 Agent → 推回群）
 * @route POST /api/ai-chat/webhook
 * @header X-AI-Webhook-Token - 与环境变量 AI_CHAT_WEBHOOK_TOKEN 比对
 * @body {{ text: string; sender?: string; reply?: boolean; model?: string }}
 */
aiWebhookRouter.post('/webhook', async (req: Request, res: Response) => {
  const token = req.headers['x-ai-webhook-token'] as string | undefined;
  if (!verifyWebhookToken(token)) {
    return returnResponse(
      res,
      ErrorCode.FORBIDDEN,
      {} as Record<string, unknown>,
      '令牌校验失败：请配置 AI_CHAT_WEBHOOK_TOKEN 并在请求头携带 X-AI-Webhook-Token',
    );
  }
  const { text, sender, reply, model } = (req.body ?? {}) as {
    text?: string;
    sender?: string;
    reply?: boolean;
    model?: string;
  };
  if (!text?.trim()) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {} as Record<string, unknown>, 'text 不能为空');
  }
  console.log(`[ai-webhook] 收到外部消息（sender=${sender ?? 'unknown'}）`);
  const result = await handleIncomingMessage({ text, sender, reply, model });
  return returnResponse(
    res,
    ErrorCode.SUCCESS,
    { result } as Record<string, unknown>,
    result.ok ? '处理完成' : result.error || '未产出回答',
  );
});

// ──────────────────────────
// 工具：从 req 中取出当前用户上下文
// ──────────────────────────

/**
 * 从 req 中读取当前用户邮箱与权限列表
 * @param {Request} req - Express 请求对象
 * @returns {{ email: string; permissions: string[] }} 用户上下文
 * @description 全局 JWT 中间件已通过 attachUserInfo 把 userEmail / userPermissions 挂到 req 上
 */
const getUser = (req: Request): { email: string; permissions: string[] } => {
  return {
    email: req.userEmail ?? '',
    permissions: (req.userPermissions ?? []) as string[],
  };
};

// ──────────────────────────
// 1. 列出会话
// ──────────────────────────

/**
 * 获取当前用户的会话列表
 * @route GET /conversations
 */
router.get('/conversations', async (req: Request, res: Response) => {
  const { email } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  const summaries = await listConversations(email);
  return returnResponse(
    res,
    ErrorCode.SUCCESS,
    { conversations: summaries } as Record<string, unknown>,
    '',
  );
});

// ──────────────────────────
// 2. 读取单个会话详情
// ──────────────────────────

/**
 * 分页获取会话消息（聊天抽屉向上翻历史）
 * @route GET /conversations/:id?before=<seq>&limit=30
 * @description 不传 before 返回最近一页；has_more / next_before 供前端继续向上加载。
 *   页边界会对齐到 user 消息，避免拆散同一轮的 assistant + tool 结果。
 */
router.get('/conversations/:id', async (req: Request, res: Response) => {
  const { email } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  const rawBefore = Number(req.query.before);
  const before = Number.isFinite(rawBefore) && rawBefore >= 0 ? Math.floor(rawBefore) : null;
  const rawLimit = Number(req.query.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(100, Math.max(1, Math.floor(rawLimit)))
    : CHAT_HISTORY_PAGE_SIZE;
  const page = await readConversationPage(email, req.params.id, before, limit);
  if (!page) {
    return returnResponse(res, ErrorCode.NOT_FOUND, {}, '会话不存在');
  }
  return returnResponse(res, ErrorCode.SUCCESS, {
    conversation: page.conversation,
    has_more: page.has_more,
    next_before: page.next_before,
  }, '');
});

// ──────────────────────────
// 3. 创建会话
// ──────────────────────────

/**
 * 创建新会话
 * @route POST /conversations
 * @body {CreateConversationBody}
 */
router.post('/conversations', async (req: Request, res: Response) => {
  const { email } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  const { title } = (req.body ?? {}) as CreateConversationBody;
  // 已有空白对话时直接复用，避免反复点「新建」堆积 0 条消息的空会话；
  // 从会话存储读回完整对象，保证响应形状与新建一致（并发删除时回退新建）
  const empty = (await listConversations(email)).find((item) => item.message_count === 0);
  const reused = empty ? await readConversation(email, empty.id) : null;
  const conv = reused ?? await createConversation(email, title);
  return returnResponse(
    res, ErrorCode.SUCCESS, { conversation: conv } as Record<string, unknown>,
    reused ? '已切换到空白对话' : '创建成功',
  );
});

// ──────────────────────────
// 4. 删除会话
// ──────────────────────────

/**
 * 删除指定会话
 * @route DELETE /conversations/:id
 */
router.delete('/conversations/:id', async (req: Request, res: Response) => {
  const { email } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  const ok = await deleteConversation(email, req.params.id);
  if (!ok) {
    return returnResponse(res, ErrorCode.NOT_FOUND, {}, '会话不存在');
  }
  return returnResponse(res, ErrorCode.SUCCESS, {} as Record<string, unknown>, '删除成功');
});

// ──────────────────────────
// 4.1 分支会话（从某条消息处 fork 出新会话）
// ──────────────────────────

/**
 * 从指定消息位置分支出新会话
 * @route POST /conversations/:id/fork
 * @body {{ at?: number }}
 * @description 复制原会话前 at 条消息到新会话（默认全部），用于「从这里换个问法试试」：
 *   保留上文、丢弃后续走向，避免为了试另一种思路而重开一轮把上下文全丢了。
 */
router.post('/conversations/:id/fork', async (req: Request, res: Response) => {
  const { email } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  const source = await readConversation(email, req.params.id);
  if (!source) {
    return returnResponse(res, ErrorCode.NOT_FOUND, {}, '会话不存在');
  }
  // at 的口径是「第几条可见消息」（与前端 UI 消息一一对应：排除 system 与 tool），
  // 因为前端拿不到被过滤掉的 tool 消息数量，按下标直接切会错位。
  const visible = source.messages.filter((m) => m.role !== 'system' && m.role !== 'tool');
  const rawAt = Number((req.body as { at?: number } | undefined)?.at);
  const at = Number.isFinite(rawAt)
    ? Math.max(0, Math.min(Math.floor(rawAt), visible.length))
    : visible.length;

  // 切点取第 at 条可见消息在原始数组中的位置：它之前的 tool 消息都归属更早的 assistant，配对不会被切断
  const cutIndex = at >= visible.length
    ? source.messages.length
    : source.messages.indexOf(visible[at]);

  const forked = await createConversation(email, `${source.title}（分支）`);
  forked.messages = source.messages.slice(0, cutIndex);
  await writeConversation(forked);

  return returnResponse(
    res,
    ErrorCode.SUCCESS,
    { conversation: forked } as Record<string, unknown>,
    `已分支前 ${at} 条消息`,
  );
});

// ──────────────────────────
// 5. 健康检查（前端用于判断 LLM 是否已配置）
// ──────────────────────────

/**
 * AI Chat 配置健康检查
 * @route GET /health
 * @description 前端每次打开贾维斯抽屉会额外带 ?impression=1 调一次本接口作为曝光标记，
 *   由全局 accessLogMiddleware 把含 query 的 url 写入 hp_run_logs.context；
 *   响应与健康判定完全不感知该参数，不新增接口与表
 */
router.get('/health', async (_req: Request, res: Response) => {
  const err = await validateLlmConfig();
  return returnResponse(
    res,
    ErrorCode.SUCCESS,
    { healthy: !err, message: err ?? 'LLM 配置正常' } as Record<string, unknown>,
    '',
  );
});

// ────────────────────────
// 5.1 可用模型列表（前端输入框模型选择器使用）
// ────────────────────────

/**
 * 获取可选模型列表
 * @route GET /models
 */
router.get('/models', async (_req: Request, res: Response) => {
  const { models, default: defaultModel } = await getAvailableModels();
  return returnResponse(
    res,
    ErrorCode.SUCCESS,
    { models, default: defaultModel } as Record<string, unknown>,
    '',
  );
});

/**
 * 列出当前用户可用的 AI 工具（供输入框「指定工具」下拉使用）
 * @route GET /tools
 * @description 与 /send 用同一套权限过滤（getAvailableTools + 用户权限码），
 *   保证「下拉里看得见的」就是「这一轮真能用的」；web_search 默认不收进下拉，
 *   它由输入框的联网搜索开关控制。连工具说明与参数定义一起返回，
 *   供「指定工具」下拉、工具调用卡片与 AI 回话分析的工具汇总展示。
 *   额外返回不受权限过滤的全量注册工具名，供回话分析区分「已下线的历史工具」
 *   与「当前账号无权使用的工具」，避免把两者都显示成「暂无描述」。
 */
router.get('/tools', (req: Request, res: Response) => {
  const { permissions } = getUser(req);
  const tools = getAvailableTools(permissions)
    .filter((t: { name: string }) => t.name !== 'web_search')
    .map((t) => ({
      name: t.name,
      description: getToolRecord(t.name)?.description ?? '',
      parameters: getToolRecord(t.name)?.parameters ?? null,
    }));
  const registeredToolNames = ALL_TOOLS.map((t) => t.name);
  return returnResponse(res, ErrorCode.SUCCESS, { tools, registeredToolNames } as Record<string, unknown>, '');
});

// ──────────────────────────
// 5.2 运行统计（成本 / 延迟 / 工具失败率）
// ──────────────────────────

/**
 * 获取 AI 运行统计
 * @route GET /stats?days=7&scope=me|all
 * @description 数据源为 hp_ai_run_traces（每次 /send 落一条记录）；
 *   scope=all 仅超管生效，其余身份静默降级为 me，不让普通用户探测他人用量。
 */
router.get('/stats', async (req: Request, res: Response) => {
  const { email } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  const rawDays = Number(req.query.days);
  const days = Number.isFinite(rawDays) && rawDays > 0 ? Math.min(Math.floor(rawDays), 90) : 7;
  const scope = req.query.scope === 'all' && req.userIsAdmin === true ? 'all' : 'me';

  const to = Date.now();
  const from = to - days * 24 * 60 * 60 * 1000;
  const traces = await listRunTraces({
    user: scope === 'all' ? undefined : email,
    from,
    to,
    limit: 5000,
  });
  return returnResponse(
    res,
    ErrorCode.SUCCESS,
    { scope, days, summary: summarizeTraces(traces) } as Record<string, unknown>,
    '',
  );
});

// ──────────────────────────
// 5.3 主动巡检（手动触发一次系统健康巡检）
// ──────────────────────────

/**
 * 手动触发一次系统健康巡检（后台执行，立即返回）
 * @route POST /inspect
 * @body {{ push?: boolean; focus?: string; model?: string }}
 * @description 一轮巡检要跑完整 Agent（多轮 LLM + 工具调用），耗时几十秒到几分钟，
 *   同步等待必然撞上网关/浏览器超时——因此本接口只「点火」后立即返回，
 *   调用方轮询 `GET /inspect/status`（running=false 时取 lastResult 即为本次简报）。
 *   与定时任务共用一把锁，避免手动与定时同时跑导致重复推送。推送简报需 webhook:edit 权限。
 */
router.post('/inspect', (req: Request, res: Response) => {
  const { email, permissions } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  const { push = false, focus = '', model } = (req.body ?? {}) as {
    push?: boolean;
    focus?: string;
    model?: string;
  };
  if (push && !permissions.includes('webhook:edit')) {
    return returnResponse(res, ErrorCode.FORBIDDEN, {}, '权限不足：推送到企微群需要 webhook:edit 权限');
  }

  const { started, error } = startInspectionNow({
    userEmail: email,
    push: Boolean(push),
    focus,
    model,
  });
  if (!started) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, error || '巡检未能发起');
  }
  return returnResponse(res, ErrorCode.SUCCESS, { started } as Record<string, unknown>, '巡检已在后台启动');
});

/**
 * 查询定时巡检的调度状态
 * @route GET /inspect/status
 * @description 回答三个高频疑问：到底开没开、上次什么时候跑的、下一次什么时候跑。
 *   只读接口，任何登录用户都能看，便于排查「配了却没跑」这类问题。
 */
router.get('/inspect/status', (req: Request, res: Response) => {
  const { email } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  return returnResponse(
    res,
    ErrorCode.SUCCESS,
    { status: getInspectorStatus() } as Record<string, unknown>,
    'ok',
  );
});

// ──────────────────────────
// 5.4 长期记忆（查看 / 清空）
// ──────────────────────────

/**
 * 查看当前用户的长期记忆
 * @route GET /memory
 * @description 记忆由每轮对话结束后自动沉淀；这里暴露出来是为了可审计——
 *   用户有权知道模型记住了自己什么，也有权一键清空。
 */
router.get('/memory', async (req: Request, res: Response) => {
  const { email } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  return returnResponse(
    res,
    ErrorCode.SUCCESS,
    { memory: await readMemory(email) } as Record<string, unknown>,
    '',
  );
});

// ──────────────────────────
// 5.5 副作用操作审批（Human-in-the-loop）
// ──────────────────────────

/**
 * 查看审批单列表
 * @route GET /approvals?status=pending
 */
router.get('/approvals', async (req: Request, res: Response) => {
  const { email, permissions } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  if (!permissions.includes('ai-approvals:view')) {
    return returnResponse(res, ErrorCode.FORBIDDEN, {}, '权限不足：查看审批单需要 ai-approvals:view 权限');
  }
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const approvals = (await listApprovals()).filter((a) => (status ? a.status === status : true));
  return returnResponse(
    res,
    ErrorCode.SUCCESS,
    { approvals } as Record<string, unknown>,
    '',
  );
});

/**
 * 通过并执行一张审批单
 * @route POST /approvals/:id/approve
 * @description 执行身份取审批人（谁批准谁负责），权限也按审批人的算；
 *   权限不足会把单子置为 failed 并写清原因，而不是静默失败。
 */
router.post('/approvals/:id/approve', async (req: Request, res: Response) => {
  const { email, permissions } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  if (!permissions.includes('ai-approvals:edit')) {
    return returnResponse(res, ErrorCode.FORBIDDEN, {}, '权限不足：审批操作需要 ai-approvals:edit 权限');
  }
  // 审批权只给超级管理员：普通管理员可以建单，但拍板必须由超级管理员完成
  if (!isAdminEmail(email)) {
    return returnResponse(res, ErrorCode.FORBIDDEN, {}, '仅超级管理员可审批');
  }
  const updated = await executeApproval(req.params.id, email);
  if (!updated) {
    return returnResponse(res, ErrorCode.NOT_FOUND, {}, '审批单不存在');
  }
  return returnResponse(
    res,
    ErrorCode.SUCCESS,
    { approval: updated } as Record<string, unknown>,
    updated.status === 'executed' ? '已执行' : updated.result || '执行失败',
  );
});

/**
 * 驳回一张审批单
 * @route POST /approvals/:id/reject
 */
router.post('/approvals/:id/reject', async (req: Request, res: Response) => {
  const { email, permissions } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  if (!permissions.includes('ai-approvals:edit')) {
    return returnResponse(res, ErrorCode.FORBIDDEN, {}, '权限不足：审批操作需要 ai-approvals:edit 权限');
  }
  // 驳回同样属于审批决策，权限口径与通过保持一致
  if (!isAdminEmail(email)) {
    return returnResponse(res, ErrorCode.FORBIDDEN, {}, '仅超级管理员可审批');
  }
  const updated = await updateApproval(req.params.id, {
    status: 'rejected',
    decided_by: email,
    decided_at: Date.now(),
  });
  if (!updated) {
    return returnResponse(res, ErrorCode.NOT_FOUND, {}, '审批单不存在');
  }
  // 回写到发起人的会话：驳回也是结论，不告诉发起人他同样会一直重试
  await notifyApprovalResult(updated, 'rejected', email, '审批未通过');
  return returnResponse(res, ErrorCode.SUCCESS, { approval: updated } as Record<string, unknown>, '已驳回');
});

/**
 * 删除执行失败的审批单
 * @route DELETE /approvals/:id
 * @description 只允许删除 failed 终态单；权限口径与通过 / 驳回一致（ai-approvals:edit + 超管）
 */
router.delete('/approvals/:id', async (req: Request, res: Response) => {
  const { email, permissions } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  if (!permissions.includes('ai-approvals:edit')) {
    return returnResponse(res, ErrorCode.FORBIDDEN, {}, '权限不足：删除审批单需要 ai-approvals:edit 权限');
  }
  if (!isAdminEmail(email)) {
    return returnResponse(res, ErrorCode.FORBIDDEN, {}, '仅超级管理员可删除审批单');
  }
  const result = await deleteFailedApproval(req.params.id);
  if (result === 'not_found') {
    return returnResponse(res, ErrorCode.NOT_FOUND, {}, '审批单不存在');
  }
  if (result === 'not_failed') {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '仅执行失败的审批单可删除');
  }
  return returnResponse(res, ErrorCode.SUCCESS, {} as Record<string, unknown>, '已删除');
});

/**
 * 清空当前用户的长期记忆
 * @route DELETE /memory
 */
router.delete('/memory', async (req: Request, res: Response) => {
  const { email } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  await clearMemory(email);
  return returnResponse(res, ErrorCode.SUCCESS, {} as Record<string, unknown>, '已清空');
});

// ──────────────────────────
// 6. 流式发送消息（SSE）
// ──────────────────────────

/**
 * 写入一条 SSE 事件
 * @param {Response} res - Express Response 对象
 * @param {string} event - 事件名
 * @param {unknown} data - 数据负载（会被 JSON 序列化）
 * @returns {void}
 */
const writeSse = (res: Response, event: string, data: unknown): void => {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
};

/**
 * 配置 SSE 响应头并附加客户端断开监听
 * @param {Response} res - Express Response 对象
 * @returns {AbortController} 监听 res.close 的终止控制器
 * @description 仅在客户端真正断开（响应未完成而 socket 关闭）时才 abort：
 *   使用 res.on('close') + res.writableEnded 判定，而非 req.on('close')：
 *   Express 4 / Node 20 下 req 的 'close' 事件在 POST 请求 body 读完后会立即触发，
 *   此时 socket 实际仍存活，但若用 req.on('close') 监听就会误判为客户端断开，
 *   导致 abortController 提前 abort，LLM fetch 抛 AbortError 被 agent-loop
 *   静默 return（catch 内 signal.aborted 命中），最终前端只收到 meta+done，
 *   一个 delta 都没有。
 */
const setupSseResponse = (res: Response): AbortController => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });
  return abortController;
};

/** AgentEvent → SSE event 名 + 字段映射的简单查表 */
const AGENT_EVENT_TO_SSE: Record<string, { event: string; pick: (ev: Record<string, unknown>) => Record<string, unknown> }> = {
  content_delta: { event: 'delta', pick: (ev) => ({ delta: ev.delta }) },
  reasoning_delta: { event: 'reasoning', pick: (ev) => ({ delta: ev.delta }) },
  tool_call_start: { event: 'tool_start', pick: (ev) => ({ id: ev.tool_call_id, name: ev.name }) },
  tool_call_args_delta: { event: 'tool_args', pick: (ev) => ({ id: ev.tool_call_id, delta: ev.delta }) },
  tool_call_executing: {
    event: 'tool_executing',
    pick: (ev) => ({ id: ev.tool_call_id, name: ev.name, arguments: ev.arguments }),
  },
  tool_call_result: {
    event: 'tool_result',
    pick: (ev) => ({ id: ev.tool_call_id, name: ev.name, ok: ev.ok, data: ev.data, summary: ev.summary }),
  },
  iteration_end: {
    event: 'iteration_end',
    pick: (ev) => ({ iteration: ev.iteration, finish_reason: ev.finish_reason }),
  },
  iteration_usage: {
    event: 'iteration_usage',
    pick: (ev) => ({ iteration: ev.iteration, usage: ev.usage }),
  },
  plan_start: {
    event: 'plan_start',
    pick: (ev) => ({ goal: ev.goal, steps: ev.steps }),
  },
  plan_step: {
    event: 'plan_step',
    pick: (ev) => ({ step_id: ev.step_id, title: ev.title, status: ev.status }),
  },
  reflection: {
    event: 'reflection',
    pick: (ev) => ({ round: ev.round, complete: ev.complete, missing: ev.missing, hint: ev.hint }),
  },
  notice: { event: 'notice', pick: (ev) => ({ message: ev.message }) },
  error: { event: 'error', pick: (ev) => ({ message: ev.message }) },
};

/** Agent Loop 事件泵的输出：最终消息列表 + 本次运行 Trace */
interface PumpResult {
  /** 完整消息列表（用于落盘）；为空则未收到 final_messages */
  finalMessages: ChatMessage[] | null;
  /** 本次运行追踪（用于成本/延迟统计）；Loop 异常时也可能为 null */
  trace: AgentRunTrace | null;
}

/**
 * 把 Agent Loop 事件流转发到 SSE 客户端，并收集 final_messages 与 run_trace
 * @param {Response} res - Express Response 对象
 * @param {AsyncIterable<any>} generator - runAgentLoop 返回的事件流
 * @returns {Promise<PumpResult>} 最终消息列表 + 运行追踪
 */
const pumpAgentEventsToSse = async (
  res: Response,
  generator: AsyncIterable<{ type: string; messages?: ChatMessage[]; trace?: AgentRunTrace } & Record<string, unknown>>,
): Promise<PumpResult> => {
  let finalMessages: ChatMessage[] | null = null;
  let trace: AgentRunTrace | null = null;
  /** 本轮累计的模型思考过程，落盘供刷新后还原展示 */
  let reasoning = '';
  for await (const ev of generator) {
    if (ev.type === 'reasoning_delta' && typeof ev.delta === 'string') {
      reasoning += ev.delta;
    }
    if (ev.type === 'final_messages' && ev.messages) {
      finalMessages = ev.messages;
      // 思考过程挂到最后一条 assistant 消息，与前端流式累积到单个气泡一致
      if (reasoning) {
        const last = [...ev.messages].reverse().find((m) => m.role === 'assistant');
        if (last) last.reasoning = reasoning;
      }
      continue;
    }
    if (ev.type === 'run_trace' && ev.trace) {
      trace = ev.trace;
      // 把本次运行的成本/耗时摘要回传前端，便于气泡尾部展示「本次消耗」
      writeSse(res, 'trace', {
        run_id: trace.run_id,
        model: trace.model,
        duration_ms: trace.duration_ms,
        total_tokens: trace.total_tokens,
        cost_cny: trace.cost_cny,
        tool_calls: trace.tool_calls,
        tool_failures: trace.tool_failures,
      });
      continue;
    }
    const mapping = AGENT_EVENT_TO_SSE[ev.type];
    if (mapping) {
      writeSse(res, mapping.event, mapping.pick(ev));
    }
  }
  return { finalMessages, trace };
};

/** /send 校验通过后的请求体（默认值已补齐，附件已清洗） */
interface SendBody {
  /** 目标会话 ID；缺省时新建会话 */
  conversation_id?: string;
  /** 本轮用户文本 */
  message: string;
  /** 是否启用工具 */
  enable_tools: boolean;
  /** 是否启用联网搜索工具 */
  enable_web_search: boolean;
  /** 是否启用 L3 规划 + 反思 */
  enable_planning: boolean;
  /** 输入框显式指定的技能 / 工具 */
  pinned_skill: string;
  /** 指定模型 */
  model?: string;
  /** 入口来源（白名单外归一为 input） */
  source: string;
  /** 本轮图片 data URL */
  images: string[];
  /** 本轮附加文档 */
  documents: ChatDocument[];
}

/**
 * 校验 /send 入参并补齐默认值
 * @param {Request} req - Express 请求对象
 * @returns {{ ok: true; body: SendMessageBody & { message: string; enable_tools: boolean } } | { ok: false; message: string }} 校验结果
 */
const parseSendBody = (
  req: Request,
): { ok: true; body: SendBody } | { ok: false; message: string } => {
  const {
    conversation_id: convId,
    message,
    enable_tools = true,
    enable_web_search = false,
    // 默认关闭 L3 规划 + 反思（省掉两次额外 LLM 调用、降低免费模型限流风险）；前端可在输入框工具栏开启
    enable_planning = false,
    // 用户在输入框显式选择的技能；空串 / 未注册的值一律按「AI 自行判断」处理
    pinned_skill = '',
    model,
    source: rawSource,
    images: rawImages,
    documents: rawDocuments,
  } = (req.body ?? {}) as SendMessageBody;

  // 入口来源只接受白名单值，其余（含未传）按手输处理，避免外部写入任意字符串污染统计
  const rawEntry = typeof rawSource === 'string' ? rawSource.trim() : '';
  const source = AI_CHAT_ENTRY_SOURCES.includes(rawEntry) ? rawEntry : 'input';

  // 只接受 data:image/...;base64 形式的图片，其余（含外链）一律丢弃，避免 SSRF 与超限
  const allImages = sanitizeImageDataUrls(rawImages);
  const oversized = allImages.filter((url) => url.length > MAX_IMAGE_DATA_URL_CHARS);
  if (oversized.length > 0) {
    return { ok: false, message: `单张图片不能超过 ${Math.floor(MAX_IMAGE_DATA_URL_CHARS / 1_000_000)}MB，请压缩后重试` };
  }
  const images = allImages.slice(0, MAX_IMAGES_PER_MESSAGE);
  if (allImages.length > MAX_IMAGES_PER_MESSAGE) {
    console.warn(`[ai-chat] 图片数量 ${allImages.length} 超过上限，仅保留前 ${MAX_IMAGES_PER_MESSAGE} 张`);
  }

  // 文档只作为本轮上下文：严格限制数量与正文长度，不写知识库、不触发审批
  const documents = sanitizeChatDocuments(rawDocuments);

  // 允许「只发图片 / 只附加文档不打字」，此时必须有附件
  if (!message?.trim() && images.length === 0 && documents.length === 0) {
    return { ok: false, message: 'message 不能为空' };
  }
  return {
    ok: true,
    body: {
      conversation_id: convId,
      message: message.trim(),
      enable_tools: Boolean(enable_tools),
      enable_web_search: Boolean(enable_web_search),
      enable_planning: Boolean(enable_planning),
      pinned_skill: String(pinned_skill ?? '').trim(),
      model,
      source,
      images,
      documents,
    },
  };
};

/**
 * 图片模型自动切换：上传了图片但当前模型不支持看图时切到配置里首个 vision 模型
 * @param {string | undefined} model - 用户指定或默认模型
 * @param {string[]} images - 本轮图片 data URL
 * @returns {Promise<{ model: string | undefined; visionSwitched: boolean }>} 最终模型与是否发生自动切换
 * @description 无图片时不查询模型能力；无可用 vision 模型时保持原模型且不产生切换提示
 */
const resolveVisionModel = async (
  model: string | undefined,
  images: string[],
): Promise<{ model: string | undefined; visionSwitched: boolean }> => {
  if (images.length === 0 || await isVisionModel(model)) return { model, visionSwitched: false };
  const visionModel = (await getAvailableModels()).models.find((m) => m.vision)?.id;
  if (!visionModel) return { model, visionSwitched: false };
  return { model: visionModel, visionSwitched: true };
};

/**
 * 解析输入框显式指定的工具（"tool:<name>"）
 * @param {string} pinnedSkill - 输入框显式选择的技能 / 工具
 * @param {ToolImpl[]} availableTools - 已按权限与联网开关过滤的工具清单
 * @returns {string} 被指定的工具名；空串表示退化为「AI 自行判断」
 * @description 无权限、不存在的工具与已下线的技能指定都只告警、不阻断对话
 */
const resolvePinnedTool = (pinnedSkill: string, availableTools: ToolImpl[]): string => {
  const PINNED_TOOL_PREFIX = 'tool:';
  if (pinnedSkill.startsWith(PINNED_TOOL_PREFIX)) {
    const wanted = pinnedSkill.slice(PINNED_TOOL_PREFIX.length).trim();
    if (availableTools.some((t) => t.name === wanted)) return wanted;
    console.warn(`[ai-chat] 忽略无权限或不存在的 pinned tool=${wanted}，按自动模式处理`);
    return '';
  }
  if (pinnedSkill) {
    console.warn(`[ai-chat] 忽略已下线的技能指定 pinned_skill=${pinnedSkill}，按自动模式处理`);
  }
  return '';
};

/** /send 本轮工具裁剪状态：SSE meta、system prompt 与 Agent Loop 共用同一份结果 */
interface SendTools {
  /** 本轮最终下发给模型的工具 */
  scopedTools: ToolImpl[];
  /** 工具说明书索引（触发语义 + 正文） */
  toolDocs: Record<string, ToolTriggerDoc>;
  /** 场景裁剪结果（供 SSE meta 回溯） */
  toolScope: ToolScopeResult;
  /** 本轮是否走通了重排 LLM */
  reranked: boolean;
  /** 是否为「用户指定唯一工具」模式 */
  pinned: boolean;
  /** 被指定的工具名，空串表示自动模式 */
  pinnedTool: string;
  /** 权限过滤后、场景裁剪前的完整工具清单（供相关度回溯） */
  finalTools: ToolImpl[];
}

/**
 * 准备本轮工具清单：权限过滤 → 指定工具 → 场景召回 → 重排
 * @param {string[]} permissions - 当前用户权限码列表
 * @param {SendBody} body - 校验通过的请求体
 * @param {ChatMessage[]} messages - 已追加本轮用户消息的完整会话消息
 * @param {string} userText - 本轮用户文本
 * @param {string | undefined} model - 最终使用的模型
 * @returns {Promise<SendTools>} 工具裁剪状态
 * @description pinned 场景用户已指定唯一工具，不再按语义裁剪；普通场景用说明书触发语义打分，
 *   重排不可用（超时 / 解析失败）时退回字面分数前 6，清单始终收敛且结果确定
 */
const prepareSendTools = async (
  permissions: string[],
  body: SendBody,
  messages: ChatMessage[],
  userText: string,
  model: string | undefined,
): Promise<SendTools> => {
  // web_search 工具需要用户在输入框工具栏手动开启「联网搜索」开关（enable_web_search=true）才会被加入，
  // 避免 LLM 在默认场景下频繁调用联网接口产生额外费用。
  const allTools = body.enable_tools ? getAvailableTools(permissions) : [];
  const availableTools = body.enable_web_search
    ? allTools
    : allTools.filter((t: { name: string }) => t.name !== 'web_search');

  // 用户在输入框显式指定了工具 → 本轮只保留该工具并锁死调用：
  //   - "tool:<name>"：只留该工具，强制本轮调它（新增的增删改工具也能这样精确指定）
  // 卡片技能选择器已下线，其它取值一律忽略并退化为「AI 自行判断」，不阻断对话。
  const pinnedTool = resolvePinnedTool(body.pinned_skill, availableTools);
  const finalTools = pinnedTool
    ? availableTools.filter((t: { name: string }) => t.name === pinnedTool)
    : availableTools;
  const pinned = Boolean(pinnedTool);

  const toolDocs: Record<string, ToolTriggerDoc> = {};
  listToolRecords().forEach((record, name) => {
    toolDocs[name] = { description: record.description, body: record.body };
  });
  const toolScope = pinned
    ? { tools: finalTools, scenarios: ['pinned'], full: true }
    : selectToolsByScenario(finalTools, messages, { docs: toolDocs });
  let scopedTools = toolScope.tools;
  // 两级路由：召回层保证正确工具不被挡在门外，重排层判断本轮是否真的需要它。
  // 重排不可用（超时 / 解析失败）时退回字面分数前 6，清单始终收敛且结果确定。
  let reranked = false;
  if (!pinned && finalTools.length > 0) {
    const candidates = scopedTools
      .filter((t) => !BASE_TOOL_NAMES.includes(t.name))
      .map((t) => ({ name: t.name, description: toolDocs[t.name]?.description ?? '' }));
    const picked = await rerankTools(userText, candidates, model);
    reranked = picked !== null;
    const chosen = picked ?? rankToolMatches(userText, finalTools, toolDocs).slice(0, 6).map((m) => m.name);
    scopedTools = finalTools.filter((t) => BASE_TOOL_NAMES.includes(t.name) || chosen.includes(t.name));
  }
  return { scopedTools, toolDocs, toolScope, reranked, pinned, pinnedTool, finalTools };
};

/**
 * 生成本轮 system prompt（含长期记忆注入与 pinned 工具说明书）
 * @param {string} email - 当前用户邮箱
 * @param {string} conversationId - 会话 ID
 * @param {string} runId - 本轮运行追踪 ID
 * @param {string} userText - 本轮用户文本
 * @param {string | undefined} model - 最终使用的模型
 * @param {boolean} enableTools - 是否启用工具
 * @param {SendTools} tools - 工具裁剪状态
 * @returns {Promise<ChatMessage>} system 消息
 * @description 记忆开关同时管「沉淀」与「注入」；pinned 场景工具表只剩一个，调不到 load_skill，
 *   此时不注入技能索引，并把该工具的说明书直接拼进提示词
 */
const prepareSystemPrompt = async (
  email: string,
  conversationId: string,
  runId: string,
  userText: string,
  model: string | undefined,
  enableTools: boolean,
  tools: SendTools,
): Promise<ChatMessage> => {
  // 长期记忆：按本轮提问的相关度召回并注入 system prompt（内部会计一次命中并落召回明细）
  const memories = (await isMemoryEnabled(model))
    ? await pickMemoryForPrompt(email, userText, 10, conversationId, runId)
    : [];
  // md 技能索引：主会话按用户权限全量注入（含 action / mutation 类说明书）。
  // pinned 场景工具列表被裁到只剩一个，load_skill 已不在其中，此时不注入索引（否则模型会去调不存在的工具）
  const basePrompt = buildSystemPrompt(
    enableTools,
    tools.scopedTools.map((t: { name: string; }) => t.name),
    memories,
    tools.pinned ? [] : listSkillMetas(),
  );
  // pinned 场景工具表只剩一个，调不到 load_skill，直接把该工具的说明书拼进提示词
  const pinnedToolDoc = tools.pinnedTool ? findSkillDocByTool(tools.pinnedTool) : undefined;
  const content = tools.pinnedTool
    ? `${basePrompt}\n\n## 本轮用户已指定工具\n用户已在输入框选择工具「${tools.pinnedTool}」，本轮你只有这一个工具可用。`
      + `本轮必须调用 ${tools.pinnedTool}，按它的参数要求作答，不要声称没有相关工具；`
      + `若它确实回答不了用户的问题，如实说明原因并建议用户切回「自动」换个工具。`
      + (pinnedToolDoc ? `\n\n${pinnedToolDoc.body}` : '')
    : basePrompt;
  return { role: 'system', content };
};

/**
 * 发送本轮 meta 事件与模型自动切换提示
 * @param {Response} res - Express Response 对象
 * @param {ChatConversation} conv - 当前会话
 * @param {SendTools} tools - 工具裁剪状态
 * @param {string} userText - 本轮用户文本
 * @param {boolean} visionSwitched - 是否因看图自动切换了模型
 * @param {string | undefined} model - 最终使用的模型
 * @returns {void}
 * @description meta 中带上工具作用域与相关度前 5 名，便于回溯「本轮为什么给了这些工具」
 */
const writeSendMeta = (
  res: Response,
  conv: ChatConversation,
  tools: SendTools,
  userText: string,
  visionSwitched: boolean,
  model: string | undefined,
): void => {
  writeSse(res, 'meta', {
    conversation_id: conv.id,
    title: conv.title,
    available_tools: tools.scopedTools.map((t) => ({ name: t.name, description: getToolRecord(t.name)?.description ?? '' })),
    tool_scope: {
      scenarios: tools.toolScope.scenarios,
      full: tools.toolScope.full,
      count: tools.scopedTools.length,
      reranked: tools.reranked,
      // 相关度前 5 名，便于回溯「本轮为什么给了这些工具」
      ranked: tools.pinned ? [] : rankToolMatches(userText, tools.finalTools, tools.toolDocs).slice(0, 5),
    },
    pinned_skill: tools.pinnedTool ? `tool:${tools.pinnedTool}` : '',
  });

  // 模型被自动切换时给用户一个可见提示（前端以过程提示形式展示在气泡内）
  if (visionSwitched) {
    writeSse(res, 'notice', { message: `当前模型不支持看图，已自动切换为 ${parseModelKey(model).modelId}` });
  }
};

/**
 * Agent Loop 结束后的落库、Trace 与长期记忆沉淀
 * @param {string} email - 当前用户邮箱
 * @param {ChatConversation} conv - 当前会话（含本轮用户消息）
 * @param {ChatMessage[]} contextMessages - 裁剪后发给 LLM 的上下文
 * @param {ChatMessage[] | null} finalMessages - 事件泵收集到的最终消息列表
 * @param {AgentRunTrace | null} trace - 本次运行追踪
 * @param {string} source - 入口来源
 * @param {string} userText - 本轮用户文本
 * @param {string | undefined} model - 最终使用的模型
 * @returns {Promise<void>}
 * @description 只把本轮新增消息追加到完整历史后面；Trace 落盘失败不影响响应；记忆沉淀异步执行，不阻塞本次响应
 */
const persistSendResult = async (
  email: string,
  conv: ChatConversation,
  contextMessages: ChatMessage[],
  finalMessages: ChatMessage[] | null,
  trace: AgentRunTrace | null,
  source: string,
  userText: string,
  model: string | undefined,
): Promise<void> => {
  // 落库：finalMessages = [system, ...contextMessages, ...本轮新增]
  //    只把本轮新增追加到完整历史后面，避免用裁剪后的上下文覆盖掉更早的回话
  if (finalMessages) {
    const persisted = finalMessages.filter((m) => m.role !== 'system');
    const newMessages = persisted.slice(contextMessages.length);
    await replaceMessages(email, conv.id, [...conv.messages, ...newMessages]);
  }
  // Trace 落盘：成本 / 延迟 / 工具失败率的可观测数据源（失败不影响响应）
  if (trace) {
    trace.source = source;
    appendRunTrace(trace);
  }
  // 长期记忆沉淀：异步执行，不阻塞本次响应；失败只记日志
  if (!finalMessages) return;
  const lastAssistant = [...finalMessages].reverse().find((m) => m.role === 'assistant');
  // 连续追问常是「那它呢」这类指代，把上一问一起交给抽取器，跨轮语义才沉淀得下来
  const previousUser = conv.messages
    .slice(0, -1)
    .filter((m) => m.role === 'user')
    .slice(-1)
    .map((m) => extractMessageText(m.content))
    .join('');
  const turnUserText = previousUser ? `上一问：${previousUser}\n本轮：${userText}` : userText;
  void rememberFromTurn({
    userEmail: email,
    conversationId: conv.id,
    userText: turnUserText,
    assistantText: lastAssistant ? extractMessageText(lastAssistant.content) : '',
    model,
  });
};

/**
 * 流式发送消息接口（Server-Sent Events）
 * @route POST /send
 * @body {SendMessageBody}
 * @description SSE 协议：每个事件包含 event 名（meta/delta/tool/done/error）+ JSON 数据
 */
router.post('/send', async (req: Request, res: Response) => {
  const { email, permissions } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  const parsed = parseSendBody(req);
  if (!parsed.ok) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, parsed.message);
  }
  const { conversation_id: convId, message, enable_tools, enable_planning, source, images, documents } = parsed.body;

  // 上传了图片但当前模型不支持看图 → 自动切到配置里首个支持看图的模型，并告知前端
  const { model, visionSwitched } = await resolveVisionModel(parsed.body.model, images);

  // 校验 LLM_API_KEY 是否已配置
  const llmErr = await validateLlmConfig(model);
  if (llmErr) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, llmErr);
  }

  // 检查是否为文生图/文生视频模型，走专用业务流程（不进 Agent Loop）
  if (await isGenerativeModel(model)) {
    setupSseResponse(res);
    await handleGenerativeModel(res, email, convId, message, model);
    return;
  }

  // 1) 获取或创建会话
  let conv = convId ? await readConversation(email, convId) : null;
  if (!conv) {
    conv = await createConversation(email);
  }

  // 2) 将用户消息追加到会话（有图片时组装成多模态内容：文本片段 + 图片片段）
  const userText = message || (documents.length > 0 ? DEFAULT_DOCUMENT_QUESTION : DEFAULT_IMAGE_QUESTION);
  conv.messages.push({
    role: 'user',
    content: buildUserContent(userText, images, documents),
    created_at: Date.now(),
  });

  // 3) 准备工具列表 + system prompt
  const tools = await prepareSendTools(permissions, parsed.body, conv.messages, userText, model);

  // 提前生成运行追踪 ID：记忆命中明细与 trace 共用，便于按 run_id 关联本轮上下文
  const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const systemPrompt = await prepareSystemPrompt(
    email, conv.id, runId, userText, model, enable_tools, tools,
  );

  // 4) 配置 SSE 响应头 + abort 监听
  const abortController = setupSseResponse(res);

  // 5) 立即发送 meta 事件，告知前端会话 ID 与可用工具
  writeSendMeta(res, conv, tools, userText, visionSwitched, model);

  // 6) 跑 Agent Loop，按事件转发到 SSE
  //    落库保留全部历史，但只把最近 N 条上下文发给 LLM，避免历史无限增长撑爆 token；
  //    裁剪后从最近的 user 轮次起始，避免把 assistant 的 tool_calls 与其 tool 结果拆开
  const tailMessages = conv.messages.slice(-LLM_CONTEXT_MESSAGE_LIMIT);
  const firstUserIndex = tailMessages.findIndex((m) => m.role === 'user');
  const contextMessages = firstUserIndex > 0 ? tailMessages.slice(firstUserIndex) : tailMessages;
  try {
    const generator = runAgentLoop({
      messages: [systemPrompt, ...contextMessages],
      context: { userEmail: email, userPermissions: permissions },
      tools: tools.scopedTools,
      enableTools: enable_tools,
      enablePlanning: enable_planning,
      model,
      conversationId: conv.id,
      runId,
      signal: abortController.signal,
    });
    const { finalMessages, trace } = await pumpAgentEventsToSse(res, generator);

    // 7)~9) 落库、Trace 落盘、长期记忆沉淀
    await persistSendResult(email, conv, contextMessages, finalMessages, trace, source, userText, model);
    writeSse(res, 'done', { conversation_id: conv.id });
  } catch (err) {
    writeSse(res, 'error', { message: (err as Error).message });
  } finally {
    res.end();
  }
});

// ──────────────────────────
// 皮肤设置（预设定义 hp_ai_chat_skin_presets + 按用户配置 hp_ai_chat_skins）
// ──────────────────────────

/**
 * 列出已启用的内置皮肤预设
 * @route GET /skin/presets
 */
router.get('/skin/presets', async (_req: Request, res: Response) => {
  const presets = await listAiChatSkinPresets();
  return returnResponse(
    res,
    ErrorCode.SUCCESS,
    { presets: presets.map((item) => ({ ...item })) },
    '',
  );
});

/**
 * 新增或更新一条内置皮肤预设（供接口管理页调用）
 * @route PUT /skin/presets/:key
 */
router.put('/skin/presets/:key', async (req: Request, res: Response) => {
  const { key } = req.params;
  if (!isValidAiChatSkinKey(key)) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, 'skinKey 只能包含字母、数字、下划线与连字符');
  }
  const body = (req.body ?? {}) as AiChatSkinPresetBody;
  const error = validateAiChatSkinPresetBody(body);
  if (error) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, error);
  }
  const all = await listAiChatSkinPresets(true);
  const previous = all.find((item) => item.skinKey === key);
  const preset: AiChatSkinPreset = {
    skinKey: key,
    labelZh: String(body.labelZh).trim(),
    labelEn: String(body.labelEn).trim(),
    swatch: String(body.swatch),
    bgImage: String(body.bgImage),
    vars: normalizeAiChatSkinPresetVars(body.vars ?? previous?.vars ?? {}),
    sortOrder: typeof body.sortOrder === 'number'
      ? Number(body.sortOrder)
      : (previous?.sortOrder ?? all.length + 1),
    enabled: typeof body.enabled === 'boolean' ? body.enabled : (previous?.enabled ?? true),
  };
  try {
    await upsertAiChatSkinPreset(preset);
    return returnResponse(res, ErrorCode.SUCCESS, { preset: { ...preset } }, 'success');
  } catch (err) {
    console.error('[ai-chat-skin] 保存预设定义失败：', err);
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, '皮肤预设保存失败，请稍后重试');
  }
});

/**
 * 读取当前用户的贾维斯皮肤配置
 * @route GET /skin
 */
router.get('/skin', async (req: Request, res: Response) => {
  const { email } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  const skin = await readAiChatSkin(email);
  return returnResponse(res, ErrorCode.SUCCESS, { skin: { ...skin } }, '');
});

/**
 * 保存当前用户的贾维斯皮肤配置
 * @route PUT /skin
 */
router.put('/skin', async (req: Request, res: Response) => {
  const { email } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  const body = (req.body ?? {}) as AiChatSkinBody;
  const error = await validateAiChatSkinBody(body);
  if (error) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, error);
  }
  const skin = {
    skinId: String(body.skinId),
    backgroundUrl: String(body.backgroundUrl),
  };
  try {
    await upsertAiChatSkin(email, skin);
    return returnResponse(res, ErrorCode.SUCCESS, { skin }, 'success');
  } catch (err) {
    console.error('[ai-chat-skin] 保存皮肤配置失败：', err);
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, '皮肤保存失败，请稍后重试');
  }
});

/**
 * 上传自定义皮肤背景图（仅图片，最大 5MB）
 * @route POST /skin/background
 * @description 返回图片本体 data URL，由前端随配置写入数据库，不再落磁盘
 */
router.post('/skin/background', (req: Request, res: Response) => {
  handleSkinBackgroundUpload(req, res);
});

// ──────────────────────────
// 会话分享快照
// ──────────────────────────

/**
 * 生成会话分享快照
 * @route POST /shares
 * @description 正文由前端导出为 Markdown 后提交，后端只做长度校验与快照落库；
 *   返回随机 token 与站内只读页地址，链接需登录态但不受页面权限码限制
 */
router.post('/shares', async (req: Request, res: Response) => {
  const { email } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  const body = (req.body ?? {}) as { title?: unknown; content?: unknown };
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, AI_CHAT_SHARE_MAX_TITLE_CHARS) : '';
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '分享内容不能为空');
  }
  if (content.length > AI_CHAT_SHARE_MAX_CONTENT_CHARS) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '分享内容超过 20 万字符限制');
  }
  try {
    const share = await createAiChatShare(email, title, content);
    return returnResponse(res, ErrorCode.SUCCESS, {
      token: share.token,
      url: `/share/${share.token}`,
      expires_at: share.expires_at,
    }, '');
  } catch (err) {
    console.error('[ai-chat-share] 生成分享快照失败：', err);
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, '生成分享链接失败，请稍后重试');
  }
});

/**
 * 读取会话分享快照
 * @route GET /shares/:token
 * @description token 为 32 位小写十六进制；过期或不存在的快照统一返回 404
 */
router.get('/shares/:token', async (req: Request, res: Response) => {
  if (!isSafeAiChatShareToken(req.params.token)) {
    return returnResponse(res, ErrorCode.NOT_FOUND, {}, '分享链接不存在或已过期');
  }
  try {
    const share = await readAiChatShare(req.params.token);
    if (!share) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '分享链接不存在或已过期');
    }
    return returnResponse(res, ErrorCode.SUCCESS, { share }, '');
  } catch (err) {
    console.error('[ai-chat-share] 读取分享快照失败：', err);
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, '读取分享内容失败，请稍后重试');
  }
});

export default router;
