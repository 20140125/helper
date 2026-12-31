<template>
  <form-drawer
    v-model="visible"
    :t="t"
    :header="t.rbac.userDetailTitle"
    :footer="false"
    :close-on-overlay-click="true"
    @close="emit('close')"
  >
    <div v-if="detail">
      <div class="rbac-detail__hero">
        <div class="u-section-head">
          <h2 class="rbac-detail__title">{{ emailLocal }}</h2>
          <t-tag size="small" variant="light" shape="round" :theme="detail.isSuperAdmin ? 'warning' : 'primary'">
            {{ detail.isSuperAdmin ? t.rbac.tagSuperAdmin : roleName }}
          </t-tag>
        </div>
        <code class="rbac-detail__code u-code-chip">{{ detail.email }}</code>
        <p class="rbac-detail__desc">{{ role?.description || t.rbac.noDescription }}</p>
        <span class="muted-caption">{{ t.rbac.userLastLogin(lastLoginText(detail.lastLoginAt)) }}</span>
      </div>

      <div class="rbac-detail__grid">
        <div v-for="field in fields" :key="field.label" class="u-meta-stack">
          <span class="rbac-detail__label muted-caption">{{ field.label }}</span>
          <span class="u-value-text">{{ field.value || '—' }}</span>
        </div>
      </div>

      <section class="rbac-detail__section min-w-0">
        <div class="rbac-detail__label">{{ t.rbac.permissionList }}</div>
        <permission-progress
          class="role-detail__progress"
          :count="rolePermissions.length"
          :total="allPermissions.length"
        />
        <div class="role-detail__perm-tags">
          <t-tag
            v-for="code in rolePermissions"
            :key="code"
            size="small"
            variant="light"
            theme="primary"
            :title="code"
          >
            {{ permissionLabel(code) }}
          </t-tag>
          <span v-if="rolePermissions.length === 0" class="muted-caption">—</span>
        </div>
        <p class="rbac-detail__hint">{{ t.rbac.userDetailHint }}</p>
      </section>
    </div>
  </form-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import PermissionProgress from '@/components/rbac/permission-progress.vue';
import type { RoleConfig, PermissionMeta, UserInfo } from '@/types/rbac';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 当前查看的用户详情，null 表示尚未选中 */
  detail: UserInfo | null;
  /** 角色列表（用于把角色 ID 翻译为名称、描述与权限清单） */
  roles: RoleConfig[];
  /** 权限元数据列表（用于将权限码翻译为显示名） */
  permissionMetas: PermissionMeta[];
  /** 全量权限码列表（用于进度条计数） */
  allPermissions: string[];
}>();

const emit = defineEmits<{
  /** 关闭详情抽屉 */
  (e: 'close'): void;
}>();

/** 抽屉显示状态（v-model:visible，Vue 3.4+ defineModel 语法糖） */
const visible = defineModel<boolean>('visible', { required: true });

/** 用户所属角色，未绑定时为空 */
const role = computed(() => props.roles.find((r) => r.id === props.detail?.roleId));

/** 角色显示名，未登记的 roleId 回退「未知角色」 */
const roleName = computed(() => role.value?.name ?? props.t.rbac.unknownRole);

/** 邮箱本地部分（@ 之前），抽屉主标题突出显示 */
const emailLocal = computed(() => props.detail?.email.split('@')[0] ?? '');

/** 用户所属角色的权限码列表 */
const rolePermissions = computed(() => role.value?.permissions ?? []);

/** 详情字段列表：标题随语言切换，空值由模板统一显示占位符 */
const fields = computed((): Array<{ label: string; value: string }> => {
  const detail = props.detail;
  if (!detail) return [];
  const t = props.t.rbac;
  return [
    { label: t.fieldEmail, value: detail.email },
    { label: t.fieldRole, value: roleName.value },
    { label: t.fieldRoleId, value: detail.roleId },
    { label: t.fieldFirstLogin, value: lastLoginText(detail.firstLoginAt) },
    { label: t.fieldLastLogin, value: lastLoginText(detail.lastLoginAt) },
  ];
});

/** 权限码 → 显示名，未登记的码原样展示 */
const permissionLabel = (code: string): string =>
  props.permissionMetas.find((m) => m.code === code)?.label ?? code;

/** 时间戳去掉秒级噪音，空值显示占位符 */
const lastLoginText = (value: string): string => {
  if (!value) return '—';
  return value.length > 16 ? value.slice(0, 16) : value;
};
</script>

<style scoped>
@import "@/styles/components/rbac/role-detail-drawer.css";
</style>
