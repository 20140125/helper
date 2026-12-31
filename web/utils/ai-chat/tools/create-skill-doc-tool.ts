/**
 * create_skill_doc 工具实现：新建一份 md 技能说明书
 * @description 正文真源是 `hp_ai_skill_docs`。安全上做了两层硬约束：
 *   1) 只有人工审批通过后的执行上下文（`ctx.viaApproval`）才允许写库，直接调用一律拒绝；
 *   2) 字段白名单——只取 name / description / content / tools，其余字段由后端固定，
 *      模型传 effect / enabled 也不会生效。
 *
 * 流程：`request_approval({ tool: 'create_skill_doc', args, reason })`（或严格模式自动建单）
 *   → 超级管理员在「AI 审批」页通过 → `executeApproval` 用 `viaApproval: true` 调用本工具
 *   → 写库 + 刷新贾维斯内存快照，下一次对话即生效。
 */
import type { ToolImplementation, ToolContext, ToolResult } from '@/types/ai-chat';
import { validateAiSkillDocBody } from '@/utils/ai-skill-docs';
import { getAiSkillDocRow, insertAiSkillDocRow } from '@/utils/database/ai-skill-docs';
import { loadSkillValidationSets } from '@/utils/database/ai-skill-meta';
import { refreshAiSkillDocs } from '@/utils/ai-chat/skill-docs';

/** 单份说明书最多允许声明的工具数 */
const MAX_TOOL_NAMES = 10;

/** 新建说明书固定的副作用等级（不让模型把巡检 / 群消息引向写操作） */
const FIXED_EFFECT = 'read';

/**
 * 写库前置守卫：仅人工审批上下文 + 审批人二次权限校验
 * @param {ToolContext} ctx - 工具上下文
 * @returns {ToolResult | null} 不通过返回错误结果，通过返回 null
 */
const validateApproval = (ctx: ToolContext): ToolResult | null => {
  // 硬保障：直接调用（含绕过提示词的调用）绝不写库
  if (ctx.viaApproval !== true) {
    return {
      ok: false,
      data: '新建技能说明书必须走人工审批：请用 request_approval 提交申请（tool="create_skill_doc"），'
        + '或开启严格模式由系统自动建单；超级管理员在「AI 审批」页通过后才会写库。',
    };
  }
  // 审批执行时按审批人权限二次校验（executeApproval 已校验一次，这里守住工具自身边界）
  if (!(ctx.userPermissions ?? []).includes('ai-skill-docs:edit')) {
    return { ok: false, data: '当前审批人缺少 ai-skill-docs:edit 权限' };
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

/** 组装待校验的说明书正文：字段白名单 + tools 清洗 */
const buildBody = async (args: Record<string, unknown>) => {
  // 字段白名单：只从允许的四个字段取值，其余一律忽略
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

/** 组装写入成功结果 */
const buildSuccessResult = (name: string, total: number): ToolResult => ({
  ok: true,
  data: { name, total },
  summary: `技能说明书 ${name} 已写入并生效（当前 ${total} 个，副作用等级 ${FIXED_EFFECT}）`,
});

/** 把写库异常转成错误结果（唯一键冲突单独提示） */
const buildWriteError = (err: unknown, name: string): ToolResult => {
  const code = (err as { code?: string }).code;
  if (code === 'ER_DUP_ENTRY') {
    return { ok: false, data: `技能 ${name} 已存在，改说明 / 正文用 update_skill_doc（走审批）` };
  }
  return { ok: false, data: `写入失败：${(err as Error).message}` };
};

export const createSkillDocTool: ToolImplementation = {
  invoke: async (args, ctx): Promise<ToolResult> => {
    const guard = validateApproval(ctx);
    if (guard) return guard;

    const body = await buildBody(args);

    // 复用管理页同一套查库校验（技能名 / 等级字典 / 权限码 / 工具名 / 正文长度）
    const validation = await validateAiSkillDocBody(body, { requireName: true });
    if (!validation.ok || !validation.value) {
      return { ok: false, data: validation.message };
    }
    const name = validation.value.name as string;
    if (await getAiSkillDocRow(name)) {
      return { ok: false, data: `技能 ${name} 已存在，改说明 / 正文用 update_skill_doc，不要覆盖` };
    }

    try {
      // 新增一份技能说明 = 新增一个技能：技能库与说明书共用一张表，无需另行登记，
      // 之后可直接在 /skill-store 卸载（停用）并再次安装（启用）
      await insertAiSkillDocRow(name, validation.value);
      const total = await refreshAiSkillDocs();
      return buildSuccessResult(name, total);
    } catch (err) {
      return buildWriteError(err, name);
    }
  },
};
