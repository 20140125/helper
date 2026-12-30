<template>
  <page-layout :page-loading="pageLoading" :title="t.rbac.pagePermissions" :subtitle="t.rbac.pagePermissionsSubtitle">
    <!-- 筛选栏 -->
    <div class="filter-bar">
      <t-input
        v-model="searchKeyword"
        :placeholder="t.rbac.searchPlaceholder"
        clearable
        size="large"
        style="width: 300px;"
      >
        <template #prefix-icon><t-icon name="search" /></template>
      </t-input>
      <t-button variant="outline" size="large" @click="loadPermissions">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.common.refresh }}
      </t-button>
      <span class="text-xs" style="color: var(--text-muted); margin-left: auto;">
        {{ searchKeyword ? t.rbac.permissionFilterCount(filteredCount, totalCount) : t.rbac.permissionCount(totalCount) }}
      </span>
    </div>

    <!-- 权限列表：按分组展示，每组一张 card-panel -->
    <permission-group-panel
      v-for="group in filteredGroups"
      :key="group.group_id"
      :t="t"
      :group="group"
      :columns="columns"
      @row-click="onRowClick"
    />

    <!-- 空状态 -->
    <card-panel
      v-if="filteredGroups.length === 0"
      :title="t.rbac.permissionsCardTitle"
      icon="lock-on"
      icon-theme="amber"
    >
      <empty-state
        icon="lock-on"
        :text="searchKeyword ? t.rbac.noPermissionMatch : t.rbac.noPermissions"
      />
    </card-panel>

    <!-- 权限详情抽屉：点击表格行展示只读元信息 -->
    <permission-detail-drawer
      v-model:visible="detailDrawerVisible"
      :t="t"
      :detail="detailPermission"
      @close="closeDetail"
    />
  </page-layout>
</template>

<script setup lang="ts">
import { usePermissionsModel } from '@/models/permissions-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import EmptyState from '@/components/common/empty-state.vue';
import PermissionDetailDrawer from '@/components/rbac/permission-detail-drawer.vue';
import PermissionGroupPanel from '@/components/rbac/permission-group-panel.vue';

const {
  t,
  pageLoading,
  searchKeyword,
  columns,
  filteredGroups,
  totalCount,
  filteredCount,
  detailDrawerVisible,
  detailPermission,
  loadPermissions,
  onRowClick,
  closeDetail,
} = usePermissionsModel();
</script>

<style scoped>
@import "@/styles/views/rbac-permissions.css";
</style>
