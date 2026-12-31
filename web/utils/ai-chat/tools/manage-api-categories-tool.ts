import { readApiCategories, writeApiCategories } from '@/utils/api-categories';
import { readApiItems, writeApiItems } from '@/utils/api-management';
import { formatDate } from '@/utils/script';
import type { ApiCategory } from '@/types/api-management';
import type { ToolContext, ToolImplementation, ToolResult } from '@/types/ai-chat';

/** 支持的动作 */
const ACTIONS = ['create', 'update', 'delete'] as const;

/** category_key 格式（与 /api/api-categories 的校验一致） */
const CATEGORY_KEY_PATTERN = /^cat_[a-z][a-z0-9_]*$/;

/** 各字段的列宽上限，避免写库时 Data too long */
const MAX_LENGTH = { key: 64, name: 64, description: 255 } as const;

/**
 * 读取字符串参数并去首尾空白
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串
 */
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 组装字段错误
 * @param {string} message - 错误描述
 * @returns {ToolResult} 失败结果
 */
const invalid = (message: string): ToolResult => ({ ok: false, data: message });

/**
 * 校验写权限
 * @param {ToolContext} ctx - 工具上下文
 * @returns {ToolResult | null} 无权时返回错误结果
 */
const checkPermission = (ctx: ToolContext): ToolResult | null =>
  (ctx.userPermissions ?? []).includes('api-category:edit')
    ? null
    : { ok: false, data: '当前用户没有接口分类编辑权限（api-category:edit）' };

/**
 * 校验公共字段长度
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {ToolResult | null} 校验失败时返回错误结果
 */
const validateFields = (args: Record<string, unknown>): ToolResult | null => {
  if (text(args.name).length > MAX_LENGTH.name) return invalid(`name 超长（最多 ${MAX_LENGTH.name} 字符）`);
  if (text(args.description).length > MAX_LENGTH.description) {
    return invalid(`description 超长（最多 ${MAX_LENGTH.description} 字符）`);
  }
  return null;
};

/**
 * 新建接口分类
 * @param {Record<string, unknown>} args - 工具入参
 * @param {ApiCategory[]} categories - 现有分类
 * @returns {Promise<ToolResult>} 工具结果
 */
const createCategory = async (
  args: Record<string, unknown>,
  categories: ApiCategory[],
): Promise<ToolResult> => {
  const name = text(args.name);
  if (!name) return invalid('create 必填：name');
  const key = text(args.category_key) || `cat_${Date.now()}`;
  if (key.length > MAX_LENGTH.key || !CATEGORY_KEY_PATTERN.test(key)) {
    return invalid(`category_key 格式不合法：需以 cat_ 开头的小写英文/数字/下划线，且不超过 ${MAX_LENGTH.key} 字符`);
  }
  if (categories.some((category) => category.category_key === key)) {
    return invalid(`category_key 已存在：${key}`);
  }
  const fieldError = validateFields(args);
  if (fieldError) return fieldError;
  const now = formatDate();
  const category: ApiCategory = {
    category_key: key,
    name,
    description: text(args.description),
    created_at: now,
    updated_at: now,
  };
  await writeApiCategories([...categories, category]);
  return { ok: true, data: { category }, summary: `已新增接口分类「${name}」（${key}）` };
};

/**
 * 更新接口分类
 * @param {Record<string, unknown>} args - 工具入参
 * @param {ApiCategory[]} categories - 现有分类
 * @returns {Promise<ToolResult>} 工具结果
 */
const updateCategory = async (
  args: Record<string, unknown>,
  categories: ApiCategory[],
): Promise<ToolResult> => {
  const key = text(args.category_key);
  if (!key) return invalid('update 必填：category_key');
  const target = categories.find((category) => category.category_key === key);
  if (!target) return invalid(`分类不存在：${key}`);
  const fieldError = validateFields(args);
  if (fieldError) return fieldError;
  if (args.name !== undefined) {
    if (!text(args.name)) return invalid('name 不能为空');
    target.name = text(args.name);
  }
  if (args.description !== undefined) target.description = text(args.description);
  target.updated_at = formatDate();
  await writeApiCategories(categories);
  return { ok: true, data: { category: target }, summary: `已更新接口分类「${target.name}」` };
};

/**
 * 删除接口分类并同步清理其下 API 条目
 * @param {string} key - 分类业务标识
 * @param {ApiCategory[]} categories - 现有分类
 * @returns {Promise<ToolResult>} 工具结果
 * @description 与 Web 页删除语义一致：分类外键级联删条目，同时显式写回条目列表以刷新缓存
 */
const deleteCategory = async (key: string, categories: ApiCategory[]): Promise<ToolResult> => {
  if (!key) return invalid('delete 必填：category_key');
  if (!categories.some((category) => category.category_key === key)) {
    return invalid(`分类不存在：${key}`);
  }
  const items = (await readApiItems()).filter((item) => item.category_id !== key);
  await writeApiCategories(categories.filter((category) => category.category_key !== key));
  await writeApiItems(items);
  return {
    ok: true,
    data: { category_key: key, deleted: true },
    summary: `已删除接口分类 ${key} 及其下 API 条目`,
  };
};

/**
 * manage_api_categories 工具实现（接口分类增删改）
 * @description 与「接口分类」页同源：读 hp_api_categories → 内存演算 → 整份写回；
 *   属 MUTATION_TOOLS，严格模式自动建审批单。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "新建一个叫支付的接口分类" → { action: 'create', category_key: 'cat_payment', name: '支付' }
 *   - "把 cat_cache 改名叫缓存查询" → { action: 'update', category_key: 'cat_cache', name: '缓存查询' }
 */
export const manageApiCategoriesTool: ToolImplementation = {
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
      const categories = await readApiCategories();
      if (action === 'create') return createCategory(args, categories);
      if (action === 'update') return updateCategory(args, categories);
      return deleteCategory(text(args.category_key), categories);
    } catch (err) {
      return invalid(`写入接口分类失败：${(err as Error).message}`);
    }
  },
};
