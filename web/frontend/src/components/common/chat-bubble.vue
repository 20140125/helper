<template>
  <div class="chat-ui-row chat-ui-row--im" :class="{ 'is-mine': mine }">
    <span class="chat-ui-avatar" :title="sender">{{ avatarText }}</span>
    <div class="chat-ui-bubble-wrap">
      <div class="chat-ui-bubble chat-ui-bubble--im" :class="{ 'is-mine': mine }">
        <slot>{{ content }}</slot>
      </div>
      <!-- 复制 / 重试 / 已读回执走独立插槽，渲染在气泡外侧的悬停工具条里 -->
      <span v-if="$slots.tools" class="chat-ui-bubble__tools">
        <slot name="tools" />
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

/**
 * 通用聊天气泡
 * @description AI 聊天与消息中心共用 chat-ui.css 的视觉层；本组件负责头像、发送人方向与内容插槽，
 *   默认插槽放正文，具名 tools 插槽放气泡外侧的复制 / 重试 / 已读工具条，
 *   不耦合任何会话流、Markdown 或工具调用逻辑
 */
const props = withDefaults(defineProps<{
  /** 发送人标识，用于头像文字与悬浮提示 */
  sender: string;
  /** 是否为当前用户发出 */
  mine?: boolean;
  /** 默认正文；传入 slot 时以 slot 为准 */
  content?: string;
}>(), {
  mine: false,
  content: '',
});

/** 头像文字取发送人首字母 */
const avatarText = computed(() => (props.sender || '?').slice(0, 1).toUpperCase());
</script>
