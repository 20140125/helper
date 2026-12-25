<template>
  <article class="announcement-card">
    <collapsible-section
      v-model:expanded="expanded"
      :label="`${item.title} · ${expanded ? t.messages.collapse : t.messages.expand}`"
      header-class="announcement-card__head u-collapsible-header"
      body-class="announcement-card__body"
      toggle-class="announcement-card__toggle u-row-toggle"
    >
      <template #header>
        <strong class="announcement-card__title">{{ item.title }}</strong>
        <time class="announcement-card__time">{{ item.created_at }}</time>
      </template>
      <!-- eslint-disable-next-line vue/no-v-html -- 公告正文经 marked + DOMPurify 净化 -->
      <div class="markdown-body" v-html="renderMarkdownSafe(item.content)"></div>
      <div class="announcement-card__foot">{{ item.created_by }}</div>
    </collapsible-section>
  </article>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import CollapsibleSection from '@/components/common/collapsible-section.vue';
import { renderMarkdownSafe } from '@/utils/markdown';
import type { Locale } from '@/types/locale';
import type { Announcement } from '@/types/messages';

defineProps<{
  /** 系统公告条目 */
  item: Announcement;
  /** i18n 语言包（由父页面通过 Model 传入，响应式） */
  t: Locale;
}>();

/** 正文是否展开，默认收起只显示标题行 */
const expanded = ref(false);
</script>

<style scoped>
@import "@/styles/components/messages/announcement-card.css";
</style>
