<template>
  <t-button
    variant="text"
    class="ai-chat-trigger app-floating-btn"
    shape="circle"
    :title="title"
    :aria-label="title"
    @click="emit('click')"
  >
    <template #icon><t-icon name="ai-1-filled" /></template>
    <span v-if="streaming" class="ai-chat-trigger__dot" />
  </t-button>
</template>

<script setup lang="ts">
defineProps<{
  /** 按钮悬浮提示文本（同时作为 aria-label） */
  title: string;
  /** 是否处于流式响应中，true 时右上角展示脉动小红点 */
  streaming: boolean;
}>();

const emit = defineEmits<{
  /** 点击触发按钮（打开抽屉） */
  (e: 'click'): void;
}>();
</script>

<style scoped>
@import "@/styles/components/ai-chat/chat-trigger-button.css";
</style>
