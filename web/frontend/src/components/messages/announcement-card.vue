<template>
  <article class="feed-card">
    <collapsible-section
      v-model:expanded="expanded"
      :label="`${item.title} · ${expanded ? t.messages.collapse : t.messages.expand}`"
      header-class="feed-card__head u-collapsible-header"
      body-class="feed-card__body"
      toggle-class="feed-card__toggle u-row-toggle"
    >
      <template #header>
        <t-icon
          :name="ANNOUNCEMENT_LEVEL_ICON[item.level] ?? 'notification'"
          :class="['feed-card__type-icon', `feed-card__type-icon--${ANNOUNCEMENT_LEVEL_THEME[item.level] ?? 'primary'}`]"
          :aria-label="t.messages.tabAnnouncement"
        />
        <strong class="feed-card__title">{{ item.title }}</strong>
        <time class="feed-card__time">{{ item.created_at }}</time>
        <button
          v-if="expanded"
          type="button"
          class="feed-card__copy"
          :class="{ 'is-copied': copied }"
          :title="t.common.copy"
          :aria-label="t.common.copy"
          @click.stop="copyContent"
          @keydown.stop
        >
          <t-icon :name="copied ? 'check' : 'file-copy'" size="14px" />
        </button>
      </template>
      <!-- eslint-disable-next-line vue/no-v-html -- 公告正文经 marked + DOMPurify 净化 -->
      <div class="markdown-body" v-html="renderMarkdownSafe(item.content)"></div>
      <div class="feed-card__foot">{{ item.created_by }}</div>
    </collapsible-section>
  </article>
</template>

<script setup lang="ts">
import { onUnmounted, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import CollapsibleSection from '@/components/common/collapsible-section.vue';
import { ANNOUNCEMENT_LEVEL_ICON, ANNOUNCEMENT_LEVEL_THEME } from '@/constants/messages';
import { writeClipboard } from '@/utils/clipboard';
import { renderMarkdownSafe } from '@/utils/markdown';
import type { Locale } from '@/types/locale';
import type { Announcement } from '@/types/messages';

const props = defineProps<{
  /** 系统公告条目 */
  item: Announcement;
  /** i18n 语言包（由父页面通过 Model 传入，响应式） */
  t: Locale;
}>();

/** 是否展开（v-model:expanded，Vue 3.4+ defineModel 语法糖，由父页面统一控制一次只展开一张卡片） */
const expanded = defineModel<boolean>('expanded', { default: false });

/** 最近一次是否复制成功，用于图标就地变 check */
const copied = ref(false);
let copiedTimer: ReturnType<typeof setTimeout> | null = null;

onUnmounted(() => { if (copiedTimer) clearTimeout(copiedTimer); });

/** 复制原始 Markdown 正文，成功就地把图标变 check；按钮仅在展开后展示，阻止冒泡以免连带收起卡片 */
const copyContent = async (): Promise<void> => {
  const ok = await writeClipboard(props.item.content);
  if (!ok) {
    MessagePlugin.error(props.t.common.operationFailedRetry);
    return;
  }
  copied.value = true;
  if (copiedTimer) clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => { copied.value = false; }, 1200);
};
</script>

<style scoped>
@import "@/styles/components/messages/feed-card.css";
</style>
