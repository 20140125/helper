import { computed, onMounted, onBeforeUnmount, ref, watch, type Ref, type ComputedRef } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { AiMemoryService } from '@/services/ai-memory-service';
import type { TableColumn } from '@/types/table';
import type {
  AiMemoryItem,
  AiMemoryRecallHit,
  AiMemoryHitLog,
  AiMemoryRow,
} from '@/types/ai-memory';

/**
 * AI 长期记忆管理页面数据模型类
 * @description 记忆全部由贾维斯在对话结束后自动抽取沉淀，页面只做查看、搜索、召回验证、
 *   命中明细回溯与删除/清空，不提供新增或编辑正文的能力
 */
export class AiMemoryModel extends BaseModel {
  // ==============================
  // 依赖注入（service、store）
  // ==============================

  /**
   * AI 记忆服务实例
   * @type {AiMemoryService}
   * @description 记忆列表、用户列表、删除清空与召回验证接口的唯一入口
   */
  service: AiMemoryService = new AiMemoryService();

  // ==============================
  // 状态变量（ref）
  // ==============================

  /**
   * 当前查看对象的记忆列表
   * @type {Ref<AiMemoryItem[]>}
   * @description 来自后端的原始记忆条目，表格展示前再做过滤与格式化
   */
  items: Ref<AiMemoryItem[]> = ref([]);

  /**
   * 当前查看对象的邮箱
   * @type {Ref<string>}
   * @description 由列表接口回传，用于缺省选中与用户下拉补充
   */
  currentUser: Ref<string> = ref('');

  /**
   * 已有记忆的用户邮箱列表
   * @type {Ref<string[]>}
   * @description 仅编辑权限用户能取到，普通用户保持为空
   */
  users: Ref<string[]> = ref([]);

  /**
   * 用户下拉当前选中值
   * @type {Ref<string>}
   * @description 为空时表示查看自己，切换后按该用户重新加载
   */
  selectedUser: Ref<string> = ref('');

  /**
   * 列表搜索关键词
   * @type {Ref<string>}
   * @description 按记忆正文与来源会话做本地过滤
   */
  keyword: Ref<string> = ref('');

  /**
   * 记忆表格当前页码
   * @type {Ref<number>}
   * @description 本地分页；搜索词或重新加载列表后归回第一页，避免停在中段看不到结果
   */
  page: Ref<number> = ref(1);

  /**
   * 搜索词分页复位的停止函数
   * @type {ReturnType<typeof watch>}
   * @description 类实例化时（setup 期间）创建，beforeUnmount 中显式停止；关键词变化时回到第一页
   */
  private keywordWatcher = watch(this.keyword, () => { this.page.value = 1; });

  /**
   * 召回验证的模拟提问
   * @type {Ref<string>}
   * @description 子组件通过 v-model 双向绑定
   */
  recallQuery: Ref<string> = ref('');

  /**
   * 最近一次召回验证的命中明细
   * @type {Ref<AiMemoryRecallHit[]>}
   * @description 顺序即主聊天实际注入 system prompt 的顺序
   */
  recallHits: Ref<AiMemoryRecallHit[]> = ref([]);

  /**
   * 是否执行过召回验证
   * @type {Ref<boolean>}
   * @description 区分「尚未验证」与「验证无结果」两种空态
   */
  recallPerformed: Ref<boolean> = ref(false);

  /**
   * 召回验证请求进行中
   * @type {Ref<boolean>}
   * @description 防止重复点击验证按钮
   */
  recalling: Ref<boolean> = ref(false);

  /**
   * 命中明细抽屉是否可见
   * @type {Ref<boolean>}
   * @description 点表格「命中次数」时打开，切换用户或关闭抽屉时复位
   */
  hitsDetailVisible: Ref<boolean> = ref(false);

  /**
   * 当前查看明细的记忆 ID
   * @type {Ref<string>}
   * @description 打开抽屉时按该 ID 拉取逐轮命中记录
   */
  hitsDetailId: Ref<string> = ref('');

  /**
   * 当前查看明细的记忆正文
   * @type {Ref<string>}
   * @description 抽屉顶部展示，便于对照命中记录
   */
  hitsDetailContent: Ref<string> = ref('');

  /**
   * 当前记忆的逐轮命中明细
   * @type {Ref<AiMemoryHitLog[]>}
   * @description 后端按命中时间倒序返回
   */
  hitLogs: Ref<AiMemoryHitLog[]> = ref([]);

  /**
   * 命中明细加载中
   * @type {Ref<boolean>}
   * @description 打开抽屉到接口返回之间显示表格 loading
   */
  hitsLoading: Ref<boolean> = ref(false);

  // ==============================
  // 计算属性（get）
  // ==============================

  /**
   * 是否允许切换查看其他用户
   * @returns {ComputedRef<boolean>} 仅超级管理员可查看他人记忆
   */
  get canSwitchUser(): ComputedRef<boolean> {
    return computed(() => this.authStore.isAdmin);
  }

  /**
   * 用户下拉选项
   * @returns {ComputedRef<Array<{ label: string; value: string }>>} 用户选项列表
   */
  get userOptions(): ComputedRef<Array<{ label: string; value: string }>> {
    return computed(() => {
      const all = new Set([...this.users.value, this.currentUser.value].filter(Boolean));
      return [...all].map((user) => ({ label: user, value: user }));
    });
  }

  /**
   * 过滤并格式化后的表格数据
   * @returns {ComputedRef<AiMemoryRow[]>} 可直接交给 t-table 的行数据
   */
  get filteredItems(): ComputedRef<AiMemoryRow[]> {
    return computed(() => {
      const key = this.keyword.value.trim().toLowerCase();
      return this.items.value
        .filter((item) => !key
          || item.content.toLowerCase().includes(key)
          || item.source.toLowerCase().includes(key))
        .map((item) => ({ ...item, updatedText: this.formatTime(item.updated_at) }));
    });
  }

  /**
   * 记忆表格列定义
   * @returns {ComputedRef<TableColumn[]>} 表格列配置
   */
  get columns(): ComputedRef<TableColumn[]> {
    return computed(() => {
      const { t } = this.localeStore;
      return [
        { colKey: 'content', title: t.aiMemory.colContent, ellipsis: true },
        { colKey: 'source', title: t.aiMemory.colSource, width: 260, ellipsis: true },
        { colKey: 'hits', title: t.aiMemory.colHits, width: 110 },
        { colKey: 'updatedText', title: t.aiMemory.colUpdated, width: 180 },
        { colKey: 'actions', title: t.aiMemory.colActions, width: 90, fixed: 'right' },
      ];
    });
  }

  // ==============================
  // 公共方法
  // ==============================

  /**
   * 格式化时间戳
   * @param {number} timestamp - 毫秒时间戳
   * @returns {string} 本地化时间文本，无时间时返回短横线
   */
  formatTime = (timestamp: number): string =>
    (timestamp ? new Date(timestamp).toLocaleString() : '-');

  /**
   * 加载已有记忆的用户列表
   * @description 只有超管能查看他人，其余身份跳过请求避免 403 噪音
   */
  loadUsers = async (): Promise<void> => {
    if (!this.authStore.isAdmin) return;
    try {
      const res = await this.service.fetchUsers();
      this.users.value = res.data.users;
    } catch {
      this.users.value = [];
    }
  };

  /**
   * 加载目标用户的记忆列表
   * @param {boolean} [silent] - 静默加载，不显示页面级 loading
   */
  loadMemory = async (silent: boolean = false): Promise<void> => {
    if (!silent) this.pageLoading.value = true;
    try {
      const res = await this.service.fetchMemory(this.selectedUser.value || undefined);
      this.items.value = res.data.memory.items;
      this.currentUser.value = res.data.memory.user;
      this.page.value = 1;
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 切换查看用户
   * @description 用户下拉变更时重新拉取记忆，并清空上一次的召回验证结果
   */
  handleUserChange = async (): Promise<void> => {
    this.recallHits.value = [];
    this.recallPerformed.value = false;
    this.closeHitsDetail();
    await this.loadMemory();
  };

  /**
   * 删除单条记忆
   * @param {string} id - 记忆 ID
   * @description 只删除，不改写正文；后续仍由 AI 对话自动沉淀新记忆
   */
  removeItem = async (id: string): Promise<void> => {
    try {
      await this.service.deleteItem(id, this.selectedUser.value || undefined);
      MessagePlugin.success(this.localeStore.t.common.deleteSuccess);
      await this.loadMemory(true);
    } catch {
      MessagePlugin.error(this.localeStore.t.common.deleteFailedRetry);
    }
  };

  /**
   * 清空当前查看对象的全部记忆
   */
  clearAll = async (): Promise<void> => {
    try {
      await this.service.clearAll(this.selectedUser.value || undefined);
      MessagePlugin.success(this.localeStore.t.common.deleteSuccess);
      await this.loadMemory(true);
      await this.loadUsers();
    } catch {
      MessagePlugin.error(this.localeStore.t.common.deleteFailedRetry);
    }
  };

  /**
   * 打开某条记忆的命中明细抽屉并加载记录
   * @param {AiMemoryRow} row - 表格行
   * @description 复用 service.fetchHits 的只读明细接口；失败时提示但不关闭抽屉
   */
  openHitsDetail = async (row: AiMemoryRow): Promise<void> => {
    this.hitsDetailId.value = row.id;
    this.hitsDetailContent.value = row.content;
    this.hitLogs.value = [];
    this.hitsDetailVisible.value = true;
    this.hitsLoading.value = true;
    try {
      const res = await this.service.fetchHits(row.id, this.selectedUser.value || undefined);
      this.hitLogs.value = res.data.hits;
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.hitsLoading.value = false;
    }
  };

  /**
   * 关闭命中明细抽屉并清空状态
   */
  closeHitsDetail = (): void => {
    this.hitsDetailVisible.value = false;
    this.hitLogs.value = [];
    this.hitsDetailId.value = '';
    this.hitsDetailContent.value = '';
  };

  /**
   * 验证本轮提问会召回哪些记忆
   * @description 调用只读的 /recall 接口，结果顺序与主聊天注入顺序一致
   */
  handleRecall = async (): Promise<void> => {
    const query = this.recallQuery.value.trim();
    if (!query) {
      MessagePlugin.warning(this.localeStore.t.aiMemory.recallPlaceholder);
      return;
    }
    this.recalling.value = true;
    try {
      const res = await this.service.recall({ query, user: this.selectedUser.value || undefined });
      this.recallHits.value = res.data.hits;
      this.recallPerformed.value = true;
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.recalling.value = false;
    }
  };

  // ==============================
  // 生命周期
  // ==============================

  /** 页面挂载时注册 resize 监听并加载用户列表与记忆 */
  mounted = (): void => {
    this.startResizeListener();
    void this.loadUsers();
    void this.loadMemory();
  };

  /** 页面卸载时清理 resize 监听与搜索词监听 */
  beforeUnmount = (): void => {
    this.stopResizeListener();
    this.keywordWatcher();
  };
}

/**
 * Composition API 包装函数
 * @description 将 AiMemoryModel 类包装为 Composition API 可用的函数
 */
export const useAiMemoryModel = () => {
  const model = new AiMemoryModel();
  onMounted(() => model.mounted());
  onBeforeUnmount(() => model.beforeUnmount());
  return {
    ...model,
    canSwitchUser: model.canSwitchUser,
    userOptions: model.userOptions,
    filteredItems: model.filteredItems,
    columns: model.columns,
  };
};
