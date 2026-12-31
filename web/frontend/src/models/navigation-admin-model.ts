import { computed, ref, onMounted, type Ref, type ComputedRef } from 'vue';
import { useRouter } from 'vue-router';
import { MessagePlugin, type TableRowData } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { useNavigationStore } from '@/stores/navigation';
import type { TableColumn } from '@/types/table';
import type { NavGroup, NavItem, NavigationDetail } from '@/types/navigation';

/**
 * 导航数据管理页数据模型类
 * @description 只读展示侧边栏分组与页面注册表，点击行查看完整详情；数据真源为 hp_nav_groups / hp_nav_items，
 *   新增 / 修改 / 删除统一由贾维斯 manage_navigation 工具经审批完成，页面不再提供编辑入口
 */
export class NavigationAdminModel extends BaseModel {
  /** 导航全局状态 */
  navStore: ReturnType<typeof useNavigationStore> = useNavigationStore();

  /** vue-router 实例（跳转语言包管理页） */
  private vueRouter: ReturnType<typeof useRouter> = useRouter();

  /** 详情抽屉显示状态 */
  drawerVisible: Ref<boolean> = ref(false);

  /** 当前查看的详情（null 表示抽屉已关闭） */
  detail: Ref<NavigationDetail | null> = ref(null);

  /** 分组列表（含停用项） */
  groups: ComputedRef<NavGroup[]> = computed(() => this.navStore.groups);

  /** 页面列表（含停用项与隐藏项） */
  items: ComputedRef<NavItem[]> = computed(() => this.navStore.items);

  /** 分组表格列 */
  groupColumns: ComputedRef<TableColumn[]> = computed(() => {
    const t = this.localeStore.t.navigationAdmin;
    return [
      { colKey: 'groupKey', title: t.colKey, width: 140 },
      { colKey: 'labelKey', title: t.colLabelKey, width: 200 },
      { colKey: 'icon', title: t.colIcon, width: 140 },
      { colKey: 'sortOrder', title: t.colSort, width: 90 },
      { colKey: 'enabled', title: t.colEnabled, width: 90 },
    ];
  });

  /** 页面表格列 */
  itemColumns: ComputedRef<TableColumn[]> = computed(() => {
    const t = this.localeStore.t.navigationAdmin;
    return [
      { colKey: 'routeName', title: t.colKey, width: 170 },
      { colKey: 'path', title: t.fieldPath, width: 180 },
      { colKey: 'label', title: t.colLabelZh, width: 160 },
      { colKey: 'icon', title: t.colIcon, width: 120 },
      { colKey: 'groupKey', title: t.colGroup, width: 120 },
      { colKey: 'inMenu', title: t.colMenu, width: 100 },
      { colKey: 'sortOrder', title: t.colSort, width: 90 },
      { colKey: 'enabled', title: t.colEnabled, width: 90 },
    ];
  });

  /** 加载导航数据 */
  load = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      await this.navStore.load();
    } catch (err) {
      MessagePlugin.error((err as Error).message || this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 打开只读详情抽屉
   * @param {NavigationDetail['kind']} kind - 分组或页面
   * @param {NavGroup | NavItem} row - 被点击的行
   */
  openDetail = (kind: NavigationDetail['kind'], row: NavGroup | NavItem): void => {
    this.detail.value = kind === 'group'
      ? { kind: 'group', group: row as NavGroup }
      : { kind: 'item', item: row as NavItem };
    this.drawerVisible.value = true;
  };

  /**
   * 分组表格行点击：打开只读详情
   * @param {TableRowData} context - TDesign 表格行点击事件上下文
   */
  openGroupDetail = (context: TableRowData): void => {
    this.openDetail('group', context.row as unknown as NavGroup);
  };

  /**
   * 页面表格行点击：打开只读详情
   * @param {TableRowData} context - TDesign 表格行点击事件上下文
   */
  openItemDetail = (context: TableRowData): void => {
    this.openDetail('item', context.row as unknown as NavItem);
  };

  /** 关闭详情抽屉并清空选中项 */
  closeDetail = (): void => {
    this.drawerVisible.value = false;
    this.detail.value = null;
  };

  /** 路径是否在前端路由表里，未注册的路径只展示文本，避免出现死链 */
  isRoutable = (path: string): boolean =>
    path.startsWith('/') && this.vueRouter.resolve(path).matched.length > 0;

  /** 点击列表里的路径：走站内路由，避免整页刷新 */
  goPath = (path: string): void => {
    void this.vueRouter.push(path);
  };

  /** 跳转到语言包管理页（文案需中英文成对修改） */
  goI18n = (): void => {
    void this.vueRouter.push('/i18n-messages?namespace=aiChat');
  };
}

/**
 * Composition API 包装函数
 * @description 将 NavigationAdminModel 包装为页面可用的函数
 */
export const useNavigationAdminModel = () => {
  const model = new NavigationAdminModel();
  onMounted(() => { void model.load(); });
  return { ...model };
};
