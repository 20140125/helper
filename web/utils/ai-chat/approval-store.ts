import {
  type ApprovalRequest,
  type ApprovalStatus,
  type ToolContext,
} from '@/types/ai-chat';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { getPool } from '@/utils/database/connection';
import { findTool } from './tools';
import { appendMessage } from './conversation-store';
import { getUserPermissionsByEmail } from '@/utils/rbac';
import { isAdminEmail } from '@/utils/auth';
import { readEnvFile } from '@/utils/env';
import { pushToUser } from '@/utils/realtime';

/**
 * 副作用操作审批单
 * @description Human-in-the-loop 的落点：LLM 不直接执行副作用，而是开一张单子等人批。
 *   审批人点「通过」时才真正 invoke 工具，且用的是**审批人自己的权限**——
 *   发起人权限不足时，不能靠 AI 绕过。审批单逐行落在 hp_ai_approvals 业务表。
 */

/** 列表查询上限（逐行落库，不再整表覆写，也不再因单条 JSON 体积而截断历史） */
const LIST_LIMIT = 200;

/** 允许局部更新的列（id / created_at 不可改） */
const PATCH_COLUMNS = [
  'user', 'conversation_id', 'tool', 'args', 'reason',
  'status', 'decided_at', 'decided_by', 'result',
] as const;

/**
 * 数据库行还原为审批单
 * @param {RowDataPacket} row - hp_ai_approvals 的一行
 * @returns {ApprovalRequest} 审批单
 * @description args 列存 JSON 文本，损坏时回落空对象，避免一张坏单拖垮整个审批队列
 */
const toApproval = (row: RowDataPacket): ApprovalRequest => {
  let args: Record<string, unknown> = {};
  try {
    args = row.args ? JSON.parse(String(row.args)) as Record<string, unknown> : {};
  } catch {
    args = {};
  }
  const request: ApprovalRequest = {
    id: String(row.id),
    user: String(row.user ?? ''),
    conversation_id: String(row.conversation_id ?? ''),
    tool: String(row.tool ?? ''),
    args,
    reason: String(row.reason ?? ''),
    status: String(row.status ?? 'pending') as ApprovalStatus,
    created_at: Number(row.created_at ?? 0),
  };
  if (row.decided_at !== null && row.decided_at !== undefined) request.decided_at = Number(row.decided_at);
  if (row.decided_by !== null && row.decided_by !== undefined) request.decided_by = String(row.decided_by);
  if (row.result !== null && row.result !== undefined) request.result = String(row.result);
  return request;
};

/**
 * 是否开启「严格副作用模式」
 * @returns {boolean} 开启后副作用工具不再当场执行，而是先建审批单
 * @description 进程环境变量优先（启动时 dotenv 已载入），为空时回退 readEnvFile() 读 web/.env；
 *              取值方式与 amap 系列工具保持一致，便于在 .env 里统一维护。
 */
export const isStrictSideEffects = (): boolean => {
  const raw = (
    process.env.AI_STRICT_SIDE_EFFECTS ?? readEnvFile().AI_STRICT_SIDE_EFFECTS ?? ''
  ).trim().toLowerCase();
  return raw === 'true' || raw === '1';
};

/**
 * 读取全部审批单
 * @returns {Promise<ApprovalRequest[]>} 按创建时间倒序，最多 200 条
 * @description 直接读 hp_ai_approvals 业务表；库不可用或表不存在时返回空列表
 */
export const listApprovals = async (): Promise<ApprovalRequest[]> => {
  try {
    const rows = (await getPool().query<RowDataPacket[]>(
      'SELECT * FROM hp_ai_approvals ORDER BY created_at DESC LIMIT ?', [LIST_LIMIT],
    ))[0];
    return rows.map(toApproval);
  } catch {
    return [];
  }
};

/**
 * 创建一张审批单
 * @param {object} input - 创建参数
 * @param {string} input.user - 发起人邮箱
 * @param {string} input.conversationId - 来源会话
 * @param {string} input.tool - 目标工具名
 * @param {Record<string, unknown>} input.args - 工具参数
 * @param {string} input.reason - 申请理由
 * @returns {Promise<ApprovalRequest>} 新建的审批单
 * @description 只接受副作用工具：纯查询开审批单没有意义，也避免把审批队列变成噪音。
 */
export const createApproval = async (input: {
  user: string;
  conversationId: string;
  tool: string;
  args: Record<string, unknown>;
  reason: string;
}): Promise<ApprovalRequest> => {
  const now = Date.now();
  const request: ApprovalRequest = {
    id: `apr_${now}_${Math.random().toString(36).slice(2, 8)}`,
    user: input.user,
    conversation_id: input.conversationId,
    tool: input.tool,
    args: input.args ?? {},
    reason: input.reason,
    status: 'pending',
    created_at: now,
  };
  await getPool().execute(
    `INSERT INTO hp_ai_approvals
       (id, user, conversation_id, tool, args, reason, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      request.id, request.user, request.conversation_id, request.tool,
      JSON.stringify(request.args), request.reason, request.status, request.created_at,
    ],
  );
  return request;
};

/**
 * 按 ID 查找审批单
 * @param {string} id - 审批单 ID
 * @returns {Promise<ApprovalRequest | undefined>} 审批单
 */
export const findApproval = async (id: string): Promise<ApprovalRequest | undefined> => {
  try {
    const rows = (await getPool().query<RowDataPacket[]>(
      'SELECT * FROM hp_ai_approvals WHERE id = ?', [id],
    ))[0];
    return rows[0] ? toApproval(rows[0]) : undefined;
  } catch {
    return undefined;
  }
};

/**
 * 更新审批单（只更新传入的列）
 * @param {string} id - 审批单 ID
 * @param {Partial<ApprovalRequest>} patch - 要合并的字段
 * @returns {Promise<ApprovalRequest | null>} 更新后的审批单；不存在返回 null
 */
export const updateApproval = async (
  id: string,
  patch: Partial<ApprovalRequest>,
): Promise<ApprovalRequest | null> => {
  const existing = await findApproval(id);
  if (!existing) return null;
  const entries = Object.entries(patch).filter(
    ([key, value]) => PATCH_COLUMNS.includes(key as (typeof PATCH_COLUMNS)[number]) && value !== undefined,
  );
  if (entries.length === 0) return existing;
  const sets = entries.map(([key]) => `\`${key}\` = ?`).join(', ');
  const values: Array<string | number | null> = entries.map(([key, value]) => {
    if (key === 'args') return JSON.stringify(value ?? {});
    if (value === null || value === undefined) return null;
    return typeof value === 'number' || typeof value === 'string' ? value : String(value);
  });
  await getPool().execute(
    `UPDATE hp_ai_approvals SET ${sets} WHERE id = ?`, [...values, id],
  );
  return (await findApproval(id)) ?? null;
};

/**
 * 删除执行失败的审批单
 * @param {string} id - 审批单 ID
 * @returns {Promise<'ok' | 'not_found' | 'not_failed'>} 删除结果
 * @description 只允许删除 failed 终态单，避免误删 pending / executed 的记录；
 *   DELETE 带 status 条件做二次校验，防止读完到删除之间状态被改
 */
export const deleteFailedApproval = async (id: string): Promise<'ok' | 'not_found' | 'not_failed'> => {
  const existing = await findApproval(id);
  if (!existing) return 'not_found';
  if (existing.status !== 'failed') return 'not_failed';
  const [result] = await getPool().execute<ResultSetHeader>(
    'DELETE FROM hp_ai_approvals WHERE id = ? AND status = ?', [id, 'failed'],
  );
  return result.affectedRows > 0 ? 'ok' : 'not_found';
};

/**
 * 把审批结果回写到发起人的会话
 * @param {Pick<ApprovalRequest, 'user' | 'conversation_id' | 'id' | 'tool'>} request - 审批单
 * @param {ApprovalStatus} status - 终态（executed / failed / rejected）
 * @param {string} decidedBy - 审批人邮箱（作废场景传 'system'）
 * @param {string} [result] - 执行结果 / 驳回原因
 * @returns {Promise<boolean>} 是否真的回写成功（没有会话 ID 或会话不存在返回 false）
 * @description 审批是异步的：发起人建完单就离开对话，审批人稍后在 /approvals 拍板。
 *   没有回传的话发起人完全不知道结果，只会反复重试。这里往发起人的那条会话里
 *   追加一条 assistant 消息作为持久化兜底，并走全局 SSE 推一条 approval 事件，
 *   在线的发起人当场就能看到结论；离线时下次打开对话仍能看到。
 */
export const notifyApprovalResult = async (
  request: Pick<ApprovalRequest, 'user' | 'conversation_id' | 'id' | 'tool'>,
  status: ApprovalStatus,
  decidedBy: string,
  result?: string,
): Promise<boolean> => {
  if (!request.conversation_id || !request.user) return false;
  const verdict = status === 'executed' ? '已通过并执行' : status === 'rejected' ? '已驳回' : '执行失败';
  const lines = [
    '### 审批结果通知',
    '',
    `> 你提交的 \`${request.tool}\` 审批单 \`${request.id}\` ${verdict}（审批人：${decidedBy}）。`,
  ];
  if (result) lines.push('', `**结果**：${result}`);
  if (status !== 'executed') lines.push('', '如需继续，请在本对话重新发起。');

  try {
    const conv = await appendMessage(request.user, request.conversation_id, {
      role: 'assistant',
      content: lines.join('\n'),
    });
    // 会话已被删除时没有可刷新的会话，不推事件，避免前端拉详情报错
    if (!conv) return false;
    // 只推给发起人：审批单含工具参数，不向其它在线用户广播
    pushToUser(request.user, 'approval', {
      id: request.id,
      conversationId: request.conversation_id,
      tool: request.tool,
      status,
      decidedBy,
      result: result ?? '',
    });
    return true;
  } catch {
    return false;
  }
};

/**
 * 批量作废仍处于待审批的审批单
 * @param {string[]} ids - 审批单 ID 列表
 * @param {string} reason - 作废原因（写入 result 字段，审批列表可见）
 * @returns {Promise<number>} 实际作废的张数
 * @description 场景：严格模式下 request_approval 建单成功后，本轮 LLM 回复却因限流/
 *   网络异常/用户中止没有送达——用户什么都看不到，只会反复重试造成重复审批单。
 *   agent-loop 在失败出口统一调用本函数，把本轮建的单标记为 failed。
 */
export const cancelPendingApprovals = async (ids: string[], reason: string): Promise<number> => {
  let cancelled = 0;
  for (const id of ids) {
    const request = await findApproval(id);
    if (request && isPending(request.status)) {
      await updateApproval(id, {
        status: 'failed',
        decided_by: 'system',
        decided_at: Date.now(),
        result: reason,
      });
      cancelled += 1;
    }
  }
  return cancelled;
};

/**
 * 审批通过后真正执行工具
 * @param {string} id - 审批单 ID
 * @param {string} operator - 审批人邮箱
 * @returns {Promise<ApprovalRequest | null>} 执行后的审批单；不存在返回 null
 * @description 执行身份取审批人而非发起人：谁批准谁负责，权限也按审批人的算。
 */
export const executeApproval = async (
  id: string,
  operator: string,
): Promise<ApprovalRequest | null> => {
  const request = await findApproval(id);
  if (!request) return null;

  // 审批权只给超级管理员：有权限的管理员可以建单，但拍板必须由超级管理员完成
  const reject = async (result: string): Promise<ApprovalRequest | null> => {
    const updated = await updateApproval(id, {
      status: 'failed',
      decided_by: operator,
      decided_at: Date.now(),
      result,
    });
    if (updated) await notifyApprovalResult(request, 'failed', operator, result);
    return updated;
  };

  if (!isAdminEmail(operator)) {
    return reject('仅超级管理员可审批通过');
  }

  const tool = findTool(request.tool);
  if (!tool) {
    return reject(`未知工具：${request.tool}`);
  }

  const isAdmin = isAdminEmail(operator);
  const permissions: string[] = await getUserPermissionsByEmail(operator, isAdmin);
  const required = tool.requiredPermissions ?? [];
  if (required.length > 0 && !required.some((p) => permissions.includes(p))) {
    return reject(`审批人权限不足（需 ${required.join(' 或 ')}）`);
  }

  // 统一收口：落终态 + 把结果回写到发起人的会话（没有会话 ID 时静默跳过）
  const finish = async (status: ApprovalStatus, result: string): Promise<ApprovalRequest | null> => {
    const updated = await updateApproval(id, {
      status,
      decided_by: operator,
      decided_at: Date.now(),
      result,
    });
    if (updated) await notifyApprovalResult(request, status, operator, result);
    return updated;
  };

  // viaApproval 让写类工具区分「模型直接调用」与「审批通过后执行」，硬拒绝绕过审批的调用
  const context: ToolContext = {
    userEmail: operator,
    userPermissions: permissions,
    viaApproval: true,
  };

  try {
    const result = await tool.invoke(request.args ?? {}, context);
    return finish(result.ok ? 'executed' : 'failed', result.summary ?? JSON.stringify(result.data).slice(0, 300));
  } catch (err) {
    return finish('failed', (err as Error).message);
  }
};

/**
 * 审批单是否处于可决策状态
 * @param {ApprovalStatus} status - 当前状态
 * @returns {boolean} pending 时返回 true
 */
export const isPending = (status: ApprovalStatus): boolean => status === 'pending';

/** 透出可审批工具白名单（定义下沉到 types 层，避免与 tools/ 形成循环依赖） */
export { APPROVABLE_TOOLS } from '@/types/ai-chat';
