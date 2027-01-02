<template>
  <form-drawer
    v-model="visible"
    :t="t"
    :header="header"
    :footer="false"
    :close-on-overlay-click="true"
    @close="emit('close')"
  >
    <slot />
  </form-drawer>
</template>

<script setup lang="ts">
import FormDrawer from '@/components/common/form-drawer.vue';
import type { Locale } from '@/types/locale';

defineProps<{
  /** i18n 文案集合（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 抽屉标题 */
  header: string;
}>();

const emit = defineEmits<{
  /** 关闭详情抽屉 */
  (e: 'close'): void;
}>();

/** 抽屉显示状态（v-model:visible，Vue 3.4+ defineModel 语法糖） */
const visible = defineModel<boolean>('visible', { required: true });
</script>
