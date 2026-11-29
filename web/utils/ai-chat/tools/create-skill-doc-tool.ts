/**
 * create_skill_doc 工具实现：新建一份 md 技能说明书
 * @description 正文真源是 `hp_ai_skill_docs`。安全上做了两层硬约束：
 *   1) 只有人工审批通过后的执行上下文（`ctx.viaApproval`）才允许写库，直接调用一律拒绝；
 *   2) 字段白名单——只取 name / description / content / tools，其余字段由后端固定，
 *      模型传 effect / permissions / enabled 也不会生效。
 *
 * 流程：`request_approval({ tool: 'create_skill_doc', args, reason })`（或严格模式自动建单）
 *   → 超级管理员在「AI 审批」页通过 → `executeApproval` 用 `viaApproval: true` 调用本工具
 *   → 写库 + 刷新贾维斯内存快照，下一次对话即生效。
 */
import type { ToolImpl, ToolResult } from '@/types/ai-chat';
import { validateAiSkillDocBody } from '@/utils/ai-skill-docs';
import { getAiSkillDocRow, insertAiSkillDocRow } from '@/utils/database/ai-skill-docs';
import { loadSkillValidationSets } from '@/utils/database/ai-skill-meta';
import { refreshAiSkillDocs } from '@/utils/ai-chat/skill-docs';

/** 单份说明书最多允许声明的工具数 */
const MAX_TOOL_NAMES = 10;

/** 新建说明书固定的副作用等级（不让模型把巡检 / 群消息引向写操作） */
const FIXED_EFFECT = 'read';

export const createSkillDocTool: ToolImpl = {
  name: 'create_skill_doc',
  description:
    '把一份新的 md 技能说明书写入 hp_ai_skill_docs（贾维斯按需加载的操作指引）。'
    + '【不要直接调用】本工具只在人工审批通过后由系统执行；先用 request_approval 提交申请：'
    + 'tool="create_skill_doc"，args 填本工具的完整参数，reason 说明用途与影响面，'
    + '再把审批单 ID 告知用户，超级管理员在「AI 审批」页通过后才会写库并生效。'
    + '字段白名单：只接受 name / description / content / tools；'
    + 'effect 固定 read、permissions 固定为空（所有人可加载）、enabled 固定 true，'
    + 'tools 只能填已注册且启用的工具名（最多 10 个）。新建说明书不会新增工具能力。',
  parameters: {
    type: 'object',
    properties: {
      name: {
        type: 'string',
        description: '技能名：小写字母、数字、连字符或下划线，2~64 位，创建后不可修改',
      },
      description: {
        type: 'string',
        description: '一句话说明（≤200 字符），决定贾维斯什么时候加载这份说明书',
      },
      content: {
        type: 'string',
        description: 'Markdown 正文（不含 frontmatter），写清适用场景、步骤与纪律',
      },
      tools: {
        type: 'array',
        items: { type: 'string' },
        description: '本说明书涉及的工具名，必须是已注册且启用的工具；不填则为空数组',
      },
    },
    required: ['name', 'description', 'content'],
  },
  requiredPermissions: ['ai-skill-docs:edit'],
  invoke: async (args, ctx): Promise<ToolResult> => {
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

    // 字段白名单：只从允许的四个字段取值，其余一律忽略
    const sets = await loadSkillValidationSets();
    const rawTools = Array.isArray(args.tools) ? args.tools : [];
    const tools = Array.from(new Set(
      rawTools
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter((item) => item && sets.tools.has(item)),
    )).slice(0, MAX_TOOL_NAMES);

    const body = {
      name: typeof args.name === 'string' ? args.name.trim().toLowerCase() : '',
      description: typeof args.description === 'string' ? args.description.trim() : '',
      effect: FIXED_EFFECT,
      permissions: [],
      tools,
      content: typeof args.content === 'string' ? args.content : '',
      enabled: true,
    };

    // 复用管理页同一套查库校验（技能名 / 等级字典 / 权限码 / 工具名 / 正文长度）
    const validation = await validateAiSkillDocBody(body, { requireName: true });
    if (!validation.ok || !validation.value) {
      return { ok: false, data: validation.message };
    }
    const name = validation.value.name as string;
    if (await getAiSkillDocRow(name)) {
      return { ok: false, data: `技能 ${name} 已存在，请到「技能说明书」页编辑，不要覆盖` };
    }

    try {
      // 新增一份技能说明 = 新增一个技能：技能库与说明书共用一张表，无需另行登记，
      // 之后可直接在 /skill-store 卸载（停用）并再次安装（启用）
      await insertAiSkillDocRow(name, validation.value);
      const total = await refreshAiSkillDocs();
      return {
        ok: true,
        data: { name, total },
        summary: `技能说明书 ${name} 已写入并生效（当前 ${total} 个，副作用等级 ${FIXED_EFFECT}）`,
      };
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'ER_DUP_ENTRY') {
        return { ok: false, data: `技能 ${name} 已存在，请到「技能说明书」页编辑` };
      }
      return { ok: false, data: `写入失败：${(err as Error).message}` };
    }
  },
};
