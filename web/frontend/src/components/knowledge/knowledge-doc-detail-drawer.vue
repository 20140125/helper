<template>
  <form-drawer
    v-model="visible"
    :t="t"
    :header="t.knowledgeBase.docDetailTitle"
    :footer="false"
    :close-on-overlay-click="true"
    @close="emit('close')"
  >
    <div v-if="detail">
      <div class="knowledge-detail__hero">
        <div class="u-section-head">
          <h2 class="knowledge-detail__title">{{ detail.name }}</h2>
          <t-tag size="small" variant="light" shape="round" :theme="detail.readonly ? 'warning' : 'primary'">
            {{ detail.readonly ? t.knowledgeBase.typeSystem : t.knowledgeBase.typeUser }}
          </t-tag>
        </div>
        <code class="knowledge-detail__code u-code-chip">{{ detail.path }}</code>
      </div>

      <div class="knowledge-detail__grid">
        <div v-for="field in fields" :key="field.label" class="u-meta-stack">
          <span class="knowledge-detail__label muted-caption">{{ field.label }}</span>
          <span class="u-value-text">{{ field.value || '—' }}</span>
        </div>
      </div>

      <section class="knowledge-detail__section min-w-0">
        <div class="knowledge-detail__label">{{ t.knowledgeBase.docContentTitle }}</div>
        <loading-spinner v-if="loading" :t="t" :center="true" />
        <div v-else class="knowledge-detail__content u-drawer-content-scroll custom-scrollbar">
          <markdown-preview :t="t" :content="content" />
        </div>
      </section>
    </div>
  </form-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import LoadingSpinner from '@/components/common/loading-spinner.vue';
import MarkdownPreview from '@/components/common/markdown-preview.vue';
import type { KnowledgeDoc } from '@/types/knowledge';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 当前查看的文档详情，null 表示尚未选中 */
  detail: KnowledgeDoc | null;
  /** 文档 Markdown 正文（由父组件按路径异步读取） */
  content: string;
  /** 正文是否读取中 */
  loading: boolean;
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
  const t = props.t.knowledgeBase;
  return [
    { label: t.colName, value: detail.name },
    { label: t.colType, value: detail.readonly ? t.typeSystem : t.typeUser },
    { label: t.fieldSourceDir, value: detail.source_dir },
    { label: t.colPath, value: detail.path },
    { label: t.colSize, value: detail.sizeText ?? '' },
    { label: t.colUpdatedAt, value: detail.updated_at },
  ];
});
</script>

<style scoped>
@import "@/styles/components/knowledge/knowledge-doc-detail-drawer.css";
</style>
