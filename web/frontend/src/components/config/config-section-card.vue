<template>
  <card-panel :title="title" :icon="icon" :icon-color="iconColor">
    <template #title-before>
      <span v-if="draggable" class="config-card__drag-handle u-drag-handle" :title="dragHint">
        <t-icon name="drag-move" size="14px" />
      </span>
      <span class="config-section-bar" :style="{ background: barColor }" />
    </template>
    <template v-if="$slots.actions" #actions>
      <slot name="actions" />
    </template>
    <slot />
  </card-panel>
</template>

<script setup lang="ts">
import CardPanel from '@/components/common/card-panel.vue';

defineProps<{
  /** 标题 */
  title: string;
  /** 图标 */
  icon: string;
  /** 图标颜色 */
  iconColor: string;
  /** 条形颜色 */
  barColor: string;
  /** 是否显示拖拽排序把手 */
  draggable?: boolean;
  /** 拖拽把手提示文案 */
  dragHint?: string;
}>();
</script>

<style scoped>
@import "@/styles/components/config/config-section-card.css";
</style>
