<template>
  <div class="reasoning-card">
    <collapsible-section
      v-model:expanded="expanded"
      :label="t.aiChat.reasoningTitle"
      header-class="reasoning-card__header"
      body-class="reasoning-card__body"
      toggle-class="reasoning-card__toggle u-text-muted"
    >
      <template #header>
        <div class="reasoning-card__header-main">
          <t-icon name="info-circle" class="reasoning-card__icon u-accent-text" />
          <span class="reasoning-card__title font-semibold">{{ t.aiChat.reasoningTitle }}</span>
          <span v-if="streaming" class="reasoning-card__status u-meta-caption">{{ t.aiChat.thinking }}</span>
          <span v-else class="reasoning-card__count u-meta-caption">{{ charCountText }}</span>
        </div>
      </template>

      <pre class="reasoning-card__text">{{ reasoning }}</pre>
    </collapsible-section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import CollapsibleSection from '@/components/common/collapsible-section.vue';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 翻译对象（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 模型思考过程文本（流式累积） */
  reasoning: string;
  /** 是否仍在流式生成中 */
  streaming: boolean;
}>();

/** 折叠态：思考内容可能很长，默认收起避免刷屏，用户点击即可展开 */
const expanded = ref(false);

/** 标题右侧的字数提示 */
const charCountText = computed((): string =>
  props.t.aiChat.reasoningChars.replace('{n}', String(props.reasoning.length)),
);
</script>

<style scoped>
@import "@/styles/components/ai-chat/chat-reasoning-card.css";
</style>
