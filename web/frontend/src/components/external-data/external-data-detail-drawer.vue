<template>
  <t-drawer
    v-model:visible="visible"
    :header="t.externalData.detailTitle"
    :footer="false"
    size="72%"
    attach="body"
    @close="emit('close')"
  >
    <div class="external-data-detail">
      <div v-if="batchMeta.length > 0" class="external-data-meta">
        <div v-for="meta in batchMeta" :key="meta.label" class="external-data-meta-item">
          <span class="external-data-meta-label">{{ meta.label }}</span>
          <span class="external-data-meta-value" :title="meta.value">{{ meta.value }}</span>
        </div>
      </div>

      <div class="external-data-section-head">
        <span class="external-data-section-title">{{ t.externalData.itemListTitle }}</span>
        <span class="external-data-section-count">{{ t.externalData.totalLabel }} {{ items.length }}</span>
      </div>

      <div v-if="items.length === 0 && !loading" class="external-data-empty">
        <t-icon name="info-circle" size="24px" />
        <span>{{ t.externalData.empty }}</span>
      </div>
      <div v-else class="external-data-table-wrap">
        <t-table
          :data="tableRows"
          :columns="columns"
          row-key="_rowKey"
          hover
          stripe
          size="small"
          :loading="loading"
          :expanded-row-keys="expandedRowKeys"
          :expand-icon="false"
          @row-click="onRowClick"
        >
          <template #rank_no="{ row }">
            <span v-if="row.rank_no" class="external-data-rank">#{{ row.rank_no }}</span>
            <span v-else class="external-data-placeholder">—</span>
          </template>
          <template #title="{ row }">
            <span class="external-data-title" :title="row.title ?? ''">{{ row.title || '—' }}</span>
          </template>
          <template #subtitle="{ row }">
            <span class="external-data-subtitle" :title="row.subtitle ?? ''">{{ row.subtitle || '—' }}</span>
          </template>
          <template #image_url="{ row }">
            <t-image-viewer v-if="row.image_url" :images="[String(row.image_url)]">
              <template #trigger="{ open }">
                <img
                  class="external-data-thumb"
                  :src="row.image_url"
                  :alt="row.title ?? ''"
                  :title="t.common.preview"
                  loading="lazy"
                  @click.stop="open()"
                />
              </template>
            </t-image-viewer>
            <span v-else class="external-data-image-empty"><t-icon name="image" size="16px" /></span>
          </template>
          <template #value_text="{ row }">
            <span class="external-data-value">{{ row.value_text ?? row.value_num ?? '—' }}</span>
          </template>
          <template #trend="{ row }">
            <span class="external-data-trend" :class="trendClass(row.trend)">{{ trendSymbol(row.trend) }}</span>
          </template>
          <template #operation="{ row }">
            <t-button size="small" variant="text" theme="primary" @click.stop="toggleRow(row._rowKey)">
              {{ expandedKey === row._rowKey ? t.common.close : t.externalData.viewBtn }}
            </t-button>
          </template>
          <template #expandedRow="{ row }">
            <div class="external-data-detail-card" @click.stop>
              <div class="external-data-detail-card-head">
                <div class="external-data-detail-card-title">
                  <span class="external-data-rank">#{{ row.rank_no || '—' }}</span>
                  <span class="external-data-detail-card-name" :title="row.title ?? ''">
                    {{ row.title || t.common.unknown }}
                  </span>
                </div>
                <t-button
                  variant="text"
                  size="small"
                  :title="t.common.close"
                  :aria-label="t.common.close"
                  @click="closeDetail"
                >
                  <template #icon><t-icon name="close" /></template>
                </t-button>
              </div>

              <div class="external-data-field-grid">
                <div v-for="field in detailFields(row)" :key="field.key" class="external-data-field">
                  <span class="external-data-field-key">{{ field.key }}</span>
                  <a
                    v-if="field.key === 'item_url' && isUrl(field.value)"
                    class="external-data-link"
                    :href="field.value"
                    target="_blank"
                    rel="noopener noreferrer"
                  >{{ field.value }}</a>
                  <t-tag v-else-if="field.key === 'item_type' && field.value !== '—'" variant="light" size="small">
                    {{ field.value }}
                  </t-tag>
                  <span v-else class="external-data-field-value" :title="field.value">{{ field.value }}</span>
                </div>
              </div>

              <div v-if="formatExtra(row.extra_json)" class="external-data-raw">
                <div class="external-data-raw-head">
                  <span class="external-data-raw-title">{{ t.externalData.extraJsonLabel }}</span>
                  <div class="external-data-raw-tools">
                    <t-radio-group v-model="rawTab" variant="default-filled" size="small">
                      <t-radio-button value="json">{{ t.externalData.tabJson }}</t-radio-button>
                      <t-radio-button value="markdown">{{ t.externalData.tabMarkdown }}</t-radio-button>
                    </t-radio-group>
                    <t-button
                      variant="text"
                      size="small"
                      class="app-icon-btn"
                      :title="t.common.copy"
                      :aria-label="t.common.copy"
                      @click="copyExtra(row)"
                    >
                      <template #icon><t-icon name="file-copy" /></template>
                    </t-button>
                  </div>
                </div>
                <pre v-if="rawTab === 'json'" class="external-data-json custom-scrollbar">{{ formatExtra(row.extra_json) }}</pre>
                <div v-else class="external-data-md custom-scrollbar">
                  <markdown-preview :t="t" :content="extraMarkdown(row)" />
                </div>
              </div>
            </div>
          </template>
        </t-table>
      </div>
    </div>
  </t-drawer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import MarkdownPreview from '@/components/common/markdown-preview.vue';
import { EXTERNAL_DATA_DETAIL_FIELDS } from '@/constants/external-data';
import { jsonToMarkdown } from '@/utils/external-data';
import { writeClipboard } from '@/utils/clipboard';
import type { Locale } from '@/types/locale';
import type { ExternalDataBatch, ExternalDataColumn, ExternalDataItem } from '@/types/external-data';

/** 表格行（附加唯一行键，避免同名次 / 标题冲突） */
interface ItemTableRow extends ExternalDataItem {
  /** 唯一行键 */
  _rowKey: string;
}

const props = defineProps<{
  /** 语言包，提供抽屉内全部文案 */
  t: Locale;
  /** 条目表格列定义 */
  columns: ExternalDataColumn[];
  /** 当前批次条目 */
  items: ExternalDataItem[];
  /** 当前批次上下文 */
  batch: ExternalDataBatch | null;
  /** 是否正在加载 */
  loading: boolean;
}>();

const emit = defineEmits<{
  /** 关闭抽屉 */
  (e: 'close'): void;
}>();

/** 抽屉显示状态（v-model:visible，Vue 3.4+ defineModel 语法糖） */
const visible = defineModel<boolean>('visible', { required: true });

/** 当前展开的条目行键，空串表示全部收起 */
const expandedKey = ref('');

/** 受控展开行：一次只展开一条，避免整屏重复信息 */
const expandedRowKeys = computed<Array<string | number>>(() =>
  expandedKey.value ? [expandedKey.value] : [],
);

/** 带唯一行键的条目数据 */
const tableRows = computed<ItemTableRow[]>(() => props.items.map((item, index) => ({
  ...item,
  _rowKey: `${index}|${String(item.id ?? '')}`,
})));

/** 批次上下文摘要，标签全部复用既有列标题文案 */
const batchMeta = computed<Array<{ label: string; value: string }>>(() => {
  const batch = props.batch;
  if (!batch) return [];
  const t = props.t.externalData;
  return [
    { label: t.colSource, value: batch.source },
    { label: t.colChannel, value: batch.channel },
    { label: t.colSlot, value: batch.slot },
    { label: t.colFetchedAt, value: String(batch.fetched_at ?? '') },
    { label: t.colItemCount, value: String(batch.item_count) },
  ];
});

/** 切换批次时收起详情，避免展开区指向旧数据 */
watch(() => props.items, () => { expandedKey.value = ''; });

/** 点击行或操作按钮切换详情 */
const toggleRow = (key: string): void => {
  expandedKey.value = expandedKey.value === key ? '' : key;
};

/** 收起详情 */
const closeDetail = (): void => { expandedKey.value = ''; };

/** TDesign 行点击事件 */
const onRowClick = (context: { row: ItemTableRow }): void => toggleRow(context.row._rowKey);

/** 趋势数值转符号 */
const trendSymbol = (value: number | null | undefined): string => {
  if (value === 1) return '↑';
  if (value === -1) return '↓';
  return '—';
};

/** 趋势数值转配色类名 */
const trendClass = (value: number | null | undefined): string => {
  if (value === 1) return 'external-data-trend--up';
  if (value === -1) return 'external-data-trend--down';
  return 'external-data-trend--flat';
};

/** 判断字段值是否为可跳转 URL */
const isUrl = (value: string): boolean => /^https?:\/\//i.test(value);

/**
 * 展开区补充字段转键值列表
 * @param {ItemTableRow} row - 当前条目
 * @returns {Array<{key: string, value: string}>} 表格未覆盖的字段名与展示值，空值统一占位
 */
const detailFields = (row: ItemTableRow): Array<{ key: string; value: string }> =>
  EXTERNAL_DATA_DETAIL_FIELDS.map((key) => {
    const value = row[key];
    return {
      key,
      value: value === null || value === undefined || value === '' ? '—' : String(value),
    };
  });

/** 原生字段面板：json=缩进源码，markdown=结构化预览 */
const rawTab = ref<'json' | 'markdown'>('json');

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

/** 原生字段转 Markdown；非法 JSON 退回纯文本代码块 */
const extraMarkdown = (row: ItemTableRow): string => {
  const body = formatExtra(row.extra_json);
  const markdown = jsonToMarkdown(body, props.t.externalData.truncatedHint);
  if (markdown !== null) return markdown;
  return `> ${props.t.externalData.previewNotJson}\n\n\`\`\`text\n${body}\n\`\`\``;
};

/** 复制当前条目的原生字段内容（与当前视图一致） */
const copyExtra = async (row: ItemTableRow): Promise<void> => {
  const text = rawTab.value === 'markdown' ? extraMarkdown(row) : formatExtra(row.extra_json);
  const ok = await writeClipboard(text);
  if (ok) MessagePlugin.success(props.t.playground.copiedToClipboard || props.t.common.success);
  else MessagePlugin.error(props.t.playground.copyFailedManual || props.t.common.failed);
};
</script>

<style scoped>
@import "@/styles/scrollbar.css";

.external-data-detail {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding-bottom: 8px;
}

.external-data-meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px 20px;
  padding: 14px 18px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 10px;
}

.external-data-meta-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.external-data-meta-label {
  font-size: 11px;
  color: var(--text-muted);
}

.external-data-meta-value {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  word-break: break-all;
}

.external-data-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.external-data-section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
}

.external-data-section-title::before {
  content: "";
  width: 3px;
  height: 14px;
  border-radius: 2px;
  background: var(--accent-primary);
}

.external-data-section-count {
  font-size: 12px;
  color: var(--text-muted);
}

.external-data-table-wrap {
  width: 100%;
  overflow-x: auto;
  border: 1px solid var(--border-color);
  border-radius: 10px;
}

.external-data-rank {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  height: 22px;
  padding: 0 6px;
  font-size: 11px;
  font-weight: 600;
  color: var(--accent-primary);
  background: rgba(99, 102, 241, 0.12);
  border-radius: 6px;
}

.external-data-placeholder {
  color: var(--text-muted);
}

.external-data-title {
  display: block;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.external-data-subtitle {
  display: block;
  overflow: hidden;
  font-size: 12px;
  color: var(--text-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.external-data-thumb {
  display: block;
  width: 56px;
  height: 32px;
  object-fit: cover;
  border: 1px solid var(--border-color);
  border-radius: 5px;
  cursor: zoom-in;
}

.external-data-image-empty {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 32px;
  color: var(--text-muted);
  background: var(--bg-secondary);
  border: 1px dashed var(--border-color);
  border-radius: 5px;
}

.external-data-value {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
}

.external-data-trend {
  font-size: 14px;
  font-weight: 600;
}

.external-data-trend--up {
  color: var(--accent-green);
}

.external-data-trend--down {
  color: var(--accent-red);
}

.external-data-trend--flat {
  color: var(--text-muted);
}

.external-data-detail-card {
  margin: 6px 0 10px;
  padding: 16px 18px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-left: 3px solid var(--accent-primary);
  border-radius: 10px;
}

.external-data-detail-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--border-color);
}

.external-data-detail-card-title {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.external-data-detail-card-name {
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.external-data-field-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 10px 20px;
}

.external-data-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.external-data-field-key {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: var(--text-muted);
}

.external-data-field-value {
  font-size: 13px;
  color: var(--text-primary);
  word-break: break-all;
}

.external-data-link {
  font-size: 13px;
  color: var(--accent-primary);
  text-decoration: none;
  word-break: break-all;
}

.external-data-link:hover {
  text-decoration: underline;
}

.external-data-raw {
  padding-top: 14px;
  margin-top: 16px;
  border-top: 1px solid var(--border-color);
}

.external-data-raw-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 8px;
}

.external-data-raw-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}

.external-data-raw-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}

.external-data-json {
  max-height: 260px;
  padding: 12px 14px;
  margin: 0;
  overflow: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-all;
  color: var(--log-code-color);
  background: var(--log-code-bg);
  border: 1px solid var(--border-color);
  border-radius: 8px;
}

.external-data-md {
  max-height: 260px;
  padding: 12px 14px;
  overflow: auto;
  color: var(--text-primary);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 8px;
}

.external-data-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 200px;
  font-size: 13px;
  color: var(--text-muted);
}

@media (max-width: 768px) {
  .external-data-meta {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .external-data-field-grid {
    grid-template-columns: 1fr;
  }
}
</style>
