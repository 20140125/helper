<template>
  <transition name="back-to-top-fade">
    <t-button
      v-show="visible"
      variant="text"
      class="back-to-top app-floating-btn"
      :title="t.common.backToTop"
      :aria-label="t.common.backToTop"
      shape="circle"
      @click="scrollToTop"
    >
      <template #icon><t-icon name="backtop" /></template>
    </t-button>
  </transition>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import type { Locale } from '@/types/locale';

const props = withDefaults(defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 滚动容器选择器，默认应用主滚动区 .page-content */
  containerSelector?: string;
  /** 触发显示按钮的滚动距离阈值（px） */
  threshold?: number;
}>(), {
  containerSelector: '.page-content',
  threshold: 300,
});

const visible = ref(false);
let scrollContainer: HTMLElement | null = null;

const handleScroll = (): void => {
  if (!scrollContainer) {
    return;
  }
  visible.value = scrollContainer.scrollTop > props.threshold;
};

const scrollToTop = (): void => {
  if (!scrollContainer) {
    return;
  }
  scrollContainer.scrollTo({ top: 0, behavior: 'smooth' });
};

onMounted(() => {
  scrollContainer = document.querySelector<HTMLElement>(props.containerSelector);
  if (!scrollContainer) {
    return;
  }
  scrollContainer.addEventListener('scroll', handleScroll, { passive: true });
  // 初始化一次状态，避免首屏挂载时已滚动场景下按钮不显示
  handleScroll();
});

onBeforeUnmount(() => {
  if (scrollContainer) {
    scrollContainer.removeEventListener('scroll', handleScroll);
    scrollContainer = null;
  }
});
</script>

<style scoped>
@import "@/styles/components/common/back-to-top.css";
</style>
