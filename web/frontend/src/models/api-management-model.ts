import { ref, computed, onMounted, onBeforeUnmount, type Ref, type ComputedRef } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { ApiManagementService } from '@/services/api-management-service';
import { useBootstrapStore } from '@/stores/bootstrap';
import { BOOTSTRAP_API_MANAGEMENT_PAGE_ONLY } from '@/constants/bootstrap';
import {
  normalizeExecuteUrl,
  pickEnabledEntries,
  buildDefaultHeaders,
  formatJson,
  pickResponseFilename,
  groupItemsByCategory,
} from '@/utils/api-management';
import type { TableColumn } from '@/types/table';
import type { ApiCategory, ApiItem, ApiExecuteResult, HeaderEntry } from '@/types/api-management';

/**
 * API 管理页面 Model
 * @description 管理 API 条目的只读查询、详情展示与代理执行业务逻辑
 */
export class ApiManagementModel extends BaseModel {
  // ==============================
  // 依赖注入
  // ==============================

  /**
   * API 管理服务实例
   * @type {ApiManagementService}
   * @description 用于 API 条目的只读查询与代理执行接口调用
   */
  service: ApiManagementService = new ApiManagementService();

  /**
   * 首屏聚合 Store
   * @type {ReturnType<typeof useBootstrapStore>}
   * @description 一次拉取接口分类与接口条目两个数据块
   */
  private bootstrapStore: ReturnType<typeof useBootstrapStore> = useBootstrapStore();

  // ==============================
  // 状态变量（ref）
  // ==============================

  /**
   * 接口分类列表
   * @type {Ref<ApiCategory[]>}
   * @description 用于分类下拉选择与分类名称映射
   */
  categories: Ref<ApiCategory[]> = ref([]);

  /**
   * API 条目列表
   * @type {Ref<ApiItem[]>}
   * @description 全量 API 条目数据，表格与执行面板依据此渲染
   */
  items: Ref<ApiItem[]> = ref([]);

  /**
   * API 条目加载状态
   * @type {Ref<boolean>}
   * @description true 表示表格正在加载中
   */
  itemsLoading: Ref<boolean> = ref(false);

  /**
   * 当前选中的分类 ID
   * @type {Ref<string>}
   * @description 用于过滤 API 条目表格，空字符串表示不过滤
   */
  selectedCategoryId: Ref<string> = ref('');

  // ── API 条目详情抽屉 ──

  /**
   * API 条目详情抽屉显隐状态
   * @type {Ref<boolean>}
   * @description 控制只读详情抽屉的展开
   */
  detailDrawerVisible: Ref<boolean> = ref(false);

  /**
   * 当前查看的 API 条目
   * @type {Ref<ApiItem | null>}
   * @description 关闭抽屉时清空，避免下次打开闪现旧数据
   */
  detailItem: Ref<ApiItem | null> = ref(null);

  // ── API 条目执行面板 ──
  /**
   * 当前正在执行的 API 条目
   * @type {Ref<ApiItem | null>}
   * @description null 表示未选中任何条目
   */
  executingItem: Ref<ApiItem | null> = ref(null);

  /**
   * 执行面板显隐状态
   * @type {Ref<boolean>}
   * @description 控制执行抽屉的展开
   */
  executeDrawerVisible: Ref<boolean> = ref(false);

  /**
   * API 执行中状态
   * @type {Ref<boolean>}
   * @description true 表示执行接口调用中
   */
  executing: Ref<boolean> = ref(false);

  /**
   * 执行 URL
   * @type {Ref<string>}
   * @description 可覆盖条目原始 path，供用户临时修改调用地址
   */
  executeUrl: Ref<string> = ref('');
  /**
   * 执行请求体（编辑器实时值）
   * @description 仅在编辑器 change 回调中写入；不参与 <file-content :content> 绑定，
   *              以避免每次输入都触发编辑器 watch 导致重建（光标回跳/卡壳）
   */
  executeBody: Ref<string> = ref('');
  /**
   * 执行请求体的初始/重置值
   * @description 作为 <file-content :content> 的绑定值；
   *              仅在「打开执行抽屉 / 清空 / 切换 API」时主动赋值，
   *              不会在用户输入过程中变化，从而避免编辑器被反复重建。
   */
  executeBodyInitial: Ref<string> = ref('');
  /**
   * 请求头列表
   * @type {Ref<HeaderEntry[]>}
   * @description 执行 API 时使用的请求头可选项集合
   */
  executeHeaders: Ref<HeaderEntry[]> = ref([]);

  /**
   * Query 参数列表
   * @type {Ref<HeaderEntry[]>}
   * @description 执行 API 时拼接到 URL 上的 query 项
   */
  executeParams: Ref<HeaderEntry[]> = ref([]);

  /**
   * 执行结果
   * @type {Ref<ApiExecuteResult | null>}
   * @description null 表示未执行或仅有错误信息
   */
  executeResult: Ref<ApiExecuteResult | null> = ref(null);

  /**
   * 执行错误信息
   * @type {Ref<string>}
   * @description 网络/业务错误提示文案，空字符串表示无错误
   */
  executeError: Ref<string> = ref('');

  // ==============================
  // 计算属性（computed）
  // ==============================

  /**
   * 过滤后的 API 条目
   * @type {ComputedRef<ApiItem[]>}
   * @description 根据当前分类过滤后的条目列表
   */
  filteredItems: ComputedRef<ApiItem[]> = computed(() => {
    if (!this.selectedCategoryId.value) return this.items.value;
    return this.items.value.filter((item) => item.category_id === this.selectedCategoryId.value);
  });

  /**
   * 分类选项
   * @type {ComputedRef<Array<{ label: string; value: string }>>}
   * @description 用于分类下拉选择的选项
   */
  categoryOptions: ComputedRef<Array<{ label: string; value: string }>> = computed(
    () => this.categories.value.map((c) => ({ label: c.name, value: c.category_key })),
  );

  /**
   * 分类 ID → 名称映射
   * @type {ComputedRef<Record<string, string>>}
   * @description category_key 为 key，分类名称为 value
   */
  categoryNameMap: ComputedRef<Record<string, string>> = computed(
    () => Object.fromEntries(this.categories.value.map((c) => [c.category_key, c.name])),
  );

  /**
   * 格式化 JSON 响应体
   * @type {ComputedRef<string>}
   * @description 美化后的 JSON 字符串，用于右侧面板展示
   */
  formattedResponseBody: ComputedRef<string> = computed(
    () => formatJson(this.executeResult.value?.body ?? ''),
  );

  /**
   * 响应体在 file-content 中的展示文件名
   * @type {ComputedRef<string>}
   * @description 按 content-type 动态决定后缀的虚拟文件名
   */
  responseFilename: ComputedRef<string> = computed(
    () => pickResponseFilename(this.executeResult.value),
  );

  /**
   * 响应状态是否成功
   * @type {ComputedRef<boolean>}
   * @description HTTP 状态码在 200~299 范围内为 true
   */
  isResponseSuccess: ComputedRef<boolean> = computed(() => {
    const status = this.executeResult.value?.status ?? 0;
    return status >= 200 && status < 300;
  });

  /**
   * API 条目表格列定义
   * @type {ComputedRef<TableColumn[]>}
   * @description 跟随 i18n 动态生成的列配置数组
   */
  apiColumns: ComputedRef<TableColumn[]> = computed(() => {
    const { t } = this.localeStore;
    return [
      { colKey: 'item_key', title: t.apiManagement.colItemKey, width: 260, fixed: 'left' },
      { colKey: 'name', title: t.apiManagement.colName, width: 180 },
      { colKey: 'method', title: t.apiManagement.colMethod, width: 100 },
      { colKey: 'path', title: t.apiManagement.colPath, ellipsis: true },
      { colKey: 'category_id', title: t.apiManagement.colCategory, width: 140 },
      { colKey: 'description', title: t.apiManagement.colDescription, ellipsis: true },
      { colKey: 'enabled', title: t.apiManagement.colEnabled, width: 90 },
      { colKey: 'actions', title: t.apiManagement.colActions, width: 100, fixed: 'right' },
    ];
  });

  /**
   * API 按分类分组
   * @type {ComputedRef<Array<{ category_id: string; categoryName: string; items: ApiItem[] }>>}
   * @description 用于分组展示的数据结构
   */
  groupedItems: ComputedRef<Array<{ category_id: string; categoryName: string; items: ApiItem[] }>> = computed(
    () => groupItemsByCategory(
      this.filteredItems.value,
      this.categories.value,
      this.localeStore.t.apiManagement.uncategorized,
    ),
  );

  // ==============================
  // 公共方法
  // ==============================

  /**
   * 加载接口分类列表（用于下拉选择）
   */
  loadCategories = async (): Promise<void> => {
    try {
      const res = await this.service.fetchCategories();
      this.categories.value = res.data.categories;
    } catch {
      // 静默失败，不影响主流程
    }
  };

  /**
   * 加载 API 条目列表
   * @param {boolean} silent - 静默加载（不显示 loading）
   */
  loadItems = async (silent: boolean = false): Promise<void> => {
    if (!silent) this.itemsLoading.value = true;
    try {
      const res = await this.service.fetchItems();
      this.items.value = res.data.items.map((item) => ({
        ...item,
      }));
    } finally {
      this.itemsLoading.value = false;
    }
  };

  /**
   * 打开 API 条目只读详情抽屉
   * @param {ApiItem} item - 被点击的 API 条目（详情已随列表返回）
   * @returns {void}
   */
  openItemDetail = (item: ApiItem): void => {
    this.detailItem.value = item;
    this.detailDrawerVisible.value = true;
  };

  /**
   * 关闭 API 条目只读详情抽屉
   * @returns {void}
   * @description 同步清空详情数据，避免下次打开时闪现旧内容
   */
  closeItemDetail = (): void => {
    this.detailDrawerVisible.value = false;
    this.detailItem.value = null;
  };

  /**
   * 打开 API 执行面板
   * @param {ApiItem} item - 待执行的 API 条目
   * @description 初始化执行 URL、请求头、参数与请求体默认值
   */
  openExecuteDrawer = (item: ApiItem): void => {
    this.executingItem.value = item;
    this.executeUrl.value = item.path;
    this.executeBody.value = '';
    this.executeBodyInitial.value = '';
    this.executeHeaders.value = buildDefaultHeaders();
    this.executeParams.value = [{ key: '', value: '', enabled: true }];
    this.executeResult.value = null;
    this.executeError.value = '';
    this.executeDrawerVisible.value = true;
  };

  /**
   * 关闭 API 执行面板
   * @description 同时清理执行中条目与上次执行结果
   */
  closeExecuteDrawer = (): void => {
    this.executeDrawerVisible.value = false;
    this.executingItem.value = null;
    this.executeResult.value = null;
    this.executeError.value = '';
  };

  /**
   * 添加请求头行
   * @description 在表格末尾追加一行空请求头
   */
  addHeaderRow = (): void => {
    this.executeHeaders.value.push({ key: '', value: '', enabled: true });
  };

  /**
   * 删除请求头行
   * @param {number} index - 待删除行的下标
   */
  removeHeaderRow = (index: number): void => {
    this.executeHeaders.value.splice(index, 1);
  };

  /**
   * 添加 Query 参数行
   * @description 在表格末尾追加一行空 Query 参数
   */
  addParamRow = (): void => {
    this.executeParams.value.push({ key: '', value: '', enabled: true });
  };

  /**
   * 删除 Query 参数行
   * @param {number} index - 待删除行的下标
   */
  removeParamRow = (index: number): void => {
    this.executeParams.value.splice(index, 1);
  };

  /**
   * 处理 JSON 编辑器内容变化
   * @param {string} content 编辑器当前文本
   * @description 仅更新 executeBody（供执行时读取）；不写回 executeBodyInitial，
   *              避免触发 file-content 组件的 content watch 重建编辑器
   */
  handleExecuteBodyChange = (content: string): void => {
    this.executeBody.value = content;
  };

  /**
   * 执行 API 请求
   * @description 从执行面板读取 URL/请求头/参数/请求体后调用后端代理接口
   */
  executeApi = async (): Promise<void> => {
    const rawUrl = this.executeUrl.value.trim();
    if (!rawUrl) {
      MessagePlugin.warning(this.localeStore.t.apiManagement.executeUrlRequired);
      return;
    }

    const headers = pickEnabledEntries(this.executeHeaders.value);
    const params = pickEnabledEntries(this.executeParams.value);

    this.executing.value = true;
    this.executeResult.value = null;
    this.executeError.value = '';

    try {
      const res = await this.service.executeApi({
        url: normalizeExecuteUrl(rawUrl),
        method: this.executingItem.value?.method ?? 'GET',
        headers,
        params: Object.keys(params).length > 0 ? params : undefined,
        body: this.executeBody.value || undefined,
      });
      this.applyExecuteResponse(res);
    } catch {
      this.executeError.value = this.localeStore.t.common.networkErrorRetry;
    } finally {
      this.executing.value = false;
    }
  };

  /**
   * 处理执行接口响应
   * @param {{ code: number; data: ApiExecuteResult; message: string }} res - 后端返回的响应体
   * @description 按业务 code 分发到 executeResult 或 executeError
   */
  private applyExecuteResponse = (res: { code: number; data: ApiExecuteResult; message: string }): void => {
    if (res.code === 0) {
      this.executeResult.value = res.data;
      return;
    }
    this.executeError.value = res.message || this.localeStore.t.apiManagement.requestFailed;
  };

  // ==============================
  // 生命周期方法
  // ==============================

  /**
   * 加载首屏聚合数据并分发到分类与条目列表
   * @returns {Promise<void>}
   * @description 一次 /api/bootstrap?only=apiCategories,apiItems 替代两条列表请求；
   *   缺块（无权限或聚合失败）时逐块降级到原接口
   */
  loadPageData = async (): Promise<void> => {
    const pageData = await this.bootstrapStore.loadPage(BOOTSTRAP_API_MANAGEMENT_PAGE_ONLY);
    if (pageData.apiCategories) this.categories.value = pageData.apiCategories.categories;
    else await this.loadCategories();
    if (pageData.apiItems) this.items.value = pageData.apiItems.items.map((item) => ({ ...item }));
    else await this.loadItems();
  };

  /**
   * 组件挂载时调用的生命周期方法
   * @description 启动窗口 resize 监听，并通过一次聚合请求加载分类与接口列表
   */
  mounted = (): void => {
    this.startResizeListener();
    void this.loadPageData();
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
 * @description 将 ApiManagementModel 类包装为 Composition API 可用的函数
 */
export const useApiManagementModel = () => {
  const model = new ApiManagementModel();

  onMounted(() => model.mounted());
  onBeforeUnmount(() => model.beforeUnmount());

  return {
    // 语言 / 权限
    ...model,
  };
};
