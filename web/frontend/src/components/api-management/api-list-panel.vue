<template>
  <group-table-panel
    :title="group.categoryName"
    icon="api"
    icon-theme="primary"
    :count-text="t.common.totalCount(group.items.length)"
    :empty-text="t.apiManagement.noApis"
    :items="group.items"
    :columns="apiColumns"
    row-key="item_key"
    :bordered="false"
    @row-click="onRowClick"
  >
      <template #method="{ row }">
        <t-tag :theme="METHOD_THEME[row.method]" variant="light" size="small">
          {{ row.method }}
        </t-tag>
      </template>
      <template #category_id="{ row }">
        <span style="color: var(--text-secondary);">{{ categoryNameMap[row.category_id] || '-' }}</span>
      </template>
      <template #enabled="{ row }">
        <t-tag :theme="row.enabled ? 'success' : 'warning'" variant="light" size="small">
          {{ row.enabled ? t.apiManagement.tagEnabled : t.apiManagement.tagDisabled }}
        </t-tag>
      </template>
      <template #actions="{ row }">
        <div class="flex gap-2">
          <t-button
            variant="text"
            size="small"
            theme="primary"
            @click.stop="emit('execute', row)"
          >
            <template #icon><t-icon name="play-circle" /></template>
          </t-button>
        </div>
      </template>
  </group-table-panel>
</template>

<script setup lang="ts">
import type { TableRowData } from 'tdesign-vue-next';
import type { TableColumn } from '@/types/table';
import GroupTablePanel from '@/components/common/group-table-panel.vue';
import { computed } from 'vue';
import { METHOD_THEME } from '@/constants/api-management';
import { useLocaleStore } from '@/stores/locale';
import type { ApiGroup, ApiItem } from '@/types/api-management';

defineProps<{
  /** API 分组 */
  group: ApiGroup;
  /** API 列表列配置 */
  apiColumns: TableColumn[];
  /** 分类名称映射 */
  categoryNameMap: Record<string, string>;
}>();

const emit = defineEmits<{
  /** 点击表格行查看只读详情，参数为接口条目 */
  (e: 'viewItem', row: ApiItem): void;
  /** 执行 API 调用 */
  (e: 'execute', row: ApiItem): void;
}>();

const localeStore = useLocaleStore();
const t = computed(() => localeStore.t);

/** 行点击事件转发：把 TDesign 事件上下文中的行数据交给父页面打开详情 */
const onRowClick = (context: TableRowData): void => {
  emit('viewItem', context.row as unknown as ApiItem);
};
</script>
