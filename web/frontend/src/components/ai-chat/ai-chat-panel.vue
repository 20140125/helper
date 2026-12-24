<template>
  <div class="ai-chat-body">
    <!-- 配置缺失警告 -->
    <t-alert
      v-if="health && !health.healthy"
      theme="warning"
      :message="t.aiChat.configMissing"
      :description="health.message"
      class="ai-chat-alert"
    />

    <!-- 消息流（外层包裹一层 position:relative，便于悬浮按钮定位） -->
    <div class="ai-chat-messages-wrap">
      <div ref="scrollContainer" class="ai-chat-messages">
        <chat-welcome-panel
          v-if="uiMessages.length === 0"
          :t="t"
          :conversations="conversations"
          :health="health"
          :tools-count="availableTools.length"
          :tools="availableTools"
          @select-example="sendExample"
          @select-conversation="selectConversation"
          @select-tool="onSelectTool"
        />

        <!-- 向上翻页：还有历史时显示加载入口，滚动到顶部也会自动加载 -->
        <div v-if="uiMessages.length > 0" class="ai-chat-history-bar">
          <t-button
            v-if="historyHasMore && !historyLoading"
            variant="text"
            size="small"
            @click="loadMoreHistory"
          >
            {{ t.aiChat.loadEarlier }}
          </t-button>
          <span v-else-if="historyLoading" class="ai-chat-history-hint">
            {{ t.aiChat.loadingHistory }}
          </span>
          <span v-else-if="!historyHasMore" class="ai-chat-history-hint">
            {{ t.aiChat.noMoreHistory }}
          </span>
        </div>

        <!-- 消息列表：renderItems 统一插入时间分隔条并标记回合起点 -->
        <template v-for="item in renderItems" :key="item.key">
          <div v-if="item.type === 'separator'" class="ai-chat-time-separator">
            <span>{{ item.label }}</span>
          </div>
          <chat-message-bubble
            v-else
            :m="item.m"
            :t="t"
            :copied="isCopied(item.m.id)"
            :turn-start="item.turnStart"
            :can-fork="Boolean(currentConversationId)"
            @copy="copyMessageById"
            @regenerate="regenerateAnswer"
            @fork="forkConversation"
            @stop="stopStreaming"
            @navigate="onNavigate"
          />
        </template>
      </div>

      <!-- 滚动到底部悬浮按钮：仅当用户上滚（autoFollow=false）且消息非空时显示 -->
      <transition name="ai-chat-scroll-fade">
        <t-button
          v-if="!autoFollow && uiMessages.length > 0"
          variant="text"
          class="ai-chat-scroll-bottom app-floating-btn"
          :title="t.aiChat.scrollToBottom"
          :aria-label="t.aiChat.scrollToBottom"
          @click="scrollToBottom"
        >
          <t-icon name="arrow-down" />
        </t-button>
      </transition>
    </div>

    <!-- 常驻快捷示例 chips：放在输入框上方，无论是否有历史消息都显示 -->
    <chat-quick-examples
      :t="t"
      :streaming="streaming"
      :examples="welcomeExamples"
      :context-index="contextExampleIndex"
      :show-support="showSupport"
      @select-example="sendExample"
      @contact-support="emit('contact-support')"
    />

    <!-- 输入区：textarea + 内嵌工具栏 + 发送/停止按钮 -->
    <chat-input-area
      ref="inputAreaRef"
      v-model:input="input"
      v-model:enable-tools="enableTools"
      v-model:enable-web-search="enableWebSearch"
      v-model:enable-planning="enablePlanning"
      v-model:current-model="currentModel"
      v-model:pinned-skill="pinnedSkill"
      v-model:pending-images="pendingImages"
      :t="t"
      :disabled="!health?.healthy"
      :streaming="streaming"
      :can-send="canSend"
      :available-models="availableModels"
      :available-tools="availableTools"
      @send="sendMessage"
      @stop="stopStreaming"
      @pick-images="attachImages"
      @remove-image="removePendingImage"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, watch, nextTick, onBeforeUnmount } from 'vue';
import ChatMessageBubble from '@/components/ai-chat/chat-message-bubble.vue';
import ChatWelcomePanel from '@/components/ai-chat/chat-welcome-panel.vue';
import ChatQuickExamples from '@/components/ai-chat/chat-quick-examples.vue';
import ChatInputArea from '@/components/ai-chat/chat-input-area.vue';
import type { useAiChatModel } from '@/models/ai-chat-model';

/** 父组件传入的贾维斯模型（useAiChatModel() 的返回值，交互逻辑唯一来源） */
type AiChatModelApi = ReturnType<typeof useAiChatModel>;

const props = withDefaults(defineProps<{
  /** 贾维斯聊天模型实例 */
  model: object;
  /** 面板是否激活（抽屉显隐） */
  active?: boolean;
  /** 是否展示「联系人工客服」快捷入口（客服坐席账号隐藏） */
  showSupport?: boolean;
}>(), { active: true, showSupport: true });

const emit = defineEmits<{
  /** 点击正文里的站内路由链接 */
  (e: 'navigate', path: string): void;
  /** 点击「联系人工客服」：由抽屉收起后跳转消息中心，不进入 AI 会话 */
  (e: 'contact-support'): void;
}>();

const m = props.model as AiChatModelApi;
const {
  t,
  health,
  conversations,
  currentConversationId,
  uiMessages,
  input,
  enableTools,
  enableWebSearch,
  enablePlanning,
  streaming,
  canSend,
  availableModels,
  currentModel,
  pinnedSkill,
  pendingImages,
  attachImages,
  removePendingImage,
  availableTools,
  welcomeExamples,
  contextExampleIndex,
  renderItems,
  selectConversation,
  sendMessage,
  sendExample,
  stopStreaming,
  regenerateAnswer,
  forkConversation,
  copyMessageById,
  isCopied,
  autoFollow,
  historyHasMore,
  historyLoading,
  loadMoreHistory,
  scrollToBottom,
  openDrawer,
  attachScrollContainer,
  detachScrollContainer,
} = m;

/** 消息滚动容器模板 ref，激活后交给模型注册滚动监听 */
const scrollContainer = ref<HTMLDivElement | null>(null);

/** 输入区组件 ref：抽屉激活后自动聚焦，可直接开口说话 */
const inputAreaRef = ref<{ focus: () => void } | null>(null);

/** 正文站内链接已由气泡内部 router.push，这里只把事件继续上抛供父层收起抽屉 */
const onNavigate = (path: string): void => { emit('navigate', path); };

/**
 * 选中「全部能力」里的工具：指定本轮能力并把焦点交回输入框
 * @param {string} name - 工具名
 * @returns {void}
 */
const onSelectTool = (name: string): void => {
  pinnedSkill.value = `tool:${name}`;
  inputAreaRef.value?.focus();
};

/**
 * 激活时首次加载数据并注册滚动容器，失活时解绑
 * @description openDrawer 内部有 in-flight 复用，重复激活不会重复拉取；
 *   全局抽屉是唯一入口，激活状态直接由抽屉显隐驱动。
 */
watch(() => props.active, async (active) => {
  if (!active) {
    detachScrollContainer();
    return;
  }
  openDrawer();
  await nextTick();
  if (!props.active || !scrollContainer.value) return;
  attachScrollContainer(scrollContainer.value);
  void scrollToBottom();
  inputAreaRef.value?.focus();
}, { immediate: true });

onBeforeUnmount(() => { detachScrollContainer(); });
</script>

<style scoped>
@import "@/styles/components/ai-chat/ai-chat-panel.css";
</style>
