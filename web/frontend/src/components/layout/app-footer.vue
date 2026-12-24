<template>
  <footer class="app-footer">
    <div class="app-footer__brand">
      <span class="app-footer__wordmark">{{ t.brand.wordmark }}</span>
      <span class="app-footer__tagline">{{ t.brand.tagline }}</span>
    </div>
    <div class="app-footer__meta">
      <span>© {{ year }}</span>
      <span class="app-footer__dot" :class="daemonRunning ? 'is-running' : 'is-stopped'" />
      <span>{{ daemonRunning ? t.topbar.daemonRunning : t.topbar.daemonStopped }}</span>
    </div>
  </footer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { Locale } from '@/types/locale';

defineProps<{
  /** i18n 翻译函数（由根组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 守护进程是否运行中 */
  daemonRunning: boolean;
}>();

/** 版权年份随客户端时间自动更新 */
const year = computed(() => new Date().getFullYear());
</script>

<style scoped>
@import "@/styles/components/layout/app-footer.css";
</style>
