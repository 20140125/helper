<template>
  <div
    :class="headerClass"
    role="button"
    tabindex="0"
    :aria-expanded="expanded"
    :aria-label="label"
    @click="toggle"
    @keydown.enter.prevent="toggle"
    @keydown.space.prevent="toggle"
  >
    <slot name="header" />
    <t-icon :name="expanded ? 'chevron-up' : 'chevron-down'" :class="toggleClass" />
  </div>
  <slot name="after-header" />
  <div v-if="expanded" :class="bodyClass"><slot /></div>
</template>
<script setup lang="ts">
withDefaults(defineProps<{
  /** 折叠头无障碍标签（由父组件传入 i18n 文本） */
  label: string;
  /** 折叠头类名 */
  headerClass?: string;
  /** 展开区域类名 */
  bodyClass?: string;
  /** 折叠箭头类名 */
  toggleClass?: string;
}>(), {
  headerClass: 'u-collapsible-header',
  bodyClass: '',
  toggleClass: 'u-row-toggle',
});

/** 是否展开（v-model:expanded，Vue 3.4+ defineModel 语法糖） */
const expanded = defineModel<boolean>('expanded', { default: false });

/** 切换展开状态 */
const toggle = (): void => {
  expanded.value = !expanded.value;
};
</script>
