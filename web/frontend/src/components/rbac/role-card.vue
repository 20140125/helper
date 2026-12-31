<template>
  <entity-card-layout
    :title="role.name"
    :locked="isLocked"
    :locked-text="t.rbac.superAdminLocked"
    @click="$emit('view')"
  >
    <template #avatar>
      <t-icon name="user-setting" size="18px" />
    </template>

    <template #tag>
      <t-tag
        class="entity-card__tag"
        size="small"
        variant="light"
        :theme="role.builtin ? 'warning' : 'primary'"
      >
        {{ role.builtin ? t.rbac.tagBuiltin : t.rbac.tagCustom }}
      </t-tag>
    </template>

    <!-- 信息区：描述 / 权限覆盖率 / 权限列表 / 更新时间 -->
    <template #meta>
      <div class="entity-card__meta-row" :title="role.description || t.rbac.noDescription">
        <t-icon name="info-circle" size="14px" />
        <span>{{ role.description || t.rbac.noDescription }}</span>
      </div>

      <permission-progress
        :count="role.permissions.length"
        :total="totalPermissions"
      />

      <div class="entity-card__meta-row">
        <t-icon name="user-setting" size="14px" />
        <span>{{ t.rbac.permissionList }}</span>
      </div>

      <div class="role-card__perm-tags">
        <t-tag
          v-for="perm in displayPermissions"
          :key="perm"
          size="small"
          variant="light"
          theme="primary"
        >
          {{ getPermissionLabel(perm) }}
        </t-tag>
        <t-tag
          v-if="role.permissions.length > maxDisplayCount"
          size="small"
          variant="outline"
          style="color: var(--text-muted);"
        >
          +{{ role.permissions.length - maxDisplayCount }}
        </t-tag>
      </div>

      <div class="entity-card__meta-row">
        <t-icon name="time" size="14px" />
        <span>{{ t.rbac.updatedAt(role.updated_at) }}</span>
      </div>
    </template>
  </entity-card-layout>
</template>

<script setup lang="ts">
import EntityCardLayout from '@/components/common/entity-card-layout.vue';
import PermissionProgress from '@/components/rbac/permission-progress.vue';
import { computed } from 'vue';
import type { Locale } from '@/types/locale';
import type { RoleConfig, PermissionMeta } from '@/types/rbac';

const props = defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 角色配置 */
  role: RoleConfig;
  /** 权限元数据列表（用于将权限码翻译为显示名） */
  permissionMetas: PermissionMeta[];
  /** 全量权限数量（用于进度条计数） */
  totalPermissions: number;
}>();

defineEmits<{
  /** 点击卡片查看当前角色详情 */
  (e: 'view'): void;
}>();

const maxDisplayCount = 8;

/** 是否为系统超管角色（唯一不可修改的内置角色） */
const isLocked = computed(() => props.role.id === 'super_admin');

const displayPermissions = computed(() =>
  props.role.permissions.slice(0, maxDisplayCount),
);

const getPermissionLabel = (code: string): string => {
  return props.permissionMetas.find((m) => m.code === code)?.label ?? code;
};
</script>

<style scoped>
@import "@/styles/components/rbac/role-card.css";
</style>
