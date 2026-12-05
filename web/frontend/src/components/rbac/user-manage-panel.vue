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
        </template>

        <template #actions>
          <div class="entity-card__action" :title="canEditUser(user) ? '' : t.menu.forbidden">
            <t-button
              variant="outline"
              theme="primary"
              size="small"
              block
              :disabled="!canEditUser(user)"
              :aria-label="`${t.rbac.editUserRole} - ${user.email}`"
              @click="$emit('editUserRole', user)"
            >
              <template #icon><t-icon name="edit" /></template>
              {{ t.rbac.editUserRole }}
            </t-button>
          </div>
        </template>
      </entity-card-layout>
    </div>
  </card-panel>
</template>

<script setup lang="ts">
import EntityCardLayout from '@/components/common/entity-card-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import type { UserInfo } from '@/types/rbac';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 用户列表 */
  users: UserInfo[];
  /** 当前用户是否为超管 */
  isSuperAdmin: boolean;
  /** 是否允许编辑 */
  canEdit: boolean;
  /** 通过 roleId 取角色显示名 */
  getRoleName: (roleId: string) => string;
}>();

defineEmits<{
  /** 编辑用户角色，参数为目标用户 */
  (e: 'editUserRole', user: UserInfo): void;
}>();

/**
 * 是否可修改该用户角色
 * @param {UserInfo} user - 目标用户
 * @returns {boolean} 需同时具备超管身份与编辑权限，且目标不是系统超管
 * @description 系统超管的角色由后端锁定，任何账号都不可修改
 */
const canEditUser = (user: UserInfo): boolean =>
  props.isSuperAdmin && props.canEdit && !user.isSuperAdmin;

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
