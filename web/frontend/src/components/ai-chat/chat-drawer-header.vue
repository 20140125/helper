<template>
  <div class="ai-chat-header">
    <span class="ai-chat-header__title">{{ t.aiChat.title }}</span>
    <div class="ai-chat-header__actions">
      <!-- 新建会话 -->
      <t-tooltip :content="t.aiChat.newConversation" placement="bottom">
        <t-button
          variant="text"
          class="app-icon-btn"
          :aria-label="t.aiChat.newConversation"
          @click="emit('new')"
        >
          <template #icon><t-icon name="add" /></template>
        </t-button>
      </t-tooltip>
      <!-- 历史会话弹窗：trigger 按钮 + 列表内容 -->
      <t-popup
        v-model:visible="historyOpen"
        trigger="click"
        placement="bottom-right"
        :overlay-style="{ width: '280px', maxHeight: '360px', overflow: 'auto' }"
      >
        <t-tooltip :content="t.aiChat.history" placement="bottom">
          <t-button
            variant="text"
            class="app-icon-btn"
            :aria-label="t.aiChat.history"
          >
            <template #icon><t-icon name="history" /></template>
          </t-button>
        </t-tooltip>
        <template #content>
          <div v-if="conversations.length === 0" class="ai-chat-history-empty">
            {{ t.aiChat.noConversations }}
          </div>
          <div v-else class="ai-chat-history-list">
            <div
              v-for="conv in conversations"
              :key="conv.id"
              class="ai-chat-history-item u-selectable-row"
              :class="{ 'ai-chat-history-item--active': conv.id === currentConversationId }"
              @click="onSelect(conv.id)"
            >
              <div class="ai-chat-history-item__main flex-1 min-w-0">
                <div class="ai-chat-history-item__title">{{ conv.title }}</div>
                <div class="ai-chat-history-item__meta">
                  <span>{{ conv.message_count }} {{ t.aiChat.messagesUnit }}</span>
                  <span class="ai-chat-history-item__date">{{ formatLastReplyAt(conv.updated_at) }}</span>
                </div>
              </div>
              <t-popconfirm
                :content="t.aiChat.deleteConfirm"
                theme="danger"
                @confirm="onRemove(conv.id, $event)"
              >
                <t-button
                  theme="danger"
                  variant="text"
                  size="small"
                  @click.stop
                >
                  <template #icon><t-icon name="delete" /></template>
                </t-button>
              </t-popconfirm>
            </div>
          </div>
        </template>
      </t-popup>
      <!-- 皮肤设置弹窗：内置预设 + 上传自定义背景图 -->
      <t-popup
        v-model:visible="skinOpen"
        trigger="click"
        placement="bottom-right"
        :overlay-style="{ width: '300px', maxHeight: '440px', overflow: 'auto' }"
      >
        <t-tooltip :content="t.aiChat.skinTitle" placement="bottom">
          <t-button
            variant="text"
            class="app-icon-btn"
            :aria-label="t.aiChat.skinTitle"
          >
            <template #icon><t-icon name="palette" /></template>
          </t-button>
        </t-tooltip>
        <template #content>
          <chat-skin-panel :t="t" />
        </template>
      </t-popup>
      <!-- 分享 -->
      <t-tooltip :content="t.aiChat.share" placement="bottom">
        <t-button
          variant="text"
          class="app-icon-btn"
          :aria-label="t.aiChat.share"
          @click="emit('share')"
        >
          <template #icon><t-icon name="share" /></template>
        </t-button>
      </t-tooltip>
      <!-- 全屏 / 退出全屏：移动端抽屉本来就是整屏宽度，隐藏避免无效操作 -->
      <t-tooltip
        v-if="!isMobile"
        :content="fullscreen ? t.aiChat.exitFullscreen : t.aiChat.fullscreen"
        placement="bottom"
      >
        <t-button
          variant="text"
          class="app-icon-btn"
          :aria-label="fullscreen ? t.aiChat.exitFullscreen : t.aiChat.fullscreen"
          :aria-pressed="fullscreen"
          @click="emit('toggle-fullscreen')"
        >
          <template #icon>
            <t-icon :name="fullscreen ? 'fullscreen-exit' : 'fullscreen'" />
          </template>
        </t-button>
      </t-tooltip>
      <!-- 关闭 -->
      <t-tooltip :content="t.common.close" placement="bottom">
        <t-button
          variant="text"
          class="app-icon-btn"
          :aria-label="t.common.close"
          @click="emit('close')"
        >
          <template #icon><t-icon name="close" /></template>
        </t-button>
      </t-tooltip>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import ChatSkinPanel from '@/components/ai-chat/chat-skin-panel.vue';
import type { ChatConversationSummary } from '@/types/ai-chat';
import type { Locale } from '@/types/locale';

withDefaults(defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 历史会话列表 */
  conversations: ChatConversationSummary[];
  /** 当前选中的会话 ID（用于高亮） */
  currentConversationId: string;
  /** 抽屉是否处于全屏展示（决定图标与提示文案） */
  fullscreen?: boolean;
  /** 是否移动端；移动端抽屉本来就是整屏宽度，隐藏全屏按钮 */
  isMobile?: boolean;
}>(), { fullscreen: false, isMobile: false });

const emit = defineEmits<{
  /** 点击「新建会话」 */
  (e: 'new'): void;
  /** 点击「分享」 */
  (e: 'share'): void;
  /** 点击「全屏 / 退出全屏」 */
  (e: 'toggle-fullscreen'): void;
  /** 点击「关闭」 */
  (e: 'close'): void;
  /** 选择历史会话，参数为会话 ID */
  (e: 'select', id: string): void;
  /** 删除历史会话，参数为会话 ID */
  (e: 'remove', id: string): void;
}>();

/** 历史会话弹窗显示状态（局部 UI 状态） */
const historyOpen = ref(false);

/** 皮肤设置弹窗显示状态（局部 UI 状态） */
const skinOpen = ref(false);

/**
 * 格式化最后一次回话时间（本地日期 + 时间）
 * @param {number} ts - 会话 updated_at 时间戳（秒或毫秒）
 * @returns {string} "YYYY-MM-DD HH:mm"；无有效时间时返回空串
 * @description updated_at 在每条消息落库时刷新，即最后一次回话时间；固定宽度便于列表纵向对齐
 */
const formatLastReplyAt = (ts: number): string => {
  if (!ts) return '';
  const date = new Date(ts < 1e12 ? ts * 1000 : ts);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/**
 * 选择历史会话：先关弹窗，再向上抛事件
 * @param {string} id - 会话 ID
 * @returns {void}
 */
const onSelect = (id: string): void => {
  historyOpen.value = false;
  emit('select', id);
};

/**
 * 删除历史会话：阻止冒泡到父层 history-item，再向上抛事件
 * @param {string} id - 会话 ID
 * @param {{ e?: MouseEvent }} [ctx] - TDesign popconfirm 事件上下文
 * @returns {void}
 */
const onRemove = (id: string, ctx?: { e?: MouseEvent }): void => {
  ctx?.e?.stopPropagation();
  emit('remove', id);
};
</script>

<style scoped>
@import "@/styles/components/ai-chat/chat-drawer-header.css";
</style>
