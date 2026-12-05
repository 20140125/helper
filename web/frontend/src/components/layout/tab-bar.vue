<template>
  <div v-if="tabs.length > 0" class="tab-bar">
    <t-tabs
      :value="activeTab"
      theme="card"
      size="medium"
      :add-able="false"
      drag-sort
      @change="handleChange"
      @remove="handleRemove"
      @drag-sort="handleDragSort"
    >
      <t-tab-panel
        v-for="tab in tabs"
        :key="tab.name"
        :value="tab.name"
        :label="tab.label"
        :removable="tabs.length > 1"
        destroy-on-hide
      >
        <template #label>
          <div class="tab-label-inner">
            <t-icon :name="tab.icon" size="13px" />
            <span>{{ tab.label }}</span>
          </div>
        </template>
      </t-tab-panel>
    </t-tabs>
  </div>
</template>

<script setup lang="ts">
import type { TabItem } from '@/stores/tab-bar';

defineProps<{
  /** 标签页列表（来自 useTabBarStore） */
  tabs: TabItem[];
  /** 当前激活的标签页 name */
  activeTab: string;
}>();

const emit = defineEmits<{
  /** 点击标签跳转路由，参数为路由 name */
  (e: 'navigate', name: string): void;
  /** 关闭标签页，参数为路由 name */
  (e: 'close', name: string): void;
  /** 拖拽标签页换位，参数为拖起下标与目标下标 */
  (e: 'reorder', fromIndex: number, toIndex: number): void;
}>();

/** 点击标签跳转路由 */
const handleChange = (val: string): void => emit('navigate', val);

/** 关闭标签页 */
const handleRemove = ({ value }: { value: string }): void => emit('close', value);

/** 拖拽标签页换位 */
const handleDragSort = (
  { currentIndex, targetIndex }: { currentIndex: number; targetIndex: number },
): void => emit('reorder', currentIndex, targetIndex);
</script>

<style scoped>
@import "@/styles/components/layout/tab-bar.css";
</style>
