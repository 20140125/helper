<template>
  <!-- 贾维斯会话分享：复制 Markdown / 下载 .md / 生成站内只读链接 -->
  <t-dialog
    v-model:visible="visibleModel"
    :header="t.aiChat.shareTitle"
    :footer="false"
    width="min(520px, 92vw)"
    attach="body"
    class="chat-share-dialog"
  >
    <div class="chat-share">
      <p class="chat-share__hint">{{ t.aiChat.shareHint }}</p>
      <div class="chat-share__meta">
        <span class="chat-share__title">{{ shareTitle }}</span>
        <span>{{ shareMessageCount }} {{ t.aiChat.messagesUnit }}</span>
      </div>

      <div v-if="shareLoading" class="chat-share__loading">
        <t-loading size="small" />
        <span>{{ t.aiChat.shareLoading }}</span>
      </div>

      <div class="chat-share__actions">
        <t-button
          block
          variant="outline"
          :disabled="shareLoading || !shareMarkdown"
          @click="copyShareMarkdown"
        >
          <template #icon><t-icon name="file-copy" /></template>
          {{ t.aiChat.shareCopyMarkdown }}
        </t-button>
        <t-button
          block
          theme="primary"
          :disabled="shareLoading || !shareMarkdown"
          @click="downloadShareMarkdown"
        >
          <template #icon><t-icon name="download" /></template>
          {{ t.aiChat.shareDownload }}
        </t-button>
      </div>

      <div class="chat-share__link">
        <div class="chat-share__link-head">{{ t.aiChat.shareLinkTitle }}</div>
        <p class="chat-share__hint">{{ t.aiChat.shareLinkHint }}</p>
        <t-button
          v-if="!shareLink"
          size="small"
          variant="outline"
          :loading="shareLinkCreating"
          :disabled="shareLoading || !shareMarkdown"
          @click="createShareLink"
        >
          <template #icon><t-icon name="link" /></template>
          {{ t.aiChat.shareCreateLink }}
        </t-button>
        <div v-else class="chat-share__link-row">
          <t-input :value="shareLink" readonly />
          <t-button size="small" theme="primary" @click="copyShareLink">
            {{ t.aiChat.shareCopyLink }}
          </t-button>
        </div>
        <div class="chat-share__expires">{{ t.aiChat.shareExpiresHint }}</div>
      </div>
    </div>
  </t-dialog>
</template>

<script setup lang="ts">
import type { useAiChatModel } from '@/models/ai-chat-model';
import type { Locale } from '@/types/locale';

/** Vue 3.4+ defineModel 语法糖：分享对话框显示状态 */
const visibleModel = defineModel<boolean>('visible', { required: true });

/** 父组件传入的贾维斯模型实例（与 ai-chat-panel 同款接力方式） */
type AiChatModelApi = ReturnType<typeof useAiChatModel>;

const props = defineProps<{
  /** 贾维斯聊天模型实例 */
  model: object;
  /** i18n 文案集合（响应式） */
  t: Locale;
}>();

const m = props.model as AiChatModelApi;
const {
  shareTitle,
  shareMarkdown,
  shareMessageCount,
  shareLoading,
  shareLink,
  shareLinkCreating,
  copyShareMarkdown,
  downloadShareMarkdown,
  createShareLink,
  copyShareLink,
} = m;
</script>

<style scoped>
@import "@/styles/components/ai-chat/chat-share-dialog.css";
</style>
