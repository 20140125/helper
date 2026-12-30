<template>
  <card-panel :title="title" :icon="icon" :icon-theme="iconTheme">
    <template #title-extra>
      <span class="text-xs u-text-muted">{{ countText }}</span>
    </template>

    <empty-state v-if="items.length === 0" :icon="icon" :text="emptyText" />

    <t-table
      v-else
      :data="items"
      :columns="columns"
      :row-key="rowKey"
      hover
      stripe
      size="medium"
      :bordered="bordered"
      @row-click="$emit('row-click', $event)"
    >
      <template v-for="(_, name) in $slots" #[name]="slotProps">
        <slot :name="name" v-bind="slotProps ?? {}" />
      </template>
    </t-table>
  </card-panel>
</template>
<script setup lang="ts">
import CardPanel from '@/components/common/card-panel.vue';
import EmptyState from '@/components/common/empty-state.vue';
import type { TableColumn } from '@/types/table';
import type { IconTheme } from '@/types/theme';
import type { TableRowData } from 'tdesign-vue-next';

defineEmits<{
  /** 点击表格行，透传 TDesign 行事件上下文 */
  (e: 'row-click', context: TableRowData): void;
}>();

withDefaults(defineProps<{
  /** 面板标题（分组名） */
  title: string;
  /** 面板与空状态共用的图标名 */
  icon: string;
  /** 面板图标主题色 */
  iconTheme: IconTheme;
  /** 标题右侧的条数文案（由父组件传入 i18n 文本） */
  countText: string;
  /** 空状态文案（由父组件传入 i18n 文本） */
  emptyText: string;
  /** 表格行数据 */
  items: unknown[];
  /** 表格列定义 */
  columns: TableColumn[];
  /** 表格行唯一键 */
  rowKey: string;
  /** 是否显示表格边框 */
  bordered?: boolean;
}>(), {
  bordered: false,
});
</script>
