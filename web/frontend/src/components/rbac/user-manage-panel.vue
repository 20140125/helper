<template>
  <card-panel :title="t.rbac.userList" icon="user">
    <template #title-extra>
      <span class="entity-panel__count">{{ t.rbac.userCount(users.length) }}</span>
    </template>

    <!-- 空态：明确说明没有数据，不渲染空网格 -->
    <div v-if="users.length === 0" class="entity-panel__empty">
      <t-icon name="user" size="40px" />
      <p class="text-sm">{{ t.rbac.noUsers }}</p>
    </div>

    <!-- 用户卡片网格：小屏 1 列 / 中屏 2 列 / 大屏 4 列 -->
    <div v-else class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
      <entity-card-layout
        v-for="user in users"
        :key="user.email"
        :title="user.email"
        :locked="user.isSuperAdmin"
        :locked-text="t.rbac.superAdminLocked"
        @click="$emit('viewUser', user)"
      >
        <template #avatar>{{ user.email.charAt(0).toUpperCase() }}</template>

        <template #title>
          <span class="entity-card__title-strong">{{ emailLocal(user.email) }}</span><span class="entity-card__title-muted">{{ emailDomain(user.email) }}</span>
        </template>

        <template #tag>
          <t-tag
            class="entity-card__tag"
            size="small"
            variant="light"
            :theme="user.isSuperAdmin ? 'warning' : 'primary'"
            :title="t.rbac.userRole(getRoleName(user.roleId))"
          >
            {{ getRoleName(user.roleId) }}
          </t-tag>
        </template>

        <template #meta>
          <div class="entity-card__meta-row" :title="user.lastLoginAt">
            <t-icon name="time" size="14px" />
            <span>{{ t.rbac.userLastLogin(lastLoginText(user.lastLoginAt)) }}</span>
          </div>

          <!-- 卡片外层直接展示角色权限覆盖率，不必点开详情抽屉才知道权限多寡 -->
          <permission-progress
            :count="rolePermissionCount(user.roleId)"
            :total="allPermissions.length"
          />
        </template>

      </entity-card-layout>
    </div>
  </card-panel>
</template>

<script setup lang="ts">
import EntityCardLayout from '@/components/common/entity-card-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import PermissionProgress from '@/components/rbac/permission-progress.vue';
import type { RoleConfig, UserInfo } from '@/types/rbac';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 用户列表 */
  users: UserInfo[];
  /** 角色列表（用于取用户所属角色的权限数量） */
  roles: RoleConfig[];
  /** 全量权限码列表（用于计算权限覆盖率） */
  allPermissions: string[];
  /** 通过 roleId 取角色显示名 */
  getRoleName: (roleId: string) => string;
}>();

defineEmits<{
  /** 点击用户卡片查看详情，参数为目标用户 */
  (e: 'viewUser', user: UserInfo): void;
}>();

/**
 * 用户所属角色的权限数量，角色未登记时按 0 处理
 * @param {string} roleId - 角色 ID
 * @returns {number} 权限数量
 */
const rolePermissionCount = (roleId: string): number =>
  props.roles.find((r) => r.id === roleId)?.permissions.length ?? 0;

/**
 * 取邮箱本地部分（@ 之前），在卡片主标题中突出显示
 * @param {string} email - 用户邮箱
 * @returns {string} 邮箱本地部分
 */
const emailLocal = (email: string): string => email.split('@')[0] ?? email;

/**
 * 取邮箱域名（含 @），弱化显示以降低重复信息干扰
 * @param {string} email - 用户邮箱
 * @returns {string} 形如 @domain.com 的域名部分
 */
const emailDomain = (email: string): string => {
  const at = email.indexOf('@');
  return at === -1 ? '' : email.slice(at);
};

/**
 * 卡片内最近登录时间：去掉秒级噪音，从未登录显示占位符
 * @param {string} value - 后端返回的 yyyy-MM-dd HH:mm:ss 文本
 * @returns {string} 卡片展示用时间文本
 */
const lastLoginText = (value: string): string => {
  if (!value) return '—';
  return value.length > 16 ? value.slice(0, 16) : value;
};
</script>
