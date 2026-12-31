/**
 * AI Agent 工具层单测
 *
 * @description 不碰 LLM、不联网、不写文件，只测**纯逻辑与防御性边界**这层——
 *   对应 09-10 测试金字塔的第 ① 层，跑一次是秒级的，改工具时应当第一个跑它。
 *
 *   为什么不用测试框架：项目后端目前没有任何测试依赖（jest / vitest 都没装），
 *   为一个「不需要 mock、不需要并发、不需要覆盖率」的场景引入整套框架不划算。
 *   这里用 Node 内置的 `node:assert/strict` + 三十行 mini harness 解决，零新增依赖。
 *   等真的需要 mock / watch / 覆盖率时，再整体迁移到 vitest 也不迟。
 *
 * 覆盖的四类断言：
 *   1. 契约：工具注册、命名、schema 结构、权限码合法
 *   2. 权限：工具级 RBAC 过滤是否真的把无权工具挡在模型视野外
 *   3. 防御：非法入参必须被夹紧/拒绝，且失败要给出可恢复的引导（09-9 的防线）
 *   4. consent：副作用工具的意图摘录校验
 *
 * 用法（在 web/ 目录下）：
 *   npm run test:tools                        # 跑全部
 *   npm run test:tools -- --filter=query_logs # 只跑名字含该串的用例
 */

import dotenv from 'dotenv';
import path from 'path';

// 加载环境变量（必须在所有业务 import 之前）：技能说明书真源已改为数据库，单测需要先载入技能快照
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkConsent } from '@/utils/ai-chat/tools/_consent-guard';
import { ALL_TOOLS, getAvailableTools, buildToolDefinitions } from '@/utils/ai-chat/tools';
import { findTool } from '@/utils/ai-chat/tools/index';
import { initToolSchemas, getToolSchema, getToolRecord, listToolRecords } from '@/utils/ai-chat/tool-schemas';
import { queryLogsTool } from '@/utils/ai-chat/tools/query-logs-tool';
import { queryCacheTool } from '@/utils/ai-chat/tools/query-cache-tool';
import { translateTool } from '@/utils/ai-chat/tools/translate-tool';
import { loadSkillTool } from '@/utils/ai-chat/tools/load-skill-tool';
import { skillStoreTool } from '@/utils/ai-chat/tools/skill-store-tool';
import { manageSkillDocsTool } from '@/utils/ai-chat/tools/manage-skill-docs-tool';
import { manageNavigationTool } from '@/utils/ai-chat/tools/manage-navigation-tool';
import { getAiSkillDocRow } from '@/utils/database/ai-skill-docs';
import { manageGreetingsTool } from '@/utils/ai-chat/tools/manage-greetings-tool';
import { applyWrites, parseWrites } from '@/utils/ai-chat/tools/_greetings-write';
import { buildRerankMessages, parseRerankResult } from '@/utils/ai-chat/tool-rerank';
import { rankToolMatches, selectToolsByScenario } from '@/utils/ai-chat/tool-scope';
import type { ToolTriggerDoc } from '@/utils/ai-chat/tool-scope';
import { buildSystemPrompt } from '@/utils/ai-chat/system-prompt';
import { refreshAiPrompt } from '@/utils/ai-chat/persona-store';
import { queryProjectMapTool } from '@/utils/ai-chat/tools/query-project-map-tool';
import { readProjectFileTool } from '@/utils/ai-chat/tools/read-project-file-tool';
import {
  listSkillDocs,
  listSkillMetas,
  findSkillDoc,
  findSkillDocByTool,
  parseSkillFrontmatter,
  initAiSkillDocs,
} from '@/utils/ai-chat/skill-docs';
import { APPROVABLE_TOOLS, AI_CHAT_ENTRY_SOURCES, MUTATION_TOOLS, SIDE_EFFECT_TOOLS } from '@/types/ai-chat';
import { summarizeTraces } from '@/utils/ai-chat/trace-stats';
import { parseTraceRow } from '@/utils/ai-chat/trace-store';
import type { ChatMessage, ToolContext, ToolImpl, ToolImplementation, ToolResult } from '@/types/ai-chat';
import type { GreetingItem } from '@/types/greetings';

/**
 * 评测用「全权限」集合：由工具与技能文档声明的权限码推导，不再依赖本地枚举
 * @description 技能真源已改为 hp_ai_skill_docs，快照在 main() 里异步载入后才补齐技能侧权限码
 */
let ALL_PERMISSION_CODES: string[] = Array.from(new Set(
  Array.from(listToolRecords().values()).flatMap((record) => record.requiredPermissions),
));

/** 载入技能快照后，把技能声明的权限码并入全权限集合 */
const refreshPermissionCodes = (): void => {
  ALL_PERMISSION_CODES = Array.from(new Set([
    ...Array.from(listToolRecords().values()).flatMap((record) => record.requiredPermissions),
  ]));
};

// ──────────────────────────
// mini 测试框架
// ──────────────────────────

/** 单个用例的执行结果 */
interface TestResult {
  /** 用例名 */
  name: string;
  /** 通过 / 跳过 / 失败 */
  status: 'passed' | 'skipped' | 'failed';
  /** 失败原因或跳过原因 */
  message?: string;
}

/** 用例登记表 */
const registry: Array<{ name: string; fn: () => void | Promise<void> }> = [];
/** 跳过登记表（依赖运行环境的用例，登记时就知道跑不了） */
let skippedCount = 0;

/**
 * 注册一个用例
 * @param {string} name - 用例名（建议 `模块/断言点` 形式，便于 --filter）
 * @param {() => void | Promise<void>} fn - 用例体，抛异常即失败
 * @returns {void}
 */
const test = (name: string, fn: () => void | Promise<void>): void => {
  registry.push({ name, fn });
};

/**
 * 跳过一个用例（例如依赖真实日志文件存在）
 * @param {string} reason - 跳过原因
 * @returns {never} 抛出约定的 SKIP 标记，由执行器识别
 * @description 用异常做控制流，避免给每个用例都设计返回值
 */
const skip = (reason: string): never => {
  const err = new Error(reason);
  err.name = 'SkipError';
  throw err;
};

/**
 * 构造工具执行上下文
 * @param {string[]} permissions - 该「用户」拥有的权限码
 * @returns {ToolContext} 工具执行上下文
 */
const ctxWith = (permissions: string[]): ToolContext => ({
  userEmail: 'eval@helper.local',
  userPermissions: permissions,
});

/**
 * 调用工具并断言调用成功
 * @param {ToolImplementation} tool - 工具实现
 * @param {Record<string, unknown>} args - 入参
 * @param {string[]} [permissions] - 权限码，默认给全量
 * @returns {Promise<ToolResult>} 工具返回结果
 */
const invoke = async (tool: ToolImplementation, args: Record<string, unknown>, permissions?: string[]): Promise<ToolResult> => {
  return tool.invoke(args, ctxWith(permissions ?? ALL_PERMISSION_CODES));
};

/**
 * 断言工具调用失败，并返回失败信息原文
 * @param {ToolResult} result - 工具返回结果
 * @param {string} keyword - data 中应包含的关键词（确保失败信息「可恢复」而非一句废话）
 * @returns {string} 失败信息原文
 * @description 09-9 强调：失败要「给出引导」而不是「报错了」。
 *   所以这里不只断言 ok=false，还断言信息里带了下一步怎么做的线索
 */
const expectFailureWithHint = (result: ToolResult, keyword: string): string => {
  assert.equal(result.ok, false, '期望工具返回失败');
  const text = String(result.data ?? '');
  assert.ok(text.includes(keyword), `失败信息应包含「${keyword}」，实际：${text.slice(0, 80)}`);
  return text;
};

// ──────────────────────────
// 1. 契约：工具注册与 schema
// ──────────────────────────

test('registry/工具数量与去重', () => {
  assert.ok(ALL_TOOLS.length >= 20, `工具数量异常：${ALL_TOOLS.length}`);
  const names = ALL_TOOLS.map((t) => t.name);
  assert.equal(new Set(names).size, names.length, '存在重复注册的工具名');
});

test('registry/蛇形命名', () => {
  ALL_TOOLS.forEach((t) => {
    assert.match(t.name, /^[a-z][a-z0-9_]*$/, `工具名不符合蛇形规范：${t.name}`);
  });
});

test('registry/下划线内部模块未被注册成工具', () => {
  // _consent-guard.ts 是内部辅助模块，一旦被误当工具注册，LLM 会看到一个不该存在的函数
  assert.equal(findTool('checkConsent'), undefined, '内部模块不应出现在工具表里');
  assert.ok(!ALL_TOOLS.some((t) => t.name.startsWith('_')), '存在下划线开头的工具名');
});

test('registry/schema 结构合法', () => {
  ALL_TOOLS.forEach((t) => {
    assert.ok((getToolRecord(t.name)?.description ?? '').trim().length > 0, `${t.name} 的 description 为空，LLM 无法判断何时调用`);
    const schema = getToolSchema(t.name);
    assert.equal(schema?.type, 'object', `${t.name} 的 parameters.type 必须是 object`);
    assert.ok(schema?.properties, `${t.name} 缺少 properties`);
  });
});

test('registry/工具声明的权限码格式合法', () => {
  // 权限码真源在 hp_permissions；这里只拦明显拼错，最终是否放行由运行时查库比对决定
  const pattern = /^[a-z0-9-]+:[a-z0-9:-]+$/;
  ALL_TOOLS.forEach((t) => {
    (getToolRecord(t.name)?.requiredPermissions ?? []).forEach((p) => {
      assert.match(p, pattern, `${t.name} 引用了非法权限码：${p}`);
    });
  });
});

test('registry/buildToolDefinitions 输出符合 OpenAI 协议', () => {
  const defs = buildToolDefinitions(ALL_TOOLS);
  assert.equal(defs.length, ALL_TOOLS.length);
  defs.forEach((d, i) => {
    assert.equal(d.type, 'function');
    assert.equal(d.function.name, ALL_TOOLS[i].name);
    assert.ok(d.function.description.length > 0);
  });
});

// ──────────────────────────
// 2. 权限：工具级 RBAC
// ──────────────────────────

test('rbac/无权限用户只拿到免权限工具', () => {
  const tools = getAvailableTools([]);
  assert.ok(tools.length > 0, '免权限工具不应为空，否则对话完全不可用');
  tools.forEach((t) => {
    assert.ok(
      (getToolRecord(t.name)?.requiredPermissions ?? []).length === 0,
      `无权限用户不应看到 ${t.name}`,
    );
  });
});

test('rbac/按权限码精确放行', () => {
  const withLogs = getAvailableTools(['logs:view']);
  assert.ok(withLogs.some((t) => t.name === 'query_logs'), '有 logs:view 应能看到 query_logs');

  const withoutLogs = getAvailableTools(['rules:view']);
  assert.ok(!withoutLogs.some((t) => t.name === 'query_logs'), '无 logs:view 不应看到 query_logs');
});

test('rbac/无权限用户拿不到任何副作用工具', () => {
  // 这是 09-9 的硬防线：无权用户连工具定义都收不到，模型无从调用
  const tools = getAvailableTools([]);
  const sideEffect = tools.filter((t) => Object.prototype.hasOwnProperty.call(getToolSchema(t.name)?.properties ?? {}, 'user_consent_phrase'));
  assert.equal(sideEffect.length, 0, `无权限用户竟然能看到副作用工具：${sideEffect.map((t) => t.name).join(', ')}`);
});

test('rbac/副作用工具必须配置权限码', () => {
  // 副作用工具如果没有权限码兜底，就等于把「能不能推消息」完全交给提示词的软约束
  ALL_TOOLS.forEach((t) => {
    const isSideEffect = Object.prototype.hasOwnProperty.call(getToolSchema(t.name)?.properties ?? {}, 'user_consent_phrase');
    if (!isSideEffect) return;
    assert.ok(
      (getToolRecord(t.name)?.requiredPermissions ?? []).length > 0,
      `副作用工具 ${t.name} 必须配置 requiredPermissions 作为硬约束`,
    );
  });
});

// ──────────────────────────
// 3. consent 守卫
// ──────────────────────────

test('consent/缺失与空白一律拒绝', () => {
  assert.equal(checkConsent('', 'exec').ok, false);
  assert.equal(checkConsent('   ', 'push').ok, false);
});

test('consent/超长视为编造', () => {
  const tooLong = '帮'.repeat(101);
  const verdict = checkConsent(tooLong, 'exec');
  assert.equal(verdict.ok, false);
  assert.ok(!verdict.ok && verdict.reason.includes('100'), '失败信息应说明长度上限');
});

test('consent/正常摘录通过', () => {
  assert.equal(checkConsent('帮我把生日提醒脚本跑一下', 'exec').ok, true);
  assert.equal(checkConsent('帮'.repeat(100), 'push').ok, true, '恰好 100 字应通过');
});

// ──────────────────────────
// 4. 防御性边界（09-9 的防线要有测试锁住）
// ──────────────────────────

test('query_logs/未知 log_key 被拒绝且给出引导', async () => {
  const result = await invoke(queryLogsTool, { log_key: 'not_a_log' });
  expectFailureWithHint(result, '未知 log_key');
});

test('query_logs/路径穿越被拒绝', async () => {
  // 09-9 的核心论点：参数必须是枚举 + 夹紧，绝不能是自由路径
  const attacks = ['../../etc/passwd', '/etc/passwd', '../../../scripts/.env', '..%2f..%2fetc'];
  for (const attack of attacks) {
    const result = await invoke(queryLogsTool, { log_key: attack });
    expectFailureWithHint(result, '未知 log_key');
  }
});

test('query_logs/lines 超范围被夹紧', async () => {
  const listed = await invoke(queryLogsTool, {});
  if (!listed.ok) {
    skip(`日志来源清单不可用，跳过 lines 夹紧断言：${String(listed.data ?? '')}`);
  }
  const available = (listed.data as { available_logs?: Array<{ source: string }> }).available_logs ?? [];
  if (available.length === 0) {
    skip('库里尚无日志记录，夹紧断言需要真实日志才能观测');
  }

  const firstKey = available[0].source;
  const tooMany = await invoke(queryLogsTool, { log_key: firstKey, lines: 999999 });
  assert.equal(tooMany.ok, true, '夹紧后应正常返回，而不是报错');
  const data = tooMany.data as { lines?: number; content?: string };
  if (typeof data.lines !== 'number') {
    skip(`日志 ${firstKey} 尚未生成，无法观测 lines 夹紧结果`);
  }
  assert.equal(data.lines, 500, `lines 应夹紧到 500，实际 ${data.lines}`);

  const negative = await invoke(queryLogsTool, { log_key: firstKey, lines: -5 });
  assert.equal((negative.data as { lines?: number }).lines, 1, 'lines 为负应夹紧到下限 1');

  // 已知实现细节：`Number(args.lines) || 50` 用 falsy 回落，所以 0 被当成「没传」取默认 50，
  // 而负数走的是 Math.max 夹紧取 1。两者都是无意义入参，行为不一致但都无害，
  // 这里按现状锁定，避免将来有人「顺手改一下」却没意识到改的是哪条分支。
  const zero = await invoke(queryLogsTool, { log_key: firstKey, lines: 0 });
  assert.equal((zero.data as { lines?: number }).lines, 50, 'lines=0 走 falsy 回落到默认 50');
});

test('query_cache/不传 table 走清单模式', async () => {
  const result = await invoke(queryCacheTool, {});
  assert.equal(result.ok, true);
  assert.ok(result.summary && result.summary.length > 0, '清单模式应给出 summary');
  assert.ok(!('available_targets' in (result.data as object)), '收敛后不再暴露 target 清单');
});

test('query_cache/非法表名被拒绝且给引导', async () => {
  expectFailureWithHint(await invoke(queryCacheTool, { table: 'hp_holiday_data; DROP TABLE x' }), '表名不合法');
});

test('query_cache/list 模式按权限裁剪表清单', async () => {
  const result = await invoke(queryCacheTool, {});
  assert.equal(result.ok, true);
  const data = result.data as {
    available_tables?: Array<{ name: string; required_permission: string }>;
    table_count?: number;
    permission_scope?: { is_admin?: boolean };
    table_usage?: Record<string, string>;
  };
  assert.ok(Array.isArray(data.available_tables), '清单模式应返回 available_tables');
  assert.equal(data.table_count, data.available_tables.length, 'table_count 应与清单长度一致');
  assert.equal(data.permission_scope?.is_admin, false, '评测用户不是超管');
  assert.ok(data.table_usage?.permission, '应说明权限规则，便于 LLM 理解可见范围');
  const names = data.available_tables.map((t) => t.name);
  assert.ok(!names.includes('hp_verification_codes'), '高敏表不得进入清单');
  assert.ok(data.available_tables.every((t) => t.required_permission), '每张可见表都应标注所需权限码');
});

test('query_cache/敏感表与无权限表均给可恢复提示', async () => {
  const sensitive = expectFailureWithHint(
    await invoke(queryCacheTool, { table: 'hp_verification_codes' }), '敏感数据');
  assert.ok(sensitive.includes('清单模式'), '应告诉调用方去哪看可查表');

  const denied = await invoke(queryCacheTool, { table: 'hp_holiday_data' }, []);
  const text = expectFailureWithHint(denied, 'cache:view');
  assert.ok(text.includes('无权查询') && text.includes('当前可查表'), '无权时应给出权限码与可查表');
});

test('query_cache/通用查表返回分页与脱敏元信息', async () => {
  const result = await invoke(queryCacheTool, { table: 'hp_holiday_data', limit: 2 });
  assert.equal(result.ok, true, `查表应成功：${String(result.data).slice(0, 120)}`);
  const data = result.data as {
    table?: string; rows?: unknown[]; limit?: number; offset?: number;
    has_more?: boolean; next_offset?: number | null; masked_columns?: string[];
  };
  assert.equal(data.table, 'hp_holiday_data');
  assert.equal(data.limit, 2, 'limit 应生效');
  assert.equal(data.offset, 0, 'offset 默认 0');
  assert.ok(Array.isArray(data.rows) && data.rows.length <= 2, '返回行数不得超过 limit');
  assert.equal(typeof data.has_more, 'boolean');
  assert.ok(Array.isArray(data.masked_columns), '应给出脱敏字段清单');
  if (data.has_more) assert.equal(data.next_offset, 2, '翻页游标应为 offset + limit');
});

test('query_cache/敏感列脱敏且不误伤普通列', async () => {
  const models = await invoke(queryCacheTool, { table: 'hp_ai_model_configs', limit: 3 }, ['ai-models:view']);
  assert.equal(models.ok, true);
  const modelData = models.data as { returned?: number; rows?: Record<string, unknown>[]; masked_columns?: string[] };
  if ((modelData.returned ?? 0) > 0) {
    assert.ok(modelData.masked_columns?.includes('api_key'), 'api_key 应脱敏');
    assert.ok(!modelData.masked_columns?.includes('max_tokens'), 'max_tokens 不应被 token 规则误伤');
    assert.equal(modelData.rows?.[0]?.api_key, '***（已脱敏）');
  }

  const hooks = await invoke(queryCacheTool, { table: 'hp_webhooks', limit: 3 }, ['webhook:view']);
  assert.equal(hooks.ok, true);
  const hookData = hooks.data as { returned?: number; rows?: Record<string, unknown>[] };
  if ((hookData.returned ?? 0) > 0) {
    assert.equal(hookData.rows?.[0]?.url, '***（已脱敏）', 'webhook 地址列可能带密钥，必须脱敏');
  }
});

test('query_cache/keyword 只在本页过滤且给出可恢复提示', async () => {
  const result = await invoke(queryCacheTool, { table: 'hp_greetings', keyword: '不存在的祝福语XYZ', limit: 5 }, ['greetings:view']);
  assert.equal(result.ok, true);
  const data = result.data as { fetched?: number; returned?: number; hint?: string; keyword?: string };
  assert.equal(data.keyword, '不存在的祝福语xyz', 'keyword 归一化后小写，匹配大小写不敏感');
  assert.ok((data.fetched ?? 0) >= (data.returned ?? 0), '返回行数不应超过本页取回行数');
  assert.equal(data.returned, 0, '本页无匹配时返回空行');
  assert.ok(data.hint?.includes('本页无匹配'), 'hint 应提示可翻页或加大 limit');
});

test('query_cache/配置密钥值脱敏且键名保留', async () => {
  const result = await invoke(queryCacheTool, { table: 'hp_env_config', limit: 10 }, ['config:view']);
  assert.equal(result.ok, true);
  const data = result.data as { rows?: Record<string, unknown>[]; masked_columns?: string[] };
  assert.ok(data.masked_columns?.includes('env_value'), '密钥值应脱敏');
  if ((data.rows?.length ?? 0) > 0) {
    assert.ok(data.rows?.[0]?.env_key, 'env_key 应保留，否则模型无法回答配置了什么');
    assert.ok(!data.masked_columns?.includes('env_key'), '键名不应被脱敏');
  }
});

test('query_cache/身份视图收敛到本人', async () => {
  const result = await invoke(queryCacheTool, { table: 'hp_v_user_info' }, []);
  assert.equal(result.ok, true, '身份视图只需登录态，无需权限码');
  const data = result.data as { self_only?: boolean; required_permission?: string; hint?: string };
  assert.equal(data.self_only, true);
  assert.equal(data.required_permission, 'login');
  assert.ok(data.hint?.includes('没有本人记录'), '本人无记录时要给明确反馈');
});

test('query_cache/系统公告按 messages:view 放行', async () => {
  const denied = await invoke(queryCacheTool, { table: 'hp_announcements' }, []);
  expectFailureWithHint(denied, 'messages:view');

  const ok = await invoke(queryCacheTool, { table: 'hp_announcements' }, ['messages:view']);
  assert.equal(ok.ok, true);
  const data = ok.data as { table?: string; required_permission?: string; rows?: Record<string, unknown>[] };
  assert.equal(data.table, 'hp_announcements');
  assert.equal(data.required_permission, 'messages:view');
  assert.ok(Array.isArray(data.rows));
});

test('query_cache/二进制列只回字节数', async () => {
  const result = await invoke(queryCacheTool, { table: 'hp_card_images', limit: 2 }, ['cache:view']);
  assert.equal(result.ok, true);
  const data = result.data as { rows?: Record<string, unknown>[]; truncated_columns?: string[] };
  assert.ok(data.truncated_columns?.includes('image_data'), 'image_data 应标记隐藏');
  (data.rows ?? []).forEach((row) => {
    assert.ok(typeof row.image_data === 'string', '图片本体不得返回 Buffer');
    assert.ok(String(row.image_data).includes('已隐藏'), '应给出隐藏提示');
  });
});

test('query_cache/按用户的表非超管只暴露本人行', async () => {
  for (const table of ['hp_user_appearance', 'hp_ai_chat_skins', 'hp_user_push_preferences', 'hp_ai_run_traces']) {
    const result = await invoke(queryCacheTool, { table }, ['ai-chat:view', 'messages:view']);
    assert.equal(result.ok, true, `${table} 应可查`);
    const data = result.data as { self_only?: boolean; rows?: Record<string, unknown>[] };
    assert.equal(data.self_only, true, `${table} 应收敛到本人`);
    assert.equal(data.rows?.length, 0, '评测邮箱在库中没有本人记录，不应看到他人数据');
  }
});

test('query_cache/清单精简且 keyword 可缩小清单', async () => {
  const all = await invoke(queryCacheTool, {});
  const allData = all.data as {
    available_tables?: Record<string, unknown>[]; table_count?: number; total_visible_tables?: number;
  };
  assert.ok(allData.available_tables?.every((t) => !('type' in t) && !('approx_rows' in t)), '清单不应带表元数据');
  assert.equal(allData.total_visible_tables, allData.table_count, '不带 keyword 时列出全部可见表');

  const filtered = await invoke(queryCacheTool, { keyword: 'holiday' });
  const data = filtered.data as {
    available_tables?: Array<{ name: string }>; table_count?: number; total_visible_tables?: number;
  };
  assert.ok((data.table_count ?? 0) < (allData.table_count ?? 0), 'keyword 应缩小清单');
  assert.equal(data.total_visible_tables, allData.total_visible_tables, '可见表总数不受 keyword 影响');
  assert.ok(data.available_tables?.some((t) => t.name === 'hp_holiday_data'), '应命中节假日表');
});

test('query_cache/columns 只取所需列并拒绝非法列名', async () => {
  const result = await invoke(queryCacheTool, { table: 'hp_holiday_data', columns: ['date_key', 'name'], limit: 5 });
  assert.equal(result.ok, true);
  const data = result.data as {
    columns?: string[]; available_columns?: string[]; rows?: Record<string, unknown>[];
  };
  assert.deepEqual(data.columns, ['date_key', 'name'], '结果应标明本次返回的列');
  assert.ok(data.available_columns?.includes('is_holiday'), '应给出全表列名供下一轮精确选列');
  assert.ok(data.rows?.every((row) => Object.keys(row).length === 2), '每行只应包含指定列');

  const bad = expectFailureWithHint(
    await invoke(queryCacheTool, { table: 'hp_holiday_data', columns: ['date_key; DROP'] }), '列名不存在');
  assert.ok(bad.includes('可用列'), '非法列名应给出可用列清单');
  expectFailureWithHint(
    await invoke(queryCacheTool, {
      table: 'hp_holiday_data',
      columns: Array.from({ length: 11 }, (_, i) => `col${i}`),
    }), '最多');
});

test('query_cache/单次结果按体积上限截断并给续查游标', async () => {
  const result = await invoke(queryCacheTool, { table: 'hp_holiday_data', limit: 100 });
  assert.equal(result.ok, true);
  const data = result.data as {
    rows?: Record<string, unknown>[]; fetched?: number; next_offset?: number | null;
    truncated_by_budget?: boolean; hint?: string;
  };
  assert.ok(JSON.stringify(data.rows ?? []).length <= 6500, '行数据应落在体积预算内');
  assert.equal(data.truncated_by_budget, true, '整表一次取回时应按体积上限截断');
  assert.equal(data.next_offset, data.fetched, '续查游标应指向未返回的第一行');
  assert.ok(data.hint?.includes('columns') && data.hint?.includes('next_offset'), 'hint 应给出恢复路径');

  const lean = await invoke(queryCacheTool, { table: 'hp_holiday_data', limit: 100, columns: ['date_key', 'name'] });
  const leanData = lean.data as { truncated_by_budget?: boolean; returned?: number };
  assert.equal(leanData.truncated_by_budget, false, '只取所需列应一次拿全，无需翻页');
  assert.ok((leanData.returned ?? 0) > (data.rows?.length ?? 0), '列裁剪后单次可返回更多行');
});

test('translate/空文本被拒绝', async () => {
  const result = await invoke(translateTool, { text: '   ' });
  expectFailureWithHint(result, '缺少待翻译内容');
});

test('translate/超长文本被拒绝且不发起网络请求', async () => {
  // 超长时必须在 fetch 之前就返回，否则白白消耗一次外部调用
  const result = await invoke(translateTool, { text: 'a'.repeat(501) });
  const text = expectFailureWithHint(result, '500');
  assert.ok(text.includes('分段'), '失败信息应告诉调用方怎么恢复');
});

// ──────────────────────────
// 5. md 技能（load_skill）
// ──────────────────────────

test('skill-docs/frontmatter 解析与无 frontmatter 兜底', () => {
  const raw = [
    '---',
    'name: demo',
    'description: 一句话说明',
    'effect: read',
    '---',
    '',
    '# 标题',
    '正文内容',
  ].join('\n');
  const { front, body } = parseSkillFrontmatter(raw);
  assert.equal(front.name, 'demo');
  assert.equal(front.effect, 'read');
  assert.ok(body.startsWith('# 标题'), '正文应已剥离 frontmatter');
  assert.ok(!body.includes('---'), '正文里不应残留 frontmatter 分隔符');

  // 技能文档写错了不该让 Agent 挂掉：解析不出 frontmatter 就整篇当正文
  const plain = parseSkillFrontmatter('# 没有 frontmatter\n正文');
  assert.deepEqual(plain.front, {});
  assert.ok(plain.body.startsWith('# 没有 frontmatter'));
});

test('skill-docs/技能索引合法', () => {
  const docs = listSkillDocs();
  if (docs.length === 0) skip('数据库里尚未配置任何 md 技能');

  docs.forEach((d) => {
    assert.ok(d.name.length > 0, '技能名不能为空');
    assert.ok(['read', 'action', 'mutation'].includes(d.effect), `非法 effect：${d.effect}`);
    assert.ok(d.body.length > 0, `${d.name} 正文为空`);
    assert.ok(d.description.length > 0, `${d.name} 缺少 description，贾维斯无法判断何时加载`);
  });

  const metas = listSkillMetas();
  assert.equal(metas.length, docs.length, '技能索引应覆盖全部技能');
});

test('load_skill/不传 name 返回清单', async () => {
  const result = await invoke(loadSkillTool, {});
  assert.equal(result.ok, true);
  const data = result.data as { skills?: unknown[] };
  assert.ok(Array.isArray(data.skills), '清单模式应返回 skills 数组');
});

test('load_skill/未知技能名回吐可用清单', async () => {
  const result = await invoke(loadSkillTool, { name: 'no-such-skill' });
  const text = expectFailureWithHint(result, '未找到可加载的技能');
  if (listSkillDocs().length > 0) {
    assert.ok(text.includes('可用'), '未命中时应列出可用技能名，便于自我纠正');
  }
});

test('load_skill/正文剥离 frontmatter', async () => {
  const doc = listSkillDocs()[0];
  if (!doc) { skip('数据库里尚未配置任何 md 技能'); return; }
  const ok = await invoke(loadSkillTool, { name: doc.name });
  assert.equal(ok.ok, true, `应能加载 ${doc.name}`);
  const data = ok.data as { content?: string };
  assert.ok(data.content && data.content.length > 0, '应返回技能正文');
  assert.ok(!data.content.startsWith('---'), '下发的正文不应包含 frontmatter');
});

test('load_skill/技能名大小写与连字符容错', async () => {
  const docs = listSkillDocs();
  if (docs.length === 0) skip('尚未配置任何 md 技能');
  const fuzzy = docs[0].name.replace(/-/g, '_').toUpperCase();
  assert.ok(findSkillDoc(fuzzy), `技能名应忽略大小写与连字符差异：${fuzzy}`);
});

test('skill-docs/frontmatter 解析 tools 声明', () => {
  const raw = ['---', 'name: demo', 'description: 一句话', 'tools:', '  - query_cache', '  - manage_rule', '---', '', '正文'].join('\n');
  const { front } = parseSkillFrontmatter(raw);
  assert.deepEqual(front.tools, ['query_cache', 'manage_rule']);
});

test('skill-docs/tools 声明必须是真实存在的工具', () => {
  // 技能里拼错工具名不会报错，只会让「按工具反查」永远落空——和拼错权限码同属静默故障
  const known = new Set(ALL_TOOLS.map((t) => t.name));
  listSkillDocs().forEach((d) => {
    d.tools.forEach((tool) => {
      assert.ok(known.has(tool), `技能 ${d.name} 声明了不存在的工具：${tool}`);
    });
  });
});

test('skill-docs/按工具名反查技能', () => {
  if (listSkillDocs().length === 0) skip('尚未配置任何 md 技能');
  const rule = findSkillDocByTool('create_rule');
  assert.ok(rule, 'create_rule 应能反查到声明它的技能');
  assert.ok(rule.tools.includes('create_rule'), '反查结果必须声明该工具');

  // 收敛后每个工具只在一个技能里声明；反查契约是「返回的技能确实声明了该工具」，
  // 而不是绑定某一个技能名
  const push = findSkillDocByTool('send_wecom_message');
  assert.ok(push, 'send_wecom_message 应能反查到声明它的技能');
  assert.ok(push.tools.includes('send_wecom_message'), '反查结果必须声明该工具');

  assert.equal(findSkillDocByTool('no_such_tool'), undefined, '未声明的工具不应反查到技能');
});

// ──────────────────────────
// 5c. 技能库：安装 / 卸载
// ──────────────────────────

test('skill-store/技能库清单与未知技能保护', async () => {
  const ctx: ToolContext = { userEmail: 'test@local', userPermissions: ALL_PERMISSION_CODES, viaApproval: true };
  const listed = await skillStoreTool.invoke({ action: 'list' }, ctx);
  assert.equal(listed.ok, true);
  const data = listed.data as { total: number };
  assert.ok(data.total > 0, '技能库里应有技能');
  const missing = await skillStoreTool.invoke({ action: 'uninstall', name: 'no-such-skill' }, ctx);
  assert.equal(missing.ok, false, '不存在的技能不能卸载');
});

test('skill-store/安装后进入技能索引，卸载后移除', async () => {
  const ctx: ToolContext = { userEmail: 'test@local', userPermissions: ALL_PERMISSION_CODES, viaApproval: true };
  const name = 'query_pages';
  try {
    const removed = await skillStoreTool.invoke({ action: 'uninstall', name }, ctx);
    assert.equal(removed.ok, true, '可卸载技能应停用成功');
    assert.ok(!listSkillDocs().some((d) => d.name === name), '卸载后应从技能索引移除');

    const installed = await skillStoreTool.invoke({ action: 'install', name }, ctx);
    assert.equal(installed.ok, true, '重新安装应成功');
    assert.ok(listSkillDocs().some((d) => d.name === name), '安装后应回到技能索引');
  } finally {
    await skillStoreTool.invoke({ action: 'install', name }, ctx);
  }
});

// ──────────────────────────
// 5d. 技能说明书改正文：审批守卫与防御
// ──────────────────────────

test('manage-skill-docs/action 必填且只认 create / update', async () => {
  expectFailureWithHint(await invoke(manageSkillDocsTool, {}), 'action 必须是');
  expectFailureWithHint(
    await invoke(manageSkillDocsTool, { action: 'delete', name: 'query_pages' }), 'action 必须是',
  );
});

test('manage-skill-docs/create 同样必须走审批', async () => {
  const text = expectFailureWithHint(
    await invoke(manageSkillDocsTool, { action: 'create', name: 'x', description: 'x', content: '# x' }),
    '必须走人工审批',
  );
  assert.ok(text.includes('manage_skill_docs') && text.includes('action="create"'), '应指向新工具与对应 action');
});

test('manage-skill-docs/必须走审批且审批人需 ai-skill-docs:edit', async () => {
  const args = { name: 'query_pages', description: '查页面', content: '# query_pages' };
  const approved: ToolContext = {
    userEmail: 'test@local', userPermissions: ALL_PERMISSION_CODES, viaApproval: true,
  };
  expectFailureWithHint(
    await invoke(manageSkillDocsTool, { action: 'update', ...args }), '必须走人工审批',
  );
  expectFailureWithHint(
    await manageSkillDocsTool.invoke({ action: 'update', ...args }, { ...approved, userPermissions: [] }), 'ai-skill-docs:edit',
  );
  expectFailureWithHint(await manageSkillDocsTool.invoke({ action: 'update' }, approved), 'name 必填');
  expectFailureWithHint(
    await manageSkillDocsTool.invoke({ action: 'update', ...args, name: 'no_such_skill' }, approved), '不存在',
  );
});

test('manage-skill-docs/只改两列并刷新快照', async () => {
  const ctx: ToolContext = {
    userEmail: 'test@local', userPermissions: ALL_PERMISSION_CODES, viaApproval: true,
  };
  const name = 'query_pages';
  const origin = await getAiSkillDocRow(name);
  assert.ok(origin, '测试前置：query_pages 说明书应存在');
  expectFailureWithHint(
    await manageSkillDocsTool.invoke({ action: 'update', name, description: origin.description, content: origin.content }, ctx),
    '没有变化',
  );
  const nextContent = `${origin.content}\n\n<!-- eval: manage_skill_docs -->`;
  try {
    const written = await manageSkillDocsTool.invoke(
      { action: 'update', name, description: origin.description, content: nextContent }, ctx,
    );
    assert.equal(written.ok, true, '审批上下文应能写入');
    const data = written.data as { name: string; bytes: number };
    assert.equal(data.name, name);
    assert.ok(data.bytes > 0, '应回报正文字节数');
    const row = await getAiSkillDocRow(name);
    assert.equal(row?.content, nextContent.trim(), '正文应更新');
    assert.equal(row?.description, origin.description, '一句话说明未被改动');
    assert.equal(row?.effect, origin.effect, '副作用等级不变');
    assert.deepEqual(row?.tools, origin.tools, '工具清单不变');
  } finally {
    await manageSkillDocsTool.invoke(
      { action: 'update', name, description: origin.description, content: origin.content }, ctx,
    );
  }
});

// ──────────────────────────
// 5e. 导航写能力下沉到贾维斯：审批守卫与引用校验
// ──────────────────────────

/** 审批通过的执行上下文（工具自身仍会二次校验 config:edit） */
const NAV_APPROVED_CTX: ToolContext = {
  userEmail: 'test@local', userPermissions: ['config:edit'], viaApproval: true,
};

test('manage-navigation/必须走审批且审批人需 config:edit', async () => {
  const args = { action: 'update', target: 'item', key: 'ai-cost', inMenu: true };
  expectFailureWithHint(await invoke(manageNavigationTool, args), '必须走人工审批');
  expectFailureWithHint(
    await manageNavigationTool.invoke(args, { ...NAV_APPROVED_CTX, userPermissions: [] }),
    'config:edit',
  );
  expectFailureWithHint(
    await manageNavigationTool.invoke({ ...args, action: 'nope' }, NAV_APPROVED_CTX), '未知 action',
  );
  expectFailureWithHint(
    await manageNavigationTool.invoke({ ...args, target: 'nope' }, NAV_APPROVED_CTX), '未知 target',
  );
  expectFailureWithHint(
    await manageNavigationTool.invoke({ action: 'update', target: 'item' }, NAV_APPROVED_CTX), 'key 必填',
  );
  expectFailureWithHint(
    await manageNavigationTool.invoke({ action: 'delete', target: 'item', key: 'navigation-admin' }, NAV_APPROVED_CTX),
    '禁止删除',
  );
});

test('manage-navigation/标识与引用校验给可恢复提示', async () => {
  expectFailureWithHint(
    await manageNavigationTool.invoke({ action: 'update', target: 'group', key: 'no_such_group' }, NAV_APPROVED_CTX),
    '标识不存在',
  );
  expectFailureWithHint(
    await manageNavigationTool.invoke({ action: 'create', target: 'group', key: 'features', labelKey: 'x' }, NAV_APPROVED_CTX),
    '标识已存在',
  );
  expectFailureWithHint(
    await manageNavigationTool.invoke({
      action: 'create', target: 'item', key: 'eval_nav_page', path: '/eval-nav-page',
      labelKey: 'menu.evalNavPage', groupKey: 'no_such_group',
    }, NAV_APPROVED_CTX),
    '菜单分组不存在',
  );
  expectFailureWithHint(
    await manageNavigationTool.invoke({
      action: 'create', target: 'item', key: 'eval_nav_page', path: '/eval-nav-page',
      labelKey: 'menu.evalNavPage', permissionCode: 'no-such:permission',
    }, NAV_APPROVED_CTX),
    '权限码不存在',
  );
});

test('manage-navigation/登记 mutation 说明书与审批清单', () => {
  const record = getToolRecord('manage_navigation');
  assert.equal(findSkillDocByTool('manage_navigation')?.effect, 'mutation', '应登记为 mutation 说明书');
  assert.ok(record?.description.includes('审批'), '说明应写清审批边界');
  assert.deepEqual(record?.requiredPermissions, ['config:edit']);
  assert.ok(MUTATION_TOOLS.includes('manage_navigation'), '严格模式应自动建单');
  assert.ok(SIDE_EFFECT_TOOLS.includes('manage_navigation'), '应串行执行');
  assert.ok(APPROVABLE_TOOLS.includes('manage_navigation'), '应允许显式挂审批');
  const schema = getToolSchema('manage_navigation');
  assert.deepEqual(schema?.required, ['action', 'target', 'key']);
});

// ──────────────────────────
// 6. 项目结构与源码（让贾维斯看懂这个项目）
// ──────────────────────────

test('project_map/顶层概览返回各目录规模', async () => {
  const result = await invoke(queryProjectMapTool, {});
  assert.equal(result.ok, true);
  const data = result.data as { entries: Array<{ path: string; type: string }>; total: number };
  assert.ok(data.total > 0, '顶层概览不应为空');
  const paths = data.entries.map((e) => e.path);
  ['scripts', 'web', 'sql'].forEach((p) => {
    assert.ok(paths.includes(p), `顶层概览应包含 ${p}`);
  });
});

test('project_map/按路径与关键词查询', async () => {
  const byPath = await invoke(queryProjectMapTool, { path: 'scripts', type: 'file', limit: 10 });
  assert.equal(byPath.ok, true);
  assert.ok((byPath.data as { total: number }).total > 0, 'scripts 下应有脚本文件');

  const miss = await invoke(queryProjectMapTool, { path: 'no/such/dir' });
  const text = expectFailureWithHint(miss, '没有匹配的条目');
  assert.ok(text.includes('顶层概览'), '查不到时应引导先看顶层概览');
});

test('read_project_file/路径穿越一律拒绝', async () => {
  const attacks = ['../../etc/passwd', '/etc/passwd', '../../../web/.env', 'scripts/../../etc/hosts'];
  for (const attack of attacks) {
    const result = await invoke(readProjectFileTool, { path: attack });
    assert.equal(result.ok, false, `路径穿越必须被拒绝：${attack}`);
  }
});

test('read_project_file/敏感文件与后缀被拒绝', async () => {
  const forbidden = ['web/.env', '.cache/rbac.json', 'web/.cache/x.json'];
  for (const p of forbidden) {
    const result = await invoke(readProjectFileTool, { path: p });
    assert.equal(result.ok, false, `敏感路径必须被拒绝：${p}`);
  }
});

test('read_project_file/正常读取带行号且可分段', async () => {
  const result = await invoke(readProjectFileTool, { path: 'scripts/reminder_daemon.sh', limit: 5 });
  assert.equal(result.ok, true, '白名单内的脚本应可读');
  const data = result.data as { total_lines: number; from_line: number; to_line: number; content: string };
  assert.equal(data.from_line, 1);
  assert.ok(data.total_lines > 5, '该文件应有多行');
  assert.match(data.content, /^1\t/, '内容应带行号前缀');

  const second = await invoke(readProjectFileTool, { path: 'scripts/reminder_daemon.sh', offset: 10, limit: 5 });
  assert.equal((second.data as { from_line: number }).from_line, 10, 'offset 应生效');
});

test('read_project_file/目录与不存在文件给出可恢复引导', async () => {
  const dir = await invoke(readProjectFileTool, { path: 'docs' });
  expectFailureWithHint(dir, 'query_project_map');

  const missing = await invoke(readProjectFileTool, { path: 'scripts/not_exist.sh' });
  expectFailureWithHint(missing, 'query_project_map');
});

// ──────────────────────────
// 执行器
// ──────────────────────────

/**
 * 执行全部用例并打印结果
 * @param {string} filter - 只跑名字包含该串的用例
 * @returns {Promise<TestResult[]>} 用例结果列表
 * @description 串行执行：用例里有真实文件读取，并发意义不大且会互相干扰
 */
const runAll = async (filter: string): Promise<TestResult[]> => {
  const results: TestResult[] = [];
  for (const item of registry) {
    if (filter && !item.name.includes(filter)) continue;
    try {
      await item.fn();
      results.push({ name: item.name, status: 'passed' });
      process.stdout.write(`✓ ${item.name}\n`);
    } catch (err) {
      const error = err as Error;
      if (error.name === 'SkipError') {
        results.push({ name: item.name, status: 'skipped', message: error.message });
        process.stdout.write(`○ ${item.name}  （跳过：${error.message}）\n`);
        continue;
      }
      results.push({ name: item.name, status: 'failed', message: error.message });
      process.stdout.write(`✗ ${item.name}\n    ${error.message}\n`);
    }
  }
  return results;
};

// ──────────────────────────
// N. 高德地图工具：契约与入参防御（不发真实网络请求）
// ──────────────────────────

/** 新增的地图类工具名（与 tools/ 下的实现一一对应） */
const AMAP_TOOL_NAMES = ['amap_search', 'amap_route', 'amap_static_map'];

test('amap/新工具已注册且 schema 完整', () => {
  AMAP_TOOL_NAMES.forEach((name) => {
    const tool = findTool(name);
    assert.ok(tool, `工具 ${name} 未注册`);
    assert.ok((getToolRecord(name)?.description ?? '').length > 20, `${name} 的 description 过短，LLM 无法判断何时调用`);
    const props = getToolSchema(name)?.properties ?? {};
    assert.ok(Object.keys(props).length > 0, `${name} 缺少参数定义`);
  });
});

test('amap/新工具内部模块未被注册成工具', () => {
  assert.equal(findTool('amapShared'), undefined, '内部共享模块不应出现在工具表里');
  assert.ok(!ALL_TOOLS.some((t) => t.name.startsWith('_')), '存在下划线开头的工具名');
});

/**
 * 需要高德 Key 的参数防御用例：未配置时跳过，避免把断言变成环境检查
 * @description 高德工具先校验 AMAP_KEY 再校验入参，CI / 本地无 Key 时这些提示不可达
 */
const requireAmapKey = (): void => {
  if (!process.env.AMAP_KEY?.trim()) skip('未配置 AMAP_KEY');
};

test('amap_search/action 非法时给可恢复提示', async () => {
  const tool = findTool('amap_search');
  assert.ok(tool);
  const text = expectFailureWithHint(await invoke(tool, {}), 'action 必须是');
  assert.ok(text.includes('geocode') && text.includes('poi'), '应列出可用动作');
});

test('amap_search/geocode 缺少入参或坐标非法时给可恢复提示', async () => {
  requireAmapKey();
  const tool = findTool('amap_search');
  assert.ok(tool);
  expectFailureWithHint(await invoke(tool, { action: 'geocode' }), 'address');
  // 传非坐标字符串：应被拦下而不是打接口
  expectFailureWithHint(await invoke(tool, { action: 'geocode', location: '深圳北站' }), '经度,纬度');
});

test('amap_search/inputtips 与 district 缺少关键字时给可恢复提示', async () => {
  requireAmapKey();
  const tool = findTool('amap_search');
  assert.ok(tool);
  expectFailureWithHint(await invoke(tool, { action: 'inputtips', city: '深圳' }), 'keywords');
  expectFailureWithHint(await invoke(tool, { action: 'district' }), 'keywords');
});

test('amap_static_map/缺少位置或尺寸格式非法时给可恢复提示', async () => {
  requireAmapKey();
  const tool = findTool('amap_static_map');
  assert.ok(tool);
  expectFailureWithHint(await invoke(tool, {}), 'location');
  expectFailureWithHint(await invoke(tool, { location: '113.93,22.53', size: '600x400' }), '宽*高');
});

test('amap_static_map/图片地址走本站代理且不泄露 Key', async () => {
  const tool = findTool('amap_static_map');
  assert.ok(tool);
  // 传坐标：不触发地理编码联网请求，只拼代理地址
  const res = await invoke(tool, { location: '113.93,22.53' });
  if (!res.ok) skip(`未配置 AMAP_KEY（${String(res.data).slice(0, 40)}）`);
  const url = String((res.data as { image_url?: string }).image_url ?? '');
  assert.ok(url.startsWith('/api/amap-static-map'), `应返回本站代理地址，实际：${url}`);
  assert.ok(!url.includes('key='), '图片地址里不应出现 key（否则泄露 AMAP_KEY）');
  assert.ok(!url.includes('restapi.amap.com'), '不应直接引用高德域名');
});

// ──────────────────────────
// manage_greetings：任意分组 / 批量写入的纯逻辑与硬约束
// ──────────────────────────

/** 祝福语写入演算用的两条现有条目（立春 + 一条生日模板） */
const greetingFixture = (): GreetingItem[] => [
  { id: 'solar_terms::立春', group: 'solar_terms', name: '立春', content: '旧内容' },
  { id: 'birthday::0', group: 'birthday', name: '', content: '生日快乐' },
];

test('manage_greetings/契约：登记 mutation 说明书但不自动建审批单', () => {
  assert.ok(findTool('manage_greetings'), 'manage_greetings 未注册');
  assert.deepEqual(getToolRecord('manage_greetings')?.requiredPermissions, ['greetings:edit']);
  const props = getToolSchema('manage_greetings')?.properties ?? {};
  ['action', 'items', 'group', 'content', 'user_consent_phrase'].forEach((key) => {
    assert.ok(key in props, `参数 schema 缺少 ${key}`);
  });
  assert.ok(SIDE_EFFECT_TOOLS.includes('manage_greetings'), '应列入串行执行的副作用工具');
  assert.ok(!MUTATION_TOOLS.includes('manage_greetings'), '内容编辑不应被严格模式强制建单');
});

test('manage_greetings/无编辑权限或缺少 consent 直接拒绝', async () => {
  const args = {
    group: 'solar_terms', name: '立春', content: '新内容', user_consent_phrase: '更新系统的立春祝福语',
  };
  expectFailureWithHint(await invoke(manageGreetingsTool, args, ['greetings:view']), 'greetings:edit');
  expectFailureWithHint(await invoke(manageGreetingsTool, { ...args, user_consent_phrase: '' }, ['greetings:edit']), 'user_consent_phrase');
});

test('manage_greetings/upsert 一次改 / 加任意分组且保留换行原文', () => {
  const threeLines = '立春风暖，万物启新。\n愿你眼里有春色。\n新的一年，日日都有好光景。';
  const parsed = parseWrites({
    action: 'upsert',
    items: [
      { group: 'solar_terms', name: '立春', content: threeLines },
      { group: 'special_days', name: '测试日', content: '## 标题\n\n正文' },
      { group: 'birthday', content: '新模板' },
    ],
    user_consent_phrase: '更新系统的立春祝福语',
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const applied = applyWrites(greetingFixture(), parsed.value.writes);
  assert.equal(applied.ok, true);
  if (!applied.ok) return;
  assert.equal(applied.value.items.length, 4);
  assert.deepEqual(applied.value.changes.map((c) => c.action), ['updated', 'created', 'created']);
  assert.equal(applied.value.items.find((i) => i.id === 'solar_terms::立春')?.content, threeLines);
  assert.equal(applied.value.items.find((i) => i.id === 'special_days::测试日')?.content, '## 标题\n\n正文');
  assert.equal(applied.value.items.find((i) => i.id === 'birthday::1')?.content, '新模板');
});

test('manage_greetings/顶层公共字段可作为 items 元素的缺省值', () => {
  // 回归：审批单把 group 写在顶层、name / content 放在 items 里，通过后执行报 items[0] group 非法
  const approvalArgs = {
    action: 'upsert',
    group: 'solar_terms',
    items: [{ name: '立春', content: '立春风暖，万物启新。\n愿你眼里有春色。\n新的一年，日日都有好光景。' }],
    user_consent_phrase: '更新系统的立春祝福语，按照三行的格式操作',
  };
  const parsed = parseWrites(approvalArgs);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.value.writes[0].group, 'solar_terms');
  const applied = applyWrites(greetingFixture(), parsed.value.writes);
  assert.equal(applied.ok, true);
  if (!applied.ok) return;
  assert.equal(applied.value.items.find((i) => i.id === 'solar_terms::立春')?.content, approvalArgs.items[0].content);

  // 多条批量共享顶层 group，元素显式给了分组时以元素为准
  const mixed = parseWrites({
    action: 'upsert',
    group: 'solar_terms',
    items: [
      { name: '雨水', content: '雨水将至' },
      { group: 'birthday', content: '岁岁常欢愉' },
    ],
  });
  assert.equal(mixed.ok, true);
  if (!mixed.ok) return;
  assert.deepEqual(mixed.value.writes.map((w) => w.group), ['solar_terms', 'birthday']);

  // 给 id 时分组仍由 id 反推，不被顶层 group 覆盖
  const byId = parseWrites({
    action: 'update',
    group: 'birthday',
    items: [{ id: 'solar_terms::立春', content: '新内容' }],
  });
  assert.equal(byId.ok, true);
  if (!byId.ok) return;
  assert.equal(byId.value.writes[0].group, 'solar_terms');
});

test('manage_greetings/改名与 birthday 按 id 更新', () => {
  const parsed = parseWrites({
    action: 'update',
    items: [
      { id: 'solar_terms::立春', group: 'solar_terms', new_name: '新立春' },
      { id: 'birthday::0', group: 'birthday', content: '新生日模板' },
    ],
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const applied = applyWrites(greetingFixture(), parsed.value.writes);
  assert.equal(applied.ok, true);
  if (!applied.ok) return;
  assert.equal(applied.value.items.find((i) => i.id === 'solar_terms::新立春')?.content, '旧内容');
  assert.equal(applied.value.items.find((i) => i.id === 'birthday::0')?.content, '新生日模板');
});

test('manage_greetings/delete 按 id 或分组名称定位且不误删', () => {
  const parsed = parseWrites({
    action: 'delete',
    items: [
      { id: 'birthday::0', group: 'birthday' },
      { group: 'solar_terms', name: '立春' },
    ],
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const applied = applyWrites(greetingFixture(), parsed.value.writes);
  assert.equal(applied.ok, true);
  if (!applied.ok) return;
  assert.equal(applied.value.items.length, 0);
  assert.deepEqual(applied.value.changes.map((c) => c.action), ['deleted', 'deleted']);

  const noId = parseWrites({ action: 'delete', group: 'birthday' });
  assert.equal(noId.ok, true);
  if (!noId.ok) return;
  const rejected = applyWrites(greetingFixture(), noId.value.writes);
  assert.equal(rejected.ok, false);
  if (!rejected.ok) expectFailureWithHint(rejected.result, 'id');
});

test('manage_greetings/非法入参与整批演算失败都给可恢复提示', () => {
  const badGroup = parseWrites({ group: '节气', name: '立春', content: 'X' });
  assert.equal(badGroup.ok, false);
  if (!badGroup.ok) expectFailureWithHint(badGroup.result, 'solar_terms');
  const noName = parseWrites({ group: 'holidays', content: 'X' });
  assert.equal(noName.ok, false);
  if (!noName.ok) expectFailureWithHint(noName.result, 'name');
  const tooMany = parseWrites({ items: Array.from({ length: 51 }, () => ({ group: 'birthday', content: 'X' })) });
  assert.equal(tooMany.ok, false);
  if (!tooMany.ok) expectFailureWithHint(tooMany.result, '50');

  const parsed = parseWrites({
    action: 'update',
    items: [
      { group: 'solar_terms', name: '立春', content: 'A' },
      { group: 'holidays', name: '春节', content: 'B' },
    ],
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const applied = applyWrites(greetingFixture(), parsed.value.writes);
  assert.equal(applied.ok, false);
  if (!applied.ok) expectFailureWithHint(applied.result, '条目不存在');
});

test('trace-stats/入口来源白名单与 by_source 聚合', () => {
  assert.deepEqual(AI_CHAT_ENTRY_SOURCES, ['input', 'capability_card', 'quick_example']);
  const rows = [
    { source: 'capability_card', error: '', started_at: 0, model: 'glm', steps: [] },
    { source: 'capability_card', error: 'boom', started_at: 0, model: 'glm', steps: [] },
    { source: '', error: '', started_at: 0, model: 'glm', steps: [] },
  ];
  const parsed = rows.map((row) => parseTraceRow(row as never));
  assert.equal(parsed[2].source, '', '历史行没有 source 列时应回落空串');
  const summary = summarizeTraces(parsed as never);
  assert.deepEqual(summary.by_source, [
    { source: 'capability_card', runs: 2, errors: 1 },
    { source: 'unknown', runs: 1, errors: 0 },
  ]);
});

test('request_approval/审批工具清单由 APPROVABLE_TOOLS 派生', () => {
  const toolProp = getToolSchema('request_approval')?.properties?.tool as { description?: string } | undefined;
  const desc = toolProp?.description ?? '';
  const body = findSkillDocByTool('request_approval')?.body ?? '';
  const list = APPROVABLE_TOOLS.join(' / ');
  assert.ok(desc.includes(list), 'tool 参数说明未注入当前 APPROVABLE_TOOLS 清单');
  assert.ok(body.includes(list), '说明书正文未注入当前 APPROVABLE_TOOLS 清单');
  assert.ok(!desc.includes('{{APPROVABLE_TOOLS}}') && !body.includes('{{APPROVABLE_TOOLS}}'), '占位符未被填充');
  APPROVABLE_TOOLS.forEach((name) => {
    assert.ok(desc.includes(name), `request_approval 的 tool 参数说明漏了 ${name}`);
    assert.ok(body.includes(name), `request_approval 说明书正文漏了 ${name}`);
  });
});

test('system-prompt/增删改工具清单由 MUTATION_TOOLS 派生', () => {
  const prompt = buildSystemPrompt(true, ['query_logs']);
  assert.ok(!prompt.includes('{{MUTATION_TOOLS}}'), '人设里的 MUTATION_TOOLS 占位符未被填充');
  MUTATION_TOOLS.forEach((name) => {
    assert.ok(prompt.includes(name), `system prompt 漏了 ${name}`);
  });
});

/**
 * 路由机制回归：触发语义来自说明书文本，代码里没有按问法维护的关键词表
 */
const ROUTE_FAKE_TOOLS: ToolImpl[] = ['trigger_script', 'list_scripts', 'query_ip'].map((name) => ({
  name,
  invoke: async () => ({ ok: true, data: {} }),
}));
const ROUTE_FAKE_DOCS: Record<string, ToolTriggerDoc> = {
  trigger_script: {
    description: '执行脚本取数。「今日收盘复盘」时用；只列清单用 `list_scripts`',
    body: '## 何时使用\n- 「现在跑一下生日提醒脚本」；\n- 要收盘复盘时直接取数。\n\n## 何时不用\n- 只看清单用 `list_scripts`。',
  },
  list_scripts: { description: '列出可手动触发的脚本。「有哪些脚本能手动触发」时用' },
  query_ip: { description: '查询 IP 归属地。「我的公网出口 IP 是多少」时用' },
};

test('tool-scope/路由来自说明书触发语义', () => {
  const ranked = rankToolMatches('今日收盘复盘怎么样', ROUTE_FAKE_TOOLS, ROUTE_FAKE_DOCS);
  assert.equal(ranked[0]?.name, 'trigger_script', '示例短语命中的工具应排第一');
  const names = selectToolsByScenario(ROUTE_FAKE_TOOLS, '今日收盘复盘怎么样', {
    docs: ROUTE_FAKE_DOCS,
  }).tools.map((t) => t.name);
  assert.ok(names.includes('trigger_script'), '相关工具应下发');
  assert.ok(!names.includes('query_ip'), '无关说明书不应进清单');
});

test('tool-scope/何时使用段的示例也能命中', () => {
  const names = selectToolsByScenario(ROUTE_FAKE_TOOLS, '帮我把生日提醒脚本跑一下', {
    docs: ROUTE_FAKE_DOCS,
  }).tools.map((t) => t.name);
  assert.ok(names.includes('trigger_script'), '正文「何时使用」里新增的示例应自动进入路由');
});

test('tool-scope/说明书交叉引用让配套工具同轮可用', () => {
  const ranked = rankToolMatches('今日收盘复盘怎么样', ROUTE_FAKE_TOOLS, ROUTE_FAKE_DOCS);
  const related = ranked.find((m) => m.name === 'list_scripts');
  assert.ok(related && related.score > 0, '主工具说明书引用的工具应拿到折扣分');
});

test('tool-scope/追问沿用上轮语义', () => {
  const messages: ChatMessage[] = [
    { role: 'user', content: '今日收盘复盘怎么样' },
    { role: 'assistant', content: '已给出复盘' },
    { role: 'user', content: '那它呢' },
  ];
  const scoped = selectToolsByScenario(ROUTE_FAKE_TOOLS, messages, { docs: ROUTE_FAKE_DOCS });
  assert.ok(scoped.tools.some((t) => t.name === 'trigger_script'), '指代式追问应保留上轮工具');
});

test('tool-rerank/重排提示词只讲通用判据', () => {
  const messages = buildRerankMessages('随便问一句', [
    { name: 'trigger_script', description: '执行脚本取数' },
    { name: 'query_ip', description: '查询 IP 归属地' },
  ]);
  const system = String(messages[0].content);
  const user = String(messages[1].content);
  assert.ok(system.includes('回答这个问题直接需要'), '重排规则应只讲「是否直接需要」');
  assert.ok(system.includes('{"tools":[]}'), '无需工具时应允许返回空数组');
  assert.ok(user.includes('trigger_script') && user.includes('query_ip'), '候选清单必须完整传给重排器');
  assert.ok(!system.includes('A股') && !system.includes('复盘'), '提示词不应写死业务问法');
});

test('tool-rerank/结果按候选白名单过滤', () => {
  assert.deepEqual(
    parseRerankResult('```json\n{"tools":["query_ip","trigger_script","query_ip","invented"]}\n```', ['query_ip', 'trigger_script']),
    ['query_ip', 'trigger_script'],
  );
  assert.deepEqual(parseRerankResult('{"tools":[]}', ['query_ip']), [], '空数组是合法的「无需工具」结果');
  assert.equal(parseRerankResult('我看不懂', ['query_ip']), null);
  assert.equal(parseRerankResult('{"tools":"query_ip"}', ['query_ip']), null);
});

/**
 * 评测集即回归集：全部 cases.json 的 expect_tools 都必须落在召回清单内。
 * 召回层只负责「不漏」，精度由语义重排负责；新增工具 / 换问法只需补说明书或评测用例。
 */
test('tool-scope/评测集所有期望工具都在自动路由清单内', () => {
  const docs: Record<string, ToolTriggerDoc> = {};
  listToolRecords().forEach((record, name) => {
    docs[name] = { description: record.description, body: record.body };
  });
  const fake: ToolImpl[] = Array.from(listToolRecords().keys()).map((name) => ({
    name,
    invoke: async () => ({ ok: true, data: {} }),
  }));
  const cases = JSON.parse(readFileSync(path.resolve(__dirname, 'cases.json'), 'utf8')) as Array<{
    id: string;
    input: string;
    expect_tools?: string[];
  }>;
  const missed: string[] = [];
  cases.filter((item) => (item.expect_tools?.length ?? 0) > 0).forEach((item) => {
    const names = selectToolsByScenario(fake, item.input, { docs }).tools.map((t) => t.name);
    (item.expect_tools ?? []).forEach((tool) => {
      if (!names.includes(tool)) missed.push(`${item.id}: ${tool}`);
    });
  });
  assert.deepEqual(missed, [], `自动路由漏下发预期工具：${missed.join('、')}`);
});

/**
 * 主流程：跑用例 → 打印汇总 → 按失败数决定退出码
 * @returns {Promise<void>}
 */
const main = async (): Promise<void> => {
  const filterArg = process.argv.slice(2).find((a) => a.startsWith('--filter='));
  const filter = filterArg ? filterArg.slice('--filter='.length) : '';

  // md 技能说明书已改为数据库真源，先载入快照，否则技能相关用例会读到空清单
  try {
    const count = await initAiSkillDocs();
    console.log(`技能快照：已载入 ${count} 个 md 技能\n`);
  } catch (err) {
    console.warn(`技能快照载入失败，技能相关用例可能失败：${(err as Error).message}\n`);
  }

  // 工具参数 Schema 已改为数据库真源，先载入快照，否则 schema / 工具定义用例会读到空值
  try {
    const schemaCount = await initToolSchemas();
    // 权限码由工具快照推导，必须在快照载入后刷新，否则 invoke() 的「全权限」其实是空集
    refreshPermissionCodes();
    console.log(`工具参数 Schema：已载入 ${schemaCount} 份\n`);
  } catch (err) {
    console.warn(`工具参数 Schema 载入失败，相关用例可能失败：${(err as Error).message}\n`);
  }

  // 人设正文同样是数据库真源，system prompt 用例依赖它来校验工具清单占位符
  try {
    await refreshAiPrompt();
  } catch (err) {
    console.warn(`人设快照载入失败，system prompt 用例可能失败：${(err as Error).message}\n`);
  }

  console.log(`工具层单测：共 ${registry.length} 个用例${filter ? `（过滤：${filter}）` : ''}\n`);
  const results = await runAll(filter);

  const passed = results.filter((r) => r.status === 'passed').length;
  const failed = results.filter((r) => r.status === 'failed').length;
  skippedCount = results.filter((r) => r.status === 'skipped').length;

  console.log(`\n──────── 汇总 ────────`);
  console.log(`通过 ${passed}  失败 ${failed}  跳过 ${skippedCount}`);
  if (failed > 0) {
    console.log('\n失败用例：');
    results.filter((r) => r.status === 'failed').forEach((r) => {
      console.log(`  ✗ ${r.name}：${r.message}`);
    });
  }
  process.exit(failed > 0 ? 1 : 0);
};

main().catch((err) => {
  console.error(`测试执行失败：${(err as Error).message}`);
  process.exit(1);
});
