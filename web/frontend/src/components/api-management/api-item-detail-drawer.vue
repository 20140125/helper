<template>
  <form-drawer
    v-model="visible"
    :t="t"
    :header="t.apiManagement.apiDetailTitle"
    :footer="false"
    :close-on-overlay-click="true"
    @close="emit('close')"
  >
    <div v-if="detail">
      <div class="api-detail__hero">
        <div class="u-section-head">
          <h2 class="api-detail__title">{{ detail.name }}</h2>
          <t-tag size="small" variant="light" shape="round" :theme="detail.enabled ? 'success' : 'warning'">
            {{ detail.enabled ? t.apiManagement.tagEnabled : t.apiManagement.tagDisabled }}
          </t-tag>
        </div>
        <code class="api-detail__code u-code-chip">{{ detail.item_key }}</code>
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
        <div class="api-detail__label">{{ t.apiManagement.docSummary }}</div>
        <div v-if="detail.doc_markdown?.trim()" class="api-detail__doc u-drawer-content-scroll custom-scrollbar">
          <markdown-preview :t="t" :content="detail.doc_markdown" />
        </div>
        <span v-else class="muted-caption">{{ t.apiManagement.docEmpty }}</span>
      </section>
    </div>
  </form-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import MarkdownPreview from '@/components/common/markdown-preview.vue';
import type { ApiItem } from '@/types/api-management';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 文案集合（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 当前查看的接口条目，null 表示尚未选中 */
  detail: ApiItem | null;
  /** 分类名称映射（把 category_id 翻译为分类名） */
  categoryNameMap: Record<string, string>;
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
    { label: t.colItemKey, value: detail.item_key },
    { label: t.colCategory, value: props.categoryNameMap[detail.category_id] || detail.category_id },
    { label: t.colMethod, value: detail.method },
    { label: t.colPath, value: detail.path },
    { label: t.colEnabled, value: detail.enabled ? t.tagEnabled : t.tagDisabled },
    { label: t.colcreated_at, value: detail.created_at },
    { label: t.fieldUpdatedAt, value: detail.updated_at },
  ];
});
</script>

<style scoped>
@import "@/styles/components/api-management/api-item-detail-drawer.css";
</style>
