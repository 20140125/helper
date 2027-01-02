import { readEnvConfigMap, upsertEnvConfig } from '@/utils/env-config';
import { validateRuntimeData, syncRuntimeDataSeed } from '@/utils/runtime-data';
import type { ToolImplementation, ToolResult } from '@/types/ai-chat';

/** 城市别名清单的配置键 */
const CITY_MAP_KEY = 'CITY_SLUG_MAP';

/** 归一化后的入参 */
type Params = { action: string; aliases: string[]; slug: string };

/**
 * 解析入参
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {Params} 动作、别名列表与 slug
 */
const parseParams = (args: Record<string, unknown>): Params => ({
  action: String(args.action ?? 'list').trim(),
  aliases: String(args.aliases ?? '')
    .split(/[|,]/)
    .map((item) => item.trim())
    .filter(Boolean),
  slug: String(args.slug ?? '').trim().toLowerCase(),
});

/**
 * 解析一行为别名集合与 slug
 * @param {string} line - 清单行（别名1|别名2=slug）
 * @returns {{ names: string[]; slug: string }} 别名集合与 slug
 */
const parseLine = (line: string): { names: string[]; slug: string } => {
  const [names, slug = ''] = line.split('=');
  return { names: names.split('|').map((item) => item.trim()).filter(Boolean), slug };
};

/**
 * 读取当前清单（缺配置时按空清单处理）
 * @returns {Promise<string[]>} 非空行列表
 */
const readLines = async (): Promise<string[]> => {
  const env = await readEnvConfigMap();
  return (env[CITY_MAP_KEY] ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
};

/**
 * 组装写入结果
 * @param {string[]} before - 写入前行列表
 * @param {string[]} after - 写入后行列表
 * @param {string[]} changed - 本次改动的行
 * @returns {ToolResult} 工具结果
 */
const buildResult = (before: string[], after: string[], changed: string[]): ToolResult => ({
  ok: true,
  data: {
    action: 'write',
    lines_before: before.length,
    lines_after: after.length,
    changed,
    seed_synced: syncRuntimeDataSeed(CITY_MAP_KEY, after.join('\n')),
  },
  summary: `已更新 CITY_SLUG_MAP（${before.length} 行 → ${after.length} 行）`,
});

/**
 * manage_city_slug 工具实现（城市别名按行维护）
 * @description CITY_SLUG_MAP 由取数脚本直接读库作为 channel 归一化表，整表长文本不适合塞进
 *   update_config 的 value；本工具按行 list / upsert / delete，复用同一份格式校验与种子回写，
 *   并列入 MUTATION_TOOLS，严格模式下自动建审批单。
 */
export const manageCitySlugTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const { action, aliases, slug } = parseParams(args);
    const lines = await readLines();
    if (action === 'list') {
      return { ok: true, data: { lines: lines.length, items: lines.slice(0, 100) }, summary: `CITY_SLUG_MAP 共 ${lines.length} 行` };
    }
    if (action !== 'upsert' && action !== 'delete') {
      return { ok: false, data: 'action 只能是 list / upsert / delete' };
    }
    if (aliases.length === 0 && !slug) return { ok: false, data: '请传 aliases（城市别名，逗号或竖线分隔）或 slug' };
    if (action === 'upsert' && (aliases.length === 0 || !slug)) {
      return { ok: false, data: 'upsert 需要同时传 aliases 与 slug' };
    }
    if (slug && !/^[a-z0-9-]+$/.test(slug)) return { ok: false, data: 'slug 只能用小写字母、数字与连字符' };

    const matched = lines.filter((line) => {
      const row = parseLine(line);
      return (slug && row.slug === slug) || row.names.some((name) => aliases.includes(name));
    });
    if (action === 'delete' && matched.length === 0) return { ok: false, data: '没有命中的城市别名行，无需删除' };
    const remaining = lines.filter((line) => !matched.includes(line));
    const next = action === 'upsert' ? [...remaining, `${aliases.join('|')}=${slug}`] : remaining;
    const text = next.join('\n');
    const invalid = validateRuntimeData(CITY_MAP_KEY, text);
    if (invalid) return { ok: false, data: invalid };
    if (text === lines.join('\n')) return { ok: false, data: '清单内容没有变化，无需写入' };

    await upsertEnvConfig({ [CITY_MAP_KEY]: text });
    return buildResult(lines, next, action === 'upsert' ? [`${aliases.join('|')}=${slug}`] : matched);
  },
};
