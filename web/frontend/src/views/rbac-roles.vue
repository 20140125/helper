<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.rbac.pageRoles"
    :subtitle="t.rbac.pageRolesSubtitle"
    :disable-anchor="true"
  >
    <role-manage-panel
      :t="t"
      :roles="roles"
      :permission-metas="permissionMetas"
      :all-permissions="allPermissions"
      @view-role="openRoleDetail"
    />

    <!-- 角色详情抽屉：点击卡片展示只读信息，角色变更统一走贾维斯 -->
    <role-detail-drawer
      v-model:visible="detailDrawerVisible"
      :t="t"
      :detail="detailRole"
      :permission-metas="permissionMetas"
      :all-permissions="allPermissions"
      @close="closeRoleDetail"
    />
  </page-layout>
</template>

<script setup lang="ts">
import { useRbacModel } from '@/models/rbac-model';
import PageLayout from '@/components/common/page-layout.vue';
import RoleManagePanel from '@/components/rbac/role-manage-panel.vue';
import RoleDetailDrawer from '@/components/rbac/role-detail-drawer.vue';

const {
  t,
  pageLoading,
  roles,
  permissionMetas,
  allPermissions,
  detailDrawerVisible,
  detailRole,
  openRoleDetail,
  closeRoleDetail,
} = useRbacModel();
</script>
