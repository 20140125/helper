import { computed, onBeforeUnmount, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { useRoute } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { AiChatService } from '@/services/ai-chat-service';
import { formatServerTime } from '@/utils/format';
import { buildShareFileName, downloadMarkdownFile } from '@/utils/ai-chat';
import { writeClipboard } from '@/utils/clipboard';
import type { AiChatShareSnapshot } from '@/types/ai-chat';

/**
 * 贾维斯会话分享页数据模型类
 * @description 读取 /share/:token 对应的只读快照，提供 Markdown 复制与 .md 下载；
 *   页面不做任何写操作，也不加载贾维斯会话列表
 */
export class AiChatShareModel extends BaseModel {
  // ==============================
  // 依赖注入
  // ==============================

  /**
   * AI Chat 服务实例
   * @type {AiChatService}
   * @description 复用贾维斯服务的分享快照读取接口
   */
  service: AiChatService = new AiChatService();

  /** 路由实例（share token 来自路径参数） */
  private route = useRoute();

  // ==============================
  // 状态变量（ref）
  // ==============================

  /**
   * 当前分享快照
   * @type {Ref<AiChatShareSnapshot | null>}
   */
  share: Ref<AiChatShareSnapshot | null> = ref(null);

  /**
   * 快照读取中
   * @type {Ref<boolean>}
   */
  loading: Ref<boolean> = ref(false);

  /**
   * 快照不存在或已过期
   * @type {Ref<boolean>}
   */
  notFound: Ref<boolean> = ref(false);

  // ==============================
  // 计算属性
  // ==============================

  /**
   * 分享时间的展示文本
   * @type {ComputedRef<string>}
   */
  sharedAt: ComputedRef<string> = computed(() =>
    this.share.value ? formatServerTime(this.share.value.created_at) : '');

  // ==============================
  // 业务方法
  // ==============================

  /**
   * 读取分享快照
   * @returns {Promise<void>}
   * @description token 来自路由参数；404 与网络错误统一按「链接不存在或已过期」展示
   */
  loadShare = async (): Promise<void> => {
    const token = String(this.route.params.token ?? '');
    if (!token) {
      this.notFound.value = true;
      return;
    }
    this.loading.value = true;
    try {
      const res = await this.service.fetchShare(token);
      this.share.value = res.data.share;
      this.notFound.value = false;
    } catch {
      this.share.value = null;
      this.notFound.value = true;
    } finally {
      this.loading.value = false;
    }
  };

  /**
   * 复制快照 Markdown 到剪贴板
   * @returns {Promise<void>}
   */
  copyMarkdown = async (): Promise<void> => {
    if (!this.share.value) return;
    const ok = await writeClipboard(this.share.value.content);
    const t = this.localeStore.t.aiChat;
    if (ok) MessagePlugin.success(t.copySuccess);
    else MessagePlugin.error(t.copyFailed);
  };

  /**
   * 下载快照为 .md 文件
   * @returns {void}
   */
  downloadMarkdown = (): void => {
    if (!this.share.value) return;
    downloadMarkdownFile(buildShareFileName(this.share.value.title), this.share.value.content);
    MessagePlugin.success(this.localeStore.t.aiChat.shareDownloadSuccess);
  };

  // ==============================
  // 生命周期方法
  // ==============================

  /** 组件挂载时读取快照 */
  mounted = (): void => {
    void this.loadShare();
  };

  /** 组件卸载前无定时器需要清理（接口请求由 http 客户端统一管理） */
  beforeUnmount = (): void => {};
}

/**
 * Composition API 包装函数
 * @description 创建分享页模型并挂载生命周期
 */
export const useAiChatShareModel = () => {
  const model = new AiChatShareModel();
  onMounted(() => model.mounted());
  onBeforeUnmount(() => model.beforeUnmount());
  return { ...model };
};
