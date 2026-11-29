<template>
  <div class="external-data-table-wrap">
    <div v-if="rows.length === 0 && !loading" class="external-data-empty">
      <t-icon name="info-circle" size="20px" />
      <span>{{ emptyText }}</span>
    </div>
    <t-table
      v-else
      :data="tableRows"
      :columns="columns"
      row-key="_rowKey"
      hover
      stripe
      size="small"
      :loading="loading"
    >
      <template #operation="{ row }">
        <t-button size="small" variant="text" theme="primary" @click="onView(row)">
          {{ viewText }}
        </t-button>
        <t-popconfirm v-if="canEdit" :content="deleteConfirmText" @confirm="onDelete(row)">
          <t-button size="small" variant="text" theme="danger">{{ deleteText }}</t-button>
        </t-popconfirm>
      </template>
    </t-table>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { ExternalDataBatch, ExternalDataColumn } from '@/types/external-data';

const props = defineProps<{
  /** 批次表格列定义 */
  columns: ExternalDataColumn[];
  /** 当前页批次 */
  rows: ExternalDataBatch[];
  /** 是否正在加载 */
  loading: boolean;
  /** 是否允许删除 */
  canEdit: boolean;
  /** 空态文案 */
  emptyText: string;
  /** 查看按钮文案 */
  viewText: string;
  /** 删除按钮文案 */
  deleteText: string;
  /** 删除确认文案 */
  deleteConfirmText: string;
}>();

const emit = defineEmits<{
  /** 查看某个批次的条目 */
  (e: 'view', row: ExternalDataBatch): void;
  /** 删除某个批次（已走 popconfirm 确认） */
  (e: 'delete', row: ExternalDataBatch): void;
}>();

/** 带唯一行键的表格数据（同一槽位可能出现在不同来源 / 渠道） */
const tableRows = computed(() => props.rows.map((row) => ({
  ...row,
  _rowKey: `${row.source}|${row.channel}|${row.slot}`,
})));

/** 转发表格行到查看事件 */
const onView = (row: unknown): void => emit('view', row as ExternalDataBatch);

/** 转发表格行到删除事件 */
const onDelete = (row: unknown): void => emit('delete', row as ExternalDataBatch);
</script>

<style scoped>
.external-data-table-wrap {
  width: 100%;
  overflow-x: auto;
}

.external-data-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 160px;
  font-size: 13px;
  color: var(--text-muted);
}
</style>
