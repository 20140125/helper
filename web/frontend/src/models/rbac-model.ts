import { ref, computed, onMounted, onBeforeUnmount, type Ref, type ComputedRef } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { RbacService } from '@/services/rbac-service';
import { useAuthStore } from '@/stores/auth';
import { usePlaygroundStore } from '@/stores/playground';
import { UserRoleFormData } from '@/data/initiate-data';
import { enhanceFields, type HandlerRegistry } from '@/utils/field-enhancer';
import { createRbacHandlers } from '@/utils/handler-registry';
import { PermissionSelection } from '@/utils/rbac';
import { BaseModel } from '@/models/base-model';
import type { RoleConfig, PermissionMeta, UserInfo, IUserRoleFormData } from '@/types/rbac';
import type { AutoFormField } from '@/types/auto-form';

/**
 * RBAC 管理页面数据模型类
 * @description 角色列表只读展示与详情查看，用户角色分配由用户管理页复用；角色变更统一走贾维斯
 */
export class RbacModel extends BaseModel {
  // ==============================
  // 依赖注入（service、store）
  // ==============================

  /**
   * RBAC 服务实例
   * @type {RbacService}
   * @description 用于角色、用户、权限的查询与用户角色分配接口调用
   */
  rbacService: RbacService = new RbacService();

  /**
   * 鉴权状态存储实例
   * @type {ReturnType<typeof useAuthStore>}
   * @description 用于读取鉴权信息，判断是否为超级管理员
   */
  authStore: ReturnType<typeof useAuthStore> = useAuthStore();

  /**
   * Playground 模板全局存储实例
   * @type {ReturnType<typeof usePlaygroundStore>}
   * @description 缓存全量模板，避免重复请求
   */
  playgroundStore: ReturnType<typeof usePlaygroundStore> = usePlaygroundStore();

  /**
   * 从 JSON 加载的原始字段模板缓存
   * @type {Ref<Record<string, unknown[]>>}
   * @description key 为模板 id，使用 ref 确保响应式更新
   */
  rawTemplates: Ref<Record<string, unknown[]>> = ref({});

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
   * 用户角色抽屉显隐状态
   * @type {Ref<boolean>}
   * @description 控制修改用户角色抽屉的展开
   */
  userRoleDrawerVisible: Ref<boolean> = ref(false);

  /**
   * 当前正在编辑的用户
   * @type {Ref<UserInfo | null>}
   * @description 抽屉中修改角色的目标用户
   */
  editingUser: Ref<UserInfo | null> = ref(null);

  /**
   * 用户角色表单数据
   * @type {Ref<IUserRoleFormData>}
   * @description auto-form 组件的 v-model 绑定值
   */
  userRoleFormData: Ref<IUserRoleFormData> = ref({ ...UserRoleFormData });

  // ==============================
  // 权限选择工具
  // ==============================

  /**
   * 用户角色抽屉中用于只读预览「已选角色」所拥有的权限
   * @description 数据源随 userRoleFormData.roleId 变化；setSelectedPermissions 为 noop（只读）
   */
  userRolePermissionSelection = new PermissionSelection({
    getPermissionMetas: () => this.permissionMetas.value,
    getSelectedPermissions: () => this.selectedUserRolePermissions.value,
    setSelectedPermissions: () => {
      // readonly preview, intentionally noop
    },
  });

  // ==============================
  // 计算属性
  // ==============================

  /**
   * 查看当前会话是否为超级管理员
   * @type {ComputedRef<boolean>}
   */
  isSuperAdmin: ComputedRef<boolean> = computed(() => this.authStore.isAdmin);

  /**
   * 可分配的角色列表
   * @type {ComputedRef<RoleConfig[]>}
   */
  assignableRoles: ComputedRef<RoleConfig[]> = computed(
    () => this.roles.value.filter((r) => r.id !== 'super_admin'),
  );

  /**
   * 用户角色抽屉当前选中角色所拥有的权限码列表
   * @type {ComputedRef<string[]>}
   */
  selectedUserRolePermissions: ComputedRef<string[]> = computed(() => {
    const roleId = this.userRoleFormData.value.roleId;
    if (!roleId) return [];
    const role = this.roles.value.find((r) => r.id === roleId);
    return role ? [...role.permissions] : [];
  });

  /**
   * RBAC handler 注册表
   * @type {ComputedRef<HandlerRegistry>}
   */
  rbacHandlers: ComputedRef<HandlerRegistry> = computed(() => createRbacHandlers({
    getPermissionMetas: () => this.permissionMetas.value,
    getRoles: () => this.assignableRoles.value,
  }));

  /**
   * 从缓存获取指定模板并增强
   * @param {string} id - 模板 id
   * @returns {AutoFormField[]} 增强后的字段配置
   */
  getEnhancedFields(id: string): AutoFormField[] {
    const raw = this.rawTemplates.value[id];
    if (!raw || raw.length === 0) return [];
    return enhanceFields(raw, this.rbacHandlers.value);
  }

  /**
   * 用户角色对话框的 auto-form 字段配置
   * @type {ComputedRef<AutoFormField[]>}
   */
  userRoleFormFields: ComputedRef<AutoFormField[]> = computed(
    () => this.getEnhancedFields('rbac-user-role-form'),
  );

  // ==============================
  // 公共方法
  // ==============================

  /**
   * 加载 RBAC 配置
   * @returns {Promise<void>}
   * @description 并行加载角色/用户/权限元信息与 playground 模板，并从缓存中提取所需模板 fields
   */
  loadConfig = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      const [{ data: { roles, users, permissionMetas, allPermissions } }] = await Promise.all([
        this.rbacService.fetchRoles(),
        this.playgroundStore.fetchTemplates(),
      ]);

      // 从全局 playground store 缓存中按 id 提取用户角色表单模板 fields
      const templateId = 'rbac-user-role-form';
      const fields = this.playgroundStore.getFieldsById(templateId);
      if (fields.length > 0) {
        this.rawTemplates.value[templateId] = fields;
      }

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
   * 打开修改用户角色抽屉
   * @param {UserInfo} user - 要修改角色的用户
   * @returns {void}
   * @description 将用户信息回填到表单并展开抽屉
   */
  handleEditUserRole = (user: UserInfo): void => {
    this.editingUser.value = user;
    this.userRoleFormData.value = {
      email: user.email,
      roleId: user.roleId,
    };
    this.userRoleDrawerVisible.value = true;
  };

  /**
   * 提交用户角色修改
   * @returns {Promise<void>}
   * @description 调用后端修改用户角色接口，成功后刷新配置
   */
  submitUserRole = async (): Promise<void> => {
    if (!this.editingUser.value) return;
    const roleId = this.userRoleFormData.value.roleId;
    if (!roleId) {
      MessagePlugin.warning(this.localeStore.t.rbac.roleRequired);
      return;
    }

    this.pageLoading.value = true;
    try {
      const result = await this.rbacService.updateUserRole(
        this.editingUser.value.email,
        roleId,
      );
      MessagePlugin.success(result.message);
      this.userRoleDrawerVisible.value = false;
      await this.loadConfig();
    } catch (e) {
      const err = e as { response?: { data?: { message?: string } }; message?: string };
      MessagePlugin.error(err?.response?.data?.message ?? err?.message ?? this.localeStore.t.rbac.opFailed);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 根据角色 ID 获取角色名称
   * @param {string} roleId - 角色 ID
   * @returns {string} 角色名称，未找到时返回「未知角色」文案
   */
  getRoleName = (roleId: string): string => {
    return this.roles.value.find((r) => r.id === roleId)?.name ?? this.localeStore.t.rbac.unknownRole;
  };

  /**
   * 关闭用户角色抽屉
   * @returns {void}
   */
  closeUserRoleDrawer = (): void => {
    this.userRoleDrawerVisible.value = false;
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
