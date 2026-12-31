<template>
  <!-- 全屏遮罩：fixed 覆盖整个视口并拦截点击；不锁 body 滚动，
       避免遮罩出现/消失时视口宽度变化导致站点栅格重排（本项目滚动容器是 .page-content） -->
  <t-loading
    :loading="overlayLoading"
    fullscreen
    attach="body"
    :z-index="10000"
  />

  <div class="space-y-7" :data-no-anchor="disableAnchor ? '' : undefined">
    <!-- 页面标题区（整合自 page-header）：标准刷新走统一契约并排在最前，主操作走 actions 插槽 -->
    <div :class="['flex items-center gap-3 flex-wrap', $slots.actions || refreshLabel ? 'justify-between' : '']">
      <div class="min-w-0">
        <h1 class="page-title">{{ title }}</h1>
        <p class="page-subtitle">{{ subtitle }}</p>
      </div>
      <div v-if="$slots.actions || refreshLabel" class="flex items-center gap-3 flex-wrap">
        <t-button
          v-if="refreshLabel"
          variant="outline"
          size="large"
          :loading="refreshing"
          @click="emit('refresh')"
        >
          <template #icon><t-icon name="refresh" /></template>
          {{ refreshLabel }}
        </t-button>
        <slot name="actions" />
      </div>
    </div>

    <!-- 页面内容区 -->
    <slot />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { useInteractionStore } from '@/stores/interaction';
import { PAGE_OVERLAY_DELAY_MS } from '@/constants/layout';

const interactionStore = useInteractionStore();

const props = withDefaults(defineProps<{
  /** 页面级加载状态，控制覆盖整个视口的全屏 loading 遮罩 */
  pageLoading?: boolean;
  /** 页面标题 */
  title: string;
  /** 页面副标题 */
  subtitle?: string;
  /** 是否禁用页面锚点导航（个别页面不需要时可关闭） */
  disableAnchor?: boolean;
  /** 标准刷新按钮文案（传 t.common.refresh 即启用；文案仍由各页语言包提供） */
  refreshLabel?: string;
  /** 刷新进行中，控制标准刷新按钮的 loading 态 */
  refreshing?: boolean;
}>(), {
  pageLoading: false,
  subtitle: '',
  disableAnchor: false,
  refreshLabel: '',
  refreshing: false,
});

/** 标准刷新按钮点击事件，由页面接入自身的加载方法 */
const emit = defineEmits<{ refresh: [] }>();

/** 延迟后的遮罩状态：短请求连遮罩和滚动锁都不触发，长请求仍整页覆盖 */
const overlayLoading = ref(false);
let overlayTimer: ReturnType<typeof setTimeout> | null = null;

watch(
  () => props.pageLoading || interactionStore.busy,
  (busy) => {
    if (overlayTimer !== null) {
      clearTimeout(overlayTimer);
      overlayTimer = null;
    }
    if (!busy) {
      overlayLoading.value = false;
      return;
    }
    if (overlayLoading.value) return;
    overlayTimer = setTimeout(() => {
      overlayTimer = null;
      overlayLoading.value = props.pageLoading || interactionStore.busy;
    }, PAGE_OVERLAY_DELAY_MS);
  },
  { immediate: true },
);

/** 登录态切换会卸载页面，兜底清掉延迟定时器与全屏遮罩加在 body 上的滚动锁 */
onBeforeUnmount(() => {
  if (overlayTimer !== null) clearTimeout(overlayTimer);
  document.body.classList.remove('t-loading--lock');
});
</script>
