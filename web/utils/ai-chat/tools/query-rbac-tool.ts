import {
  readRbacConfig,
  readPermissionMetas,
  readAllPermissionCodes,
  type RbacConfig,
  type PermissionMeta,
} from '@/routes/utils';
import type { ToolImplementation, ToolContext, ToolResult } from '@/types/ai-chat';

/** 可查询的 RBAC 维度 */
const RBAC_TARGETS = ['overview', 'roles', 'users', 'permissions'] as const;

/** 各维度所需的权限码 */
const TARGET_PERMISSION: Record<string, string> = {
  overview: 'rbac:roles:view',
  roles: 'rbac:roles:view',
  users: 'rbac:users:view',
  permissions: 'rbac:permissions:view',
};

/** 返回条数上限 */
const MAX_ITEMS = 100;

/**
 * 读取字符串参数
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串，字符串去首尾空白
 */
const paramText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 解析 target（空串回退 overview）
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {string} 归一化后的 target
 */
const parseTarget = (args: Record<string, unknown>): string => paramText(args.target) || 'overview';

/**
 * 读取关键字（转小写、去空白）
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {string} 归一化后的关键字
 */
const parseKeyword = (args: Record<string, unknown>): string =>
  (typeof args.keyword === 'string' ? args.keyword.toLowerCase().trim() : '');

/**
 * 校验 target 是否合法
 * @param {string} target - 归一化后的 target
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateTarget = (target: string): ToolResult | null => {
  if (!RBAC_TARGETS.includes(target as (typeof RBAC_TARGETS)[number])) {
    return { ok: false, data: `不支持 target="${target}"，可用：${RBAC_TARGETS.join('、')}` };
  }
  return null;
};

/**
 * 校验当前用户是否有权限查看该维度
 * @param {string} target - 归一化后的 target
 * @param {ToolContext} ctx - 工具上下文
 * @returns {ToolResult | null} 无权时返回错误结果，有权返回 null
 */
const checkPermission = (target: string, ctx: ToolContext): ToolResult | null => {
  const permissions = ctx.userPermissions ?? [];
  const need = TARGET_PERMISSION[target];
  if (need && !permissions.includes(need)) {
    return { ok: false, data: `无权限查看 ${target}（需 ${need}）` };
  }
  return null;
};

// ── 概览 ──
/**
 * 组装概览结果
 * @param {RbacConfig} config - RBAC 配置
 * @returns {Promise<ToolResult>} 工具结果
 */
const buildOverviewResult = async (config: RbacConfig): Promise<ToolResult> => ({
  ok: true,
  data: {
    roles: config.roles.length,
    users: config.userRoles.length,
    permission_codes: (await readAllPermissionCodes()).length,
    role_names: config.roles.map((r) => r.name),
  },
  summary: `${config.roles.length} 个角色、${config.userRoles.length} 个用户绑定、`
    + `${(await readAllPermissionCodes()).length} 个权限码`,
});

// ── 角色 ──
/**
 * 组装角色列表结果
 * @param {RbacConfig} config - RBAC 配置
 * @param {string} kw - 归一化后的关键字
 * @returns {ToolResult} 工具结果
 */
const buildRolesResult = (config: RbacConfig, kw: string): ToolResult => {
  const list = config.roles
    .filter((r) => {
      if (!kw) return true;
      return r.name.toLowerCase().includes(kw) || r.id.toLowerCase().includes(kw);
    })
    .slice(0, MAX_ITEMS)
    .map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      builtin: r.builtin,
      permissions: r.permissions,
      user_count: config.userRoles.filter((u) => u.roleId === r.id).length,
    }));
  return {
    ok: true,
    data: { roles: list, total: list.length },
    summary: `共 ${list.length} 个角色`,
  };
};

// ── 用户-角色绑定 ──
/**
 * 组装用户-角色绑定结果
 * @param {RbacConfig} config - RBAC 配置
 * @param {string} kw - 归一化后的关键字
 * @returns {ToolResult} 工具结果
 */
const buildUsersResult = (config: RbacConfig, kw: string): ToolResult => {
  const roleNameById = new Map(config.roles.map((r) => [r.id, r.name]));
  const list = config.userRoles
    .filter((u) => (kw ? u.email.toLowerCase().includes(kw) : true))
    .slice(0, MAX_ITEMS)
    .map((u) => ({
      email: u.email,
      role_id: u.roleId,
      role_name: roleNameById.get(u.roleId) ?? '未知角色',
      assigned_at: u.assignedAt,
    }));
  return {
    ok: true,
    data: { users: list, total: list.length },
    summary: `共 ${list.length} 条用户-角色绑定`,
  };
};

// ── 权限码 ──
/**
 * 组装权限码清单结果
 * @param {PermissionMeta[]} metas - 权限元信息
 * @param {string} kw - 归一化后的关键字
 * @returns {ToolResult} 工具结果
 */
const buildPermissionsResult = (metas: PermissionMeta[], kw: string): ToolResult => {
  const list = metas
    .filter((m) => {
      if (!kw) return true;
      return (
        m.code.toLowerCase().includes(kw)
        || m.label.toLowerCase().includes(kw)
        || (m.group_name ?? '').toLowerCase().includes(kw)
      );
    })
    .slice(0, MAX_ITEMS)
    .map((m) => ({
      code: m.code,
      label: m.label,
      group_name: m.group_name,
      type: m.type,
      route: m.route ?? '',
      description: m.description,
    }));
  return {
    ok: true,
    data: { permissions: list, total: list.length },
    summary: `共 ${list.length} 个权限码`,
  };
};

/**
 * query_rbac 工具实现
 * @description 查询 RBAC 权限体系：角色（含权限码）、用户-角色绑定、权限码清单。
 *              按当前用户权限逐维度过滤，只有有权限的维度才返回数据。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "系统里有哪些角色？"                             → { target: 'roles' }
 *   - "张三是什么角色"                                  → { target: 'users', keyword: 'zhangsan' }
 *   - "一共有多少个权限码"                              → { target: 'permissions' }
 */
export const queryRbacTool: ToolImplementation = {
  invoke: async (args, ctx: ToolContext): Promise<ToolResult> => {
    const target = parseTarget(args);
    const invalid = validateTarget(target);
    if (invalid) return invalid;
    const denied = checkPermission(target, ctx);
    if (denied) return denied;

    const kw = parseKeyword(args);
    const [config, metas] = await Promise.all([readRbacConfig(), readPermissionMetas()]);

    return target === 'overview'
      ? buildOverviewResult(config)
      : target === 'roles'
        ? buildRolesResult(config, kw)
        : target === 'users'
          ? buildUsersResult(config, kw)
          : buildPermissionsResult(metas, kw);
  },
};
