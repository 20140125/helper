import { computed, onBeforeUnmount, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { useRoute } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { SkillStoreService } from '@/services/skill-store-service';
import { FormMode } from '@/constants/form';
import type { AutoFormField } from '@/types/auto-form';
import type { SkillStoreEditForm, SkillStoreItem } from '@/types/skill-store';

/** 状态筛选取值 */
export type SkillStoreStatusFilter = 'all' | 'installed' | 'uninstalled';

// ==============================
// Model 类
// ==============================

/**
 * 技能库管理页 Model（唯一技能页面）
 * @description 一个技能一张卡片：列表、安装 / 卸载（只切换 enabled，不删数据）、只读详情；
 *   独立编辑抽屉只允许改 description / content，工具定义依赖的字段不受影响
 */
export class SkillStoreModel extends BaseModel {
  /**
   * 技能库服务
   * @type {SkillStoreService}
   * @description 封装技能清单、安装 / 卸载与快照重载接口，View 不直接发请求
   */
  service: SkillStoreService = new SkillStoreService();

  /**
   * 当前路由
   * @type {ReturnType<typeof useRoute>}
   * @description 支持从 ?name=xxx 直接定位到某个技能说明书卡片
   */
  private route: ReturnType<typeof useRoute> = useRoute();

  /**
   * 待定位的技能名
   * @type {Ref<string>}
   * @description 来自 URL query，用于预填搜索框并在列表加载后自动打开对应卡片
   */
  locateName: Ref<string> = ref(
    typeof this.route.query.name === 'string' ? this.route.query.name.trim() : '',
  );

  /**
   * 技能清单
   * @type {Ref<SkillStoreItem[]>}
   * @description 含未安装与内置技能，供卡片完整展示
   */
  items: Ref<SkillStoreItem[]> = ref([]);

  /**
   * 已安装技能数
   * @type {Ref<number>}
   * @description 由列表接口直接返回，避免前端重复统计口径
   */
  installedCount: Ref<number> = ref(0);

  /**
   * 搜索关键字
   * @type {Ref<string>}
   * @description 匹配技能名、说明与发布者；从 ?name= 进入时预填为该技能名
   */
  keyword: Ref<string> = ref(this.locateName.value);

  /**
   * 状态筛选
   * @type {Ref<SkillStoreStatusFilter>}
   * @description all / installed / uninstalled，与关键字同时使用
   */
  statusFilter: Ref<SkillStoreStatusFilter> = ref('all');

  /**
   * 正在执行写操作的技能名
   * @type {Ref<string>}
   * @description 用于按钮 loading，避免并发重复安装 / 卸载
   */
  busyName: Ref<string> = ref('');

  /**
   * 详情抽屉显隐
   * @type {Ref<boolean>}
   * @description 点击卡片任意位置打开，只读展示 Markdown 正文与元数据
   */
  drawerVisible: Ref<boolean> = ref(false);

  /**
   * 当前查看的技能
   * @type {Ref<SkillStoreItem | null>}
   * @description null 表示抽屉已关闭
   */
  detail: Ref<SkillStoreItem | null> = ref(null);

  /**
   * AI 帮写进行中
   * @type {Ref<boolean>}
   * @description 控制按钮 loading，避免并发重复生成
   */
  generating: Ref<boolean> = ref(false);

  /**
   * 编辑表单渲染 key
   * @type {Ref<number>}
   * @description 草稿回填后递增，强制 Markdown 编辑器重建以显示新内容
   */
  editorKey: Ref<number> = ref(0);

  /**
   * 编辑抽屉显隐
   * @type {Ref<boolean>}
   * @description 与只读详情分开，编辑只开放说明与正文两个字段
   */
  editDrawerVisible: Ref<boolean> = ref(false);

  /**
   * 当前编辑的技能
   * @type {Ref<SkillStoreItem | null>}
   * @description null 表示抽屉已关闭
   */
  editing: Ref<SkillStoreItem | null> = ref(null);

  /**
   * 编辑表单数据
   * @type {Ref<SkillStoreEditForm>}
   * @description 只含说明与正文，提交时不会带上工具定义相关字段
   */
  editFormData: Ref<SkillStoreEditForm> = ref({ description: '', content: '' });

  /**
   * 筛选后的技能清单
   * @returns {ComputedRef<SkillStoreItem[]>} 过滤结果
   * @description 关键字只匹配名称、说明与发布者，不扫描正文，避免长文档干扰筛选
   */
  get filteredItems(): ComputedRef<SkillStoreItem[]> {
    return computed(() => {
      const key = this.keyword.value.trim().toLowerCase();
      const status = this.statusFilter.value;
      return this.items.value.filter((item) => {
        if (status === 'installed' && !item.installed) return false;
        if (status === 'uninstalled' && item.installed) return false;
        if (!key) return true;
        return item.name.toLowerCase().includes(key)
          || item.description.toLowerCase().includes(key)
          || item.author.toLowerCase().includes(key);
      });
    });
  }

  /**
   * 状态筛选下拉选项
   * @returns {ComputedRef<Array<{ label: string; value: SkillStoreStatusFilter }>>} 跟随语言切换
   */
  get statusOptions(): ComputedRef<Array<{ label: string; value: SkillStoreStatusFilter }>> {
    return computed(() => {
      const { t } = this.localeStore;
      return [
        { label: t.skillStore.filterAll, value: 'all' },
        { label: t.skillStore.filterInstalled, value: 'installed' },
        { label: t.skillStore.filterUninstalled, value: 'uninstalled' },
      ];
    });
  }

  /**
   * 编辑表单字段配置
   * @returns {ComputedRef<AutoFormField[]>} 说明与正文两个字段
   * @description 复用现有语言包文案；工具名、等级、参数、权限等字段不开放编辑
   */
  get editFormFields(): ComputedRef<AutoFormField[]> {
    return computed(() => {
      const { t } = this.localeStore;
      return [
        {
          name: 'description', label: t.aiSkillDocs.fieldDescription, type: 'textarea',
          autosize: { minRows: 3, maxRows: 6 }, maxlength: 2000, showWordLimit: true,
          rules: [{ required: true, message: t.common.required }],
        },
        {
          name: 'content', label: t.skillStore.fieldContent, type: 'markdown',
          markdownHeight: '420px',
          rules: [{ required: true, message: t.common.required }],
        },
      ];
    });
  }

  /**
   * 编辑抽屉模式
   * @returns {ComputedRef<FormMode>} 固定为编辑模式
   */
  get editFormMode(): ComputedRef<FormMode> {
    return computed(() => FormMode.Edit);
  }

  /**
   * 副作用等级标签文案
   * @param {string} effect - read / action / mutation
   * @returns {string} 当前语言下的标签
   * @description 复用说明书页已有的三档文案，避免重复登记语言包
   */
  effectLabel = (effect: string): string => {
    const { t } = this.localeStore;
    if (effect === 'mutation') return t.aiSkillDocs.effectMutation;
    if (effect === 'action') return t.aiSkillDocs.effectAction;
    return t.aiSkillDocs.effectRead;
  };

  /**
   * 状态标签文案
   * @param {SkillStoreItem} item - 技能条目
   * @returns {string} 当前语言下的状态文案
   * @description 已安装的内置说明书单独标注，提示不允许卸载
   */
  statusLabel = (item: SkillStoreItem): string => {
    const { t } = this.localeStore;
    if (item.installed) return item.builtin ? t.skillStore.statusBuiltin : t.skillStore.statusInstalled;
    return t.skillStore.statusUninstalled;
  };

  /**
   * 状态标签主题
   * @param {SkillStoreItem} item - 技能条目
   * @returns {string} TDesign tag 主题
   */
  statusTheme = (item: SkillStoreItem): string => {
    if (!item.installed) return 'warning';
    return item.builtin ? 'primary' : 'success';
  };

  /**
   * 加载技能卡片清单
   * @returns {Promise<void>}
   * @description 页面挂载与每次写操作后调用；失败只提示，不清空已有列表
   */
  loadList = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      const res = await this.service.fetchList();
      this.items.value = res.data.items;
      this.installedCount.value = res.data.installedCount;
      this.locateFromQuery();
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 按 URL 参数定位技能卡片
   * @returns {void}
   * @description 找到同名技能时直接打开详情；找不到时清空筛选并提示，避免停在空列表
   */
  private locateFromQuery = (): void => {
    const name = this.locateName.value;
    if (!name) return;
    this.locateName.value = '';
    const target = this.items.value.find((item) => item.name === name);
    if (target) {
      this.openDetail(target);
      return;
    }
    this.keyword.value = '';
    this.statusFilter.value = 'all';
    MessagePlugin.warning(this.localeStore.t.skillStore.locateNotFound);
  };

  /**
   * 执行一个写操作并统一处理结果
   * @param {string} name - 技能名
   * @param {(name: string) => Promise<{ code: number; message: string }>} action - 服务方法
   * @param {string} successText - 成功提示文案
   * @returns {Promise<void>}
   * @description 成功后重载列表，让安装状态立刻反映到卡片上
   */
  runMutation = async (
    name: string,
    action: (name: string) => Promise<{ code: number; message: string }>,
    successText: string,
  ): Promise<void> => {
    this.busyName.value = name;
    try {
      const res = await action.call(this.service, name);
      if (res.code !== 0) {
        MessagePlugin.error(res.message || this.localeStore.t.common.operationFailedRetry);
        return;
      }
      MessagePlugin.success(successText);
      await this.loadList();
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.busyName.value = '';
    }
  };

  /**
   * 安装技能（启用说明书）
   * @param {string} name - 技能名
   * @returns {Promise<void>}
   */
  installSkill = async (name: string): Promise<void> => {
    await this.runMutation(name, this.service.install, this.localeStore.t.skillStore.installSuccess);
  };

  /**
   * 卸载技能（停用说明书，正文保留）
   * @param {string} name - 技能名
   * @returns {Promise<void>}
   */
  uninstallSkill = async (name: string): Promise<void> => {
    await this.runMutation(name, this.service.uninstall, this.localeStore.t.skillStore.uninstallSuccess);
  };

  /**
   * 卡片上的安装 / 卸载切换
   * @param {SkillStoreItem} item - 技能条目
   * @returns {Promise<void>}
   * @description 未安装点「安装」、已安装点「卸载」；只切换 enabled 状态，不物理删除任何数据
   */
  toggleSkill = async (item: SkillStoreItem): Promise<void> => {
    if (item.builtin) return;
    if (item.installed) await this.uninstallSkill(item.name);
    else await this.installSkill(item.name);
  };

  /**
   * 刷新卡片（合并原「重载快照」）
   * @returns {Promise<void>}
   * @description 先让后端重载贾维斯内存快照（外部直连改库后也能立即生效），再拉最新列表；
   *   快照重载失败不阻断列表刷新，后端还有 10 秒轮询兜底
   */
  refreshAll = async (): Promise<void> => {
    try {
      await this.service.reload();
    } catch {
      // 快照重载失败不阻断列表刷新
    }
    await this.loadList();
  };

  /**
   * 打开详情抽屉
   * @param {SkillStoreItem} item - 技能条目（正文已随列表返回）
   * @returns {void}
   */
  openDetail = (item: SkillStoreItem): void => {
    this.detail.value = item;
    this.drawerVisible.value = true;
  };

  /**
   * 关闭详情抽屉
   * @returns {void}
   */
  closeDetail = (): void => {
    this.drawerVisible.value = false;
    this.detail.value = null;
  };

  /**
   * 打开编辑抽屉
   * @param {SkillStoreItem} item - 技能条目（正文已随列表返回）
   * @returns {void}
   */
  openEdit = (item: SkillStoreItem): void => {
    this.editing.value = item;
    this.editFormData.value = { description: item.description, content: item.content };
    this.editDrawerVisible.value = true;
  };

  /**
   * 关闭编辑抽屉
   * @returns {void}
   */
  closeEdit = (): void => {
    this.editDrawerVisible.value = false;
    this.editing.value = null;
    this.editFormData.value = { description: '', content: '' };
  };

  /**
   * AI 帮写草稿并回填表单
   * @returns {Promise<void>}
   * @description 只把建议写入表单，不直接保存；用户确认后由 submitEdit 写库
   */
  aiDraft = async (): Promise<void> => {
    if (!this.editing.value || this.generating.value) return;
    const form = this.editFormData.value;
    this.generating.value = true;
    try {
      const res = await this.service.aiDraft({
        name: this.editing.value.name,
        description: form.description,
        content: form.content,
      });
      if (res.code !== 0) {
        MessagePlugin.error(res.message || this.localeStore.t.skillStore.aiDraftFailed);
        return;
      }
      this.editFormData.value = {
        description: res.data.draft.description,
        content: res.data.draft.content,
      };
      this.editorKey.value += 1;
      MessagePlugin.success(this.localeStore.t.skillStore.aiDraftSuccess);
    } catch {
      MessagePlugin.error(this.localeStore.t.skillStore.aiDraftFailed);
    } finally {
      this.generating.value = false;
    }
  };

  /**
   * 提交说明与正文编辑
   * @returns {Promise<void>}
   * @description 只提交两列；保存成功后刷新列表，工具定义依赖字段保持不变
   */
  submitEdit = async (): Promise<void> => {
    const form = this.editFormData.value;
    if (!this.editing.value || !form.description.trim() || !form.content.trim()) {
      MessagePlugin.warning(this.localeStore.t.common.required);
      return;
    }
    this.pageLoading.value = true;
    try {
      const res = await this.service.updateText({
        name: this.editing.value.name,
        description: form.description.trim(),
        content: form.content.trim(),
      });
      if (res.code !== 0) {
        MessagePlugin.error(res.message || this.localeStore.t.common.operationFailedRetry);
        return;
      }
      MessagePlugin.success(this.localeStore.t.common.updateSuccess);
      this.closeEdit();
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
    this.startResizeListener();
    void this.loadList();
  };

  /**
   * 页面卸载
   * @returns {void}
   */
  beforeUnmount = (): void => {
    this.stopResizeListener();
  };
}

// ==============================
// Composition API 包装函数
// ==============================

/**
 * 技能库管理页 Composition API 包装函数
 * @description 将 SkillStoreModel 包装为 Composition API 可用的函数，并显式暴露 getter
 */
export const useSkillStoreModel = () => {
  const model = new SkillStoreModel();
  onMounted(() => model.mounted());
  onBeforeUnmount(() => model.beforeUnmount());
  return {
    ...model,
    filteredItems: model.filteredItems,
    statusOptions: model.statusOptions,
    editFormFields: model.editFormFields,
    editFormMode: model.editFormMode,
  };
};
