<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.rbac.pageUsers"
    :subtitle="t.rbac.pageUsersSubtitle"
    :disable-anchor="true"
  >
    <user-manage-panel
      :users="users"
      :t="t"
      :roles="roles"
      :all-permissions="allPermissions"
      :get-role-name="getRoleName"
      @view-user="openUserDetail"
    />

    <!-- 用户详情抽屉：点击卡片展示只读信息，用户角色变更统一走贾维斯 -->
    <user-detail-drawer
      v-model:visible="userDetailDrawerVisible"
      :t="t"
      :detail="detailUser"
      :roles="roles"
      :permission-metas="permissionMetas"
      :all-permissions="allPermissions"
      @close="closeUserDetail"
    />
  </page-layout>
</template>

<script setup lang="ts">
import { useRbacModel } from '@/models/rbac-model';
import PageLayout from '@/components/common/page-layout.vue';
import UserManagePanel from '@/components/rbac/user-manage-panel.vue';
import UserDetailDrawer from '@/components/rbac/user-detail-drawer.vue';

const {
  t,
  pageLoading,
  users,
  roles,
  permissionMetas,
  allPermissions,
  userDetailDrawerVisible,
  detailUser,
  openUserDetail,
  closeUserDetail,
  getRoleName,
} = useRbacModel();
</script>
