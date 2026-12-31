/**
 * manage_skill_docs 工具实现：新建 / 修改一份 md 技能说明书
 * @description 正文真源是 `hp_ai_skill_docs`。安全上做了三层硬约束：
 *   1) 只有人工审批通过后的执行上下文（`ctx.viaApproval`）才允许写库，直接调用一律拒绝；
 *   2) 审批人权限必须含 `ai-skill-docs:edit`；
 *   3) 字段白名单——create 只取 name / description / content / tools，update 只取
 *      name / description / content，其余字段（effect / enabled / parameters）由后端固定。
 *
 * 流程：`request_approval({ tool: 'manage_skill_docs', args: { action, ... }, reason })`
 *   （或严格模式自动建单）→ 超级管理员在「AI 审批」页通过 → `executeApproval`
 *   用 `viaApproval: true` 调用本工具 → 写库 + 刷新内存快照，下一次对话即生效。
 */
import type { ToolImplementation, ToolContext, ToolResult } from '@/types/ai-chat';
import type { AiSkillDocRecord } from '@/types/ai-skill-doc';
import { validateAiSkillDocBody } from '@/utils/ai-skill-docs';
import {
  getAiSkillDocRow,
  insertAiSkillDocRow,
  updateAiSkillDocText,
} from '@/utils/database/ai-skill-docs';
import { loadSkillValidationSets } from '@/utils/database/ai-skill-meta';
import { refreshAiSkillDocs } from '@/utils/ai-chat/skill-docs';
import { refreshToolSchemas } from '@/utils/ai-chat/tool-schemas';

/** 写动作 */
const ACTIONS = ['create', 'update'] as const;
type DocAction = (typeof ACTIONS)[number];

/** 编辑技能说明书所需权限码 */
const EDIT_PERMISSION = 'ai-skill-docs:edit';

/** 单份说明书最多允许声明的工具数 */
const MAX_TOOL_NAMES = 10;

/** 新建说明书固定的副作用等级（不让模型把巡检 / 群消息引向写操作） */
const FIXED_EFFECT = 'read';

/**
 * 写库前置守卫：仅人工审批上下文 + 审批人二次权限校验
 * @param {ToolContext} ctx - 工具上下文
 * @param {DocAction} action - 写动作，用于给出可恢复的引导
 * @returns {ToolResult | null} 不通过返回错误结果，通过返回 null
 */
const validateApproval = (ctx: ToolContext, action: DocAction): ToolResult | null => {
  if (ctx.viaApproval !== true) {
    return {
      ok: false,
      data: `${action === 'create' ? '新建' : '修改'}技能说明书必须走人工审批：请用 request_approval 提交申请`
        + `（tool="manage_skill_docs"，args 带 action="${action}"），或开启严格模式由系统自动建单；`
        + '超级管理员在「AI 审批」页通过后才会写库。',
    };
  }
  if (!(ctx.userPermissions ?? []).includes(EDIT_PERMISSION)) {
    return { ok: false, data: `当前审批人缺少 ${EDIT_PERMISSION} 权限` };
  }
  return null;
};

/** 清洗 tools：过滤非字符串 → 去空白 → 仅保留已注册工具 → 去重 → 截断 */
const parseTools = async (value: unknown): Promise<string[]> => {
  const sets = await loadSkillValidationSets();
  const rawTools = Array.isArray(value) ? value : [];
  return Array.from(new Set(
    rawTools
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => item && sets.tools.has(item)),
  )).slice(0, MAX_TOOL_NAMES);
};

/** 组装新建的说明书正文：字段白名单 + tools 清洗 */
const buildCreateBody = async (args: Record<string, unknown>) => {
  const tools = await parseTools(args.tools);
  return {
    name: typeof args.name === 'string' ? args.name.trim().toLowerCase() : '',
    description: typeof args.description === 'string' ? args.description.trim() : '',
    effect: FIXED_EFFECT,
    tools,
    content: typeof args.content === 'string' ? args.content : '',
    enabled: true,
  };
};

/** 把写库异常转成错误结果（唯一键冲突单独提示） */
const buildWriteError = (err: unknown, name: string): ToolResult => {
  const code = (err as { code?: string }).code;
  if (code === 'ER_DUP_ENTRY') {
    return { ok: false, data: `技能 ${name} 已存在，改说明 / 正文请用 action="update"（走审批）` };
  }
  return { ok: false, data: `写入失败：${(err as Error).message}` };
};

/** 新建一份技能说明书 */
const createDoc = async (args: Record<string, unknown>): Promise<ToolResult> => {
  const body = await buildCreateBody(args);
  // 复用管理页同一套查库校验（技能名 / 等级字典 / 权限码 / 工具名 / 正文长度）
  const validation = await validateAiSkillDocBody(body, { requireName: true });
  if (!validation.ok || !validation.value) {
    return { ok: false, data: validation.message };
  }
  const name = validation.value.name as string;
  if (await getAiSkillDocRow(name)) {
    return { ok: false, data: `技能 ${name} 已存在，改说明 / 正文请用 action="update"，不要覆盖` };
  }
  try {
    await insertAiSkillDocRow(name, validation.value);
    const total = await refreshAiSkillDocs();
    return {
      ok: true,
      data: { name, total },
      summary: `技能说明书 ${name} 已写入并生效（当前 ${total} 个，副作用等级 ${FIXED_EFFECT}）`,
    };
  } catch (err) {
    return buildWriteError(err, name);
  }
};

/**
 * 读取字符串参数（技能名统一小写）
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串
 */
const paramName = (value: unknown): string =>
  (typeof value === 'string' ? value.trim().toLowerCase() : '');

/**
 * 校验入参并规范化要写入的两列
 * @description 复用 Web 编辑接口的同一套校验：effect / tools 取库内原值，保证只校验不写入
 */
const parseEditText = async (
  args: Record<string, unknown>,
  doc: AiSkillDocRecord,
): Promise<{ description: string; content: string } | string> => {
  const result = await validateAiSkillDocBody({
    name: doc.name,
    description: args.description,
    content: args.content,
    effect: doc.effect,
    tools: doc.tools,
  }, { requireName: true });
  if (!result.ok || !result.value) return result.message;
  const { description, content } = result.value;
  if (description === doc.description && content === doc.content) return '说明与正文没有变化，无需写库';
  return { description, content };
};

/** 修改已有技能说明书：只 UPDATE description / content 两列，并刷新技能与工具快照 */
const updateDoc = async (args: Record<string, unknown>): Promise<ToolResult> => {
  const name = paramName(args.name);
  if (!name) return { ok: false, data: 'name 必填：先用 load_skill 或 skill_store 的 list 查技能名' };

  const doc = await getAiSkillDocRow(name);
  if (!doc) {
    return { ok: false, data: `技能说明书「${name}」不存在；新建请用 action="create"，清单用 load_skill` };
  }
  const parsed = await parseEditText(args, doc);
  if (typeof parsed === 'string') return { ok: false, data: parsed };

  const updated = await updateAiSkillDocText(name, parsed.description, parsed.content);
  if (!updated) return { ok: false, data: `技能说明书「${name}」写入失败，请重试` };
  const [total] = await Promise.all([refreshAiSkillDocs(), refreshToolSchemas()]);
  return {
    ok: true,
    data: { name, bytes: Buffer.byteLength(parsed.content, 'utf8'), total },
    summary: `技能说明书 ${name} 的说明与正文已更新并生效（当前启用 ${total} 份说明书）`,
  };
};

export const manageSkillDocsTool: ToolImplementation = {
  invoke: async (args, ctx): Promise<ToolResult> => {
    const action = typeof args.action === 'string' ? args.action.trim() : '';
    if (!ACTIONS.includes(action as DocAction)) {
      return { ok: false, data: `action 必须是 ${ACTIONS.join(' / ')}：create 新建、update 改说明 / 正文` };
    }
    const guard = validateApproval(ctx, action as DocAction);
    if (guard) return guard;
    return action === 'create' ? createDoc(args) : updateDoc(args);
  },
};
