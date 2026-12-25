import { randomUUID } from 'crypto';
import { readRules, writeRules } from '@/utils/storage';
import { VALID_TYPES, VALID_OUTPUT_MODES, type Rule } from '@/types/rule';
import type { ToolImplementation, ToolContext, ToolResult } from '@/types/ai-chat';

/** 预览有效期（毫秒）：10 分钟，避免隔天拿旧 token 建规则 */
const PREVIEW_TTL_MS = 10 * 60 * 1000;

/** 预览中保存的规则字段，与最终写入的字段一一对应 */
type RuleFields = Pick<Rule, 'name' | 'type' | 'condition' | 'time' | 'message' | 'template_id' | 'output_mode' | 'enabled'>;

/** 一条待确认的规则预览 */
interface RulePreview {
  /** 规范化后的规则字段 */
  fields: RuleFields;
  /** 预览发起人邮箱（防止他人冒用 token） */
  user: string;
  /** 过期时间戳（ms） */
  expiresAt: number;
}

/** 进程内预览表：重启即失效，不落盘存储 */
const previews = new Map<string, RulePreview>();

/** 字段校验结果 */
type NormalizeResult = { ok: true; fields: RuleFields } | { ok: false; reason: string };

/** 解析阶段产出的原始字段（尚未组装成写入字段） */
type RawRuleFields = {
  name: string;
  type: string;
  time: string;
  condition: string;
  message: string;
  templateId: string;
  outputMode: typeof VALID_OUTPUT_MODES[number];
};

/** 读取字符串参数：非字符串返回空串，字符串去首尾空白 */
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** 模型偶尔会把换行双重转义成字面 \n，入库前还原为真实换行 */
const messageText = (value: unknown): string =>
  (typeof value === 'string' ? value.replace(/\\r\\n|\\n/g, '\n').trim() : '');

/** 解析 output_mode：合法值原样保留，其余回退 text */
const outputModeValue = (value: unknown): typeof VALID_OUTPUT_MODES[number] => {
  const raw = text(value);
  return VALID_OUTPUT_MODES.includes(raw as typeof VALID_OUTPUT_MODES[number])
    ? (raw as typeof VALID_OUTPUT_MODES[number])
    : 'text';
};

/** 逐字段归一化入参，不改变原有的解析与校验口径 */
const parseFields = (args: Record<string, unknown>): RawRuleFields => ({
  name: text(args.name),
  type: text(args.type),
  time: text(args.time),
  condition: text(args.condition),
  message: messageText(args.message),
  templateId: text(args.template_id),
  outputMode: outputModeValue(args.output_mode),
});

/** 校验解析后的字段，返回首个错误描述；全部通过返回空串 */
const validateFields = (raw: RawRuleFields): string => {
  if (!raw.name) return 'name 不能为空';
  if (raw.name.length > 200) return 'name 超长（最多 200 字符）';
  if (raw.condition.length > 200) return 'condition 超长（最多 200 字符）';
  if (raw.templateId.length > 64) return 'template_id 超长（最多 64 字符）';
  if (!VALID_TYPES.includes(raw.type as typeof VALID_TYPES[number])) {
    return `type 必须是以下之一：${VALID_TYPES.join(' / ')}`;
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time)) {
    return 'time 必须是 HH:mm 24 小时制（如 09:30）';
  }
  const noConditionTypes = ['daily', 'workday'];
  if (!noConditionTypes.includes(raw.type) && !raw.condition) {
    return `${raw.type} 类型必须提供 condition`;
  }
  if (!raw.message && !raw.templateId) {
    return 'message 与 template_id 至少提供一个';
  }
  return '';
};

/** 解析 enabled：schema 声明 boolean，非法类型直接拒绝，避免 Boolean('false') 误启用 */
const enabledValue = (value: unknown): boolean | null => {
  if (value === undefined) return true;
  return typeof value === 'boolean' ? value : null;
};

/** 组装预览 / 写入共用的规则字段（属性顺序固定，供 JSON 一致性比较） */
const buildFields = (raw: RawRuleFields, enabled: boolean): RuleFields => ({
  name: raw.name,
  type: raw.type,
  condition: raw.condition,
  time: raw.time,
  message: raw.message,
  template_id: raw.templateId || undefined,
  output_mode: raw.outputMode,
  enabled,
});

/**
 * 校验并规范化规则字段（预览与写入共用同一套口径）
 * @param args - LLM 传入的原始参数
 * @returns 规范化字段或错误描述
 */
const normalizeRuleFields = (args: Record<string, unknown>): NormalizeResult => {
  const raw = parseFields(args);
  const reason = validateFields(raw);
  if (reason) return { ok: false, reason };
  const enabled = enabledValue(args.enabled);
  if (enabled === null) return { ok: false, reason: 'enabled 必须是布尔值 true / false' };
  return { ok: true, fields: buildFields(raw, enabled) };
};

/**
 * 把规则字段渲染成用户可读的预览文本
 * @param fields - 规范化后的规则字段
 * @returns 多行预览文本
 */
const formatPreview = (fields: RuleFields): string => {
  const typeNames: Record<string, string> = {
    daily: '每天',
    workday: '每个工作日',
    weekday: '每周',
    monthly: '每月',
    date: '每年',
    lunar_date: '农历',
    countdown: '倒计时',
  };
  const when = `${typeNames[fields.type] ?? fields.type}${fields.condition ? ` ${fields.condition}` : ''} ${fields.time}`;
  const content = fields.template_id ? `使用模板：${fields.template_id}` : `提醒文案：${fields.message}`;
  return `规则名：${fields.name}\n触发：${when}\n${content}\n输出：${fields.output_mode}，状态：${fields.enabled ? '启用' : '停用'}`;
};

/** 是否预览模式（preview=true 或字符串 "true"） */
const isPreview = (args: Record<string, unknown>): boolean =>
  args.preview === true || args.preview === 'true';

/**
 * 预览模式：清理过期项 → 生成一次性 token → 返回解析预览
 * @param fields - 规范化后的规则字段
 * @param ctx - 工具上下文
 * @returns 预览结果
 */
const buildPreviewResult = (fields: RuleFields, ctx: ToolContext): ToolResult => {
  const now = Date.now();
  for (const [key, item] of previews) {
    if (item.expiresAt <= now) previews.delete(key);
  }
  const token = randomUUID();
  previews.set(token, { fields, user: ctx.userEmail, expiresAt: now + PREVIEW_TTL_MS });
  return {
    ok: true,
    data: {
      preview_token: token,
      preview: formatPreview(fields),
      parsed: fields,
      hint: '把 preview 原文展示给用户确认；确认后用同样的字段并带上 preview_token 再次调用本工具正式创建。',
    },
    summary: '已生成规则解析预览，等待用户确认',
  };
};

/** 确认模式：校验一次性 token 并消费，失败返回错误结果 */
const confirmToken = (
  args: Record<string, unknown>,
  fields: RuleFields,
  ctx: ToolContext,
): ToolResult | null => {
  const token = typeof args.preview_token === 'string' ? args.preview_token.trim() : '';
  if (!token) return null;
  const preview = previews.get(token);
  if (!preview) {
    return { ok: false, data: 'preview_token 无效或已使用，请重新以 preview=true 生成预览' };
  }
  if (preview.expiresAt <= Date.now()) {
    previews.delete(token);
    return { ok: false, data: '预览已过期（10 分钟），请重新生成后再确认' };
  }
  if (preview.user !== ctx.userEmail) {
    return { ok: false, data: '该预览属于其他用户，不能冒用确认' };
  }
  if (JSON.stringify(preview.fields) !== JSON.stringify(fields)) {
    return {
      ok: false,
      data: `确认内容与预览不一致，已拒绝写入。\n预览：\n${formatPreview(preview.fields)}\n本次：\n${formatPreview(fields)}`,
    };
  }
  previews.delete(token);
  return null;
};

/**
 * 正式写入：构造规则 → 读盘 → 追加 → 落盘
 * @param fields - 规范化后的规则字段
 * @returns 创建结果
 */
const writeRule = async (fields: RuleFields): Promise<ToolResult> => {
  const now = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} `
    + `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

  const rules = await readRules();
  const rule: Rule = {
    id: `rule_${Date.now()}`,
    name: fields.name,
    type: fields.type,
    condition: fields.condition,
    time: fields.time,
    message: fields.message,
    template_id: fields.template_id || undefined,
    enabled: fields.enabled,
    webhookIds: [],
    created_at: stamp,
    updated_at: stamp,
    custom_content: Boolean(fields.message),
    output_mode: fields.output_mode,
    lastTriggeredAt: null,
  };
  rules.push(rule);
  await writeRules(rules);

  return {
    ok: true,
    data: { rule_id: rule.id, name: rule.name, time: rule.time, type: rule.type },
    summary: `已创建规则「${rule.name}」（${rule.time}，${rule.enabled ? '已启用' : '未启用'}）`,
  };
};

/**
 * create_rule 工具实现（写能力，两阶段确认）
 * @description 把用户口头描述的提醒固化成一条自定义规则。
 *   自然语言建规则必须走「preview=true 展示解析 → 用户确认 → 带 preview_token 正式写入」两步，
 *   避免模型把时间/类型解析错时直接落库；严格模式下正式写入仍会按既有审批机制建单。
 *   之所以先开放这个写工具：规则有明确的字段校验与既有页面兜底（Web 上能改能删），
 *   写错代价可控；配置写错会让整个系统起不来，暂不放开。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "每周五 17:30 提醒我写周报" → 先 { preview: true, name: '周报提醒', type: 'weekday', condition: '5', time: '17:30', message: '该写周报了' }
 *   - "确认，就按这个建"           → 再带 preview_token + 完全相同的字段正式写入
 */
export const createRuleTool: ToolImplementation = {
  invoke: async (args, ctx): Promise<ToolResult> => {
    const normalized = normalizeRuleFields(args);
    if (!normalized.ok) return { ok: false, data: normalized.reason };
    const fields = normalized.fields;

    // 预览模式：只解析、只展示，不写盘、不建审批单
    if (isPreview(args)) return buildPreviewResult(fields, ctx);

    // 确认模式：一次性 token 校验字段一致性与归属，防止确认时偷偷改内容
    const confirmError = confirmToken(args, fields, ctx);
    if (confirmError) return confirmError;

    return writeRule(fields);
  },
};
