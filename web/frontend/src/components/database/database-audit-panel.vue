<template>
  <card-panel :title="t.database.auditTitle" icon="time" icon-theme="amber">
    <template #title-extra>
      <span class="text-xs" style="color: var(--text-muted);">
        {{ t.database.auditCount(total) }}
      </span>
    </template>
    <template #actions>
      <t-button variant="outline" size="small" :loading="loading" @click="emit('refresh')">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.common.refresh }}
      </t-button>
    </template>

    <div class="db-audit-pager">
      <t-button size="small" variant="outline" :disabled="offset === 0" @click="emit('change-page', -1)">
        {{ t.database.prevPage }}
      </t-button>
      <span>{{ offset + 1 }} - {{ offset + rows.length }} / {{ total }}</span>
      <t-button
        size="small"
        variant="outline"
        :disabled="offset + rows.length >= total"
        @click="emit('change-page', 1)"
      >
        {{ t.database.nextPage }}
      </t-button>
    </div>

    <div v-if="rows.length === 0" class="empty-tip">{{ t.database.auditNoLogs }}</div>
    <div v-else class="db-table-scroll custom-scrollbar-sm">
      <t-table
        class="db-audit-table"
        :data="rows"
        :columns="columns"
        row-key="id"
        hover
        stripe
        size="small"
        @row-click="onRowClick"
      />
    </div>

    <div v-if="selectedDetail" class="db-audit-detail">
      <div class="db-sub-title">{{ t.database.auditDetailTitle }}</div>
      <pre class="db-audit-sql custom-scrollbar-sm">{{ selectedDetail }}</pre>
      <t-button size="small" variant="outline" @click="selectedDetail = ''">
        {{ t.common.close }}
      </t-button>
    </div>
  </card-panel>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import type { TableRowData } from 'tdesign-vue-next';
import CardPanel from '@/components/common/card-panel.vue';
import type { Locale } from '@/types/locale';
import type { TableColumn } from '@/types/table';

defineProps<{
  /** i18n 文案集合 */
  t: Locale;
  /** 审计表格行数据 */
  rows: Array<Record<string, unknown>>;
  /** 审计表格列配置 */
  columns: TableColumn[];
  /** 审计记录总条数 */
  total: number;
  /** 当前偏移量 */
  offset: number;
  /** 列表加载中标记 */
  loading: boolean;
}>();

const emit = defineEmits<{
  /** 刷新当前页审计记录 */
  (e: 'refresh'): void;
  /** 审计记录翻页，1 为下一页、-1 为上一页 */
  (e: 'change-page', delta: number): void;
}>();

/** 当前展开查看的 SQL 原文 / 错误信息 */
const selectedDetail = ref('');

/** 点击整行展开 SQL 原文；失败记录同时显示错误信息 */
const onRowClick = (context: TableRowData): void => {
  const row = context.row as Record<string, unknown>;
  selectedDetail.value = String(row?.detail ?? '');
};
</script>

<style scoped>
@import "@/styles/components/database/database-audit-panel.css";
</style>
