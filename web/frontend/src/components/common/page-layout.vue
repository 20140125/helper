<template>
  <t-loading :loading="pageLoading">
    <div class="space-y-7" :data-no-anchor="disableAnchor ? '' : undefined">
      <!-- 页面标题区（整合自 page-header）：主操作走 actions 插槽，刷新走统一契约 -->
      <div :class="['flex items-center gap-3 flex-wrap', $slots.actions || refreshLabel ? 'justify-between' : '']">
        <div class="min-w-0">
          <h1 class="page-title">{{ title }}</h1>
          <p class="page-subtitle">{{ subtitle }}</p>
        </div>
        <div v-if="$slots.actions || refreshLabel" class="flex items-center gap-3 flex-wrap">
          <slot name="actions" />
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
        </div>
      </div>

      <!-- 页面内容区 -->
      <slot />
    </div>
  </t-loading>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  /** 页面级加载状态，控制全页 loading 遮罩 */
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
</script>
