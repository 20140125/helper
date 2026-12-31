import { readApiItems, writeApiItems } from '@/utils/api-management';
import { readApiCategories } from '@/utils/api-categories';
import { formatDate } from '@/utils/script';
import type { ApiItem } from '@/types/api-management';
import type { ToolContext, ToolImplementation, ToolResult } from '@/types/ai-chat';

/** 支持的动作 */
const ACTIONS = ['create', 'update', 'delete'] as const;

/** HTTP 方法枚举（与 hp_api_items.method 及前端类型一致） */
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const;

/** item_key 字符集：小写英文、数字、下划线，以字母开头 */
const ITEM_KEY_PATTERN = /^[a-z][a-z0-9_]*$/;

/** 各字段的列宽上限，避免写库时 Data too long */
const MAX_LENGTH = { itemKey: 96, name: 128, path: 255, description: 512 } as const;

/**
 * 读取字符串参数并去首尾空白
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串
 */
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 校验写权限
 * @param {ToolContext} ctx - 工具上下文
 * @returns {ToolResult | null} 无权时返回错误结果
 */
const checkPermission = (ctx: ToolContext): ToolResult | null =>
  (ctx.userPermissions ?? []).includes('api-management:edit')
    ? null
    : { ok: false, data: '当前用户没有接口管理编辑权限（api-management:edit）' };

/**
 * 组装字段错误
 * @param {string} message - 错误描述
 * @returns {ToolResult} 失败结果
 */
const invalid = (message: string): ToolResult => ({ ok: false, data: message });

/**
 * 校验分类是否存在
 * @param {string} categoryKey - 分类业务标识
 * @param {string[]} keys - 现有分类标识列表
 * @returns {ToolResult | null} 不存在时返回错误结果
 */
const checkCategory = (categoryKey: string, keys: string[]): ToolResult | null =>
  keys.includes(categoryKey)
    ? null
    : invalid(`接口分类不存在：${categoryKey || '空'}（先用 query_cache 查 hp_api_categories 表拿 category_key）`);

/**
 * 校验公共字段长度与方法枚举
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {ToolResult | null} 校验失败时返回错误结果
 */
const validateFields = (args: Record<string, unknown>): ToolResult | null => {
  const name = text(args.name);
  const apiPath = text(args.path);
  const description = text(args.description);
  const method = text(args.method).toUpperCase();
  if (name.length > MAX_LENGTH.name) return invalid(`name 超长（最多 ${MAX_LENGTH.name} 字符）`);
  if (apiPath.length > MAX_LENGTH.path) return invalid(`path 超长（最多 ${MAX_LENGTH.path} 字符）`);
  if (description.length > MAX_LENGTH.description) {
    return invalid(`description 超长（最多 ${MAX_LENGTH.description} 字符）`);
  }
  if (args.method !== undefined && !(METHODS as readonly string[]).includes(method)) {
    return invalid(`method 不支持：${method}（可选 ${METHODS.join(' / ')}）`);
  }
  if (apiPath && !apiPath.startsWith('/')) return invalid('path 必须以 / 开头');
  return null;
};

/**
 * 新建 API 条目
 * @param {Record<string, unknown>} args - 工具入参
 * @param {ApiItem[]} items - 现有条目
 * @param {string[]} categoryKeys - 现有分类标识
 * @returns {Promise<ToolResult>} 工具结果
 */
const createItem = async (
  args: Record<string, unknown>,
  items: ApiItem[],
  categoryKeys: string[],
): Promise<ToolResult> => {
  const itemKey = text(args.item_key);
  const categoryId = text(args.category_id);
  const name = text(args.name);
  const method = text(args.method).toUpperCase();
  const apiPath = text(args.path);
  if (!itemKey || !categoryId || !name || !method || !apiPath) {
    return invalid('create 必填：item_key、category_id、name、method、path');
  }
  if (itemKey.length > MAX_LENGTH.itemKey || !ITEM_KEY_PATTERN.test(itemKey)) {
    return invalid(`item_key 格式不合法：需小写英文/数字/下划线且不超过 ${MAX_LENGTH.itemKey} 字符`);
  }
  if (items.some((item) => item.item_key === itemKey)) return invalid(`item_key 已存在：${itemKey}`);
  const categoryError = checkCategory(categoryId, categoryKeys);
  if (categoryError) return categoryError;
  const fieldError = validateFields(args);
  if (fieldError) return fieldError;

  const now = formatDate();
  const item: ApiItem = {
    item_key: itemKey,
    category_id: categoryId,
    name,
    method: method as ApiItem['method'],
    path: apiPath,
    description: text(args.description),
    doc_markdown: '',
    enabled: args.enabled === undefined ? true : Boolean(args.enabled),
    created_at: now,
    updated_at: now,
  };
  await writeApiItems([...items, item]);
  return {
    ok: true,
    data: { item },
    summary: `已新增接口 ${itemKey}（${method} ${apiPath}）；使用说明请用 update_api_item_doc 补写`,
  };
};

/**
 * 更新 API 条目
 * @param {Record<string, unknown>} args - 工具入参
 * @param {ApiItem[]} items - 现有条目
 * @param {string[]} categoryKeys - 现有分类标识
 * @returns {Promise<ToolResult>} 工具结果
 */
const updateItem = async (
  args: Record<string, unknown>,
  items: ApiItem[],
  categoryKeys: string[],
): Promise<ToolResult> => {
  const itemKey = text(args.item_key);
  if (!itemKey) return invalid('update 必填：item_key');
  const target = items.find((item) => item.item_key === itemKey);
  if (!target) return invalid(`API 条目不存在：${itemKey}`);
  const categoryId = text(args.category_id);
  if (args.category_id !== undefined) {
    const categoryError = checkCategory(categoryId, categoryKeys);
    if (categoryError) return categoryError;
    target.category_id = categoryId;
  }
  const fieldError = validateFields(args);
  if (fieldError) return fieldError;
  if (args.name !== undefined) target.name = text(args.name);
  if (args.method !== undefined) target.method = text(args.method).toUpperCase() as ApiItem['method'];
  if (args.path !== undefined) target.path = text(args.path);
  if (args.description !== undefined) target.description = text(args.description);
  if (args.enabled !== undefined) target.enabled = Boolean(args.enabled);
  target.updated_at = formatDate();
  await writeApiItems(items);
  return { ok: true, data: { item: target }, summary: `已更新接口 ${itemKey}` };
};

/**
 * 删除 API 条目
 * @param {string} itemKey - 条目标识
 * @param {ApiItem[]} items - 现有条目
 * @returns {Promise<ToolResult>} 工具结果
 */
const deleteItem = async (itemKey: string, items: ApiItem[]): Promise<ToolResult> => {
  if (!itemKey) return invalid('delete 必填：item_key');
  if (!items.some((item) => item.item_key === itemKey)) return invalid(`API 条目不存在：${itemKey}`);
  await writeApiItems(items.filter((item) => item.item_key !== itemKey));
  return { ok: true, data: { item_key: itemKey, deleted: true }, summary: `已删除接口 ${itemKey}` };
};

/**
 * manage_api_items 工具实现（接口条目增删改）
 * @description 与「接口管理」页同源：读 hp_api_items → 内存演算 → 整份写回，分类按 category_key 校验。
 *   文档正文不由本工具维护（用 update_api_item_doc）；属 MUTATION_TOOLS，严格模式自动建审批单。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "给系统分类加一个 GET /api/health 的接口" → { action: 'create', item_key: 'api_system_health', category_id: 'cat_system', name: '健康检查', method: 'GET', path: '/api/health' }
 *   - "停用 api_daemon_start"                    → { action: 'update', item_key: 'api_daemon_start', enabled: false }
 */
export const manageApiItemsTool: ToolImplementation = {
  invoke: async (args, ctx: ToolContext): Promise<ToolResult> => {
    const denied = checkPermission(ctx);
    if (denied) return denied;
    const action = text(args.action);
    if (!(ACTIONS as readonly string[]).includes(action)) {
      return invalid(`未知 action：${action || '空'}（可选 ${ACTIONS.join(' / ')}）`);
    }
    const fieldError = validateFields(args);
    if (fieldError) return fieldError;
    try {
      const [items, categories] = await Promise.all([readApiItems(), readApiCategories()]);
      const categoryKeys = categories.map((category) => category.category_key);
      if (action === 'create') return createItem(args, items, categoryKeys);
      if (action === 'update') return updateItem(args, items, categoryKeys);
      return deleteItem(text(args.item_key), items);
    } catch (err) {
      return invalid(`写入接口条目失败：${(err as Error).message}`);
    }
  },
};
