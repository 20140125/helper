<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.navigationAdmin.pageTitle"
    :subtitle="t.navigationAdmin.subtitle"
    :disable-anchor="true"
  >
    <template #actions>
      <t-button variant="outline" size="large" :loading="pageLoading" @click="load">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.common.refresh }}
      </t-button>
    </template>

    <card-panel :title="t.navigationAdmin.groupsTitle" icon="menu" icon-theme="primary">
      <template #title-extra>
        <span class="navigation-admin-count">{{ t.common.totalCount(groups.length) }}</span>
      </template>
      <div class="navigation-admin-table">
        <t-table
          :data="groups"
          :columns="groupColumns"
          row-key="groupKey"
          hover
          stripe
          size="medium"
          style="min-width: 820px;"
          @row-click="openGroupDetail"
        >
        <template #icon="{ row }">
          <span class="navigation-admin-icon">
            <t-icon v-if="row.icon" :name="row.icon" />
            <span>{{ row.icon || '—' }}</span>
          </span>
        </template>
        <template #enabled="{ row }">
          <t-tag :theme="row.enabled ? 'success' : 'default'" variant="light" size="small">
            {{ row.enabled ? '✓' : '—' }}
          </t-tag>
        </template>
        </t-table>
      </div>
    </card-panel>

    <card-panel :title="t.navigationAdmin.itemsTitle" icon="app" icon-theme="secondary" class="navigation-admin-panel">
      <template #title-extra>
        <span class="navigation-admin-count">{{ t.common.totalCount(items.length) }}</span>
      </template>
      <div class="navigation-admin-table">
        <t-table
          :data="items"
          :columns="itemColumns"
          row-key="routeName"
          hover
          stripe
          size="medium"
          style="min-width: 1220px;"
          @row-click="openItemDetail"
        >
        <template #path="{ row }">
          <a
            v-if="isRoutable(row.path)"
            class="u-path-link"
            :href="row.path"
            @click.prevent.stop="goPath(row.path)"
          >
            {{ row.path }}<t-icon name="jump" />
          </a>
          <span v-else>{{ row.path || '—' }}</span>
        </template>
        <template #icon="{ row }">
          <span class="navigation-admin-icon">
            <t-icon v-if="row.icon" :name="row.icon" />
            <span>{{ row.icon || '—' }}</span>
          </span>
        </template>
        <template #label="{ row }">
          <span>{{ row.labelZh || row.labelKey }}</span>
        </template>
        <template #inMenu="{ row }">
          <t-tag :theme="row.inMenu ? 'success' : 'default'" variant="light" size="small">
            {{ row.inMenu ? '✓' : '—' }}
          </t-tag>
        </template>
        <template #enabled="{ row }">
          <t-tag :theme="row.enabled ? 'success' : 'default'" variant="light" size="small">
            {{ row.enabled ? '✓' : '—' }}
          </t-tag>
        </template>
        </t-table>
      </div>
    </card-panel>

    <t-alert theme="info" :message="t.navigationAdmin.aiHint" class="navigation-admin-hint">
      <template #operation>
        <t-button variant="text" theme="primary" size="small" @click="goI18n">
          {{ t.navigationAdmin.aiLink }}
        </t-button>
      </template>
    </t-alert>

    <!-- 只读详情：分组 / 页面入口的完整字段，变更统一走贾维斯 -->
    <navigation-detail-drawer
      v-model:visible="drawerVisible"
      :t="t"
      :detail="detail"
      @close="closeDetail"
    />
  </page-layout>
</template>

<script setup lang="ts">
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import NavigationDetailDrawer from '@/components/navigation/navigation-detail-drawer.vue';
import { useNavigationAdminModel } from '@/models/navigation-admin-model';

const {
  t, pageLoading, groups, items, groupColumns, itemColumns,
  drawerVisible, detail, load, openGroupDetail, openItemDetail, closeDetail, isRoutable, goPath, goI18n,
} = useNavigationAdminModel();
</script>

<style scoped>
@import "@/styles/views/navigation-admin.css";
</style>
