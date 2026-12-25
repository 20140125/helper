import { ref, computed, watch, onMounted, onBeforeUnmount, type Ref, type ComputedRef, type WatchStopHandle } from 'vue';
import Sortable from 'sortablejs';
import { useRulesStore } from '@/stores/rules';
import { useWebhooksStore } from '@/stores/webhooks';
import { usePlaygroundStore } from '@/stores/playground';
import { useTemplatesStore } from '@/stores/templates';
import {
  getRuleTypes,
  getRuleTypeLabel,
  RULE_TYPE_ICON,
  RULE_TYPE_THEME,
} from '@/constants/rules';
import { FormMode } from '@/constants/form';
import { formatCondition } from '@/utils/format';
import { enhanceFields } from '@/utils/field-enhancer';
import { createRuleHandlers, mergeHandlerRegistries } from '@/utils/handler-registry';
import {
  createEmptyRuleFormData,
  buildCondition,
  parseRuleToFormData,
  isExecutedToday as checkExecutedToday,
  type RuleFlatFormData,
} from '@/utils/rules';
import { BaseModel } from '@/models/base-model';
import { RuleService } from '@/services/rule-service';
import { TemplateService } from '@/services/template-service';
import type { Rule, RuleFormData } from '@/types/rule';
import type { AutoFormField } from '@/types/auto-form';

/**
 * 规则页面数据模型类
 * @description 管理规则页面的所有业务逻辑，包括规则的增删改查、表单管理、规则测试等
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
   * Playground 模板全局存储实例
   * @type {ReturnType<typeof usePlaygroundStore>}
   * @description 缓存全量模板，避免重复请求
   */
  playgroundStore: ReturnType<typeof usePlaygroundStore> = usePlaygroundStore();

  /**
   * 消息模板配置全局存储实例
   * @type {ReturnType<typeof useTemplatesStore>}
   * @description 用于为规则表单提供模板选项
   */
  templatesStore: ReturnType<typeof useTemplatesStore> = useTemplatesStore();

  /**
   * 规则服务实例
   * @type {RuleService}
   * @description 供详情抽屉读取当日实际推送正文
   */
  private ruleService: RuleService = new RuleService();

  /**
   * 模板预览服务实例
   * @type {TemplateService}
   * @description 供表单与详情抽屉按模板类型渲染实际推送的 Markdown 正文
   */
  private templateService: TemplateService = new TemplateService();

  // ==============================
  // 状态变量（ref）
  // ==============================

  /**
   * 抽屉显隐状态
   * @type {Ref<boolean>}
   * @description 控制规则抽屉的展开
   */
  ruleDrawerVisible: Ref<boolean> = ref(false);

  /**
   * 当前编辑的规则
   * @type {Ref<Rule | null>}
   * @description null 表示新增模式
   */
  editingRule: Ref<Rule | null> = ref(null);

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
   * 规则表单数据
   * @type {Ref<Record<string, unknown>>}
   * @description 扭平化后的规则表单值，供 auto-form v-model 使用
   */
  ruleFormData: Ref<Record<string, unknown>> = ref(createEmptyRuleFormData());

  /**
   * 表单所选模板的推送内容预览
   * @type {Ref<string>}
   * @description 走 preview 接口用当日真实数据填充占位符后的 Markdown 正文
   */
  formPreviewContent: Ref<string> = ref('');

  /**
   * 表单模板预览加载状态
   * @type {Ref<boolean>}
   * @description 模板预览接口请求中为 true
   */
  formPreviewLoading: Ref<boolean> = ref(false);

  /**
   * auto-form 组件实例引用
   * @type {Ref<{ validate: () => Promise<boolean | Record<string, unknown>> } | null>}
   * @description 用于提交前调用 validate() 验证表单
   */
  ruleFormRef: Ref<{ validate: () => Promise<boolean | Record<string, unknown>>; clearValidate?: (fields?: string[]) => void } | null> = ref(null);

  /**
   * playground 加载的原始字段模板
   * @type {Ref<unknown[]>}
   * @description 由 fetchTemplates 调用后填充，供字段模板增强使用
   */
  rawRuleFields: Ref<unknown[]> = ref([]);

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
   * 抽屉标题
   * @type {ComputedRef<string>}
   * @description 随编辑/新增状态动态切换
   */
  ruleDrawerHeader: ComputedRef<string> = computed(() => {
    const r = this.localeStore.t.rules;
    return this.editingRule.value ? r.drawerEdit : r.drawerCreate;
  });

  /**
   * 表单模式
   * @type {ComputedRef<FormMode>}
   * @description editingRule 非空时为 Edit，否则 Create。供 form-drawer 的 mode prop 使用
   */
  ruleFormMode: ComputedRef<FormMode> = computed(() =>
    this.editingRule.value ? FormMode.Edit : FormMode.Create,
  );

  /**
   * 规则表单 handler 注册表
   * @description 合并 rules、messageTemplates 与规则专属 handler 集合
   */
  ruleHandlers = computed(() =>
    mergeHandlerRegistries(
      createRuleHandlers(),
      this.templatesStore.createHandlers(),
      // 规则表单的「模板类型」直接读 store 的响应式选项，避免闭包缓存导致下拉为空、
      // 以及已选值只显示内部 key（solar_term）而不是显示名
      { 'messageTemplates.typeOptions': () => this.templatesStore.typeOptions },
    ),
  );

  /**
   * 规则表单字段配置
   * @type {ComputedRef<AutoFormField[]>}
   * @description 根据 rawRuleFields + handlers 动态生成；显式依赖模板字典，
   *   确保 /api/templates 返回后重新增强字段，下拉选项不会停留在空数组
   */
  ruleFormFields: ComputedRef<AutoFormField[]> = computed(() => {
    if (this.rawRuleFields.value.length === 0) return [];
    // 只依赖配置本身，不在字段增强阶段提前求值 typeOptions（首屏语言包未就绪时会触发 map）
    void this.templatesStore.config;
    return enhanceFields(this.rawRuleFields.value, this.ruleHandlers.value);
  });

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

  /**
   * 表单当前选中的模板类型
   * @type {ComputedRef<string>}
   * @description 取自扁平化表单的 template_id，切换模板时驱动推送内容预览刷新
   */
  selectedTemplateId: ComputedRef<string> = computed(() =>
    String(this.ruleFormData.value.template_id ?? ''),
  );

  /**
   * 是否展示表单模板预览
   * @type {ComputedRef<boolean>}
   * @description 已选模板类型即展示，技能类无模板正文时由预览区给出说明
   */
  showFormPreview: ComputedRef<boolean> = computed(() => Boolean(this.selectedTemplateId.value));
  // ==============================
  // 公共方法
  // ==============================

  /**
   * 判断规则今天是否已经执行过
   * @param {Rule} rule - 待判断的规则
   * @returns {boolean} 最后触发时间年月日与今天相同则为 true
   * @description 供卡片展示「今日已执行 / 今日未执行」状态
   */
  isExecutedToday = (rule: Rule): boolean => checkExecutedToday(rule.lastTriggeredAt);

  /**
   * 打开新增规则抽屉
   * @description 重置 editingRule 与表单数据，并打开抽屉
   */
  openCreate = (): void => {
    this.editingRule.value = null;
    this.ruleFormData.value = createEmptyRuleFormData();
    this.ruleDrawerVisible.value = true;
  };

  /**
   * 打开编辑规则抽屉
   * @param {Rule} rule - 待编辑的规则对象
   */
  openEdit = (rule: Rule): void => {
    this.editingRule.value = rule;
    this.ruleFormData.value = parseRuleToFormData(rule as unknown as Record<string, unknown>);
    this.ruleDrawerVisible.value = true;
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
  };

  /**
   * 关闭抽屉
   * @description 同时重置表单状态与 editingRule
   */
  closeDrawer = (): void => {
    // 先清除校验状态，避免关闭时残留必填错误提示
    this.ruleFormRef.value?.clearValidate?.();
    this.ruleDrawerVisible.value = false;
    this.editingRule.value = null;
    this.ruleFormData.value = createEmptyRuleFormData();
  };

  /**
   * 提交表单（供抽屉 confirm 事件调用）
   * @description 先执行 auto-form 校验，再组合 condition 字段，最后调用 store 新增/编辑
   */
  submitForm = async (): Promise<void> => {
    // 1. auto-form 校验
    if (this.ruleFormRef.value) {
      const result = await this.ruleFormRef.value.validate();
      if (result !== true) return;
    }

    // 2. 组合 condition
    const flat = this.ruleFormData.value as RuleFlatFormData;
    const condition = buildCondition(flat);
    if (condition === null) return;

    // 3. 组装最终 payload
    // 规则统一走模板推送：表单已不再提供「自定义内容」入口，提交时一律 custom_content=false
    // 存量保护：编辑一条原本走自定义内容的规则时，表单里没有 message 字段，
    // 直接提交会把内容静默清空——这种情况保留原 message 与 custom_content 标记
    const editing = this.editingRule.value;
    // 用户一旦选了模板就按模板走；只有未选模板时才保留原自定义内容，避免静默丢数据
    const keepLegacyContent = !!editing?.custom_content && !!editing.message && !flat.template_id;
    const payload: RuleFormData = {
      name: flat.name,
      type: flat.type,
      condition,
      time: flat.time,
      message: keepLegacyContent ? editing!.message : '',
      template_id: keepLegacyContent ? '' : (flat.template_id || ''),
      custom_content: keepLegacyContent,
      enabled: flat.enabled,
      webhookIds: flat.webhookIds,
    };

    // 4. 提交
    await this.saveRule(payload);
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
          stdout: stdout ?? '',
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
   * 设置 auto-form 组件实例引用
   * @param {unknown} el - Vue :ref 回调传入的元素或组件实例
   */
  setRuleFormRef = (el: unknown): void => {
    this.ruleFormRef.value = el as { validate: () => Promise<boolean | Record<string, unknown>> } | null;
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
   * 保存规则
   * @param {RuleFormData} formData - 最终提交给后端的表单数据
   * @description 根据是否存在 editingRule 决定调用 editRule 还是 addRule
   */
  private saveRule = async (formData: RuleFormData): Promise<void> => {
    this.pageLoading.value = true;
    try {
      if (this.editingRule.value) {
        await this.rulesStore.editRule(
          this.editingRule.value.id,
          formData as Parameters<typeof this.rulesStore.editRule>[1],
        );
      } else {
        await this.rulesStore.addRule(
          formData as Parameters<typeof this.rulesStore.addRule>[0],
        );
      }
      this.closeDrawer();
    } finally {
      this.pageLoading.value = false;
    }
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
   * 表单模板类型监听停止函数
   * @type {WatchStopHandle | null}
   * @description 组件卸载前停止，避免残留监听
   */
  private stopFormPreviewWatch: WatchStopHandle | null = null;

  /**
   * 监听表单模板类型变化
   * @returns {void}
   * @description 选择模板后立即刷新该模板实际推送的 Markdown 内容
   */
  private startFormPreviewWatch = (): void => {
    this.stopFormPreviewWatch = watch(() => this.ruleFormData.value.template_id, (val) => {
      void this.loadFormPreview(String(val ?? ''));
    }, { immediate: true });
  };

  /**
   * 加载表单所选模板的推送内容预览
   * @param {string} templateId - 模板类型 key
   * @returns {Promise<void>}
   * @description 与规则推送一致按 default 风格走 preview 接口填充真实数据；
   *              接口失败（如技能类无正文）时回退模板原文，异步返回后校验当前选中值避免串数据
   */
  private loadFormPreview = async (templateId: string): Promise<void> => {
    this.formPreviewContent.value = '';
    this.formPreviewLoading.value = false;
    if (!templateId) return;

    this.formPreviewLoading.value = true;
    try {
      const { data: { preview } } = await this.templateService.previewTemplate(templateId, 'default');
      if (this.selectedTemplateId.value === templateId) this.formPreviewContent.value = preview;
    } catch {
      const body = this.templatesStore.config?.templates?.[templateId]?.default;
      if (this.selectedTemplateId.value === templateId && body) this.formPreviewContent.value = body;
    } finally {
      if (this.selectedTemplateId.value === templateId) this.formPreviewLoading.value = false;
    }
  };

  /**
   * 加载字段模板
   * @description 并行拉取 playground 模板与 templates 配置，填充 rawRuleFields
   */
  private loadFieldsTemplate = async (): Promise<void> => {
    try {
      await Promise.all([
        this.playgroundStore.fetchTemplates(),
        // 强制刷新：进入规则页时确保模板字典是最新的，避免命中旧缓存导致选项为空
        this.templatesStore.fetchConfig(true),
      ]);
      const fields = this.playgroundStore.getFieldsById('rule-form');
      if (fields.length > 0) {
        this.rawRuleFields.value = fields;
      }
    } catch (err) {
      console.warn('[rules] 表单字段或模板配置加载失败：', (err as Error).message);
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
   * @description 拉取规则与机器人列表、加载字段模板并启动窗口 resize 监听
   */
  mounted = (): void => {
    this.rulesStore.fetchRules();
    this.webhooksStore.fetchWebhooks();
    this.loadFieldsTemplate();
    this.startResizeListener();
    this.startFormPreviewWatch();
  };

  /**
   * 组件卸载前调用的生命周期方法
   * @description 移除窗口 resize 监听与拖拽排序实例，防止内存泄漏
   */
  beforeUnmount = (): void => {
    this.stopResizeListener();
    this.destroySortable();
    this.stopFormPreviewWatch?.();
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
