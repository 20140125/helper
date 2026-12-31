<template>
  <!-- 没有权限时整体不渲染 -->
  <template v-if="hasPermission">
    <!-- 触发按钮：右下角悬浮，位于 back-to-top 上方 -->
    <chat-trigger-button
      :title="t.aiChat.triggerTitle"
      :streaming="streaming"
      @click="openDrawer"
    />

    <!-- 抽屉容器（复用项目通用 form-drawer 封装：readonly + cancelBtn=null 隐藏底部按钮，showHeaderClose=false 隐藏默认右上角关闭按钮，改由自定义 header 提供） -->
    <form-drawer
      v-model="visible"
      :t="t"
      :is-mobile="isMobile"
      :header="t.aiChat.title"
      :style="skinStore.skinStyle"
      :desktop-size="fullscreen ? '100vw' : undefined"
      :mobile-size="fullscreen ? '100vw' : undefined"
      :class="['ai-chat-drawer', { 'ai-chat-drawer--fullscreen': fullscreen }]"
      readonly
      :cancel-btn="null"
      @close="closeDrawer"
    >
      <!-- 自定义 header：标题 + 图标按钮组（新建 / 历史 / 皮肤 / 分享 / 全屏 / 关闭） -->
      <template #header>
        <chat-drawer-header
          :t="t"
          :conversations="conversations"
          :current-conversation-id="currentConversationId"
          :fullscreen="fullscreen"
          :is-mobile="isMobile"
          @new="createNewConversation"
          @share="share"
          @close="closeDrawer"
          @select="selectConversation"
          @remove="removeConversation"
          @toggle-fullscreen="toggleFullscreen"
        />
      </template>

      <!-- 聊天主体：欢迎页 / 消息流 / 快捷 chips / 输入区收敛到 ai-chat-panel，只在本抽屉内使用 -->
      <ai-chat-panel
        :model="model"
        :active="visible"
        :show-support="!isSupportSeat"
        @navigate="closeDrawer"
        @contact-support="goHumanSupport"
      />
    </form-drawer>

    <!-- 分享对话框：复制 Markdown / 下载 .md / 生成站内只读链接 -->
    <chat-share-dialog
      v-model:visible="shareDialogVisible"
      :model="model"
      :t="t"
    />
  </template>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { useRouter } from 'vue-router';
import ChatTriggerButton from '@/components/ai-chat/chat-trigger-button.vue';
import ChatDrawerHeader from '@/components/ai-chat/chat-drawer-header.vue';
import ChatShareDialog from '@/components/ai-chat/chat-share-dialog.vue';
import AiChatPanel from '@/components/ai-chat/ai-chat-panel.vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import { useAiChatModel } from '@/models/ai-chat-model';
import { useAiChatSkinStore } from '@/stores/ai-chat-skin';
import { MessagesService } from '@/services/messages-service';

const router = useRouter();
/** 皮肤全局状态：抽屉根节点绑定局部 CSS 变量，面板与主体共享同一份配置 */
const skinStore = useAiChatSkinStore();

/**
 * 抽屉是否全屏展示
 * @description 只把抽屉宽度切到 100vw，不新建窗口、不改动 AI 会话数据；
 *   关闭抽屉时自动复位，下次打开仍是常规尺寸，避免被上次状态意外全屏。
 */
const fullscreen = ref(false);

/**
 * 切换全屏：再次点击（图标同步变为退出全屏）恢复常规抽屉宽度
 * @returns {void}
 */
const toggleFullscreen = (): void => { fullscreen.value = !fullscreen.value; };

/** 贾维斯模型：全局抽屉是唯一入口，不与消息中心共用实例 */
const model = useAiChatModel();
const {
  t,
  isMobile,
  hasPermission,
  visible,
  conversations,
  currentConversationId,
  streaming,
  shareDialogVisible,
  createNewConversation,
  selectConversation,
  removeConversation,
  share,
  openDrawer,
  closeDrawer,
  onDrawerVisibleChange,
} = model;

/**
 * 联系人工客服：收起抽屉后直达消息中心的人工客服会话
 * @description 只做单向跳转，不在 AI 会话里插入提示消息或调用客服接口，
 *   AI 助手与人工服务各有一条明确路径。
 * @returns {void}
 */
const goHumanSupport = (): void => {
  closeDrawer();
  void router.push({ path: '/messages', query: { tab: 'chat', support: '1' } });
};

/** 已写入 body 的皮肤变量，便于皮肤切换 / 抽屉关闭时清理 */
const appliedBodySkinVars = new Set<string>();

/**
 * 把专用皮肤变量同步到 body
 * @param {Record<string, string>} style - 当前皮肤变量
 * @param {boolean} open - 抽屉是否展开
 * @returns {void}
 * @description t-popup / t-dialog 会 teleport 到 body，继承不到抽屉根节点变量；
 *   只同步 --ai-chat-* 前缀，不覆盖站点通用变量，避免影响抽屉外的页面
 */
const syncBodySkinVars = (style: Record<string, string>, open: boolean): void => {
  for (const key of appliedBodySkinVars) {
    document.body.style.removeProperty(key);
  }
  appliedBodySkinVars.clear();
  if (!open || Object.keys(style).length === 0) {
    delete document.body.dataset.aiChatSkin;
    return;
  }
  document.body.dataset.aiChatSkin = '1';
  for (const [key, value] of Object.entries(style)) {
    // 背景图本体可能数 MB，只供抽屉自身使用，没必要写进 body 的浮层变量
    if (!key.startsWith('--ai-chat-') || key === '--ai-chat-bg-image') continue;
    document.body.style.setProperty(key, value);
    appliedBodySkinVars.add(key);
  }
};

/** 当前登录人是否为人工客服坐席：坐席不该在贾维斯里看到「联系人工客服」入口 */
const isSupportSeat = ref(false);
let seatChecked = false;

/**
 * 打开抽屉时读一次消息中心的客服概览，按坐席绑定账号判定身份
 * @returns {Promise<void>}
 * @description 只拉一次并缓存；请求失败时允许下次打开重试，不影响聊天主流程
 */
const checkSupportSeat = async (): Promise<void> => {
  if (seatChecked) return;
  seatChecked = true;
  try {
    const res = await new MessagesService().fetchSupportOverview();
    isSupportSeat.value = Boolean(res.data.isSeat) || (res.data.seats ?? []).length > 0;
  } catch {
    seatChecked = false;
  }
};

/**
 * 抽屉显隐切换：皮肤变量由本层同步，滚动容器由 ai-chat-panel 自行 attach/detach
 * @description onDrawerVisibleChange 传 null 容器，仅负责 body 水印标记与解绑收尾
 */
watch(visible, async (open) => {
  if (open) {
    void skinStore.load();
    void checkSupportSeat();
  } else {
    // 关掉抽屉即回到常规尺寸，避免下次打开时被上次的全屏状态影响
    fullscreen.value = false;
  }
  syncBodySkinVars(skinStore.skinStyle, open);
  await onDrawerVisibleChange(open, null);
}, { immediate: false });

/** 切换预设 / 上传背景图后刷新浮层配色 */
watch(() => skinStore.skinStyle, (style) => {
  syncBodySkinVars(style, visible.value);
});

/**
 * 全局快捷键 Ctrl/Cmd + K 唤起或收起贾维斯
 * @param {KeyboardEvent} event - 键盘事件
 * @returns {void}
 * @description 与常见 AI 助手一致：任何页面都能直接唤起；无权限时不拦截浏览器默认行为
 */
const handleGlobalKeydown = (event: KeyboardEvent): void => {
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
  if (!hasPermission.value) return;
  event.preventDefault();
  if (visible.value) closeDrawer();
  else openDrawer();
};

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown);
});

/** 组件卸载时清掉 body 上的皮肤变量与全局快捷键，避免污染登录页 */
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
  syncBodySkinVars({}, false);
});
</script>

<style>
@import "@/styles/components/ai-chat/ai-chat-launcher-global.css";
</style>
