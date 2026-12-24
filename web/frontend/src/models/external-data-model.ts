import { computed, onBeforeUnmount, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { ExternalDataService } from '@/services/external-data-service';
import { EXTERNAL_DATA_ITEM_PAGE_SIZE, EXTERNAL_DATA_PAGE_SIZE } from '@/constants/external-data';
import { formatExternalSlot } from '@/utils/format';
import type { Locale } from '@/types/locale';
import type {
  ExternalDataBatch,
  ExternalDataColumn,
  ExternalDataItem,
  ExternalDataMessages,
} from '@/types/external-data';

/**
 * 榜单下拉是否保留为可读选项
 * @param {string} channel - 接口返回的渠道 / 榜单原值
 * @returns {boolean} 可读名称返回 true
 * @description 历史批次里混有日期片段与内部 key（1001 / 10-14 / CN_2026 / all），
 *   它们是抓取去重键的一部分，不适合给用户当筛选项；接口仍按原值返回，不影响按原值查询
 */
const isReadableChannel = (channel: string): boolean => {
  const text = String(channel ?? '').trim();
  if (!text || text === 'all') return false;
  if (/^[\d-]{2,}$/.test(text)) return false;
  if (/^\d{4}-\d{2}(-\d{2})?/.test(text)) return false;
  if (/^[A-Z]{2}[_-]\d{4}$/.test(text)) return false;
  return true;
};

/**
 * 外部数据管理页面数据模型类
 * @description 管理定时抓取最终结果表的批次筛选、分页、条目详情抽屉与批次删除
 */
export class ExternalDataModel extends BaseModel {
  // ==============================
  // 依赖注入（service、store）
  // ==============================

  /**
   * 外部数据管理服务实例
   * @type {ExternalDataService}
   * @description 封装批次列表、条目列表与批次删除三个接口
   */
  service: ExternalDataService = new ExternalDataService();

  /**
   * i18n 文案根（含 externalData 命名空间）
   * @type {ComputedRef<Locale & { externalData: ExternalDataMessages }>}
   * @description 语言包静态类型由 npm run i18n:types 从数据库导出；此处把已登记的
   *              externalData 命名空间补进类型，运行时仍直接读取 useLocaleStore().t
   */
  override t: ComputedRef<Locale & { externalData: ExternalDataMessages }> = computed(
    () => this.localeStore.t as Locale & { externalData: ExternalDataMessages },
  );

  // ==============================
  // 状态变量（ref）
  // ==============================

  /**
   * 当前页抓取批次
   * @type {Ref<ExternalDataBatch[]>}
   * @description 由批次列表接口返回，按抓取时间倒序
   */
  batches: Ref<ExternalDataBatch[]> = ref([]);

  /**
   * 过滤后的批次总数
   * @type {Ref<number>}
   * @description 供分页组件计算总页数
   */
  total: Ref<number> = ref(0);

  /**
   * 可选来源清单
   * @type {Ref<string[]>}
   * @description 由批次列表接口一并返回，避免前端硬编码来源
   */
  sources: Ref<string[]> = ref([]);

  /**
   * 可选渠道清单
   * @type {Ref<string[]>}
   * @description 由批次列表接口一并返回，避免前端硬编码渠道
   */
  channels: Ref<string[]> = ref([]);

  /**
   * 当前筛选来源
   * @type {Ref<string>}
   * @description 空串表示不过滤来源
   */
  source: Ref<string> = ref('');

  /**
   * 当前筛选渠道
   * @type {Ref<string>}
   * @description 空串表示不过滤渠道
   */
  channel: Ref<string> = ref('');

  /**
   * 当前页码
   * @type {Ref<number>}
   * @description 从 1 开始，筛选变化后重置为 1
   */
  page: Ref<number> = ref(1);

  /**
   * 当前批次的条目
   * @type {Ref<ExternalDataItem[]>}
   * @description 打开详情抽屉时按来源 / 渠道 / 槽位读取
   */
  items: Ref<ExternalDataItem[]> = ref([]);

  /**
   * 当前查看的批次上下文
   * @type {Ref<ExternalDataBatch | null>}
   * @description 供详情抽屉展示来源 / 渠道 / 槽位 / 抓取时间 / 条目数摘要
   */
  currentBatch: Ref<ExternalDataBatch | null> = ref(null);

  /**
   * 条目加载中标记
   * @type {Ref<boolean>}
   * @description 仅控制详情抽屉里的表格 loading，不遮罩整页
   */
  itemsLoading: Ref<boolean> = ref(false);

  /**
   * 条目详情抽屉显示状态
   * @type {Ref<boolean>}
   * @description true 表示抽屉打开
   */
  drawerVisible: Ref<boolean> = ref(false);

  // ==============================
  // 静态数据
  // ==============================

  /**
   * 批次列表每页条数
   * @type {number}
   * @description 与后端 limit 参数对齐
   */
  readonly pageSize: number = EXTERNAL_DATA_PAGE_SIZE;

  /**
   * 条目详情每页条数
   * @type {number}
   * @description 抽屉内一次展示完一个批次
   */
  readonly itemPageSize: number = EXTERNAL_DATA_ITEM_PAGE_SIZE;

  // ==============================
  // 计算属性（computed）
  // ==============================

  /**
   * 批次表格列定义
   * @type {ComputedRef<ExternalDataColumn[]>}
   * @description 列标题全部取自 externalData 命名空间，跟随界面语言切换
   */
  batchColumns: ComputedRef<ExternalDataColumn[]> = computed(() => {
    const t = this.t.value.externalData;
    return [
      { colKey: 'source', title: t.colSource, width: 160, ellipsis: true },
      { colKey: 'channel', title: t.colChannel, width: 140, ellipsis: true },
      {
        colKey: 'slot', title: t.colSlot, width: 180, ellipsis: true,
        // 只展示日期；小时槽是批次去重键的一部分，详情/删除仍用原始 row.slot
        cell: (_h: unknown, ctx: { row: ExternalDataBatch }): string => formatExternalSlot(ctx.row.slot),
      },
      { colKey: 'fetched_at', title: t.colFetchedAt, width: 180, ellipsis: true },
      { colKey: 'item_count', title: t.colItemCount, width: 110 },
      { colKey: 'actions', title: t.colActions, width: 160 },
    ];
  });

  /**
   * 条目表格列定义
   * @type {ComputedRef<ExternalDataColumn[]>}
   * @description 仅展示摘要列与查看操作，其余字段与原生 JSON 在单条详情中展示
   */
  itemColumns: ComputedRef<ExternalDataColumn[]> = computed(() => {
    const t = this.t.value.externalData;
    return [
      { colKey: 'rank_no', title: t.colRank, width: 80 },
      { colKey: 'title', title: t.colTitle, width: 220, ellipsis: true },
      { colKey: 'subtitle', title: t.colSubtitle, width: 180, ellipsis: true },
      { colKey: 'image_url', title: t.colImage, width: 110 },
      { colKey: 'value_text', title: t.colValue, width: 120, ellipsis: true },
      { colKey: 'trend', title: t.colTrend, width: 110, ellipsis: true },
      { colKey: 'actions', title: t.colActions, width: 110 },
    ];
  });

  /**
   * 来源筛选下拉选项
   * @type {ComputedRef<Array<{ label: string; value: string }>>}
   * @description 选项值来自后端返回的来源清单，清空由 clearable 承担
   */
  sourceOptions: ComputedRef<Array<{ label: string; value: string }>> = computed(() =>
    this.sources.value.map((item) => ({ label: item, value: item })));

  /**
   * 榜单筛选下拉选项
   * @type {ComputedRef<Array<{ label: string; value: string }>>}
   * @description 只保留可读榜单名，过滤掉日期片段与内部 key；清空由 clearable 承担
   */
  channelOptions: ComputedRef<Array<{ label: string; value: string }>> = computed(() =>
    this.channels.value
      .filter(isReadableChannel)
      .map((item) => ({ label: item, value: item })));

  // ==============================
  // 公共方法
  // ==============================

  /**
   * 加载当前筛选条件下的抓取批次
   * @description 列表接口一次性返回当前页、总数与可选来源 / 渠道清单
   */
  loadBatches = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      const res = await this.service.fetchBatches({
        source: this.source.value || undefined,
        channel: this.channel.value || undefined,
        limit: this.pageSize,
        offset: (this.page.value - 1) * this.pageSize,
      });
      this.batches.value = res.data.items ?? [];
      this.total.value = res.data.total ?? 0;
      this.sources.value = res.data.sources ?? [];
      this.channels.value = res.data.channels ?? [];
    } catch (err) {
      this.batches.value = [];
      this.total.value = 0;
      MessagePlugin.error((err as Error).message);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 刷新当前列表
   * @description 顶部刷新按钮调用，保持当前筛选与页码
   */
  refresh = (): Promise<void> => this.loadBatches();

  /**
   * 提交筛选条件，重置到第一页
   * @description 数据源 / 榜单下拉变化即触发，不再需要关键字与搜索按钮
   */
  handleSearch = (): void => {
    this.page.value = 1;
    void this.loadBatches();
  };

  /**
   * 重置全部筛选条件并重新查询
   * @description 清空来源与渠道后回到第一页
   */
  resetFilters = (): void => {
    this.source.value = '';
    this.channel.value = '';
    this.page.value = 1;
    void this.loadBatches();
  };

  /**
   * 翻页
   * @param {{ current: number }} pagination - TDesign 分页变更上下文
   * @description 页码由 v-model 同步，这里只负责重新拉取当前页
   */
  onPageChange = (pagination: { current: number }): void => {
    this.page.value = pagination.current;
    void this.loadBatches();
  };

  /**
   * 查看某个批次的条目
   * @param {ExternalDataBatch} row - 待查看的批次
   * @description 先打开抽屉再按来源 / 渠道 / 槽位拉取条目，条目接口带 extra_json
   */
  viewItems = async (row: ExternalDataBatch): Promise<void> => {
    this.items.value = [];
    this.currentBatch.value = row;
    this.drawerVisible.value = true;
    this.itemsLoading.value = true;
    try {
      const res = await this.service.fetchItems({
        source: row.source,
        channel: row.channel,
        slot: row.slot,
        limit: this.itemPageSize,
        offset: 0,
      });
      this.items.value = res.data.items ?? [];
    } catch (err) {
      MessagePlugin.error((err as Error).message);
    } finally {
      this.itemsLoading.value = false;
    }
  };

  /**
   * 删除一个抓取批次
   * @param {ExternalDataBatch} row - 待删除的批次
   * @description 由 t-popconfirm 的 deleteConfirm 文案确认后调用；删除成功提示
   *              deleteSuccess，当前页删空且不是第一页时回退一页
   */
  deleteBatch = async (row: ExternalDataBatch): Promise<void> => {
    if (!this.canEdit()) return;
    try {
      await this.service.deleteBatch({
        source: row.source,
        channel: row.channel,
        slot: row.slot,
      });
      MessagePlugin.success(this.t.value.externalData.deleteSuccess);
      if (this.batches.value.length === 1 && this.page.value > 1) this.page.value -= 1;
      await this.loadBatches();
    } catch (err) {
      MessagePlugin.error((err as Error).message);
    }
  };

  /**
   * 关闭条目详情抽屉
   * @description 同时清空当前批次条目，避免下次打开闪现旧数据
   */
  closeDrawer = (): void => {
    this.drawerVisible.value = false;
    this.items.value = [];
    this.currentBatch.value = null;
  };

  // ==============================
  // 生命周期
  // ==============================

  /**
   * 组件挂载时加载批次列表
   * @description 页面首次进入即拉取第一页与筛选选项
   */
  mounted = (): void => {
    void this.loadBatches();
  };

  /**
   * 组件卸载时清理状态
   * @description 当前无定时器 / 事件监听需要清理
   */
  beforeUnmount = (): void => {};
}

/**
 * Composition API 包装函数
 * @description 将 ExternalDataModel 类包装为 Composition API 可用的函数
 */
export const useExternalDataModel = () => {
  const model = new ExternalDataModel();
  onMounted(() => model.mounted());
  onBeforeUnmount(() => model.beforeUnmount());
  return { ...model };
};
