<template>
  <div class="markdown-preview-wrap">
    <!-- eslint-disable vue/no-v-html -- rendered with marked + DOMPurify, or provided by backend preview API -->
    <div v-if="renderedHtml" class="markdown-preview markdown-body" v-html="renderedHtml" />
    <!-- eslint-enable vue/no-v-html -->
    <div v-else class="preview-empty">
      <t-icon name="file-copy" size="32px" style="opacity: 0.35; margin-bottom: 8px;" />
      <p>{{ content.trim() ? t.common.previewFailed : t.common.previewEmpty }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { buildMarkdownFullHtml } from '@/utils/greetings/markdown-preview';
import type { Locale } from '@/types/locale';

const props = withDefaults(defineProps<{
  /** i18n 文案集合 */
  t: Locale;
  /** Markdown 源码，未传 html 时由前端实时渲染 */
  content?: string;
  /** 已渲染的 HTML（如后端预览结果），传入后优先展示 */
  html?: string;
}>(), {
  content: '',
  html: '',
});

/** 最终渲染的 HTML：后端结果优先，否则用 marked + DOMPurify 本地渲染 */
const renderedHtml = computed(() => {
  if (props.html) return props.html;
  if (!props.content.trim()) return '';
  try {
    return buildMarkdownFullHtml(props.content);
  } catch {
    return '';
  }
});
</script>

<style scoped>
@import "@/styles/components/common/markdown-preview.css";
</style>
