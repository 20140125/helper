import { readRbacConfig, writeRbacConfig, readAllPermissionCodes } from '@/utils/rbac';
import type { RbacConfig, RoleConfig, UserRole } from '@/types/rbac';
import type { ToolImplementation, ToolResult } from '@/types/ai-chat';
import type { Permission } from '@/types/permission';

/** 归一化入参（模块内部使用，不对外暴露） */
type RbacParams = {
  action: string;
  email: string;
  roleId: string;
  roleName: string;
  description: string;
};

/** 单个 action 的执行上下文（模块内部使用） */
type RbacCall = {
  params: RbacParams;
  config: RbacConfig;
  args: Record<string, unknown>;
};

/**
 * 生成「YYYY-MM-DD HH:mm:ss」时间戳
 * @returns {string} 本地时间字符串
 */
const nowStamp = (): string => {
  const now = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} `
    + `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
};

/**
 * 读取字符串参数并去首尾空白
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串
 */
const paramText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 解析入参：去空白，邮箱统一小写
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {RbacParams} 归一化参数
 */
const parseParams = (args: Record<string, unknown>): RbacParams => ({
  action: paramText(args.action),
  email: typeof args.email === 'string' ? args.email.trim().toLowerCase() : '',
  roleId: paramText(args.role_id),
  roleName: paramText(args.role_name),
  description: paramText(args.description),
});

/**
 * 解析并校验权限码列表
 * @param {unknown} raw - LLM 传入的 permissions（逗号分隔字符串或数组）
 * @returns {{ ok: true; list: Permission[] } | { ok: false; reason: string }} 校验结果
 * @description 权限码必须已在数据库 hp_permissions（权限元信息表）中登记，防止 LLM 编造权限码
 */
const parsePermissions = async (
  raw: unknown,
): Promise<{ ok: true; list: Permission[] } | { ok: false; reason: string }> => {
  const arr = Array.isArray(raw)
    ? raw.map((x) => String(x).trim()).filter(Boolean)
    : typeof raw === 'string'
      ? raw.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
  if (arr.length === 0) return { ok: false, reason: 'permissions 不能为空' };

  const allowed = new Set<string>(await readAllPermissionCodes());
  const unknown = arr.filter((p) => !allowed.has(p));
  if (unknown.length > 0) {
    return { ok: false, reason: `未知权限码：${unknown.join('、')}（先用 query_cache 查 hp_permissions 表核对已登记权限码）` };
  }
  return { ok: true, list: arr as Permission[] };
};

/**
 * 组装「角色不存在」错误结果，并列出现有角色
 * @param {RbacConfig} config - RBAC 配置
 * @param {string} roleId - 目标角色 ID
 * @returns {ToolResult} 工具结果
 */
const roleNotFound = (config: RbacConfig, roleId: string): ToolResult => ({
  ok: false,
  data: `角色 ${roleId || '空'} 不存在。现有角色：${config.roles.map((r) => `${r.id}(${r.name})`).join('、')}`,
});

// ── 分配 / 改角色 ──
/**
 * 分配 / 改角色
 * @param {RbacCall} call - 执行上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const assignRole = async (call: RbacCall): Promise<ToolResult> => {
  const { params, config } = call;
  if (!params.email || !params.email.includes('@')) {
    return { ok: false, data: 'email 不能为空且必须是合法邮箱' };
  }
  const role = config.roles.find((r) => r.id === params.roleId);
  if (!role) return roleNotFound(config, params.roleId);
  const stamp = nowStamp();
  const idx = config.userRoles.findIndex((u) => u.email === params.email);
  const binding: UserRole = { email: params.email, roleId: params.roleId, assignedAt: stamp };
  if (idx === -1) config.userRoles.push(binding);
  else config.userRoles[idx] = binding;
  await writeRbacConfig(config);
  return {
    ok: true,
    data: { email: params.email, role_id: params.roleId, role_name: role.name },
    summary: `已将 ${params.email} 设为「${role.name}」`,
  };
};

// ── 收回角色 ──
/**
 * 收回角色
 * @param {RbacCall} call - 执行上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const revokeRole = async (call: RbacCall): Promise<ToolResult> => {
  const { params, config } = call;
  if (!params.email) return { ok: false, data: 'email 不能为空' };
  const before = config.userRoles.length;
  config.userRoles = config.userRoles.filter((u) => u.email !== params.email);
  if (config.userRoles.length === before) {
    return { ok: false, data: `${params.email} 当前没有分配任何角色，无需收回` };
  }
  await writeRbacConfig(config);
  return { ok: true, data: { email: params.email, revoked: true }, summary: `已收回 ${params.email} 的角色` };
};

// ── 新建角色 ──
/**
 * 新建角色
 * @param {RbacCall} call - 执行上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const createRole = async (call: RbacCall): Promise<ToolResult> => {
  const { params, config, args } = call;
  if (!params.roleName) return { ok: false, data: 'role_name 不能为空' };
  const parsed = await parsePermissions(args.permissions);
  if (!parsed.ok) return { ok: false, data: parsed.reason };
  const stamp = nowStamp();
  const id = `role_${Date.now()}`;
  const role: RoleConfig = {
    id,
    name: params.roleName,
    description: params.description || params.roleName,
    permissions: parsed.list,
    builtin: false,
    created_at: stamp,
    updated_at: stamp,
  };
  config.roles.push(role);
  await writeRbacConfig(config);
  return {
    ok: true,
    data: { role_id: id, name: role.name, permissions: role.permissions },
    summary: `已新建角色「${role.name}」（${id}），含 ${role.permissions.length} 项权限`,
  };
};

// ── 改角色权限 ──
/**
 * 改角色权限
 * @param {RbacCall} call - 执行上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const updateRolePermissions = async (call: RbacCall): Promise<ToolResult> => {
  const { params, config, args } = call;
  const role = config.roles.find((r) => r.id === params.roleId);
  if (!role) return roleNotFound(config, params.roleId);
  const parsed = await parsePermissions(args.permissions);
  if (!parsed.ok) return { ok: false, data: parsed.reason };
  role.permissions = parsed.list;
  role.updated_at = nowStamp();
  await writeRbacConfig(config);
  return {
    ok: true,
    data: { role_id: role.id, name: role.name, permissions: role.permissions },
    summary: `角色「${role.name}」权限已更新为 ${role.permissions.length} 项`,
  };
};

/**
 * 组装未知 action 的错误结果
 * @param {RbacParams} params - 归一化参数
 * @returns {ToolResult} 工具结果
 */
const unknownAction = (params: RbacParams): ToolResult => ({
  ok: false,
  data: `未知 action：${params.action || '空'}（可选 assign_role / revoke_role / create_role / update_role_permissions）`,
});

/** action → 处理函数映射 */
const HANDLERS: Record<string, (call: RbacCall) => Promise<ToolResult>> = {
  assign_role: assignRole,
  revoke_role: revokeRole,
  create_role: createRole,
  update_role_permissions: updateRolePermissions,
};

/**
 * manage_rbac 工具实现（角色与用户授权写能力）
 * @description 把 RBAC 的增删改从 Web 页面开放给贾维斯，并纳入副作用白名单——
 *   严格模式下会先建审批单，由超级管理员通过后生效，避免 AI 擅自改权限。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "把 alice@xx.com 设成管理员"    → { action: 'assign_role', email: 'alice@xx.com', role_id: 'role_admin' }
 *   - "建一个只读角色"                → { action: 'create_role', role_name: '只读', permissions: ['dashboard:view'] }
 *   - "给运营角色加上规则编辑权限"    → { action: 'update_role_permissions', role_id: 'role_ops', permissions: [...] }
 */
/** 校验字符串入参长度与 hp_users / hp_roles 列宽对齐，避免 Data too long */
const validateParamLengths = (params: RbacParams): string | null => {
  if (params.email.length > 255) return 'email 超长（最多 255 字符）';
  if (params.roleName.length > 100) return 'role_name 超长（最多 100 字符）';
  if (params.description.length > 500) return 'description 超长（最多 500 字符）';
  return null;
};

export const manageRbacTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const params = parseParams(args);
    const lengthError = validateParamLengths(params);
    if (lengthError) return { ok: false, data: lengthError };
    const config = await readRbacConfig();
    const handler = HANDLERS[params.action];
    if (!handler) return unknownAction(params);
    return handler({ params, config, args });
  },
};
