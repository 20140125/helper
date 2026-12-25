import { isAdminEmail, readUsers } from '@/utils/auth';
import { readPermissionMetas, readAllPermissionCodes } from './permission-meta';
import { readRbacConfig } from './config';
import type { RbacRolesView } from '@/types/rbac';

/**
 * 构造角色管理页所需的完整视图数据
 * @returns {Promise<RbacRolesView>} 角色、用户、权限元信息与全量权限码
 * @description 供 GET /api/rbac/roles 与 /api/bootstrap 的 rbacRoles 数据块复用；
 *   超管身份由邮箱判定，普通用户按 hp_user_roles 绑定回退到 viewer
 */
export const getRbacRolesView = async (): Promise<RbacRolesView> => {
  const [config, usersStore, permissionMetas, allPermissions] = await Promise.all([
    readRbacConfig(),
    readUsers(),
    readPermissionMetas(),
    readAllPermissionCodes(),
  ]);

  const users = usersStore.users.map((u) => ({
    ...u,
    isSuperAdmin: isAdminEmail(u.email),
    roleId: (() => {
      if (isAdminEmail(u.email)) return 'super_admin';
      const userRole = config.userRoles.find((ur) => ur.email === u.email);
      return userRole?.roleId ?? 'viewer';
    })(),
  }));

  return { roles: config.roles, users, permissionMetas, allPermissions };
};
