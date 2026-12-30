<template>
  <form-drawer
    v-model="visible"
    :t="t"
    :header="t.rbac.roleDetailTitle"
    :footer="false"
    :close-on-overlay-click="true"
    @close="emit('close')"
  >
    <div v-if="detail">
      <div class="rbac-detail__hero">
        <div class="u-section-head">
          <h2 class="rbac-detail__title">{{ detail.name }}</h2>
          <t-tag size="small" variant="light" shape="round" :theme="detail.builtin ? 'warning' : 'primary'">
            {{ detail.builtin ? t.rbac.tagBuiltin : t.rbac.tagCustom }}
          </t-tag>
        </div>
        <code class="rbac-detail__code u-code-chip">{{ detail.id }}</code>
        <p class="rbac-detail__desc">{{ detail.description || t.rbac.noDescription }}</p>
        <span class="muted-caption">{{ t.rbac.updatedAt(detail.updated_at) }}</span>
      </div>

      <div class="rbac-detail__grid">
        <div v-for="field in fields" :key="field.label" class="u-meta-stack">
          <span class="rbac-detail__label muted-caption">{{ field.label }}</span>
          <span class="u-value-text">{{ field.value || '—' }}</span>
        </div>
      </div>

      <section class="rbac-detail__section min-w-0">
        <div class="rbac-detail__label">{{ t.rbac.permissionList }}</div>
        <div class="role-detail__progress flex items-center gap-2">
          <div class="role-detail__progress-track">
            <div class="role-detail__progress-fill" :style="{ width: permissionPercent + '%' }" />
          </div>
          <span class="role-detail__progress-count">{{ detail.permissions.length }} / {{ allPermissions.length }}</span>
        </div>
        <div class="role-detail__perm-tags">
          <t-tag
            v-for="code in detail.permissions"
            :key="code"
            size="small"
            variant="light"
            theme="primary"
            :title="code"
          >
            {{ permissionLabel(code) }}
          </t-tag>
          <span v-if="detail.permissions.length === 0" class="muted-caption">—</span>
        </div>
      </section>
    </div>
  </form-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import type { RoleConfig, PermissionMeta } from '@/types/rbac';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 当前查看的角色详情，null 表示尚未选中 */
  detail: RoleConfig | null;
  /** 权限元数据列表（用于将权限码翻译为显示名） */
  permissionMetas: PermissionMeta[];
  /** 全量权限码列表（用于计算覆盖率） */
  allPermissions: string[];
}>();

const emit = defineEmits<{
  /** 关闭详情抽屉 */
  (e: 'close'): void;
}>();

/** 抽屉显示状态（v-model:visible，Vue 3.4+ defineModel 语法糖） */
const visible = defineModel<boolean>('visible', { required: true });

/** 权限占比百分比 */
const permissionPercent = computed(() => {
  if (!props.detail || props.allPermissions.length === 0) return 0;
  return Math.round((props.detail.permissions.length / props.allPermissions.length) * 100);
});

/** 详情字段列表：标题随语言切换，空值由模板统一显示占位符 */
const fields = computed((): Array<{ label: string; value: string }> => {
  const detail = props.detail;
  if (!detail) return [];
  const t = props.t.rbac;
  return [
    { label: t.fieldRoleId, value: detail.id },
    { label: t.colType, value: detail.builtin ? t.tagBuiltin : t.tagCustom },
    { label: t.colDesc, value: detail.description },
    { label: t.fieldCreatedAt, value: detail.created_at },
  ];
});

/** 权限码 → 显示名，未登记的码原样展示 */
const permissionLabel = (code: string): string =>
  props.permissionMetas.find((m) => m.code === code)?.label ?? code;
</script>

<style scoped>
@import "@/styles/components/rbac/role-detail-drawer.css";
</style>
