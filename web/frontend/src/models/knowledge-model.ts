import { computed, onMounted, onBeforeUnmount, type Ref, type ComputedRef, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { KnowledgeService } from '@/services/knowledge-service';
import { formatSize } from '@/utils/format';
import type { TableColumn } from '@/types/table';
import type { KnowledgeDoc, KnowledgeHit } from '@/types/knowledge';

/**
 * 知识库管理页面数据模型类
 * @description 管理知识文档的只读详情/导入/删除、索引重建与检索测试；文档正文的新建与修改统一由贾维斯承接
 */
export class KnowledgeModel extends BaseModel {
  // ==============================
  // 依赖注入（service、store）
  // ==============================

  /**
   * 知识库服务实例
   * @type {KnowledgeService}
   * @description 用于文档列表/导入/删除、索引与检索接口调用
   */
  service: KnowledgeService = new KnowledgeService();

  // ==============================
  // 状态变量（ref）
  // ==============================

  /**
   * 知识文档列表
   * @type {Ref<KnowledgeDoc[]>}
   * @description 来自 hp_knowledge_docs 快照的全部文档元信息
   */
  docs: Ref<KnowledgeDoc[]> = ref([]);

  /**
   * 文档详情抽屉显隐状态
   * @type {Ref<boolean>}
   * @description 控制文档只读详情抽屉的展开
   */
  detailDrawerVisible: Ref<boolean> = ref(false);

  /**
   * 当前查看的文档元信息
   * @type {Ref<KnowledgeDoc | null>}
   * @description 关闭抽屉时清空，避免下次打开闪现旧数据
   */
  detailDoc: Ref<KnowledgeDoc | null> = ref(null);

  /**
   * 当前查看文档的 Markdown 正文
   * @type {Ref<string>}
   * @description 打开详情时按路径从服务端读取，供 Markdown 预览渲染
   */
  detailContent: Ref<string> = ref('');

  /**
   * 文档正文读取中
   * @type {Ref<boolean>}
   * @description 抽屉先展示元信息，正文加载期间显示 loading
   */
  detailLoading: Ref<boolean> = ref(false);

  /**
   * 检索关键词
   * @type {Ref<string>}
   * @description 检索测试输入框的绑定值
   */
  searchQuery: Ref<string> = ref('');

  /**
   * 检索命中片段
   * @type {Ref<KnowledgeHit[]>}
   * @description 最近一次检索测试返回的片段列表
   */
  searchHits: Ref<KnowledgeHit[]> = ref([]);

  /**
   * 是否执行过检索
   * @type {Ref<boolean>}
   * @description 用于区分「尚未检索」与「检索无结果」两种空态
   */
  searchPerformed: Ref<boolean> = ref(false);

  /**
   * 检索请求进行中
   * @type {Ref<boolean>}
   * @description 防止重复点击检索按钮
   */
  searching: Ref<boolean> = ref(false);

  /**
   * 最近一次索引重建统计
   * @type {Ref<{ chunkCount: number; sources: number } | null>}
   * @description 为 null 表示当前会话尚未执行重建
   */
  reindexInfo: Ref<{ chunkCount: number; sources: number } | null> = ref(null);

  // ==============================
  // 计算属性（get）
  // ==============================

  /**
   * 文档表格列定义
   * @returns {ComputedRef<TableColumn[]>} 表格列配置
   */
  get docColumns(): ComputedRef<TableColumn[]> {
    return computed(() => {
      const { t } = this.localeStore;
      return [
        { colKey: 'name', title: t.knowledgeBase.colName, width: 260 },
        { colKey: 'typeLabel', title: t.knowledgeBase.colType, width: 110 },
        { colKey: 'path', title: t.knowledgeBase.colPath, ellipsis: true },
        { colKey: 'sizeText', title: t.knowledgeBase.colSize, width: 110 },
        { colKey: 'updated_at', title: t.knowledgeBase.colUpdatedAt, width: 190 },
        { colKey: 'actions', title: t.knowledgeBase.colActions, width: 150, fixed: 'right' },
      ];
    });
  }

  // ==============================
  // 公共方法
  // ==============================

  /**
   * 加载知识库概览（全部知识文档列表）
   * @param {boolean} [silent] - 静默加载，不显示页面级 loading
   * @description 同时预处理类型标签与大小文本，供表格直接展示
   */
  loadOverview = async (silent: boolean = false): Promise<void> => {
    if (!silent) this.pageLoading.value = true;
    try {
      const res = await this.service.fetchOverview();
      const { t } = this.localeStore;
      this.docs.value = res.data.docs.map((doc) => ({
        ...doc,
        typeLabel: doc.readonly ? t.knowledgeBase.typeSystem : t.knowledgeBase.typeUser,
        sizeText: formatSize(doc.size),
      }));
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 表格行点击
   * @param {{ row: KnowledgeDoc }} context - TDesign 行点击事件上下文
   * @returns {void}
   */
  onRowClick = (context: { row: KnowledgeDoc }): void => {
    void this.openDocDetail(context.row);
  };

  /**
   * 打开文档详情抽屉
   * @param {KnowledgeDoc} doc - 被点击的文档行
   * @returns {Promise<void>} 正文读取完成
   * @description 先展示列表已有的元信息，再按路径读取完整 Markdown 正文；切换文档时丢弃过期响应
   */
  openDocDetail = async (doc: KnowledgeDoc): Promise<void> => {
    this.detailDoc.value = doc;
    this.detailContent.value = '';
    this.detailLoading.value = true;
    this.detailDrawerVisible.value = true;
    try {
      const res = await this.service.fetchDocContent(doc.path);
      if (this.detailDoc.value?.path === doc.path) {
        this.detailContent.value = res.data.content;
      }
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      if (this.detailDoc.value?.path === doc.path) {
        this.detailLoading.value = false;
      }
    }
  };

  /**
   * 关闭文档详情抽屉
   * @returns {void}
   * @description 同步清空详情数据与正文，避免下次打开时闪现旧内容
   */
  closeDocDetail = (): void => {
    this.detailDrawerVisible.value = false;
    this.detailDoc.value = null;
    this.detailContent.value = '';
    this.detailLoading.value = false;
  };

  /**
   * 删除指定用户文档
   * @param {string} docPath - 文档相对路径
   */
  removeDoc = async (docPath: string): Promise<void> => {
    try {
      await this.service.deleteDoc(docPath);
      MessagePlugin.success(this.localeStore.t.common.deleteSuccess);
      await this.loadOverview(true);
    } catch {
      MessagePlugin.error(this.localeStore.t.common.deleteFailedRetry);
    }
  };

  /**
   * 导入系统文档：原地改为可编辑状态
   * @param {KnowledgeDoc} doc - 系统文档元信息
   * @description 只改状态不新增数据，导入后该文档可直接编辑或删除
   */
  importDoc = async (doc: KnowledgeDoc): Promise<void> => {
    try {
      await this.service.importDoc(doc.path);
      MessagePlugin.success(this.localeStore.t.knowledgeBase.importSuccess);
      await this.loadOverview(true);
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    }
  };

  /**
   * 重建知识索引
   * @description 重建后更新统计信息并清空旧的检索结果
   */
  handleReindex = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      const res = await this.service.reindex();
      this.reindexInfo.value = res.data;
      this.searchHits.value = [];
      this.searchPerformed.value = false;
      const { t } = this.localeStore;
      MessagePlugin.success(t.knowledgeBase.reindexSuccess(res.data.chunkCount, res.data.sources));
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 执行检索测试
   */
  handleSearch = async (): Promise<void> => {
    const query = this.searchQuery.value.trim();
    if (!query) {
      MessagePlugin.warning(this.localeStore.t.common.required);
      return;
    }
    this.searching.value = true;
    try {
      const res = await this.service.search(query, 10);
      this.searchHits.value = res.data.hits;
      this.searchPerformed.value = true;
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.searching.value = false;
    }
  };

  // ==============================
  // 私有方法
  // ==============================

  /**
   * 格式化文件大小为可读文本
   * @param {number} bytes - 字节数
   * @returns {string} 可读文本
   */
  // ==============================
  // 生命周期
  // ==============================

  /**
   * 组件挂载时加载知识库概览
   */
  mounted = (): void => {
    void this.loadOverview();
  };

  /**
   * 组件卸载时清理状态（当前无定时器）
   */
  beforeUnmount = (): void => {};
}

/**
 * Composition API 包装函数
 * @description 将 KnowledgeModel 类包装为 Composition API 可用的函数
 */
export const useKnowledgeModel = () => {
  const model = new KnowledgeModel();
  onMounted(() => model.mounted());
  onBeforeUnmount(() => model.beforeUnmount());
  return {
    ...model,
    docColumns: model.docColumns,
  };
};
