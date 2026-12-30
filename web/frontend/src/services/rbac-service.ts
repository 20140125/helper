import { BaseService } from './base-service';
import type {
  RbacRolesResponse,
  RbacUsersResponse,
  RbacPermissionsResponse,
  UserRoleResponse,
} from '@/types/rbac';

// ==============================
// Service 类
// ==============================

/**
 * RBAC 权限管理服务类
 * @description 封装角色管理、用户角色绑定、权限元信息管理相关的 API 接口
 */
export class RbacService extends BaseService {
  /**
   * 获取角色管理页面数据（角色列表 + 用户列表 + 权限元信息 + 全量权限码）
   * @returns {Promise<RbacRolesResponse>} 角色管理聚合响应
   * @description 用于角色管理页初始化，一次请求拉全信息避免多次往返
   * @example
   * const service = new RbacService();
   * const result = await service.fetchRoles();
   * console.log('角色列表:', result.roles);
   * console.log('用户列表:', result.users);
   * console.log('权限元信息:', result.permissions);
   * console.log('全量权限码:', result.all_permissions);
   */
  fetchRoles = async (): Promise<RbacRolesResponse> => {
    return this.get<RbacRolesResponse>('/rbac/roles');
  };

  /**
   * 获取用户管理数据（用户列表 + 角色列表）
   * @returns {Promise<RbacUsersResponse>} 用户管理聚合响应
   * @description 用于用户管理页初始化，一次请求拉用户与可选角色列表
   * @example
   * const service = new RbacService();
   * const result = await service.fetchUsers();
   * console.log('用户列表:', result.users);
   * console.log('角色列表:', result.roles);
   */
  fetchUsers = async (): Promise<RbacUsersResponse> => {
    return this.get<RbacUsersResponse>('/rbac/users');
  };

  /**
   * 获取权限元信息列表
   * @returns {Promise<RbacPermissionsResponse>} 权限元信息响应
   * @description 返回全量权限元数据（权限码、分组、路由等），用于权限管理页渲染
   * @example
   * const service = new RbacService();
   * const result = await service.fetchPermissions();
   * console.log('权限元信息:', result.permissions);
   */
  fetchPermissions = async (): Promise<RbacPermissionsResponse> => {
    return this.get<RbacPermissionsResponse>('/rbac/permissions');
  };

  /**
   * 修改用户角色
   * @param {string} email - 用户邮箱
   * @param {string} roleId - 角色 ID
   * @returns {Promise<UserRoleResponse>} 用户角色更新响应
   * @description 将指定邮箱用户的角色重新绑定为目标 roleId
   * @example
   * const service = new RbacService();
   * const result = await service.updateUserRole('user@example.com', 'role-123');
   * console.log('更新响应:', result);
   */
  updateUserRole = async (email: string, roleId: string): Promise<UserRoleResponse> => {
    return this.put<UserRoleResponse>(`/rbac/users/${encodeURIComponent(email)}/role`, { roleId });
  };
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建 RBAC 服务实例的工厂函数
 * @description 提供 RbacService 类的实例，确保服务实例的一致性
 * @returns {RbacService} RBAC 服务实例
 */
export const createRbacService = (): RbacService => new RbacService();

/**
 * 默认导出的 RBAC 服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createRbacService 工厂函数
 */
export default createRbacService();
