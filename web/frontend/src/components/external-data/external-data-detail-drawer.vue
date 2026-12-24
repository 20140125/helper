<template>
  <form-drawer
    v-model="visible"
    :t="t"
    :header="t.externalData.detailTitle"
    :footer="false"
    :close-on-overlay-click="true"
    @close="emit('close')"
  >
    <div class="external-data-detail">
      <div v-if="batchMeta.length > 0" class="external-data-meta">
        <div v-for="meta in batchMeta" :key="meta.label" class="external-data-meta-item u-meta-stack">
          <span class="external-data-meta-label u-meta-caption">{{ meta.label }}</span>
          <span class="external-data-meta-value" :title="meta.value">{{ meta.value }}</span>
        </div>
      </div>

      <div class="external-data-section-head u-section-head">
        <span class="external-data-section-title">{{ t.externalData.itemListTitle }}</span>
        <span class="external-data-section-count muted-caption">{{ t.externalData.totalLabel }} {{ items.length }}</span>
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
            <span v-else class="external-data-placeholder u-text-muted">—</span>
          </template>
          <template #title="{ row }">
            <span class="external-data-title" :title="row.title ?? ''">{{ row.title || '—' }}</span>
          </template>
          <template #subtitle="{ row }">
            <span class="external-data-subtitle" :title="row.subtitle ?? ''">{{ row.subtitle || '—' }}</span>
          </template>
          <template #image_url="{ row }">
            <!-- 榜单图片多来自外部 CDN（如 i0.hdslb.com），带本站 Referer 会被防盗链判 403，缩略图与大图预览都不发送 Referer -->
            <t-image-viewer
              v-if="row.image_url"
              :images="[String(row.image_url)]"
              image-referrerpolicy="no-referrer"
            >
              <template #trigger="{ open }">
                <img
                  class="external-data-thumb"
                  :src="row.image_url"
                  :alt="row.title ?? ''"
                  :title="t.common.preview"
                  referrerpolicy="no-referrer"
                  loading="lazy"
                  @click.stop="open()"
                />
              </template>
            </t-image-viewer>
            <span v-else class="external-data-image-empty"><t-icon name="image" size="16px" /></span>
          </template>
          <template #value_text="{ row }">
            <span class="external-data-value u-section-title">{{ row.value_text ?? row.value_num ?? '—' }}</span>
          </template>
          <template #trend="{ row }">
            <span class="external-data-trend" :class="trendClass(row.trend)">{{ trendSymbol(row.trend) }}</span>
          </template>
          <template #actions="{ row }">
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
                <div v-for="field in detailFields(row)" :key="field.key" class="external-data-field u-meta-stack">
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
                  <span v-else class="external-data-field-value u-value-text" :title="field.value">{{ field.value }}</span>
                </div>
              </div>

              <div v-if="formatExtra(row.extra_json)" class="external-data-raw">
                <div class="external-data-raw-head">
                  <span class="external-data-raw-title">{{ t.externalData.extraJsonLabel }}</span>
                  <div class="external-data-raw-tools flex items-center gap-2">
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
  </form-drawer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import MarkdownPreview from '@/components/common/markdown-preview.vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import { EXTERNAL_DATA_DETAIL_FIELDS } from '@/constants/external-data';
import { jsonToMarkdown } from '@/utils/external-data';
import { writeClipboard } from '@/utils/clipboard';
import { formatExternalSlot, prettifyJson } from '@/utils/format';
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
    { label: t.colSlot, value: formatExternalSlot(batch.slot) },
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
    return prettifyJson(value) ?? value;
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
@import "@/styles/components/external-data/external-data-detail-drawer.css";
</style>
