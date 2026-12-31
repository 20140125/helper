import { readWebhooks, writeWebhooks, formatDate, type Webhook } from '@/routes/utils';
import type { ToolImplementation, ToolResult } from '@/types/ai-chat';

/**
 * 生成新 Webhook 的 id
 * @returns {string} 形如 webhook_1712345678901 的 id
 */
const newId = (): string => `webhook_${Date.now()}`;

/**
 * 对 Webhook URL 做脱敏（与 query_cache 查 hp_webhooks 时一致）
 * @param {string} url - 原始 URL
 * @returns {string} 脱敏后的 URL
 */
const maskUrl = (url: string): string => {
  const qIndex = url.indexOf('?');
  return qIndex === -1 ? url : `${url.slice(0, qIndex)}?***`;
};

/** 支持的 action 白名单 */
const VALID_ACTIONS = ['create', 'update', 'delete'];

/** Webhook 消息风格白名单（与 hp_webhooks.style 约定一致） */
const VALID_STYLES = ['default', 'brief', 'formal'];

/** name / url 的 DB 列宽（VARCHAR(200) / VARCHAR(1000)） */
const NAME_MAX_LENGTH = 200;
const URL_MAX_LENGTH = 1000;

/** 各 action 处理函数共享的写操作上下文 */
type WebhookMutation = {
  args: Record<string, unknown>;
  webhooks: Webhook[];
};

/** 单个 action 的处理函数签名 */
type WebhookHandler = (m: WebhookMutation) => Promise<ToolResult>;

/**
 * 读取字符串参数：非字符串返回兜底值，字符串去首尾空白
 * @param {unknown} value - 原始参数
 * @param {string} fallback - 兜底值
 * @returns {string} trim 后的字符串或兜底值
 */
const paramTextOr = (value: unknown, fallback: string): string =>
  (typeof value === 'string' ? value.trim() : fallback);

/**
 * 读取字符串参数：非字符串返回空串，字符串去首尾空白
 * @param {unknown} value - 原始参数
 * @returns {string} 归一化后的字符串
 */
const paramText = (value: unknown): string => paramTextOr(value, '');

/** 读取 style：非法值一律回退兜底值，避免任意字符串写入风格列 */
const styleValue = (value: unknown, fallback: string): string => {
  const raw = paramTextOr(value, fallback);
  return VALID_STYLES.includes(raw) ? raw : fallback;
};

/** 校验 name / url 非空且不超列宽 */
const validateWebhookText = (name: string, url: string): string | null => {
  if (!name || !url) return 'name 与 url 不能为空';
  if (name.length > NAME_MAX_LENGTH || url.length > URL_MAX_LENGTH) {
    return `name 最多 ${NAME_MAX_LENGTH} 字符、url 最多 ${URL_MAX_LENGTH} 字符`;
  }
  return null;
};

/**
 * 校验 action 是否受支持
 * @param {string} action - 归一化后的 action
 * @returns {ToolResult | null} 不支持时返回错误结果，支持返回 null
 */
const validateAction = (action: string): ToolResult | null => {
  if (!VALID_ACTIONS.includes(action)) {
    return { ok: false, data: `不支持的 action：${action}（只支持 create / update / delete）` };
  }
  return null;
};

/**
 * 组装新增成功结果（URL 脱敏）
 * @param {Webhook} created - 新建的机器人
 * @returns {ToolResult} 工具结果
 */
const buildCreateResult = (created: Webhook): ToolResult => ({
  ok: true,
  data: { ...created, url: maskUrl(created.url) },
  summary: `已新增机器人「${created.name}」（${created.id}）`,
});

/**
 * 组装更新成功结果（URL 脱敏）
 * @param {Webhook} updated - 更新后的机器人
 * @returns {ToolResult} 工具结果
 */
const buildUpdateResult = (updated: Webhook): ToolResult => ({
  ok: true,
  data: { ...updated, url: maskUrl(updated.url) },
  summary: `已更新机器人「${updated.name}」（${updated.id}）`,
});

/**
 * 组装删除成功结果
 * @param {string} id - 被删除的机器人 id
 * @param {Webhook} target - 被删除的机器人
 * @returns {ToolResult} 工具结果
 */
const buildDeleteResult = (id: string, target: Webhook): ToolResult => ({
  ok: true,
  data: { id },
  summary: `已删除机器人「${target.name}」（${id}）`,
});

/**
 * create：校验必填字段与完整 url 后新增并写回
 * @param {WebhookMutation} m - 写操作上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const createWebhook = async (m: WebhookMutation): Promise<ToolResult> => {
  const name = paramText(m.args.name);
  const url = paramText(m.args.url);
  if (!name || !url) {
    return { ok: false, data: '缺少必填字段：name 与 url' };
  }
  const textError = validateWebhookText(name, url);
  if (textError) return { ok: false, data: textError };
  if (url.includes('*')) {
    return { ok: false, data: 'url 不能是脱敏串（含 *），请提供完整地址' };
  }
  const created: Webhook = {
    id: newId(),
    name,
    url,
    style: styleValue(m.args.style, 'default'),
    created_at: formatDate(),
    updated_at: formatDate(),
  };
  m.webhooks.push(created);
  await writeWebhooks(m.webhooks);
  return buildCreateResult(created);
};

/**
 * update：按 id 定位后合并要改的字段并写回
 * @param {WebhookMutation} m - 写操作上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const updateWebhook = async (m: WebhookMutation): Promise<ToolResult> => {
  const id = paramText(m.args.id);
  const idx = m.webhooks.findIndex((w) => w.id === id);
  if (idx === -1) {
    return { ok: false, data: `Webhook 不存在：${id || '(空)'}；先用 query_cache 查 hp_webhooks 表拿 id` };
  }
  const existing = m.webhooks[idx];
  if (typeof m.args.url === 'string' && m.args.url.includes('*')) {
    return { ok: false, data: 'url 不能是脱敏串（含 *），请提供完整地址' };
  }
  const name = paramTextOr(m.args.name, existing.name);
  const url = paramTextOr(m.args.url, existing.url);
  const textError = validateWebhookText(name, url);
  if (textError) return { ok: false, data: textError };
  const updated: Webhook = {
    id,
    name,
    url,
    style: styleValue(m.args.style, VALID_STYLES.includes(existing.style) ? existing.style : 'default'),
    created_at: existing.created_at,
    updated_at: formatDate(),
  };
  m.webhooks[idx] = updated;
  await writeWebhooks(m.webhooks);
  return buildUpdateResult(updated);
};

/**
 * delete：按 id 移除机器人并写回
 * @param {WebhookMutation} m - 写操作上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const deleteWebhook = async (m: WebhookMutation): Promise<ToolResult> => {
  const id = paramText(m.args.id);
  const target = m.webhooks.find((w) => w.id === id);
  const filtered = m.webhooks.filter((w) => w.id !== id);
  if (!target) {
    return { ok: false, data: `Webhook 不存在：${id || '(空)'}；先用 query_cache 查 hp_webhooks 表拿 id` };
  }
  await writeWebhooks(filtered);
  return buildDeleteResult(id, target);
};

/** action → 处理函数映射（validateAction 已保证 action 在白名单内） */
const HANDLERS: Record<string, WebhookHandler> = {
  create: createWebhook,
  update: updateWebhook,
  delete: deleteWebhook,
};

/**
 * manage_webhook 工具实现（企微机器人写能力）
 * @description query_cache 查 hp_webhooks 只能看（且 URL 脱敏），增删改此前只能去 Web「系统配置」页。
 *   本工具补齐 create / update / delete，并纳入增删改白名单——严格模式下会先建审批单。
 *   写回时沿用 routes/webhooks.ts 的口径：url 含 `*` 视为脱敏串，拒绝保存。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "加一个叫运维群的机器人，地址是 https://..."  → { action: 'create', name: '运维群', url: '...' }
 *   - "把运维群机器人改名为值班群"                  → { action: 'update', id: 'webhook_xxx', name: '值班群' }
 *   - "删掉那个测试机器人"                          → { action: 'delete', id: 'webhook_xxx' }
 */
export const manageWebhookTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const action = paramText(args.action);
    const webhooks = await readWebhooks();
    const invalid = validateAction(action);
    if (invalid) return invalid;
    return HANDLERS[action]({ args, webhooks });
  },
};
