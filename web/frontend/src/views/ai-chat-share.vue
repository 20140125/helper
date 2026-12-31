<template>
  <page-layout
    :page-loading="loading"
    :title="t.aiChat.sharePageTitle"
    :subtitle="t.aiChat.sharePageSubtitle"
  >
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <t-button
          variant="outline"
          size="large"
          :disabled="!share"
          @click="copyMarkdown"
        >
          <template #icon><t-icon name="file-copy" /></template>
          {{ t.aiChat.shareCopyMarkdown }}
        </t-button>
        <t-button
          theme="primary"
          size="large"
          :disabled="!share"
          @click="downloadMarkdown"
        >
          <template #icon><t-icon name="download" /></template>
          {{ t.aiChat.shareDownload }}
        </t-button>
      </div>
    </template>

    <empty-state
      v-if="notFound"
      icon="file-copy"
      :text="t.aiChat.shareNotFound"
    />

    <card-panel
      v-else-if="share"
      :title="share.title"
      icon="chat"
      icon-theme="primary"
    >
      <template #title-extra>
        <span class="ai-chat-share__meta">
          {{ t.aiChat.shareSharedBy }} {{ share.creator }} · {{ t.aiChat.shareSharedAt }} {{ sharedAt }}
        </span>
      </template>
      <markdown-preview :t="t" :content="share.content" />
    </card-panel>
  </page-layout>
</template>

<script setup lang="ts">
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import EmptyState from '@/components/common/empty-state.vue';
import MarkdownPreview from '@/components/common/markdown-preview.vue';
import { useAiChatShareModel } from '@/models/ai-chat-share-model';

const {
  t,
  share,
  loading,
  notFound,
  sharedAt,
  copyMarkdown,
  downloadMarkdown,
} = useAiChatShareModel();
</script>

<style scoped>
@import "@/styles/views/ai-chat-share.css";
</style>
