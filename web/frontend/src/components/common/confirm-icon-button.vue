<template>
  <t-popconfirm :content="content" @confirm="emit('confirm')">
    <t-tooltip v-if="tooltip" :content="tooltip">
      <t-button :variant="variant" :theme="theme" :size="size" :disabled="disabled" :aria-label="ariaLabel">
        <template v-if="icon" #icon><t-icon :name="icon" /></template>
        {{ label }}
      </t-button>
    </t-tooltip>
    <t-button
      v-else
      :variant="variant"
      :theme="theme"
      :size="size"
      :disabled="disabled"
      :aria-label="ariaLabel"
    >
      <template v-if="icon" #icon><t-icon :name="icon" /></template>
      {{ label }}
    </t-button>
  </t-popconfirm>
</template>
<script setup lang="ts">
withDefaults(defineProps<{
  /** 确认气泡文案（由父组件传入 i18n 文本） */
  content: string;
  /** 按钮主题 */
  theme?: 'default' | 'primary' | 'danger' | 'warning' | 'success';
  /** 按钮尺寸 */
  size?: 'small' | 'medium' | 'large';
  /** 图标名，传空串则只显示文字 */
  icon?: string;
  /** 按钮文字（可选，与图标共存） */
  label?: string;
  /** 按钮形态 */
  variant?: 'text' | 'outline' | 'base';
  /** 悬浮提示文案，传入时按钮外包一层 t-tooltip */
  tooltip?: string;
  /** 是否禁用 */
  disabled?: boolean;
  /** 无障碍标签 */
  ariaLabel?: string;
}>(), {
  theme: 'danger',
  size: 'small',
  icon: 'delete',
  label: '',
  variant: 'text',
  tooltip: '',
  disabled: false,
  ariaLabel: '',
});

const emit = defineEmits<{
  /** 用户确认后触发 */
  (e: 'confirm'): void;
}>();
</script>
