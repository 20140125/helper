import { ref, computed, onMounted, onBeforeUnmount, type Ref, type ComputedRef } from 'vue';
import { MessagePlugin, type TableRowData } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { ApiCategoriesService } from '@/services/api-categories-service';
import type { TableColumn } from '@/types/table';
import type { ApiCategory, ApiItem } from '@/types/api-management';

/**
 * 接口分类管理页面数据模型类
 * @description 管理分类列表的只读加载与详情抽屉展示，分类变更统一走贾维斯
 */
export class ApiCategoryModel extends BaseModel {
  // ==============================
  // 依赖注入（service、store）
  // ==============================

  /**
   * 接口分类服务实例
   * @type {ApiCategoriesService}
   * @description 用于分类列表与分类下接口列表的只读查询
   */
  service: ApiCategoriesService = new ApiCategoriesService();

  // ==============================
  // 状态变量（ref）
  // ==============================

  /**
   * 接口分类列表
   * @type {Ref<ApiCategory[]>}
   * @description 当前已注册的所有接口分类
   */
  categories: Ref<ApiCategory[]> = ref([]);

  /**
   * 分类详情抽屉显隐状态
   * @type {Ref<boolean>}
   * @description 控制只读详情抽屉的展开
   */
  categoryDetailDrawerVisible: Ref<boolean> = ref(false);

  /**
   * 当前查看的分类详情
   * @type {Ref<ApiCategory | null>}
   * @description 关闭抽屉时清空，避免下次打开闪现旧数据
   */
  detailCategory: Ref<ApiCategory | null> = ref(null);

  /**
   * 当前分类下的接口列表
   * @type {Ref<ApiItem[]>}
   * @description 打开详情抽屉时按 category_key 拉取，关闭时清空
   */
  detailItems: Ref<ApiItem[]> = ref([]);

  /**
   * 分类下接口列表加载状态
   * @type {Ref<boolean>}
   * @description 控制详情抽屉内表格的 loading
   */
  detailItemsLoading: Ref<boolean> = ref(false);

  // ==============================
  // 计算属性
  // ==============================

  /**
   * 表格列定义
   * @type {ComputedRef<TableColumn[]>}
   */
  categoryColumns: ComputedRef<TableColumn[]> = computed(() => {
    const { t } = this.localeStore;
    return [
      { colKey: 'name', title: t.apiManagement.colName, width: 180 },
      { colKey: 'category_key', title: t.apiManagement.fieldCategoryKey, width: 260 },
      { colKey: 'description', title: t.apiManagement.colDescription, ellipsis: true },
      { colKey: 'created_at', title: t.apiManagement.colcreated_at, width: 300 },
      { colKey: 'actions', title: t.apiManagement.colActions, width: 100, fixed: 'right' },
    ];
  });

  /**
   * 分类详情抽屉内接口列表的列定义
   * @type {ComputedRef<TableColumn[]>}
   * @description 只保留列元信息，方法 / 启用状态的单元格 UI 由详情抽屉通过插槽渲染
   */
  categoryDetailColumns: ComputedRef<TableColumn[]> = computed(() => {
    const { t } = this.localeStore;
    return [
      { colKey: 'name', title: t.apiManagement.colName, width: 160 },
      { colKey: 'method', title: t.apiManagement.colMethod, width: 90 },
      { colKey: 'path', title: t.apiManagement.colPath, ellipsis: true },
      { colKey: 'description', title: t.apiManagement.colDescription, ellipsis: true },
      { colKey: 'enabled', title: t.apiManagement.colEnabled, width: 90 },
    ];
  });

  // ==============================
  // 公共方法
  // ==============================

  /**
   * 加载接口分类列表
   * @param {boolean} [silent=false] - 静默加载（不显示 loading）
   * @returns {Promise<void>}
   * @description 从服务端获取最新分类列表并刷新 categories 状态
   */
  loadCategories = async (silent: boolean = false): Promise<void> => {
    if (!silent) this.pageLoading.value = true;
    try {
      const res = await this.service.fetchCategories();
      this.categories.value = res.data.categories;
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 打开分类只读详情抽屉
   * @param {TableRowData} context - TDesign 表格行点击事件上下文
   * @returns {void}
   */
  openCategoryDetail = (context: TableRowData): void => {
    this.detailCategory.value = context.row as unknown as ApiCategory;
    this.categoryDetailDrawerVisible.value = true;
    void this.loadCategoryItems(this.detailCategory.value.category_key);
  };

  /**
   * 加载当前分类下的接口列表
   * @param {string} categoryKey - 分类标识 category_key
   * @returns {Promise<void>}
   * @description 按分类过滤接口条目；失败时清空列表并提示，避免展示上一次抽屉的旧数据
   */
  loadCategoryItems = async (categoryKey: string): Promise<void> => {
    this.detailItems.value = [];
    this.detailItemsLoading.value = true;
    try {
      const res = await this.service.fetchCategoryItems(categoryKey);
      // 抽屉期间用户可能切换了分类，丢弃过期响应
      if (this.detailCategory.value?.category_key !== categoryKey) return;
      this.detailItems.value = res.data.items;
    } catch {
      MessagePlugin.error(this.localeStore.t.apiManagement.requestFailed);
    } finally {
      if (this.detailCategory.value?.category_key === categoryKey) {
        this.detailItemsLoading.value = false;
      }
    }
  };

  /**
   * 关闭分类只读详情抽屉
   * @returns {void}
   * @description 同步清空详情数据与分类下接口列表，避免下次打开时闪现旧内容
   */
  closeCategoryDetail = (): void => {
    this.categoryDetailDrawerVisible.value = false;
    this.detailCategory.value = null;
    this.detailItems.value = [];
    this.detailItemsLoading.value = false;
  };

  // ==============================
  // 生命周期方法
  // ==============================

  /**
   * 组件挂载时调用的生命周期方法
   * @description 启动窗口 resize 监听，并加载分类列表
   */
  mounted = (): void => {
    this.startResizeListener();
    void this.loadCategories();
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
 * @description 将 ApiCategoryModel 类包装为 Composition API 可用的函数
 */
export const useApiCategoriesModel = () => {
  const model = new ApiCategoryModel();

  onMounted(() => model.mounted());
  onBeforeUnmount(() => model.beforeUnmount());

  return {
    // 语言 / 权限
    ...model,
  };
};
