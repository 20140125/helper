import { readRules, writeRules } from '@/utils/storage';
import { VALID_TYPES, VALID_OUTPUT_MODES, type Rule } from '@/types/rule';
import type { ToolImplementation, ToolResult } from '@/types/ai-chat';

/** 可修改的字段白名单（id / 时间戳类字段不允许改） */
const UPDATABLE_FIELDS = ['name', 'type', 'condition', 'time', 'message', 'template_id', 'output_mode'] as const;

/** 可变字段的 DB 列宽（hp_custom_rules.name / condition_value / template_id） */
const UPDATABLE_MAX_LENGTH = { name: 200, condition: 200, template_id: 64 } as const;

/**
 * 生成「YYYY-MM-DD HH:mm:ss」时间戳
 * @returns {string} 本地时间字符串
 * @description 与 create_rule 的入库格式保持一致，避免两处写法漂移
 */
const nowStamp = (): string => {
  const now = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} `
    + `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
};

/** 归一化后的入参（模块内部使用，不对外暴露） */
type RuleParams = {
  action: string;
  ruleId: string;
};

/** 各 action 处理函数共享的写操作上下文 */
type RuleMutation = {
  args: Record<string, unknown>;
  ruleId: string;
  rules: Rule[];
  idx: number;
  target: Rule;
};

/** 单个 action 的处理函数签名 */
type RuleHandler = (m: RuleMutation) => Promise<ToolResult>;

/**
 * 读取字符串参数
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串，字符串去首尾空白
 */
const paramText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 解析入参：action 与 rule_id 去首尾空白
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {RuleParams} 归一化参数
 */
const parseParams = (args: Record<string, unknown>): RuleParams => ({
  action: paramText(args.action),
  ruleId: paramText(args.rule_id),
});

/**
 * 校验入参（不查库）：rule_id 非空 + action 合法
 * @param {RuleParams} params - 归一化参数
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateParams = (params: RuleParams): ToolResult | null => {
  if (!params.ruleId) return { ok: false, data: 'rule_id 不能为空：先用 query_cache 查 hp_custom_rules 表拿规则 ID' };
  if (!['update', 'toggle', 'delete'].includes(params.action)) {
    return { ok: false, data: `action 必须是 update / toggle / delete，当前为 ${params.action || '空'}` };
  }
  return null;
};

/**
 * delete：从快照剔除目标规则后整份写回
 * @param {RuleMutation} m - 写操作上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const deleteRule = async (m: RuleMutation): Promise<ToolResult> => {
  // ── 删除 ──
  const rest = m.rules.filter((r) => r.id !== m.ruleId);
  await writeRules(rest);
  return {
    ok: true,
    data: { rule_id: m.ruleId, name: m.target.name, deleted: true },
    summary: `已删除规则「${m.target.name}」（${m.target.time}）`,
  };
};

/**
 * toggle：启用 / 停用（enabled 不传则取反）
 * @param {RuleMutation} m - 写操作上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const toggleRule = async (m: RuleMutation): Promise<ToolResult> => {
  // ── 启用 / 停用 ──
  const nextEnabled = typeof m.args.enabled === 'boolean' ? m.args.enabled : !m.target.enabled;
  const updated: Rule = { ...m.target, enabled: nextEnabled, updated_at: nowStamp() };
  m.rules[m.idx] = updated;
  await writeRules(m.rules);
  return {
    ok: true,
    data: { rule_id: m.ruleId, name: updated.name, enabled: updated.enabled },
    summary: `规则「${updated.name}」已${updated.enabled ? '启用' : '停用'}`,
  };
};

/**
 * 收集 update 要改的字段：只合并实际传了值的白名单字段
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {Partial<Rule>} 待合并的字段补丁
 */
const buildPatch = (args: Record<string, unknown>): Partial<Rule> => {
  const patch: Partial<Rule> = {};
  // ── 改字段：只合并实际传了的白名单字段 ──
  for (const field of UPDATABLE_FIELDS) {
    const raw = args[field];
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (!value) continue;
    patch[field] = value as never;
  }
  if (typeof args.enabled === 'boolean') patch.enabled = args.enabled;
  return patch;
};

/**
 * 校验 update 字段补丁：空补丁 / time / type / output_mode
 * @param {Partial<Rule>} patch - 待合并的字段补丁
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validatePatch = (patch: Partial<Rule>): ToolResult | null => {
  if (Object.keys(patch).length === 0) {
    return { ok: false, data: 'update 至少要传一个要改的字段（name / time / condition / message / template_id / output_mode / enabled）' };
  }
  for (const [field, max] of Object.entries(UPDATABLE_MAX_LENGTH)) {
    const value = (patch as Record<string, unknown>)[field];
    if (typeof value === 'string' && value.length > max) {
      return { ok: false, data: `${field} 超长（最多 ${max} 字符）` };
    }
  }
  if (patch.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(patch.time)) {
    return { ok: false, data: 'time 必须是 HH:mm 24 小时制（如 09:30）' };
  }
  if (patch.type && !VALID_TYPES.includes(patch.type as typeof VALID_TYPES[number])) {
    return { ok: false, data: `type 必须是以下之一：${VALID_TYPES.join(' / ')}` };
  }
  if (patch.output_mode && !VALID_OUTPUT_MODES.includes(patch.output_mode as typeof VALID_OUTPUT_MODES[number])) {
    return { ok: false, data: `output_mode 必须是以下之一：${VALID_OUTPUT_MODES.join(' / ')}` };
  }
  return null;
};

/**
 * 校验 type 与 condition 联动
 * @param {Partial<Rule>} patch - 待合并的字段补丁
 * @param {Rule} target - 目标规则
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateTypeCondition = (patch: Partial<Rule>, target: Rule): ToolResult | null => {
  // type 与 condition 联动：改成了需要条件的类型却没给条件时，沿用原值兜底，不能静默留空
  const finalType = patch.type ?? target.type;
  const finalCondition = patch.condition ?? target.condition;
  if (!['daily', 'workday'].includes(finalType) && !finalCondition) {
    return { ok: false, data: `${finalType} 类型必须提供 condition（当前规则也没有历史 condition 可沿用）` };
  }
  return null;
};

/**
 * 合并字段补丁生成写回后的规则对象
 * @param {Rule} target - 目标规则
 * @param {Partial<Rule>} patch - 待合并的字段补丁
 * @returns {Rule} 写回后的规则
 */
const mergeUpdate = (target: Rule, patch: Partial<Rule>): Rule => ({
  ...target,
  ...patch,
  custom_content: patch.message !== undefined ? true : target.custom_content,
  updated_at: nowStamp(),
});

/**
 * 组装 update 成功结果
 * @param {string} ruleId - 规则 ID
 * @param {Partial<Rule>} patch - 待合并的字段补丁
 * @param {Rule} updated - 写回后的规则
 * @returns {ToolResult} 工具结果
 */
const buildUpdateResult = (ruleId: string, patch: Partial<Rule>, updated: Rule): ToolResult => ({
  ok: true,
  data: {
    rule_id: ruleId,
    name: updated.name,
    time: updated.time,
    type: updated.type,
    condition: updated.condition,
    enabled: updated.enabled,
    changed_fields: Object.keys(patch),
  },
  summary: `已更新规则「${updated.name}」：改了 ${Object.keys(patch).join('、')}`,
});

/**
 * update：收集并校验字段补丁后合并写回
 * @param {RuleMutation} m - 写操作上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const updateRule = async (m: RuleMutation): Promise<ToolResult> => {
  const patch = buildPatch(m.args);
  const invalidPatch = validatePatch(patch);
  if (invalidPatch) return invalidPatch;
  const invalidLink = validateTypeCondition(patch, m.target);
  if (invalidLink) return invalidLink;

  const updated = mergeUpdate(m.target, patch);
  m.rules[m.idx] = updated;
  await writeRules(m.rules);
  return buildUpdateResult(m.ruleId, patch, updated);
};

/** action → 处理函数映射（validateParams 已保证 action 合法） */
const HANDLERS: Record<string, RuleHandler> = {
  delete: deleteRule,
  toggle: toggleRule,
  update: updateRule,
};

/**
 * manage_rule 工具实现（规则写能力）
 * @description create_rule 只能新建，改/停用/删除此前只能去 Web 页面点。
 *   本工具补齐这三件事，并纳入副作用白名单——严格模式下会先建审批单，由超级管理员通过后生效。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "把周报提醒改到 18:00"        → { action: 'update', rule_id: 'rule_xxx', time: '18:00' }
 *   - "先停掉喝水提醒"              → { action: 'toggle', rule_id: 'rule_xxx', enabled: false }
 *   - "删掉那条生日提醒"            → { action: 'delete', rule_id: 'rule_xxx' }
 */
export const manageRuleTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const params = parseParams(args);
    const invalid = validateParams(params);
    if (invalid) return invalid;

    const rules = await readRules();
    const idx = rules.findIndex((r) => r.id === params.ruleId);
    if (idx === -1) {
      return { ok: false, data: `未找到规则 ${params.ruleId}：请用 query_cache 查 hp_custom_rules 表重新确认 ID` };
    }

    const mutation: RuleMutation = {
      args,
      ruleId: params.ruleId,
      rules,
      idx,
      target: rules[idx],
    };
    return HANDLERS[params.action](mutation);
  },
};
