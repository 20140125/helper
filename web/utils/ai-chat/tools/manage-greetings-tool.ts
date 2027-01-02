import { readGreetingItems, rebuildGreetingsFile, writeGreetingsFile } from '@/routes/utils';
import type { ToolContext, ToolImplementation, ToolResult } from '@/types/ai-chat';
import { checkConsent } from './_consent-guard';
import { applyWrites, parseWrites } from './_greetings-write';
import type { GreetingChange } from './_greetings-write';

/** 读取字符串参数并去首尾空白 */
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 校验祝福语编辑权限（工具级硬约束，与 Web 页保存同一权限码）
 * @param {ToolContext} ctx - 工具执行上下文
 * @returns {ToolResult | null} 无权时返回错误结果
 */
const validatePermission = (ctx: ToolContext): ToolResult | null =>
  (ctx.userPermissions ?? []).includes('greetings:edit')
    ? null
    : { ok: false, data: '当前用户没有祝福语编辑权限（greetings:edit），无法写入祝福语库' };

/**
 * 统计各动作条数并组装摘要
 * @param {GreetingChange[]} changes - 变更清单
 * @param {number} total - 写库后全库条数
 * @returns {string} 人类可读摘要
 */
const buildSummary = (changes: GreetingChange[], total: number): string => {
  const created = changes.filter((c) => c.action === 'created').length;
  const updated = changes.filter((c) => c.action === 'updated').length;
  const deleted = changes.filter((c) => c.action === 'deleted').length;
  return `已写入祝福语 ${changes.length} 条（新建 ${created}、更新 ${updated}、删除 ${deleted}），全库现有 ${total} 条`;
};

/**
 * manage_greetings 工具实现（节日祝福语库写入）
 * @description 与 Web「节日祝福语」页同源：读 hp_greetings 展平条目 → 内存演算 → 事务内整表写回。
 *   `upsert` 为默认动作（有则改、无则加），`items` 支持一次改 / 加任意分组的多条数据；
 *   管理员（greetings:edit）一句话即可落地，无需反问目标位置；用户明确要求审批时走 request_approval。
 *   本工具列为 SIDE_EFFECT_TOOLS（串行、失败不重试），但刻意不列入 MUTATION_TOOLS：
 *   内容编辑等价于 Web 页的保存动作，严格模式下不当场建审批单。
 *   参数 Schema 真源是 `hp_ai_skill_docs.parameters`（含 date_rule），本文件只做 invoke；
 *   工具侧字段白名单与日期格式校验由 `_greetings-write.ts` 负责，与 Web CRUD 契约一致。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "更新系统的立春祝福语，按照三行的格式操作"
 *     → { group: 'solar_terms', name: '立春', content: '立春风暖，万物启新。\n...', user_consent_phrase: '更新系统的立春祝福语' }
 *   - "新增一条生日模板，再删掉春节祝福语"
 *     → { action: 'upsert', items: [{ group: 'birthday', content: '...' }], ... }
 *   - "把腊八节的日期改成农历腊月初九"
 *     → { action: 'update', group: 'lunar_festivals', name: '腊八节', date_rule: 'lunar:12-09', ... }
 */
export const manageGreetingsTool: ToolImplementation = {
  invoke: async (args, ctx: ToolContext): Promise<ToolResult> => {
    const denied = validatePermission(ctx);
    if (denied) return denied;
    const consent = checkConsent(text(args.user_consent_phrase), 'exec');
    if (!consent.ok) return { ok: false, data: consent.reason };

    const verdict = parseWrites(args);
    if (!verdict.ok) return verdict.result;
    try {
      const applied = applyWrites(await readGreetingItems(), verdict.value.writes);
      if (!applied.ok) return applied.result;
      await writeGreetingsFile(rebuildGreetingsFile(applied.value.items));
      return {
        ok: true,
        data: { action: verdict.value.action, changes: applied.value.changes, total: applied.value.items.length },
        summary: buildSummary(applied.value.changes, applied.value.items.length),
      };
    } catch (err) {
      return { ok: false, data: `写入祝福语失败：${(err as Error).message}` };
    }
  },
};
