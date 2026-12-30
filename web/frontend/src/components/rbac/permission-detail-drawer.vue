<template>
  <form-drawer
    v-model="visible"
    :t="t"
    :header="t.rbac.detailTitle"
    :footer="false"
    :close-on-overlay-click="true"
    @close="emit('close')"
  >
    <div v-if="detail">
      <div class="rbac-detail__hero">
        <div class="u-section-head">
          <h2 class="rbac-detail__title">{{ detail.label }}</h2>
          <t-tag size="small" variant="light" shape="round" :theme="isView ? 'primary' : 'default'">
            {{ typeLabel }}
          </t-tag>
        </div>
        <code class="rbac-detail__code u-code-chip">{{ detail.code }}</code>
      </div>

      <div class="rbac-detail__grid">
        <div v-for="field in fields" :key="field.label" class="u-meta-stack">
          <span class="rbac-detail__label muted-caption">{{ field.label }}</span>
          <span class="u-value-text">{{ field.value || '—' }}</span>
        </div>
      </div>

      <section class="rbac-detail__section min-w-0">
        <div class="rbac-detail__label">{{ t.rbac.colType }}</div>
        <p class="rbac-detail__hint">{{ typeDesc }}</p>
      </section>
    </div>
  </form-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import { PermissionType, type PermissionMeta } from '@/types/rbac';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 当前查看的权限详情，null 表示尚未选中 */
  detail: PermissionMeta | null;
}>();

const emit = defineEmits<{
  /** 关闭详情抽屉 */
  (e: 'close'): void;
}>();

/** 抽屉显示状态（v-model:visible，Vue 3.4+ defineModel 语法糖） */
const visible = defineModel<boolean>('visible', { required: true });

/** 是否为查看类型权限 */
const isView = computed(() => props.detail?.type === PermissionType.View);

/** 权限类型展示文案 */
const typeLabel = computed(() => {
  const t = props.t.rbac;
  return isView.value ? t.typeView : t.typeEdit;
});

/** 权限类型说明文案 */
const typeDesc = computed(() => {
  const t = props.t.rbac;
  return isView.value ? t.typeViewDesc : t.typeEditDesc;
});

/** 详情字段列表：标题随语言切换，空值由模板统一显示占位符 */
const fields = computed((): Array<{ label: string; value: string }> => {
  const detail = props.detail;
  if (!detail) return [];
  const t = props.t.rbac;
  return [
    { label: t.colPermCode, value: detail.code },
    { label: t.colType, value: typeLabel.value },
    { label: t.colName, value: detail.label },
    { label: t.fieldGroupId, value: detail.group_id },
    { label: t.fieldGroupName, value: detail.group_name },
    { label: t.colRoute, value: detail.route ?? '' },
    { label: t.colDesc, value: detail.description },
  ];
});
</script>

<style scoped>
@import "@/styles/components/rbac/permission-detail-drawer.css";
</style>
