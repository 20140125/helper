import { computed, onBeforeUnmount, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { AiSkillDocService } from '@/services/ai-skill-doc-service';
import { FormMode } from '@/constants/form';
import type { AutoFormField, AutoFormOption } from '@/types/auto-form';
import type {
  AiSkillDocEffect,
  AiSkillDocFormData,
  AiSkillDocItem,
  AiSkillDocOption,
  AiSkillDocOptions,
} from '@/types/ai-skill-doc';

/**
 * 构造空白下拉选项集合
 * @returns {AiSkillDocOptions} 全空选项
 * @description 接口未返回前用空集合兜底，字段不会渲染出任何硬编码选项
 */
const emptyOptions = (): AiSkillDocOptions => ({
  effects: [],
  scopes: [],
  permissions: [],
  tools: [],
  stats: { effects: 0, scopes: 0, permissions: 0, tools: 0 },
});

/**
 * 构造空白编辑表单
 * @returns {AiSkillDocFormData} 默认值
 * @description 只在关闭抽屉与初始化时使用；编辑时由 openEdit 用库里的记录填充
 */
const emptyForm = (): AiSkillDocFormData => ({
  name: '', description: '', effect: '', permissions: [], tools: [], content: '', enabled: true,
});

// ==============================
// Model 类
// ==============================

/**
 * md 技能说明书管理页 Model
 * @description 负责列表加载、下拉选项加载、筛选、编辑抽屉、导入抽屉与保存后刷新；
 *   正文真源在 hp_ai_skill_docs，下拉选项真源在字典表 / hp_permissions / hp_ai_tools
 */
export class AiSkillDocModel extends BaseModel {
  /**
   * 技能说明书服务
   * @type {AiSkillDocService}
   * @description 封装全部后端接口，View 不直接发请求
   */
  service: AiSkillDocService = new AiSkillDocService();

  /**
   * 技能文档列表
   * @type {Ref<AiSkillDocItem[]>}
   * @description 含停用项，供管理页完整展示
   */
  docs: Ref<AiSkillDocItem[]> = ref([]);

  /**
   * 表单下拉选项
   * @type {Ref<AiSkillDocOptions>}
   * @description 页面挂载时从 /api/ai-skill-docs/options 读取，全部来自数据库
   */
  options: Ref<AiSkillDocOptions> = ref(emptyOptions());

  /**
   * 搜索关键字
   * @type {Ref<string>}
   * @description 匹配技能名与一句话说明
   */
  keyword: Ref<string> = ref('');

  /**
   * 编辑抽屉显隐
   * @type {Ref<boolean>}
   * @description 新建与编辑共用同一个抽屉
   */
  drawerVisible: Ref<boolean> = ref(false);

  /**
   * 当前编辑的技能
   * @type {Ref<AiSkillDocItem | null>}
   * @description null 表示新建模式
   */
  editing: Ref<AiSkillDocItem | null> = ref(null);

  /**
   * 编辑表单数据
   * @type {Ref<AiSkillDocFormData>}
   * @description 权限码与工具名为多选数组，提交时把「不限制」项转成空数组
   */
  formData: Ref<AiSkillDocFormData> = ref(emptyForm());

  /**
   * 「不限制」特殊选项值
   * @returns {string} 选项值；字典未加载时返回空串
   */
  get scopeAll(): string {
    return this.options.value.scopes[0]?.value ?? '';
  }

  /**
   * 关键字过滤后的列表
   * @returns {ComputedRef<AiSkillDocItem[]>} 过滤结果
   * @description 只匹配技能名与说明，不扫描正文，避免长文档干扰筛选
   */
  get filteredDocs(): ComputedRef<AiSkillDocItem[]> {
    return computed(() => {
      const key = this.keyword.value.trim().toLowerCase();
      if (!key) return this.docs.value;
      return this.docs.value.filter((doc) => (
        doc.name.toLowerCase().includes(key) || doc.description.toLowerCase().includes(key)
      ));
    });
  }

  /**
   * 表格列配置
   * @returns {ComputedRef<Array<Record<string, unknown>>>} TDesign 列定义
   * @description 副作用 / 状态 / 工具 / 操作走插槽，跟随语言切换刷新表头
   */
  get columns(): ComputedRef<Array<Record<string, unknown>>> {
    return computed(() => {
      const { t } = this.localeStore;
      return [
        { colKey: 'name', title: t.aiSkillDocs.colName, width: 170 },
        { colKey: 'description', title: t.aiSkillDocs.colDescription, ellipsis: true },
        { colKey: 'effect', title: t.aiSkillDocs.colEffect, width: 100 },
        { colKey: 'tools', title: t.aiSkillDocs.colTools, width: 180 },
        { colKey: 'enabled', title: t.aiSkillDocs.colStatus, width: 90 },
        { colKey: 'updatedAt', title: t.aiSkillDocs.colUpdated, width: 180 },
        { colKey: 'actions', title: t.aiSkillDocs.colActions, width: 130, fixed: 'right' },
      ];
    });
  }

  /**
   * 把数据库选项转换为 auto-form 选项
   * @param {AiSkillDocOption[]} items - 数据库选项
   * @returns {AutoFormOption[]} 按当前语言取标签的下拉选项
   */
  toFormOptions = (items: AiSkillDocOption[]): AutoFormOption[] => {
    const isEn = this.localeStore.lang === 'en';
    return items.map((item) => ({
      value: item.value,
      label: isEn ? item.labelEn : item.label,
      sub: item.description?.slice(0, 80),
    }));
  };

  /**
   * 编辑表单字段配置
   * @returns {ComputedRef<AutoFormField[]>} auto-form 字段列表
   * @description 副作用等级单选、权限码与工具名多选，三项均必填；选项全部来自数据库
   */
  get formFields(): ComputedRef<AutoFormField[]> {
    return computed(() => {
      const { t } = this.localeStore;
      return [
        {
          name: 'name', label: t.aiSkillDocs.fieldName, type: 'input',
          placeholder: t.aiSkillDocs.fieldName, help: t.aiSkillDocs.helpName,
          disabled: Boolean(this.editing.value),
          rules: [{ required: true, message: t.common.required }],
        },
        {
          name: 'description', label: t.aiSkillDocs.fieldDescription, type: 'textarea',
          autosize: { minRows: 2, maxRows: 4 }, maxlength: 200, showWordLimit: true,
          rules: [{ required: true, message: t.common.required }],
        },
        {
          name: 'effect', label: t.aiSkillDocs.fieldEffect, type: 'select',
          options: () => this.toFormOptions(this.options.value.effects), filterable: true,
          rules: [{ required: true, message: t.common.required }],
        },
        {
          name: 'permissions', label: t.aiSkillDocs.fieldPermissions, type: 'multi-select',
          options: () => this.toFormOptions([...this.options.value.scopes, ...this.options.value.permissions]),
          filterable: true, help: t.aiSkillDocs.helpPermissions,
          rules: [{ required: true, message: t.common.required }],
        },
        {
          name: 'tools', label: t.aiSkillDocs.fieldTools, type: 'multi-select',
          options: () => this.toFormOptions(this.options.value.tools),
          filterable: true, help: t.aiSkillDocs.helpTools,
          rules: [{ required: true, message: t.common.required }],
        },
        {
          name: 'content', label: t.aiSkillDocs.fieldContent, type: 'markdown',
          markdownHeight: '420px', help: t.aiSkillDocs.helpContent,
          rules: [{ required: true, message: t.common.required }],
        },
        { name: 'enabled', label: t.aiSkillDocs.fieldEnabled, type: 'switch' },
      ];
    });
  }

  /**
   * 编辑抽屉模式
   * @returns {ComputedRef<FormMode>} 页面只提供编辑，固定为 Edit
   */
  get docFormMode(): ComputedRef<FormMode> {
    return computed(() => FormMode.Edit);
  }

  /**
   * 副作用等级的展示文案
   * @param {AiSkillDocEffect} effect - 副作用等级
   * @returns {string} 本地化标签
   */
  effectLabel = (effect: AiSkillDocEffect): string => {
    const { t } = this.localeStore;
    if (effect === 'action') return t.aiSkillDocs.effectAction;
    if (effect === 'mutation') return t.aiSkillDocs.effectMutation;
    return t.aiSkillDocs.effectRead;
  };

  /**
   * 加载表单下拉选项
   * @returns {Promise<void>}
   * @description 选项来自数据库；失败时保留空集合并提示，避免展示过期的本地硬编码数据
   */
  loadOptions = async (): Promise<void> => {
    try {
      const res = await this.service.fetchOptions();
      this.options.value = res.data.options;
    } catch (err) {
      // 列表接口已随数据带回选项，这里失败不再弹错误误导用户
      console.warn('[ai-skill-docs] 独立选项接口失败，沿用列表返回的选项：', (err as Error).message);
    }
  };

  /**
   * 加载技能文档列表
   * @returns {Promise<void>}
   * @description 失败时保留旧列表并提示，避免误以为技能被清空
   */
  loadList = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      const res = await this.service.fetchList();
      this.docs.value = res.data.items ?? [];
      // 列表接口一并返回下拉选项：即使独立的 /options 请求失败，表单也不会出现空下拉
      if (res.data.options) this.options.value = res.data.options;
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 打开编辑抽屉
   * @param {AiSkillDocItem} doc - 列表行（正文已随列表返回）
   * @returns {void}
   */
  openEdit = (doc: AiSkillDocItem): void => {
    this.editing.value = doc;
    this.formData.value = {
      name: doc.name,
      description: doc.description,
      effect: doc.effect,
      permissions: doc.permissions.length > 0
        ? [...doc.permissions]
        : (this.scopeAll ? [this.scopeAll] : []),
      tools: [...doc.tools],
      content: doc.content,
      enabled: doc.enabled,
    };
    this.drawerVisible.value = true;
  };

  /**
   * 关闭编辑抽屉
   * @returns {void}
   */
  closeDrawer = (): void => {
    this.drawerVisible.value = false;
    this.editing.value = null;
    this.formData.value = emptyForm();
  };

  /**
   * 提交新建 / 编辑
   * @returns {Promise<void>}
   * @description 三个下拉字段均必填；「不限制」特殊项转成空数组（表示所有人可加载）后写库
   */
  submitForm = async (): Promise<void> => {
    const form = this.formData.value;
    if (!form.name.trim() || !form.description.trim() || !form.content.trim()
      || !form.effect || form.permissions.length === 0 || form.tools.length === 0) {
      MessagePlugin.warning(this.localeStore.t.common.required);
      return;
    }
    const payload: AiSkillDocFormData = {
      ...form,
      permissions: form.permissions.includes(this.scopeAll)
        ? []
        : form.permissions.filter((item) => item !== this.scopeAll),
      tools: [...form.tools],
    };
    this.pageLoading.value = true;
    try {
      if (!this.editing.value) return;
      await this.service.updateDoc(this.editing.value.name, payload);
      MessagePlugin.success(this.localeStore.t.common.updateSuccess);
      this.closeDrawer();
      await this.loadList();
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 删除技能
   * @param {string} name - 技能名
   * @returns {Promise<void>}
   */
  removeDoc = async (name: string): Promise<void> => {
    this.pageLoading.value = true;
    try {
      await this.service.deleteDoc(name);
      MessagePlugin.success(this.localeStore.t.common.deleteSuccess);
      await this.loadList();
    } catch {
      MessagePlugin.error(this.localeStore.t.common.deleteFailedRetry);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 手动重载技能快照
   * @returns {Promise<void>}
   */
  reloadDocs = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      await this.service.reload();
      MessagePlugin.success(this.localeStore.t.aiSkillDocs.reloadSuccess);
      await this.loadList();
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 页面挂载
   * @returns {void}
   */
  mounted = (): void => {
    void this.loadOptions();
    void this.loadList();
  };

  /**
   * 组件卸载时清理状态（当前无定时器）
   * @returns {void}
   */
  beforeUnmount = (): void => {};
}

/**
 * Composition API 包装函数
 * @description 将 AiSkillDocModel 包装为 Composition API 可用的函数，并显式暴露 getter
 */
export const useAiSkillDocModel = () => {
  const model = new AiSkillDocModel();
  onMounted(() => model.mounted());
  onBeforeUnmount(() => model.beforeUnmount());
  return {
    ...model,
    filteredDocs: model.filteredDocs,
    columns: model.columns,
    formFields: model.formFields,
    docFormMode: model.docFormMode,
  };
};
