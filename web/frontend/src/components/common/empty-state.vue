<template>
  <div class="u-empty-state">
    <t-icon v-if="icon" :name="icon" size="40px" class="u-empty-state__icon" />
    <p class="text-sm"><slot>{{ text }}</slot></p>
  </div>
</template>
<script setup lang="ts">
withDefaults(defineProps<{
  /** 空状态图标名（TDesign 图标） */
  icon?: string;
  /** 空状态文案（由父组件传入 i18n 文本） */
  text?: string;
}>(), {
  icon: '',
  text: '',
});
</script>
