import { ref, computed, onMounted, onBeforeUnmount, type Ref, type ComputedRef } from 'vue';
import Sortable from 'sortablejs';
import { useRulesStore } from '@/stores/rules';
import { useWebhooksStore } from '@/stores/webhooks';
import { useTemplatesStore } from '@/stores/templates';
import {
  getRuleTypes,
  getRuleTypeLabel,
  RULE_TYPE_ICON,
  RULE_TYPE_THEME,
} from '@/constants/rules';
import { formatCondition } from '@/utils/format';
import { isExecutedToday as checkExecutedToday } from '@/utils/rules';
import { BaseModel } from '@/models/base-model';
import { RuleService } from '@/services/rule-service';
import type { Rule } from '@/types/rule';

/**
 * 规则页面数据模型类
 * @description 管理规则列表的只读详情、启停、测试与拖拽排序；规则新增与修改统一由贾维斯承接
 */
export class RulesModel extends BaseModel {
  // ==============================
  // 依赖注入（store）
  // ==============================

  rulesStore: ReturnType<typeof useRulesStore> = useRulesStore();

  /**
   * Webhooks 状态存储实例
   * @type {ReturnType<typeof useWebhooksStore>}
   * @description 用于读取企业微信机器人列表
   */
  webhooksStore: ReturnType<typeof useWebhooksStore> = useWebhooksStore();

  /**
   * 消息模板配置全局存储实例
   * @type {ReturnType<typeof useTemplatesStore>}
   * @description 用于把详情抽屉里的模板 ID 翻译为显示名
   */
  templatesStore: ReturnType<typeof useTemplatesStore> = useTemplatesStore();

  /**
   * 规则服务实例
   * @type {RuleService}
   * @description 供详情抽屉读取当日实际推送正文
   */
  private ruleService: RuleService = new RuleService();

  // ==============================
  // 状态变量（ref）
  // ==============================

  /**
   * 详情抽屉显隐状态
   * @type {Ref<boolean>}
   * @description 点击规则卡片时展开只读详情
   */
  detailDrawerVisible: Ref<boolean> = ref(false);

  /**
   * 当前查看的规则
   * @type {Ref<Rule | null>}
   * @description null 表示详情抽屉已关闭
   */
  detailRule: Ref<Rule | null> = ref(null);

  /**
   * 详情抽屉展示的执行内容
   * @type {Ref<string>}
   * @description 当天最近一次实际推送的 Markdown 正文，来自规则推送留档
   */
  detailContent: Ref<string> = ref('');

  /**
   * 详情内容对应的推送时间
   * @type {Ref<string>}
   * @description 空串表示今天还没有推送记录
   */
  detailContentPushedAt: Ref<string> = ref('');

  /**
   * 详情内容加载状态
   * @type {Ref<boolean>}
   * @description 今日推送内容查询请求中为 true
   */
  detailContentLoading: Ref<boolean> = ref(false);

  /**
   * 全量规则的今日模板预览表
   * @type {Ref<Record<string, { templateId: string; content: string }>>}
   * @description key 为规则 ID，值为当天状态对应的模板 key 与渲染正文；只拉 *_all 规则
   */
  previewMap: Ref<Record<string, { templateId: string; content: string }>> = ref({});

  /**
   * 当前详情规则的内容效果反馈统计
   * @type {Ref<{ useful: number; needsWork: number; myVote: string }>}
   * @description 票数按规则累计，myVote 为当前用户当天投票；打开抽屉时加载
   */
  feedbackStats: Ref<{ useful: number; needsWork: number; myVote: string }> = ref({ useful: 0, needsWork: 0, myVote: '' });

  /**
   * 正在测试的规则 ID
   * @type {Ref<string>}
   * @description 空字符串表示无测试中的规则
   */
  testingId: Ref<string> = ref('');

  /**
   * 测试结果映射表
   * @type {Ref<Record<string, { code: number; time: string; stdout: string; stderr: string }>>}
   * @description key 为规则 ID，value 为最近一次测试的运行详情
   */
  testResults: Ref<Record<string, { code: number; time: string; stdout: string; stderr: string }>> = ref({});

  /**
   * 规则卡片网格容器元素
   * @type {Ref<HTMLElement | null>}
   * @description 由 View 通过 :ref 回调注入，作为 Sortable 的挂载容器
   */
  gridEl: Ref<HTMLElement | null> = ref(null);

  /**
   * Sortable 实例
   * @type {Sortable | null}
   * @description 卡片网格的拖拽排序实例；null 表示未初始化（无权限 / 列表未渲染）
   */
  private sortableInstance: Sortable | null = null;

  // ==============================
  // 静态数据
  // ==============================

  /**
   * 规则类型选项
   * @type {ComputedRef<ReturnType<typeof getRuleTypes>>}
   * @description 随语言响应式更新的规则类型选项列表
   */
  ruleTypes: ComputedRef<ReturnType<typeof getRuleTypes>> = computed(() => getRuleTypes());

  /**
   * 规则类型 label 映射
   * @type {ComputedRef<ReturnType<typeof getRuleTypeLabel>>}
   * @description 随语言响应式更新
   */
  typeLabel: ComputedRef<ReturnType<typeof getRuleTypeLabel>> = computed(() => getRuleTypeLabel());

  /**
   * 规则类型图标映射
   * @type {typeof RULE_TYPE_ICON}
   * @description 静态映射表，不随语言变化
   */
  typeIcon: typeof RULE_TYPE_ICON = RULE_TYPE_ICON;

  /**
   * 规则类型主题色映射
   * @type {typeof RULE_TYPE_THEME}
   * @description 静态映射表，不随语言变化
   */
  typeTheme: typeof RULE_TYPE_THEME = RULE_TYPE_THEME;

  /** 模板 ID → 显示名称映射（用于卡片展示模板标签） */
  templateNameMap = computed<Record<string, string>>(() => {
    const names = this.templatesStore.config?.template_names;
    if (!names) return {};
    return { ...names };
  });

  // ==============================
  // 计算属性（get）
  // ==============================

  /**
   * 详情抽屉的只读字段列表
   * @type {ComputedRef<Array<{ label: string; value: string }>>}
   * @description 从当前查看的规则组装展示字段，标签文案复用规则表单与规则页 i18n key
   */
  detailRows: ComputedRef<Array<{ label: string; value: string }>> = computed(() => {
    const rule = this.detailRule.value;
    if (!rule) return [];
    const t = this.localeStore.t;
    const schema = t.playground.schema;
    const webhookNames = (rule.webhookIds ?? [])
      .map((id) => this.webhooksStore.webhooks.find((w) => w.id === id)?.name ?? id)
      .join(', ');
    return [
      { label: schema.ruleNameLabel, value: rule.name },
      { label: schema.ruleTypeLabel, value: this.typeLabel.value[rule.type] ?? rule.type },
      { label: schema.ruleTriggerCondition, value: formatCondition(rule.type, rule.condition) },
      { label: schema.ruleTimeLabel, value: rule.time || '09:00' },
      { label: schema.ruleEnabledLabel, value: rule.enabled ? t.common.yes : t.common.no },
      { label: rule.custom_content ? schema.ruleCustomContentLabel : schema.ruleTemplateIdLabel,
        value: rule.custom_content
          ? t.common.yes
          : (this.templateNameMap.value[rule.template_id ?? ''] || rule.template_id || t.rules.noContentHint) },
      { label: schema.ruleWebhooksLabel, value: webhookNames || schema.ruleWebhooksHelp },
      { label: t.rules.lastTriggeredAt, value: rule.lastTriggeredAt || t.rules.neverExecuted },
      { label: t.rules.createdAt, value: rule.created_at || t.common.noData },
      { label: t.rules.updatedAt, value: rule.updated_at || t.common.noData },
    ];
  });

  // ==============================
  // 公共方法
  // ==============================

  /**
   * 详情抽屉的今日模板预览正文
   * @type {ComputedRef<string>}
   * @description 当天未推送时用于展示「按当天状态会发什么」，预览不发送
   */
  detailPreviewContent: ComputedRef<string> = computed(() => {
    const id = this.detailRule.value?.id;
    return id ? (this.previewMap.value[id]?.content ?? '') : '';
  });

  /**
   * 当前详情规则反馈所归属的模板 key
   * @type {ComputedRef<string>}
   * @description 优先取预览接口按当天状态返回的模板，否则退回规则自身 template_id
   */
  feedbackTemplateKey: ComputedRef<string> = computed(() => {
    const rule = this.detailRule.value;
    if (!rule) return '';
    return this.previewMap.value[rule.id]?.templateId || rule.template_id || '';
  });

  /**
   * 组装规则今日推送状态
   * @param {Rule} rule - 待判断的规则
   * @returns {{ label: string; theme: 'success' | 'default' }} 状态文案与标签主题
   * @description 以当日推送留档为准：已推送显示「今日已推送」；已触发但静默跳过显示「今日无需推送」；未到触发时间显示「今日待推送」。
   *   语言包缓存尚未包含新 key 时返回空文案，由视图跳过渲染，不留下无文字的空白标签
   */
  pushStatus = (rule: Rule): { label: string; theme: 'success' | 'default' } => {
    const labels = this.localeStore.t.rules;
    if (rule.pushedToday) return { label: labels?.pushedToday ?? '', theme: 'success' };
    const label = (checkExecutedToday(rule.lastTriggeredAt) ? labels?.noPushToday : labels?.pendingToday) ?? '';
    return { label, theme: 'default' };
  };

  /**
   * 取规则今日对应的模板名
   * @param {Rule} rule - 待展示的规则
   * @returns {string} 「今日模板：xxx」文案，非触发日或无预览时为空串
   * @description 模板名来自模板字典，模板 key 由预览接口按当天状态返回
   */
  todayTemplateLabel = (rule: Rule): string => {
    const templateId = this.previewMap.value[rule.id]?.templateId;
    if (!templateId) return '';
    const label = this.templateNameMap.value[templateId] ?? templateId;
    return `${this.localeStore.t.rules.todayTemplate}：${label.trim()}`;
  };

  /**
   * 打开规则详情抽屉
   * @param {Rule} rule - 待查看的规则对象
   * @returns {void}
   * @description 点击卡片空白处时展示该规则的完整只读信息，不进入编辑模式
   */
  openDetail = (rule: Rule): void => {
    this.detailRule.value = rule;
    this.detailDrawerVisible.value = true;
    this.loadDetailContent(rule);
    void this.loadFeedback(rule);
  };

  /**
   * 提交当前详情规则的内容反馈
   * @param {string} vote - 反馈取值（useful / needs_work）
   * @returns {Promise<void>}
   * @description 写入后用服务端返回的最新统计刷新按钮态与计数
   */
  submitFeedback = async (vote: string): Promise<void> => {
    const id = this.detailRule.value?.id;
    if (!id) return;
    try {
      const { data } = await this.ruleService.submitFeedback(id, vote, this.feedbackTemplateKey.value);
      if (this.detailRule.value?.id === id) {
        this.feedbackStats.value = {
          useful: data.useful ?? 0, needsWork: data.needsWork ?? 0, myVote: data.myVote ?? '',
        };
      }
    } catch {
      // 反馈是轻量增强，失败时保留原统计，不打断详情阅读
    }
  };

  /**
   * 关闭规则详情抽屉
   * @returns {void}
   * @description 清空当前查看的规则与内容，避免下次打开时闪现旧数据
   */
  closeDetail = (): void => {
    this.detailDrawerVisible.value = false;
    this.detailRule.value = null;
    this.detailContent.value = '';
    this.detailContentPushedAt.value = '';
    this.detailContentLoading.value = false;
    this.feedbackStats.value = { useful: 0, needsWork: 0, myVote: '' };
  };

  /**
   * 切换规则启用状态
   * @param {string} id - 规则 ID
   * @param {boolean} enabled - 目标启用状态
   */
  toggleRule = async (id: string, enabled: boolean): Promise<void> => {
    await this.rulesStore.editRule(id, { enabled });
  };

  /**
   * 清除指定规则的测试结果
   * @param {string} id - 规则 ID
   */
  clearTestResult = (id: string): void => {
    const results = { ...this.testResults.value };
    delete results[id];
    this.testResults.value = results;
  };

  /**
   * 执行规则测试
   * @param {string} id - 规则 ID
   * @description 调用后端运行测试接口并保存运行输出
   */
  testRuleRun = async (id: string): Promise<void> => {
    this.testingId.value = id;
    try {
      const { code, data: { stdout, stderr } } = await this.rulesStore.runTest(id);
      this.testResults.value = {
        ...this.testResults.value,
        [id]: {
          code,
          time: new Date().toLocaleTimeString(),
          stdout: (stdout ?? '').replace(/^TEMPLATE_KEY=\S+\s*/m, '').trim() || this.localeStore.t.rules.noPushToday,
          stderr: stderr ?? '',
        },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : this.localeStore.t.rules.testFailed;
      this.testResults.value = {
        ...this.testResults.value,
        [id]: {
          code: -1,
          time: new Date().toLocaleTimeString(),
          stdout: '',
          stderr: msg,
        },
      };
    } finally {
      this.testingId.value = '';
    }
  };

  /**
   * 设置规则网格容器引用并初始化拖拽排序
   * @param {unknown} el - Vue :ref 回调传入的元素
   * @description 列表由空变有时网格才渲染、回调才会触发，恰好覆盖初始化时机；
   *              仅有编辑权限时才启用 Sortable，拖拽把手限定为卡片标题左侧图标
   */
  setGridRef = (el: unknown): void => {
    this.gridEl.value = (el as HTMLElement) ?? null;
    if (!this.gridEl.value || this.sortableInstance || !this.canEdit()) return;
    this.sortableInstance = Sortable.create(this.gridEl.value, {
      animation: 150,
      handle: '.rule-card__drag-handle',
      ghostClass: 'rule-card--drag-ghost',
      onEnd: (evt) => {
        const { oldIndex, newIndex, item, from } = evt;
        if (oldIndex === undefined || newIndex === undefined || oldIndex === newIndex) return;
        // Sortable 已直接改动真实 DOM：先还原，再由 store 重排触发 v-for 重渲染，
        // 避免 DOM 与虚拟 DOM 失配导致后续增删改时卡片错位
        from.removeChild(item);
        from.insertBefore(item, from.children[oldIndex] ?? null);
        this.rulesStore.reorderRules(oldIndex, newIndex);
      },
    });
  };

  // ==============================
  // 私有方法
  // ==============================

  /**
   * 并发加载全量规则的今日模板预览
   * @returns {Promise<void>}
   * @description 只对 *_all 规则请求预览接口，失败或非触发日保持空值，不阻塞页面
   */
  private loadTodayPreviews = async (): Promise<void> => {
    const rules = this.rulesStore.rules.filter((rule: Rule) => rule.template_id?.endsWith('_all'));
    const entries = await Promise.all(rules.map(async (rule) => {
      try {
        const { data } = await this.ruleService.fetchTodayPreview(rule.id);
        return [rule.id, { templateId: data.templateId, content: data.content }] as const;
      } catch {
        return [rule.id, { templateId: '', content: '' }] as const;
      }
    }));
    this.previewMap.value = Object.fromEntries(entries);
  };

  /**
   * 加载详情抽屉的执行内容
   * @param {Rule} rule - 当前查看的规则
   * @returns {Promise<void>}
   * @description 只取当天实际推送出去的正文；异步返回后校验规则 ID，避免切换规则时串数据
   */
  private loadDetailContent = async (rule: Rule): Promise<void> => {
    this.detailContent.value = '';
    this.detailContentPushedAt.value = '';
    this.detailContentLoading.value = true;
    try {
      const { data: { content, pushedAt } } = await this.ruleService.fetchTodayPush(rule.id);
      if (this.detailRule.value?.id !== rule.id) return;
      this.detailContent.value = content;
      this.detailContentPushedAt.value = pushedAt;
    } catch {
      // 今天没有推送记录或查询失败时保持空态
    } finally {
      if (this.detailRule.value?.id === rule.id) this.detailContentLoading.value = false;
    }
  };

  /**
   * 加载当前详情规则的内容效果反馈统计
   * @param {Rule} rule - 当前查看的规则
   * @returns {Promise<void>}
   * @description 异步返回后校验规则 ID，避免切换规则时串数据；失败时保留空统计
   */
  private loadFeedback = async (rule: Rule): Promise<void> => {
    try {
      const { data } = await this.ruleService.fetchFeedback(rule.id);
      if (this.detailRule.value?.id !== rule.id) return;
      this.feedbackStats.value = {
        useful: data.useful ?? 0, needsWork: data.needsWork ?? 0, myVote: data.myVote ?? '',
      };
    } catch {
      // 反馈是轻量增强，失败时保持空统计
    }
  };

  /**
   * 销毁拖拽排序实例
   * @description 组件卸载前调用，防止残留全局事件监听
   */
  private destroySortable = (): void => {
    this.sortableInstance?.destroy();
    this.sortableInstance = null;
  };

  // ==============================
  // 生命周期方法
  // ==============================

  /**
   * 组件挂载时调用的生命周期方法
   * @description 拉取规则、机器人列表与模板字典（详情抽屉翻译模板名用），并启动窗口 resize 监听
   */
  mounted = async (): Promise<void> => {
    await this.rulesStore.fetchRules();
    this.webhooksStore.fetchWebhooks();
    this.templatesStore.fetchConfig(true);
    this.startResizeListener();
    void this.loadTodayPreviews();
  };

  /**
   * 组件卸载前调用的生命周期方法
   * @description 移除窗口 resize 监听与拖拽排序实例，防止内存泄漏
   */
  beforeUnmount = (): void => {
    this.stopResizeListener();
    this.destroySortable();
  };
}

/**
 * Composition API 包装函数
 * @description 将 RulesModel 类包装为 Composition API 可用的函数
 */
export const useRulesModel = () => {
  const model = new RulesModel();

  onMounted(() => { model.mounted(); });
  onBeforeUnmount(() => { model.beforeUnmount(); });

  return {

    ...model,
    // 常量
    formatCondition,
  };
};
