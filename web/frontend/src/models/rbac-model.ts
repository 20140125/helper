import { ref, onMounted, onBeforeUnmount, type Ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { RbacService } from '@/services/rbac-service';
import { BaseModel } from '@/models/base-model';
import type { RoleConfig, PermissionMeta, UserInfo } from '@/types/rbac';

/**
 * RBAC 管理页面数据模型类
 * @description 角色与用户列表只读展示与详情查看；角色、用户授权变更统一走贾维斯
 */
export class RbacModel extends BaseModel {
  // ==============================
  // 依赖注入（service、store）
  // ==============================

  /**
   * RBAC 服务实例
   * @type {RbacService}
   * @description 用于角色、用户与权限元信息的查询接口调用
   */
  rbacService: RbacService = new RbacService();

  // ==============================
  // 状态变量（ref）
  // ==============================

  /**
   * 角色列表
   * @type {Ref<RoleConfig[]>}
   * @description 后端返回的所有角色配置
   */
  roles: Ref<RoleConfig[]> = ref([]);

  /**
   * 用户列表
   * @type {Ref<UserInfo[]>}
   * @description 后端返回的所有用户信息
   */
  users: Ref<UserInfo[]> = ref([]);

  /**
   * 权限元信息列表
   * @type {Ref<PermissionMeta[]>}
   * @description 权限分组与中文说明
   */
  permissionMetas: Ref<PermissionMeta[]> = ref([]);

  /**
   * 所有权限码列表
   * @type {Ref<string[]>}
   * @description 后端注册的权限码全集
   */
  allPermissions: Ref<string[]> = ref([]);

  /**
   * 角色详情抽屉显隐状态
   * @type {Ref<boolean>}
   * @description 控制角色只读详情抽屉的展开
   */
  detailDrawerVisible: Ref<boolean> = ref(false);

  /**
   * 当前查看的角色详情
   * @type {Ref<RoleConfig | null>}
   * @description 关闭抽屉时清空，避免下次打开闪现旧数据
   */
  detailRole: Ref<RoleConfig | null> = ref(null);

  /**
   * 用户详情抽屉显隐状态
   * @type {Ref<boolean>}
   * @description 控制用户只读详情抽屉的展开
   */
  userDetailDrawerVisible: Ref<boolean> = ref(false);

  /**
   * 当前查看的用户详情
   * @type {Ref<UserInfo | null>}
   * @description 关闭抽屉时清空，避免下次打开闪现旧数据
   */
  detailUser: Ref<UserInfo | null> = ref(null);

  // ==============================
  // 公共方法
  // ==============================

  /**
   * 加载 RBAC 配置
   * @returns {Promise<void>}
   * @description 一次请求拉取角色、用户、权限元信息与全量权限码
   */
  loadConfig = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      const { data: { roles, users, permissionMetas, allPermissions } } = await this.rbacService.fetchRoles();
      this.roles.value = roles;
      this.users.value = users;
      this.permissionMetas.value = permissionMetas;
      this.allPermissions.value = allPermissions;
    } catch (e) {
      MessagePlugin.error(e instanceof Error ? e.message : this.localeStore.t.rbac.loadFailed);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 打开角色详情抽屉
   * @param {RoleConfig} role - 被点击的角色卡片（详情已随列表返回）
   * @returns {void}
   */
  openRoleDetail = (role: RoleConfig): void => {
    this.detailRole.value = role;
    this.detailDrawerVisible.value = true;
  };

  /**
   * 关闭角色详情抽屉
   * @returns {void}
   * @description 同步清空详情数据，避免下次打开时闪现旧内容
   */
  closeRoleDetail = (): void => {
    this.detailDrawerVisible.value = false;
    this.detailRole.value = null;
  };

  /**
   * 打开用户详情抽屉
   * @param {UserInfo} user - 被点击的用户卡片（详情已随列表返回）
   * @returns {void}
   */
  openUserDetail = (user: UserInfo): void => {
    this.detailUser.value = user;
    this.userDetailDrawerVisible.value = true;
  };

  /**
   * 关闭用户详情抽屉
   * @returns {void}
   * @description 同步清空详情数据，避免下次打开时闪现旧内容
   */
  closeUserDetail = (): void => {
    this.userDetailDrawerVisible.value = false;
    this.detailUser.value = null;
  };

  /**
   * 根据角色 ID 获取角色名称
   * @param {string} roleId - 角色 ID
   * @returns {string} 角色名称，未找到时返回「未知角色」文案
   */
  getRoleName = (roleId: string): string => {
    return this.roles.value.find((r) => r.id === roleId)?.name ?? this.localeStore.t.rbac.unknownRole;
  };

  // ==============================
  // 生命周期方法
  // ==============================

  /**
   * 组件挂载时调用的生命周期方法
   * @description 加载 RBAC 配置并启动窗口 resize 监听
   */
  mounted = (): void => {
    this.loadConfig();
    this.startResizeListener();
  };

  /**
   * 组件卸载前调用的生命周期方法
   * @description 移除窗口 resize 监听，防止内存泄漏
   */
  beforeUnmount = (): void => {
    this.stopResizeListener();
  };
}

/**
 * Composition API 包装函数
 * @description 将 RbacModel 类包装为 Composition API 可用的函数
 */
export const useRbacModel = () => {
  const model = new RbacModel();

  onMounted(() => model.mounted());
  onBeforeUnmount(() => model.beforeUnmount());

  return {

    ...model,
  };
};
