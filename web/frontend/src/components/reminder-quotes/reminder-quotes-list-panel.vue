<template>
  <group-table-panel
    :title="group.label"
    icon="chat"
    icon-theme="secondary"
    :count-text="t.reminderQuotes.totalCount(group.items.length)"
    :empty-text="t.reminderQuotes.noItems"
    :items="group.items"
    :columns="columns"
    row-key="id"
    :bordered="true"
  >
      <template #bucket="{ row }">
        <t-tag theme="primary" variant="light-outline">{{ getBucketLabel(row.bucket) }}</t-tag>
      </template>
      <template #preview="{ row }">
        <span :title="row.content">{{ getRowPreview(row) }}</span>
      </template>
      <template #actions="{ row }">
        <div class="flex gap-2">
          <t-button
            v-if="canEdit(viewPermission)"
            variant="text"
            size="small"
            @click="emit('edit', row)"
          >
            <template #icon><t-icon name="edit" /></template>
          </t-button>
          <confirm-icon-button
            v-if="canEdit(viewPermission)"
            :content="t.reminderQuotes.deleteConfirm"
            @confirm="emit('delete', row.id)"
          />
        </div>
      </template>
  </group-table-panel>
</template>

<script setup lang="ts">
import ConfirmIconButton from '@/components/common/confirm-icon-button.vue';
import GroupTablePanel from '@/components/common/group-table-panel.vue';
import type { TableColumn } from '@/types/table';
import type { ReminderQuoteItem, ReminderQuotesBucket, ReminderQuotesGroupBucket } from '@/types/reminder-quotes';
import type { Permission } from '@/types/permission';
import type { Locale } from '@/types/locale';

defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 当前分组（场景 + 标签 + 条目列表） */
  group: ReminderQuotesGroupBucket;
  /** t-table 列定义 */
  columns: TableColumn[];
  /** 权限校验函数：传入操作权限返回是否允许 */
  canEdit: (perm?: Permission) => boolean;
  /** 当前页面的查看权限标识 */
  viewPermission: Permission;
  /** 通过 bucket 取标签文案 */
  getBucketLabel: (bucket: ReminderQuotesBucket) => string;
  /** 通过条目取预览文案（截断长文本等） */
  getRowPreview: (row: ReminderQuoteItem) => string;
}>();

const emit = defineEmits<{
  /** 编辑条目 */
  (e: 'edit', row: ReminderQuoteItem): void;
  /** 删除条目，参数为条目 ID */
  (e: 'delete', id: string): void;
}>();

</script>
