import { findSkillDoc, listSkillMetas } from '@/utils/ai-chat/skill-docs';
import type { ToolImplementation, ToolContext, ToolResult } from '@/types/ai-chat';

/** 技能正文返回上限（字符），防止长文档把上下文撑爆 */
const MAX_BODY_CHARS = 8000;

/**
 * load_skill 工具实现
 * @description 加载「md 技能」——一份写清「这件事该怎么查 / 怎么排」的 Markdown 说明书。
 *   平时提示词里只挂技能名与一句话说明，命中了才用它把全文取回来照着执行，
 *   避免把全部工具的用法一次塞进上下文（渐进式披露）。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "都有哪几个技能可以用？"                         → {}
 *   - "系统里配了哪些规则"                              → { name: 'query_rules' }
 *   - "9527 服务起不来了，帮我排查"                     → { name: 'query_service_status' }
 */
export const loadSkillTool: ToolImplementation = {
  invoke: async (args, ctx: ToolContext): Promise<ToolResult> => {
    const allowedEffects = ctx.allowedSkillEffects ?? [];
    const isEffectAllowed = (effect: string): boolean =>
      allowedEffects.length === 0 || allowedEffects.includes(effect as never);

    // 清单模式：只列本轮场景允许加载的技能
    const rawName = typeof args.name === 'string' ? args.name.trim() : '';
    if (!rawName) {
      const metas = listSkillMetas().filter((m) => isEffectAllowed(m.effect));
      if (metas.length === 0) {
        return { ok: true, data: { skills: [], total: 0 }, summary: '当前没有可用的 md 技能' };
      }
      return {
        ok: true,
        data: {
          skills: metas.map((m) => ({ name: m.name, description: m.description, effect: m.effect })),
          total: metas.length,
        },
        summary: `可用技能 ${metas.length} 个：${metas.map((m) => m.name).join('、')}。用 name 加载完整说明。`,
      };
    }

    const doc = findSkillDoc(rawName);
    const available = listSkillMetas()
      .filter((m) => isEffectAllowed(m.effect))
      .map((m) => m.name)
      .join('、');
    if (!doc || !isEffectAllowed(doc.effect)) {
      return {
        ok: false,
        data: `未找到可加载的技能 "${rawName}"${available ? `。当前可用：${available}` : '（当前没有可用技能）'}`,
      };
    }

    const truncated = doc.body.length > MAX_BODY_CHARS;
    const content = truncated
      ? `${doc.body.slice(0, MAX_BODY_CHARS)}\n…（技能正文已截断，共 ${doc.body.length} 字符）`
      : doc.body;
    return {
      ok: true,
      data: { name: doc.name, effect: doc.effect, content },
      summary: `已加载技能 ${doc.name}（${doc.effect}）。严格按文档列出的步骤与工具执行，不要凭记忆自行发挥；文档要求的参数没拿到就先查，不要编。`,
    };
  },
};
