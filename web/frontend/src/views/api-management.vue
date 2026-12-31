<template>
  <page-layout :page-loading="pageLoading" :title="t.apiManagement.pageTitle" :subtitle="t.apiManagement.apiPageSubtitle">
    <!-- 分类过滤 -->
    <div class="filter-bar">
      <t-select
        v-model="selectedCategoryId"
        :placeholder="t.apiManagement.filterAllCategories"
        clearable
        filterable
        size="large"
        style="width: 200px;"
      >
        <t-option
          v-for="opt in categoryOptions"
          :key="opt.value"
          :value="opt.value"
          :label="opt.label"
        />
      </t-select>
      <t-button variant="outline" size="large" @click="loadItems(true)">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.common.refresh }}
      </t-button>
    </div>

    <!-- API 列表：按分类分组展示，点击行打开只读详情 -->
    <api-list-panel
      v-for="group in groupedItems"
      :key="group.category_id"
      :group="group"
      :api-columns="apiColumns"
      :category-name-map="categoryNameMap"
      @view-item="openItemDetail"
      @execute="openExecuteDrawer"
    />

    <!-- 没有任何 API -->
    <card-panel
      v-if="groupedItems.length === 0"
      :title="t.apiManagement.apiListTitle"
      icon="api"
      icon-theme="primary"
    >
      <empty-state icon="api" :text="t.apiManagement.noApis" />
    </card-panel>

    <!-- API 条目只读详情抽屉：接口变更统一走贾维斯 -->
    <api-item-detail-drawer
      v-model:visible="detailDrawerVisible"
      :t="t"
      :detail="detailItem"
      :category-name-map="categoryNameMap"
      @close="closeItemDetail"
    />

    <!-- API 执行抽屉 -->
    <form-drawer
      v-model="executeDrawerVisible"
      :t="t"
      :header="t.apiManagement.executeDrawerTitle"
      :is-mobile="isMobile"
      :footer="false"
      :close-on-overlay-click="true"
      @close="closeExecuteDrawer"
    >
      <api-execute-panel
        v-model:url="executeUrl"
        :executing-item="executingItem"
        :body-initial="executeBodyInitial"
        :headers="executeHeaders"
        :params="executeParams"
        :executing="executing"
        :result="executeResult"
        :error-message="executeError"
        :formatted-response-body="formattedResponseBody"
        :response-filename="responseFilename"
        :is-response-success="isResponseSuccess"
        @body-change="handleExecuteBodyChange"
        @add-header="addHeaderRow"
        @remove-header="removeHeaderRow"
        @add-param="addParamRow"
        @remove-param="removeParamRow"
        @execute="executeApi"
      />
    </form-drawer>
  </page-layout>
</template>

<script setup lang="ts">
import { useApiManagementModel } from '@/models/api-management-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import EmptyState from '@/components/common/empty-state.vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import ApiListPanel from '@/components/api-management/api-list-panel.vue';
import ApiItemDetailDrawer from '@/components/api-management/api-item-detail-drawer.vue';
import ApiExecutePanel from '@/components/api-management/api-execute-panel.vue';

const {
  t,
  pageLoading,
  isMobile,
  categoryOptions,
  categoryNameMap,
  groupedItems,
  selectedCategoryId,
  detailDrawerVisible,
  detailItem,
  openItemDetail,
  closeItemDetail,
  loadItems,
  executingItem,
  executeDrawerVisible,
  executing,
  executeUrl,
  executeBodyInitial,
  handleExecuteBodyChange,
  executeHeaders,
  executeParams,
  executeResult,
  executeError,
  formattedResponseBody,
  responseFilename,
  isResponseSuccess,
  openExecuteDrawer,
  closeExecuteDrawer,
  addHeaderRow,
  removeHeaderRow,
  addParamRow,
  removeParamRow,
  executeApi,
  apiColumns,
} = useApiManagementModel();
</script>

<style scoped>
@import "@/styles/views/api-management.css";
</style>
