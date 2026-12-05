<template>
  <div class="chat-ui-composer chat-ui-composer--pro">
    <div class="chat-ui-composer__box">
      <t-textarea
        v-model="model"
        class="chat-ui-composer__textarea"
        :placeholder="placeholder"
        :disabled="disabled"
        :autosize="{ minRows: 2, maxRows: 5 }"
        @keydown="onKeydown"
      />
      <div class="chat-ui-composer__bar">
        <span class="chat-ui-composer__hint">{{ hint }}</span>
        <t-button
          theme="primary"
          shape="circle"
          size="small"
          :loading="loading"
          :disabled="disabled || !canSend"
          :title="sendLabel"
          :aria-label="sendLabel"
          @click="trySend"
        >
          <template #icon><t-icon name="send" /></template>
        </t-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 通用聊天输入区
 * @description v-model 用 defineModel；只负责输入与发送事件，视觉层全部由 chat-ui.css 提供。
 *   Enter 发送 / Shift+Enter 换行，输入法组合输入期间不触发发送，避免中文上屏误发；
 *   canSend 由页面计算，发送中与空内容时按钮禁用，连按 Enter 不会并发提交。
 */
/** 输入框内容（v-model，Vue 3.4+ defineModel 语法糖） */
const model = defineModel<string>({ default: '' });

const props = withDefaults(defineProps<{
  /** 输入占位文案 */
  placeholder?: string;
  /** 输入区左下角提示（如当前联系人） */
  hint?: string;
  /** 发送中状态 */
  loading?: boolean;
  /** 是否禁用整个输入区（未选择会话时） */
  disabled?: boolean;
  /** 是否允许发送（有内容且不在发送中） */
  canSend?: boolean;
  /** 发送按钮无障碍文案 */
  sendLabel?: string;
}>(), {
  placeholder: '',
  hint: '',
  loading: false,
  disabled: false,
  canSend: false,
  sendLabel: '',
});

const emit = defineEmits<{
  /** 点击发送或回车 */
  (e: 'send'): void;
}>();

/** 满足可发送条件时才向上抛出事件 */
const trySend = (): void => {
  if (!props.canSend || props.disabled) return;
  emit('send');
};

/**
 * 处理回车键：Enter 发送，Shift+Enter 换行，输入法组合期间放行
 * @param {KeyboardEvent} event - 键盘事件
 * @returns {void}
 */
const onKeydown = (event: KeyboardEvent): void => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  trySend();
};
</script>
