<template>
  <t-drawer
    v-model:visible="visible"
    :header="title"
    :footer="false"
    size="72%"
    attach="body"
    @close="emit('close')"
  >
    <div class="external-data-detail">
      <div class="external-data-detail-head">
        <span class="external-data-detail-title">{{ listTitle }}</span>
        <t-button variant="outline" size="small" @click="close">
          <template #icon><t-icon name="rollback" /></template>
          {{ backText }}
        </t-button>
      </div>

      <div v-if="items.length === 0 && !loading" class="external-data-empty">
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
        :expanded-row-keys="expandedRowKeys"
        :expand-icon="false"
      >
        <template #value_text="{ row }">{{ row.value_text ?? row.value_num ?? '' }}</template>
        <template #image_url="{ row }">
          <a v-if="row.image_url" :href="row.image_url" target="_blank" rel="noopener noreferrer">
            <img class="external-data-thumb" :src="row.image_url" :alt="row.title ?? ''" loading="lazy" />
          </a>
          <span v-else>—</span>
        </template>
        <!-- 表格只展示摘要列，展开区补充未覆盖字段与完整原生 JSON，避免重复展示 -->
        <template #expandedRow="{ row }">
          <div class="external-data-expanded" @click.stop>
            <div class="external-data-fields">
              <div v-for="field in detailFields(row)" :key="field.key" class="external-data-field">
                <code class="external-data-field-key">{{ field.key }}</code>
                <span class="external-data-field-value">{{ field.value }}</span>
              </div>
            </div>
            <template v-if="formatExtra(row.extra_json)">
              <div class="external-data-json-title">{{ extraJsonLabel }}</div>
              <pre class="external-data-json custom-scrollbar">{{ formatExtra(row.extra_json) }}</pre>
            </template>
          </div>
        </template>
      </t-table>
    </div>
  </t-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { EXTERNAL_DATA_DETAIL_FIELDS } from '@/constants/external-data';
import type { ExternalDataColumn, ExternalDataItem } from '@/types/external-data';

const props = defineProps<{
  /** 抽屉标题 */
  title: string;
  /** 条目列表标题 */
  listTitle: string;
  /** 返回按钮文案 */
  backText: string;
  /** 空态文案 */
  emptyText: string;
  /** 原生字段区块标题 */
  extraJsonLabel: string;
  /** 条目表格列定义 */
  columns: ExternalDataColumn[];
  /** 当前批次条目 */
  items: ExternalDataItem[];
  /** 是否正在加载 */
  loading: boolean;
}>();

const emit = defineEmits<{
  /** 关闭抽屉 */
  (e: 'close'): void;
}>();

/** 抽屉显示状态（v-model:visible，Vue 3.4+ defineModel 语法糖） */
const visible = defineModel<boolean>('visible', { required: true });

/** 带唯一行键的条目数据（同一名次 / 标题可能重复） */
const tableRows = computed(() => props.items.map((item, index) => ({
  ...item,
  _rowKey: `${index}|${String(item.id ?? '')}`,
})));

/** 打开抽屉即展开全部条目，补充字段与原生 JSON 直接铺开显示 */
const expandedRowKeys = computed<Array<string | number>>(() =>
  props.items.map((item, index) => `${index}|${String(item.id ?? '')}`),
);

/**
 * 展开区补充字段转键值列表
 * @param {ExternalDataItem} row - 当前条目
 * @returns {Array<{key: string, value: string}>} 表格未覆盖的字段名与展示值，空值统一占位
 */
const detailFields = (row: ExternalDataItem): Array<{ key: string; value: string }> =>
  EXTERNAL_DATA_DETAIL_FIELDS.map((key) => {
    const value = row[key];
    return {
      key,
      value: value === null || value === undefined || value === '' ? '—' : String(value),
    };
  });

/** 格式化 extra_json：合法 JSON 缩进展示，其余按原文显示 */
const formatExtra = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'string') {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      return value;
    }
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
};

/** 关闭抽屉并通知父级清理条目状态 */
const close = (): void => {
  visible.value = false;
  emit('close');
};
</script>

<style scoped>
@import "@/styles/scrollbar.css";

.external-data-detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.external-data-detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.external-data-detail-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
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

.external-data-thumb {
  display: block;
  width: 64px;
  height: 36px;
  object-fit: cover;
  border-radius: 4px;
}

.external-data-expanded {
  padding: 12px 16px;
  background: var(--bg-secondary);
  border-radius: 6px;
}

.external-data-fields {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 6px 18px;
  margin-bottom: 0;
}

.external-data-json-title {
  margin: 12px 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
}

.external-data-field {
  display: flex;
  gap: 10px;
  font-size: 12px;
  line-height: 1.6;
}

.external-data-field-key {
  flex: 0 0 96px;
  color: var(--text-muted);
}

.external-data-field-value {
  color: var(--text-primary);
  word-break: break-all;
}

.external-data-json {
  max-height: 360px;
  margin: 0;
  padding: 8px 10px;
  overflow: auto;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
  color: var(--text-primary);
  background: var(--bg-secondary);
  border-radius: 6px;
}
</style>
