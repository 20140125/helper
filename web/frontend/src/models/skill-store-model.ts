import { computed, onBeforeUnmount, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { SkillStoreService } from '@/services/skill-store-service';
import type { SkillStoreItem } from '@/types/skill-store';

/** 状态筛选取值 */
export type SkillStoreStatusFilter = 'all' | 'installed' | 'uninstalled';

// ==============================
// Model 类
// ==============================

/**
 * 技能库管理页 Model
 * @description 负责技能清单加载、关键字与状态筛选、安装 / 卸载 / 发布、详情抽屉与快照重载；
 *   技能包真源在 hp_ai_skill_packages，安装结果写入 hp_ai_skill_docs
 */
export class SkillStoreModel extends BaseModel {
  /**
   * 技能库服务
   * @type {SkillStoreService}
   * @description 封装全部后端接口，View 不直接发请求
   */
  service: SkillStoreService = new SkillStoreService();

  /**
   * 技能清单
   * @type {Ref<SkillStoreItem[]>}
   * @description 含未安装与已下架技能，供管理页完整展示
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
   * @description 匹配技能名、说明与发布者
   */
  keyword: Ref<string> = ref('');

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
   * @description 打开时展示技能包正文与元数据
   */
  drawerVisible: Ref<boolean> = ref(false);

  /**
   * 当前查看的技能
   * @type {Ref<SkillStoreItem | null>}
   * @description null 表示抽屉已关闭
   */
  detail: Ref<SkillStoreItem | null> = ref(null);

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
   * 表格列配置
   * @returns {ComputedRef<Array<Record<string, unknown>>>} TDesign 列定义
   * @description 副作用 / 状态 / 操作走插槽，跟随语言切换刷新表头
   */
  get columns(): ComputedRef<Array<Record<string, unknown>>> {
    return computed(() => {
      const { t } = this.localeStore;
      return [
        { colKey: 'name', title: t.skillStore.colName, width: 170 },
        { colKey: 'description', title: t.skillStore.colDescription, ellipsis: true },
        { colKey: 'version', title: t.skillStore.colVersion, width: 90 },
        { colKey: 'effect', title: t.skillStore.colEffect, width: 100 },
        { colKey: 'status', title: t.skillStore.colStatus, width: 110 },
        { colKey: 'author', title: t.skillStore.colAuthor, width: 130, ellipsis: true },
        { colKey: 'actions', title: t.skillStore.colActions, width: 210, fixed: 'right' },
      ];
    });
  }

  /**
   * 副作用等级标签文案
   * @param {string} effect - read / action / mutation
   * @returns {string} 当前语言下的标签
   * @description 复用技能说明书页已有的三档文案，避免重复登记语言包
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
    if (!item.available) return t.skillStore.statusUnavailable;
    if (item.installed) return item.builtin ? t.skillStore.statusBuiltin : t.skillStore.statusInstalled;
    return t.skillStore.statusUninstalled;
  };

  /**
   * 状态标签主题
   * @param {SkillStoreItem} item - 技能条目
   * @returns {string} TDesign tag 主题
   */
  statusTheme = (item: SkillStoreItem): string => {
    if (!item.available) return 'default';
    if (!item.installed) return 'warning';
    return item.builtin ? 'primary' : 'success';
  };

  /**
   * 加载技能库清单
   * @returns {Promise<void>}
   * @description 页面挂载与每次写操作后调用；失败只提示，不清空已有列表
   */
  loadList = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      const res = await this.service.fetchList();
      this.items.value = res.data.items;
      this.installedCount.value = res.data.installedCount;
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 执行一个写操作并统一处理结果
   * @param {string} name - 技能名
   * @param {(name: string) => Promise<{ code: number; message: string }>} action - 服务方法
   * @param {string} successText - 成功提示文案
   * @returns {Promise<void>}
   * @description 成功后重载列表，让安装状态与能力数量立刻反映出来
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
   * 安装技能
   * @param {string} name - 技能名
   * @returns {Promise<void>}
   */
  installSkill = async (name: string): Promise<void> => {
    await this.runMutation(name, this.service.install, this.localeStore.t.skillStore.installSuccess);
  };

  /**
   * 卸载技能
   * @param {string} name - 技能名
   * @returns {Promise<void>}
   */
  uninstallSkill = async (name: string): Promise<void> => {
    await this.runMutation(name, this.service.uninstall, this.localeStore.t.skillStore.uninstallSuccess);
  };

  /**
   * 发布技能（把说明书登记成技能包）
   * @param {string} name - 技能名
   * @returns {Promise<void>}
   */
  publishSkill = async (name: string): Promise<void> => {
    await this.runMutation(name, this.service.publish, this.localeStore.t.skillStore.publishSuccess);
  };

  /**
   * 重载贾维斯技能快照
   * @returns {Promise<void>}
   * @description 外部直连改库后使用，同时刷新列表
   */
  reloadSnapshot = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      const res = await this.service.reload();
      if (res.code !== 0) {
        MessagePlugin.error(res.message || this.localeStore.t.common.operationFailedRetry);
        return;
      }
      MessagePlugin.success(this.localeStore.t.skillStore.reloadSuccess);
      await this.loadList();
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 打开详情抽屉
   * @param {SkillStoreItem} item - 列表行（正文已随列表返回）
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
   * 页面挂载
   * @returns {void}
   */
  mounted = (): void => {
    this.startResizeListener();
    this.loadList();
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
    columns: model.columns,
  };
};
