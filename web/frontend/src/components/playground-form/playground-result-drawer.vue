<template>
  <form-drawer
    v-model="visible"
    :t="t"
    :header="t.playground.submitHeader"
    :footer="false"
    :close-on-overlay-click="true"
    desktop-size="520px"
  >
    <pre class="result-output">{{ formattedResult }}</pre>
  </form-drawer>
</template>

<script setup lang="ts">
import FormDrawer from '@/components/common/form-drawer.vue';
import type { Locale } from '@/types/locale';

defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 格式化后的提交结果（JSON 字符串等，按 pre 渲染） */
  formattedResult: string;
}>();

/** 抽屉显示状态（v-model:visible，Vue 3.4+ defineModel 语法糖） */
const visible = defineModel<boolean>('visible', { required: true });
</script>

<style scoped>
@import "@/styles/components/playground-form/playground-result-drawer.css";
</style>
