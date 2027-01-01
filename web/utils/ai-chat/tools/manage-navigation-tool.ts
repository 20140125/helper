/**
 * manage_navigation 工具实现：审批通过后维护侧边栏分组与页面注册表
 * @description 「导航数据管理」页已收敛为只读详情，写能力下沉到贾维斯。三层硬约束：
 *   1) 只有人工审批通过后的执行上下文（ctx.viaApproval）才允许写库，直接调用一律拒绝；
 *   2) 审批人权限必须含 config:edit（与 Web 编辑接口同源）；
 *   3) 字段白名单 + 复用 utils/navigation.ts 的 normalize / save / delete，
 *      稳定标识只允许通过 key 传入，写后由 save / delete 自动失效 navigation: 缓存。
 *
 * 流程：request_approval({ tool: 'manage_navigation', args, reason })（或严格模式自动建单）
 *   → 超级管理员在「AI 审批」页通过 → executeApproval 用 viaApproval: true 调用本工具
 *   → 校验并写 hp_nav_groups / hp_nav_items，下次读导航即生效。
 */
import type { ToolContext, ToolImplementation, ToolResult } from '@/types/ai-chat';
import type { NavGroup, NavItem } from '@/types/navigation';
import { readPermissionMetas } from '@/utils/rbac';
import {
  deleteNavGroup,
  deleteNavItem,
  listNavigation,
  normalizeNavGroup,
  normalizeNavItem,
  saveNavGroup,
  saveNavItem,
} from '@/utils/navigation';

/** 编辑导航所需权限码 */
const EDIT_PERMISSION = 'config:edit';

/** 支持的动作与目标 */
const ACTIONS = ['create', 'update', 'delete'] as const;
const TARGETS = ['group', 'item'] as const;

/** 分组可写字段（稳定标识 groupKey 只从 key 取） */
const GROUP_FIELDS = ['labelKey', 'icon', 'sortOrder', 'enabled'] as const;

/** 页面可写字段（稳定标识 routeName 只从 key 取） */
const ITEM_FIELDS = [
  'path', 'labelKey', 'labelZh', 'icon', 'groupKey', 'inMenu', 'sortOrder',
  'permissionCode', 'superAdminOnly', 'description', 'coveredByTools', 'enabled',
] as const;

/** 禁止删除的页面：删掉后导航管理页自身失去入口 */
const PROTECTED_ROUTE_NAMES = ['navigation-admin'];

type NavigationAction = typeof ACTIONS[number];
type NavigationTarget = typeof TARGETS[number];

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
 * 写库前置守卫：仅人工审批上下文 + 审批人二次权限校验
 * @param {ToolContext} ctx - 工具上下文
 * @returns {ToolResult | null} 不通过返回错误结果，通过返回 null
 */
const validateApproval = (ctx: ToolContext): ToolResult | null => {
  if (ctx.viaApproval !== true) {
    return {
      ok: false,
      data: '修改导航数据必须走人工审批：请用 request_approval 提交申请（tool="manage_navigation"），'
        + '或开启严格模式由系统自动建单；超级管理员在「AI 审批」页通过后才会写库。',
    };
  }
  if (!(ctx.userPermissions ?? []).includes(EDIT_PERMISSION)) {
    return { ok: false, data: `当前审批人缺少 ${EDIT_PERMISSION} 权限` };
  }
  return null;
};

/**
 * 只取白名单里显式传入的字段
 * @param {Record<string, unknown>} args - 工具入参
 * @param {readonly string[]} fields - 允许字段
 * @returns {Record<string, unknown>} 白名后的入参
 */
const pick = (args: Record<string, unknown>, fields: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(fields.filter((field) => args[field] !== undefined).map((field) => [field, args[field]]));

/**
 * 校验页面引用的分组与权限码存在
 * @param {NavItem} item - 已规范化的页面
 * @param {Record<string, unknown>} args - 工具入参（只校验本次显式传入的引用，兼容历史脏数据）
 * @param {Set<string>} groupKeys - 现有分组标识
 * @param {Set<string>} permissionCodes - 现有权限码
 * @returns {ToolResult | null} 引用不存在时返回错误结果
 */
const validateItemRefs = (
  item: NavItem, args: Record<string, unknown>, groupKeys: Set<string>, permissionCodes: Set<string>,
): ToolResult | null => {
  if (args.groupKey !== undefined && item.groupKey && !groupKeys.has(item.groupKey)) {
    return invalid(`菜单分组不存在：${item.groupKey}（先用 query_pages 或导航详情确认 group_key）`);
  }
  if (args.permissionCode !== undefined && item.permissionCode && !permissionCodes.has(item.permissionCode)) {
    return invalid(`权限码不存在：${item.permissionCode}（先用 query_cache 查 hp_permissions 表确认权限码）`);
  }
  return null;
};

/**
 * 组装写入成功结果
 * @param {NavigationAction} action - 动作
 * @param {NavigationTarget} target - 目标
 * @param {string} key - 稳定标识
 * @returns {ToolResult} 成功结果
 */
const success = (action: NavigationAction, target: NavigationTarget, key: string): ToolResult => ({
  ok: true,
  data: { action, target, key },
  summary: `已${action === 'create' ? '新增' : action === 'update' ? '更新' : '删除'}${target === 'group' ? '菜单分组' : '页面入口'} ${key}（审批通过后生效）`,
});

/**
 * 删除分组或页面
 * @param {NavigationTarget} target - 目标
 * @param {string} key - 稳定标识
 * @returns {Promise<ToolResult>} 工具结果
 */
const deleteEntry = async (target: NavigationTarget, key: string): Promise<ToolResult> => {
  if (target === 'item' && PROTECTED_ROUTE_NAMES.includes(key)) {
    return invalid(`页面 ${key} 是导航管理入口，禁止删除；如只需隐藏请把 inMenu 设为 false`);
  }
  const deleted = target === 'group' ? await deleteNavGroup(key) : await deleteNavItem(key);
  return deleted ? success('delete', target, key)
    : invalid(`${target === 'group' ? '菜单分组' : '页面入口'}不存在：${key}`);
};

/**
 * 校验动作、目标与稳定标识
 * @param {string} action - 归一化后的动作
 * @param {string} target - 归一化后的目标
 * @param {string} key - 归一化后的稳定标识
 * @returns {ToolResult | null} 不通过返回错误结果，通过返回 null
 * @description 顺序与提示同审批通过后的原入口一致：action → target → key。
 */
const validateParams = (action: string, target: string, key: string): ToolResult | null => {
  if (!(ACTIONS as readonly string[]).includes(action)) {
    return invalid(`未知 action：${action || '空'}（可选 ${ACTIONS.join(' / ')}）`);
  }
  if (!(TARGETS as readonly string[]).includes(target)) {
    return invalid(`未知 target：${target || '空'}（可选 ${TARGETS.join(' / ')}）`);
  }
  if (!key) return invalid('key 必填：分组填 group_key，页面填 route_name；清单用 query_pages');
  return null;
};

/**
 * 保存分组：字段白名单 + normalize 校验
 * @param {Record<string, unknown>} args - 工具入参
 * @param {NavGroup | NavItem | undefined} current - 库内现有行
 * @param {string} key - 稳定标识
 * @returns {Promise<ToolResult | null>} 失败返回错误结果，成功返回 null
 */
const saveGroupEntry = async (
  args: Record<string, unknown>, current: NavGroup | NavItem | undefined, key: string,
): Promise<ToolResult | null> => {
  const body = { ...(current ?? {}), ...pick(args, GROUP_FIELDS), groupKey: key };
  const group = normalizeNavGroup(body);
  if (!group) return invalid('分组参数不合法：labelKey 必填且 ≤64 字符，groupKey ≤32 字符');
  await saveNavGroup(group);
  return null;
};

/**
 * 保存页面：字段白名单 + normalize + 引用校验
 * @param {Record<string, unknown>} args - 工具入参
 * @param {NavGroup | NavItem | undefined} current - 库内现有行
 * @param {string} key - 稳定标识
 * @param {Set<string>} groupKeys - 现有分组标识
 * @param {Set<string>} permissionCodes - 现有权限码
 * @returns {Promise<ToolResult | null>} 失败返回错误结果，成功返回 null
 */
const saveItemEntry = async (
  args: Record<string, unknown>, current: NavGroup | NavItem | undefined, key: string,
  groupKeys: Set<string>, permissionCodes: Set<string>,
): Promise<ToolResult | null> => {
  const body = { ...(current ?? {}), ...pick(args, ITEM_FIELDS), routeName: key };
  const item = normalizeNavItem(body);
  if (!item) return invalid('页面参数不合法：path 必填且以 / 开头，labelKey 必填且 ≤64 字符');
  const refError = validateItemRefs(item, args, groupKeys, permissionCodes);
  if (refError) return refError;
  await saveNavItem(item);
  return null;
};

/**
 * 审批通过后的写库演算（含原有异常兜底）
 * @param {Record<string, unknown>} args - 工具入参
 * @param {NavigationAction} action - 动作
 * @param {NavigationTarget} target - 目标
 * @param {string} key - 稳定标识
 * @returns {Promise<ToolResult>} 工具结果
 * @description 读导航与权限元数据后判定存在性，再按目标分派到删除 / 保存分组 / 保存页面。
 */
const execute = async (
  args: Record<string, unknown>, action: NavigationAction, target: NavigationTarget, key: string,
): Promise<ToolResult> => {
  try {
    const [{ groups, items }, metas] = await Promise.all([listNavigation(), readPermissionMetas()]);
    const groupKeys = new Set(groups.map((g) => g.groupKey));
    const permissionCodes = new Set(metas.map((m) => m.code));
    if (action === 'delete') return deleteEntry(target, key);

    const exists = target === 'group'
      ? groups.some((g) => g.groupKey === key)
      : items.some((i) => i.routeName === key);
    if (action === 'create' && exists) return invalid(`标识已存在：${key}（修改请用 action=update）`);
    if (action === 'update' && !exists) return invalid(`标识不存在：${key}（新增请用 action=create）`);

    // update 以现有行打底，只覆盖显式传入的白名单字段；create 只给白名单字段
    const current: NavGroup | NavItem | undefined = target === 'group'
      ? groups.find((g) => g.groupKey === key)
      : items.find((i) => i.routeName === key);
    const writeError = target === 'group'
      ? await saveGroupEntry(args, current, key)
      : await saveItemEntry(args, current, key, groupKeys, permissionCodes);
    if (writeError) return writeError;
    return success(action, target, key);
  } catch (err) {
    return invalid(`写入导航数据失败：${(err as Error).message}`);
  }
};

/**
 * manage_navigation 工具实现（导航分组 / 页面入口增删改）
 * @description 与「导航数据管理」页同源：复用 normalizeNavGroup / normalizeNavItem 做字段白名单与长度钳制，
 *   update 以库内现有行合并传入字段，避免漏传把其它列清零；属 MUTATION_TOOLS，严格模式自动建审批单。
 */
export const manageNavigationTool: ToolImplementation = {
  invoke: async (args, ctx: ToolContext): Promise<ToolResult> => {
    const guard = validateApproval(ctx);
    if (guard) return guard;

    const action = text(args.action);
    const target = text(args.target);
    const key = text(args.key);
    const paramError = validateParams(action, target, key);
    if (paramError) return paramError;

    return execute(args, action as NavigationAction, target as NavigationTarget, key);
  },
};
