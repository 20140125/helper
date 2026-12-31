<template>
  <page-layout :page-loading="pageLoading" :title="t.apiManagement.tabCategories" :subtitle="t.apiManagement.categoryPageSubtitle">
    <card-panel :title="t.apiManagement.categoryListTitle" icon="folder" icon-theme="secondary">
      <template #actions>
        <div class="filter-bar">
          <t-button variant="outline" size="large" @click="loadCategories(true)">
            <template #icon><t-icon name="refresh" /></template>
            {{ t.common.refresh }}
          </t-button>
        </div>
      </template>
      <template #title-extra>
        <span class="text-xs" style="color: var(--text-muted);">
          {{ t.common.totalCount(categories.length) }}
        </span>
      </template>

      <empty-state
        v-if="categories.length === 0"
        icon="folder"
        :text="t.apiManagement.noCategories"
      />

      <t-table
        v-else
        :data="categories"
        :columns="categoryColumns"
        row-key="category_key"
        hover
        stripe
        size="medium"
        @row-click="openCategoryDetail"
      >
        <template #actions="{ row }">
          <t-tooltip :content="t.apiManagement.viewDetailBtn" placement="top">
            <t-button
              variant="text"
              size="small"
              theme="primary"
              @click.stop="openCategoryDetail({ row })"
            >
              <template #icon><t-icon name="view-list" /></template>
            </t-button>
          </t-tooltip>
        </template>
      </t-table>
    </card-panel>

    <!-- 分类只读详情抽屉：分类变更统一走贾维斯 -->
    <api-category-detail-drawer
      v-model:visible="categoryDetailDrawerVisible"
      :t="t"
      :detail="detailCategory"
      :items="detailItems"
      :columns="categoryDetailColumns"
      :items-loading="detailItemsLoading"
      @close="closeCategoryDetail"
    />
  </page-layout>
</template>

<script setup lang="ts">
import { useApiCategoriesModel } from '@/models/api-categories-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import EmptyState from '@/components/common/empty-state.vue';
import ApiCategoryDetailDrawer from '@/components/api-management/api-category-detail-drawer.vue';

const {
  t,
  pageLoading,
  categories,
  categoryDetailDrawerVisible,
  detailCategory,
  detailItems,
  detailItemsLoading,
  loadCategories,
  openCategoryDetail,
  closeCategoryDetail,
  categoryColumns,
  categoryDetailColumns,
} = useApiCategoriesModel();
</script>

<style scoped>
@import "@/styles/views/api-categories.css";
</style>
