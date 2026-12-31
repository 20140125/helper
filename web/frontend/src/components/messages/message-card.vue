<template>
  <article class="feed-card" :class="{ 'feed-card--unread': !item.is_read }">
    <collapsible-section
      v-model:expanded="expanded"
      :label="`${item.title} · ${expanded ? t.messages.collapse : t.messages.expand}`"
      header-class="feed-card__head u-collapsible-header"
      body-class="feed-card__body"
      toggle-class="feed-card__toggle u-row-toggle"
    >
      <template #header>
        <t-icon
          :name="MESSAGE_TYPE_ICON[item.type] ?? 'mail'"
          :class="['feed-card__type-icon', `feed-card__type-icon--${MESSAGE_TYPE_THEME[item.type] ?? 'primary'}`]"
          :title="typeLabel"
          :aria-label="typeLabel"
        />
        <strong class="feed-card__title">{{ item.title }}</strong>
        <span class="feed-card__time">{{ item.created_at }}</span>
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
      <!-- eslint-disable-next-line vue/no-v-html -- 站内消息正文经 marked + DOMPurify 净化 -->
      <div class="markdown-body" v-html="renderMarkdownSafe(item.content)"></div>
    </collapsible-section>
  </article>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import CollapsibleSection from '@/components/common/collapsible-section.vue';
import { MESSAGE_TYPE_ICON, MESSAGE_TYPE_THEME } from '@/constants/messages';
import { writeClipboard } from '@/utils/clipboard';
import { renderMarkdownSafe } from '@/utils/markdown';
import type { Locale } from '@/types/locale';
import type { UserMessage } from '@/types/messages';

const props = defineProps<{
  /** 站内消息条目 */
  item: UserMessage;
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

/** 类型图标的无障碍名称：复用已有的推送偏好文案，不再暴露 rule / chat 技术标识 */
const typeLabel = computed(() => {
  if (props.item.type === 'rule') return props.t.messages.prefRule;
  if (props.item.type === 'chat') return props.t.messages.prefChat;
  if (props.item.type === 'wecom') return props.t.messages.prefWecom;
  return props.item.type;
});
</script>

<style scoped>
@import "@/styles/components/messages/feed-card.css";
</style>
