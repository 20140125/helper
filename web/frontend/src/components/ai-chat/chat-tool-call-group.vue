<template>
  <div class="tool-call-group u-card-shell" :class="[`tool-call-group--${statusKey}`, statusBorderClass]">
    <collapsible-section
      v-model:expanded="expanded"
      :label="t.aiChat.toolCallsTitle(toolCalls.length)"
      header-class="tool-call-group__header u-collapsible-header"
      body-class="tool-call-group__body"
      toggle-class="tool-call-group__toggle u-row-toggle"
    >
      <template #header>
        <div class="tool-call-group__main u-header-main">
          <t-icon name="tools" class="tool-call-group__icon u-accent-icon" />
          <span class="tool-call-group__title">
            {{ t.aiChat.toolCallsTitle(toolCalls.length) }}
          </span>
          <t-tag size="small" :theme="statusTheme">
            <t-icon v-if="statusKey === 'executing'" name="loading" />
            <span>{{ statusLabel }}</span>
          </t-tag>
          <span v-if="toolNamesText" class="tool-call-group__names" :title="toolNamesText">
            {{ toolNamesText }}
          </span>
        </div>
      </template>

      <chat-tool-call-card
        v-for="tc in toolCalls"
        :key="tc.id"
        :tc="tc"
        :t="t"
      />
    </collapsible-section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import CollapsibleSection from '@/components/common/collapsible-section.vue';
import ChatToolCallCard from './chat-tool-call-card.vue';
import { TOOL_CALL_STATUS_BORDER_CLASS, TOOL_CALL_STATUS_LABEL_KEY, TOOL_CALL_STATUS_THEME } from '@/constants/ai-chat';
import type { UiToolCall } from '@/types/ai-chat';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** 同一条消息中的多个工具调用 */
  toolCalls: UiToolCall[];
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
}>();

/** 是否展开工具调用明细，默认收起 */
const expanded = ref(false);

/** 聚合状态：执行中 > 失败 > 成功 */
const statusKey = computed<'executing' | 'failed' | 'success'>(() => {
  if (props.toolCalls.some((tc) => tc.status === 'executing')) return 'executing';
  if (props.toolCalls.some((tc) => tc.status === 'failed')) return 'failed';
  return 'success';
});

/** 聚合状态标签 theme */
const statusTheme = computed(() => TOOL_CALL_STATUS_THEME[statusKey.value] ?? 'default');

/** 聚合状态对应的卡片边框公共类 */
const statusBorderClass = computed(() => TOOL_CALL_STATUS_BORDER_CLASS[statusKey.value] ?? '');

/** 聚合状态文案 */
const statusLabel = computed(() => {
  const key = TOOL_CALL_STATUS_LABEL_KEY[statusKey.value];
  return key ? props.t.aiChat[key] : statusKey.value;
});

/** 同名工具合并计数摘要，例如 load_skill、query_knowledge ×6 */
const toolNamesText = computed(() => {
  const counts = new Map<string, number>();
  for (const tc of props.toolCalls) {
    counts.set(tc.name, (counts.get(tc.name) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([name, count]) => (count > 1 ? `${name} ×${count}` : name))
    .join('、');
});
</script>

<style scoped>
@import "@/styles/components/ai-chat/chat-tool-call-group.css";
</style>
