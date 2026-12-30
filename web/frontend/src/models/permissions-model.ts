import { ref, computed, onMounted, onBeforeUnmount, type Ref, type ComputedRef } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { RbacService } from '@/services/rbac-service';
import { type PermissionMeta, type PermissionGroup } from '@/types/rbac';
import { BaseModel } from '@/models/base-model';
import type { TableColumn } from '@/types/table';
import type { TableRowData } from 'tdesign-vue-next';

/**
 * 权限列表页面数据模型类
 * @description 管理系统全量权限码的只读展示逻辑，按分组归类呈现并支持查看详情
 */
export class PermissionsModel extends BaseModel {
  // ==============================
  // 依赖注入（service、store）
  // ==============================

  /**
   * RBAC 服务实例
   * @type {RbacService}
   * @description 用于权限元信息列表接口调用
   */
  rbacService: RbacService = new RbacService();

  // ==============================
  // 状态变量（ref）
  // ==============================

  /**
   * 权限元信息列表
   * @type {Ref<PermissionMeta[]>}
   * @description 系统全量权限码及其元信息
   */
  permissionMetas: Ref<PermissionMeta[]> = ref([]);

  /**
   * 搜索关键词
   * @type {Ref<string>}
   * @description 用于按 code/label/description 模糊匹配
   */
  searchKeyword: Ref<string> = ref('');

  /**
   * 详情抽屉显隐状态
   * @type {Ref<boolean>}
   * @description 控制权限详情只读抽屉的展开
   */
  detailDrawerVisible: Ref<boolean> = ref(false);

  /**
   * 当前查看的权限详情
   * @type {Ref<PermissionMeta | null>}
   * @description 关闭抽屉时清空，避免下次打开闪现旧数据
   */
  detailPermission: Ref<PermissionMeta | null> = ref(null);

  // ==============================
  // 静态数据
  // ==============================

  /**
   * 权限列表表格列定义
   * @type {ComputedRef<TableColumn[]>}
   * @description 仅保留列元信息（colKey/title/width 等），具体单元格 UI 由视图层（permission-group-panel.vue）通过具名插槽渲染；跟随 i18n 实时刷新
   */
  columns: ComputedRef<TableColumn[]> = computed(() => {
    const t = this.localeStore.t.rbac;
    return [
      { colKey: 'code', title: t.colPermCode, width: 260 },
      { colKey: 'type', title: t.colType, width: 100 },
      { colKey: 'label', title: t.colName, width: 200 },
      { colKey: 'route', title: t.colRoute, width: 200 },
      { colKey: 'description', title: t.colDesc, ellipsis: true },
    ];
  });

  // ==============================
  // 计算属性
  // ==============================

  /**
   * 按分组归类的权限列表
   * @type {ComputedRef<PermissionGroup[]>}
   */
  permissionGroups: ComputedRef<PermissionGroup[]> = computed(() => {
    const groupMap = new Map<string, PermissionGroup>();
    for (const meta of this.permissionMetas.value) {
      if (!groupMap.has(meta.group_id)) {
        groupMap.set(meta.group_id, {
          group_id: meta.group_id,
          group_name: this.localeStore.lang === 'zh' ? meta.group_name : meta.group_id,
          items: [],
        });
      }
      groupMap.get(meta.group_id)!.items.push(meta);
    }
    return Array.from(groupMap.values());
  });

  /**
   * 经过搜索过滤后的分组列表
   * @type {ComputedRef<PermissionGroup[]>}
   */
  filteredGroups: ComputedRef<PermissionGroup[]> = computed(() => {
    const keyword = this.searchKeyword.value.trim().toLowerCase();
    if (!keyword) return this.permissionGroups.value;

    return this.permissionGroups.value
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            item.code.toLowerCase().includes(keyword) ||
            item.label.toLowerCase().includes(keyword) ||
            item.description.toLowerCase().includes(keyword),
        ),
      }))
      .filter((group) => group.items.length > 0);
  });

  /**
   * 权限总数
   * @type {ComputedRef<number>}
   */
  totalCount: ComputedRef<number> = computed(() => this.permissionMetas.value.length);

  /**
   * 过滤后的权限总数
   * @type {ComputedRef<number>}
   */
  filteredCount: ComputedRef<number> = computed(
    () => this.filteredGroups.value.reduce((sum, g) => sum + g.items.length, 0),
  );

  // ==============================
  // 公共方法
  // ==============================

  /**
   * 加载权限元信息
   * @returns {Promise<void>} 列表加载完成
   */
  loadPermissions = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      const { data: { permissionMetas } } = await this.rbacService.fetchPermissions();
      this.permissionMetas.value = permissionMetas;
    } catch (e) {
      MessagePlugin.error(e instanceof Error ? e.message : this.localeStore.t.rbac.loadPermsFailed);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 表格行点击
   * @param {TableRowData} context - TDesign 行点击事件上下文
   * @returns {void}
   */
  onRowClick = (context: TableRowData): void => {
    this.openDetail(context.row as unknown as PermissionMeta);
  };

  /**
   * 打开权限详情抽屉
   * @param {PermissionMeta} permission - 被点击的权限行（详情已随列表返回）
   * @returns {void}
   */
  openDetail = (permission: PermissionMeta): void => {
    this.detailPermission.value = permission;
    this.detailDrawerVisible.value = true;
  };

  /**
   * 关闭权限详情抽屉
   * @returns {void}
   * @description 同步清空详情数据，避免下次打开时闪现旧内容
   */
  closeDetail = (): void => {
    this.detailDrawerVisible.value = false;
    this.detailPermission.value = null;
  };

  // ==============================
  // 生命周期方法
  // ==============================

  /**
   * 组件挂载时调用的生命周期方法
   * @description 加载权限列表并启动窗口 resize 监听
   */
  mounted = (): void => {
    this.loadPermissions();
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
 * @description 将 PermissionsModel 类包装为 Composition API 可用的函数
 */
export const usePermissionsModel = () => {
  const model = new PermissionsModel();

  onMounted(() => model.mounted());
  onBeforeUnmount(() => model.beforeUnmount());

  return {

    ...model,
  };
};
