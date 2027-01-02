import { ref, computed, onMounted, onBeforeUnmount, type Ref, type ComputedRef } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { GreetingsService } from '@/services/greetings-service';
import {
  buildContentPreview,
  buildMarkdownPreviewHtml,
  buildMarkdownFullHtml,
  groupGreetingsByGroup,
  shouldShowGreetingDateRule,
  formatGreetingDateRule,
} from '@/utils/greetings';
import {
  GREETINGS_GROUPS,
  GREETINGS_GROUP_LOCALE_KEYS,
} from '@/constants/greetings';
import type { TableColumn } from '@/types/table';
import type { GreetingItem, GreetingsGroup } from '@/types/greetings';

/**
 * 节日祝福语管理页面数据模型类
 * @description 展示与删除节日祝福语条目，包括按分组聚合展示、关键词筛选、Markdown 预览等；新增与编辑由数据库/AI 工具维护
 */
export class GreetingsModel extends BaseModel {
  // ==============================
  // 依赖注入（service、store）
  // ==============================

  /**
   * 节日祝福语服务实例
   * @type {GreetingsService}
   * @description 用于祝福语条目的读取与删除接口调用
   */
  service: GreetingsService = new GreetingsService();

  // ==============================
  // 状态变量（ref）
  // ==============================

  /**
   * 全量条目列表
   * @type {Ref<GreetingItem[]>}
   * @description 后端返回的所有节日祝福语条目
   */
  items: Ref<GreetingItem[]> = ref([]);

  /**
   * 当前筛选分组
   * @type {Ref<GreetingsGroup | ''>}
   * @description 空字符串表示「全部」
   */
  filterGroup: Ref<GreetingsGroup | ''> = ref('');

  /**
   * 内容关键词筛选
   * @type {Ref<string>}
   * @description 用于按 name/content 模糊匹配
   */
  keyword: Ref<string> = ref('');

  // ==============================
  // 计算属性
  // ==============================

  /**
   * 按分组聚合的条目桶
   * @type {ComputedRef<Record<GreetingsGroup, GreetingItem[]>>}
   */
  groupedItems: ComputedRef<Record<GreetingsGroup, GreetingItem[]>> = computed(
    () => groupGreetingsByGroup(this.items.value),
  );

  /**
   * 筛选后的条目（用于表格）
   * @type {ComputedRef<GreetingItem[]>}
   */
  filteredItems: ComputedRef<GreetingItem[]> = computed(() => {
    const kw = this.keyword.value.trim().toLowerCase();
    return this.items.value.filter((it) => {
      if (this.filterGroup.value && it.group !== this.filterGroup.value) return false;
      if (!kw) return true;
      return (
        it.name.toLowerCase().includes(kw) ||
        it.content.toLowerCase().includes(kw)
      );
    });
  });

  /**
   * 按分组聚合筛选后的条目（用于页面分组展示）
   * @type {ComputedRef<Array<{ group: GreetingsGroup; label: string; items: GreetingItem[] }>>}
   */
  filteredGroups: ComputedRef<Array<{ group: GreetingsGroup; label: string; items: GreetingItem[] }>> = computed(() => {
    const list = this.filteredItems.value;
    const buckets = new Map<GreetingsGroup, GreetingItem[]>();
    for (const g of GREETINGS_GROUPS) buckets.set(g, []);
    for (const it of list) buckets.get(it.group)?.push(it);
    const result: Array<{ group: GreetingsGroup; label: string; items: GreetingItem[] }> = [];
    for (const g of GREETINGS_GROUPS) {
      const items = buckets.get(g) ?? [];
      if (items.length === 0) continue;
      result.push({ group: g, label: this.getGroupLabel(g), items });
    }
    return result;
  });

  /**
   * 分组筛选下拉选项
   * @type {ComputedRef<Array<{ label: string; value: GreetingsGroup | '' }>>}
   */
  groupOptions: ComputedRef<Array<{ label: string; value: GreetingsGroup | '' }>> = computed(() => {
    const { t } = this.localeStore;
    return [
      { label: t.greetings.filterAll, value: '' },
      ...GREETINGS_GROUPS.map((g) => ({ label: this.getGroupLabel(g), value: g })),
    ];
  });

  // ==============================
  // 工具方法
  // ==============================

  /**
   * 根据分组 key 获取展示名称
   * @param {GreetingsGroup} group - 分组 key
   * @returns {string} 分组对应的国际化展示名称
   * @description 通过 GREETINGS_GROUP_LOCALE_KEYS 查表取 i18n key，再到 t.greetings 取值，
   *              避免在 Model 里硬编码分组→文案映射。
   */
  getGroupLabel = (group: GreetingsGroup): string => {
    const localeKey = GREETINGS_GROUP_LOCALE_KEYS[group];
    const dict = this.localeStore.t.greetings as unknown as Record<string, string>;
    return dict[localeKey] ?? group;
  };

  /**
   * 构造分组对应的表格列定义
   * @param {GreetingsGroup} group - 分组 key
   * @returns {TableColumn[]} 该分组的列定义
   * @description 仅带日期规则的分组在「名称」后插入「节日日期」列，其余分组不出现空列
   */
  getColumns = (group: GreetingsGroup): TableColumn[] => {
    const { t } = this.localeStore;
    const columns: TableColumn[] = [
      { colKey: 'group', title: t.greetings.colGroup, width: 180 },
      { colKey: 'name', title: t.greetings.colName, width: 160 },
    ];
    if (shouldShowGreetingDateRule(group)) {
      columns.push({ colKey: 'dateRule', title: t.greetings.colDateRule, width: 140 });
    }
    columns.push(
      { colKey: 'preview', title: t.greetings.colPreview, ellipsis: true },
      { colKey: 'actions', title: t.greetings.colActions, width: 120, fixed: 'right' },
    );
    return columns;
  };

  /**
   * 构造表格预览行的纯文本
   * @param {GreetingItem} row - 当前行条目
   * @returns {string} 截断后的纯文本预览（用作 title 悬浮提示）
   */
  getRowPreview = (row: GreetingItem): string => buildContentPreview(row.content, 60);

  /**
   * 构造表格预览行的 HTML
   * @param {GreetingItem} row - 当前行条目
   * @returns {string} 首行 Markdown 渲染后的 HTML 字符串
   */
  getRowPreviewHtml = (row: GreetingItem): string => buildMarkdownPreviewHtml(row.content, 60);

  /**
   * 构造完整 Markdown HTML
   * @param {GreetingItem} row - 当前行条目
   * @returns {string} 完整内容渲染后的 HTML 字符串（用于 tooltip 悬浮展示全部）
   */
  getRowFullHtml = (row: GreetingItem): string => buildMarkdownFullHtml(row.content);

  /**
   * 构造条目的日期标签文本
   * @param {GreetingItem} row - 当前行条目
   * @returns {string} 农历为 lunar:MM-DD、公历为 MM-DD，无有效日期时为空串
   * @description 读取 date_rule 并做格式校验，避免把脏数据显示为日期
   */
  getDateRuleText = (row: GreetingItem): string => formatGreetingDateRule(row.date_rule);

  // ==============================
  // 公共方法
  // ==============================

  /**
   * 加载祝福语列表
   * @param {boolean} [silent=false] - 静默加载（不显示 loading）
   * @returns {Promise<void>}
   * @description 从服务端获取最新条目并刷新 items 状态
   */
  loadItems = async (silent: boolean = false): Promise<void> => {
    if (!silent) this.pageLoading.value = true;
    try {
      const res = await this.service.fetchGreetings();
      this.items.value = res.data.items;
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 删除条目
   * @param {string} id - 条目 ID
   * @returns {Promise<void>}
   * @description 调用服务端删除接口并刷新列表
   */
  removeItem = async (id: string): Promise<void> => {
    const { t } = this.localeStore;
    try {
      await this.service.deleteGreeting(id);
      MessagePlugin.success(t.common.deleteSuccess);
      await this.loadItems(true);
    } catch {
      MessagePlugin.error(t.common.deleteFailedRetry);
    }
  };

  // ==============================
  // 生命周期方法
  // ==============================

  /**
   * 组件挂载时调用的生命周期方法
   * @description 启动窗口 resize 监听，并加载祝福语列表
   */
  mounted = (): void => {
    this.startResizeListener();
    void this.loadItems();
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
 * @description 将 GreetingsModel 类包装为 Composition API 可用的函数
 */
export const useGreetingsModel = () => {
  const model = new GreetingsModel();

  // 在组件挂载时调用 mounted 方法
  onMounted(() => model.mounted());

  // 在组件卸载前调用 beforeUnmount 方法
  onBeforeUnmount(() => model.beforeUnmount());

  return {
    ...model,
    // 权限
  };
};
