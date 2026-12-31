/**
 * update_skill_doc 工具实现：修改已有技能说明书的 description / content
 * @description 正文真源是 `hp_ai_skill_docs`。安全上做了三层硬约束：
 *   1) 只有人工审批通过后的执行上下文（`ctx.viaApproval`）才允许写库，直接调用一律拒绝；
 *   2) 审批人权限必须含 `ai-skill-docs:edit`；
 *   3) 字段白名单——只取 name / description / content，name / effect / tools / enabled / parameters 一律不写。
 *
 * 流程：`request_approval({ tool: 'update_skill_doc', args, reason })`（或严格模式自动建单）
 *   → 超级管理员在「AI 审批」页通过 → `executeApproval` 用 `viaApproval: true` 调用本工具
 *   → 校验并写两列 + 刷新技能/工具快照，下一次对话即生效。
 */
import type { ToolImplementation, ToolContext, ToolResult } from '@/types/ai-chat';
import type { AiSkillDocRecord } from '@/types/ai-skill-doc';
import { validateAiSkillDocBody } from '@/utils/ai-skill-docs';
import { getAiSkillDocRow, updateAiSkillDocText } from '@/utils/database/ai-skill-docs';
import { refreshAiSkillDocs } from '@/utils/ai-chat/skill-docs';
import { refreshToolSchemas } from '@/utils/ai-chat/tool-schemas';

/** 编辑技能说明书所需权限码 */
const EDIT_PERMISSION = 'ai-skill-docs:edit';

/**
 * 写库前置守卫：仅人工审批上下文 + 审批人二次权限校验
 * @param {ToolContext} ctx - 工具上下文
 * @returns {ToolResult | null} 不通过返回错误结果，通过返回 null
 */
const validateApproval = (ctx: ToolContext): ToolResult | null => {
  if (ctx.viaApproval !== true) {
    return {
      ok: false,
      data: '修改技能说明书必须走人工审批：请用 request_approval 提交申请（tool="update_skill_doc"），'
        + '或开启严格模式由系统自动建单；超级管理员在「AI 审批」页通过后才会写库。',
    };
  }
  if (!(ctx.userPermissions ?? []).includes(EDIT_PERMISSION)) {
    return { ok: false, data: `当前审批人缺少 ${EDIT_PERMISSION} 权限` };
  }
  return null;
};

/**
 * 读取字符串参数
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串，字符串 trim 后小写（技能名统一小写）
 */
const paramName = (value: unknown): string =>
  (typeof value === 'string' ? value.trim().toLowerCase() : '');

/**
 * 校验入参并规范化要写入的两列
 * @param {Record<string, unknown>} args - 工具入参
 * @param {AiSkillDocRecord} doc - 库内已有说明书
 * @returns {Promise<{ description: string; content: string } | string>} 规范化值或错误文案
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

/**
 * 修改已有技能说明书：列出/新建分别用 load_skill / create_skill_doc，安装卸载用 skill_store
 * @description 只 UPDATE `description` / `content` 两列，随后同时刷新技能索引与工具注册表快照
 */
export const updateSkillDocTool: ToolImplementation = {
  invoke: async (args, ctx): Promise<ToolResult> => {
    const guard = validateApproval(ctx);
    if (guard) return guard;

    const name = paramName(args.name);
    if (!name) return { ok: false, data: 'name 必填：先用 load_skill 或 skill_store 的 list 查技能名' };

    const doc = await getAiSkillDocRow(name);
    if (!doc) {
      return { ok: false, data: `技能说明书「${name}」不存在；新建用 create_skill_doc，清单用 load_skill` };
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
  },
};
