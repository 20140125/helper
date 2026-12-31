<template>
  <form-drawer
    v-model="visible"
    :t="t"
    :header="t.apiManagement.categoryDetailTitle"
    :footer="false"
    :close-on-overlay-click="true"
    @close="emit('close')"
  >
    <div v-if="detail">
      <div class="api-detail__hero">
        <div class="u-section-head">
          <h2 class="api-detail__title">{{ detail.name }}</h2>
        </div>
        <code class="api-detail__code u-code-chip">{{ detail.category_key }}</code>
        <p class="api-detail__desc">{{ detail.description || '—' }}</p>
        <span class="muted-caption">{{ t.apiManagement.changeViaJarvis }}</span>
      </div>

      <div class="api-detail__grid">
        <div v-for="field in fields" :key="field.label" class="u-meta-stack">
          <span class="api-detail__label muted-caption">{{ field.label }}</span>
          <span class="u-value-text">{{ field.value || '—' }}</span>
        </div>
      </div>

      <section class="api-detail__section min-w-0">
        <div class="u-section-head">
          <div class="api-detail__label">{{ t.apiManagement.categoryApisTitle }}</div>
          <span class="muted-caption">{{ t.common.totalCount(items.length) }}</span>
        </div>
        <empty-state
          v-if="!itemsLoading && items.length === 0"
          icon="api"
          :text="t.apiManagement.noApis"
        />
        <t-table
          v-else
          class="api-detail__table"
          :data="items"
          :columns="columns"
          :loading="itemsLoading"
          row-key="item_key"
          size="small"
          hover
          stripe
        >
          <template #method="{ row }">
            <t-tag :theme="METHOD_THEME[row.method]" variant="light" size="small">
              {{ row.method }}
            </t-tag>
          </template>
          <template #enabled="{ row }">
            <t-tag :theme="row.enabled ? 'success' : 'warning'" variant="light" size="small">
              {{ row.enabled ? t.apiManagement.tagEnabled : t.apiManagement.tagDisabled }}
            </t-tag>
          </template>
        </t-table>
      </section>
    </div>
  </form-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import EmptyState from '@/components/common/empty-state.vue';
import { METHOD_THEME } from '@/constants/api-management';
import type { ApiCategory, ApiItem } from '@/types/api-management';
import type { TableColumn } from '@/types/table';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 文案集合（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 当前查看的分类，null 表示尚未选中 */
  detail: ApiCategory | null;
  /** 该分类下的接口列表 */
  items: ApiItem[];
  /** 抽屉内接口列表的列配置 */
  columns: TableColumn[];
  /** 接口列表加载状态 */
  itemsLoading: boolean;
}>();

const emit = defineEmits<{
  /** 关闭详情抽屉 */
  (e: 'close'): void;
}>();

/** 抽屉显示状态（v-model:visible，Vue 3.4+ defineModel 语法糖） */
const visible = defineModel<boolean>('visible', { required: true });

/** 详情字段列表：标题随语言切换，空值由模板统一显示占位符 */
const fields = computed((): Array<{ label: string; value: string }> => {
  const detail = props.detail;
  if (!detail) return [];
  const t = props.t.apiManagement;
  return [
    { label: t.fieldCategoryKey, value: detail.category_key },
    { label: t.colName, value: detail.name },
    { label: t.colDescription, value: detail.description },
    { label: t.colcreated_at, value: detail.created_at },
    { label: t.fieldUpdatedAt, value: detail.updated_at },
  ];
});
</script>

<style scoped>
@import "@/styles/components/api-management/api-item-detail-drawer.css";
</style>
