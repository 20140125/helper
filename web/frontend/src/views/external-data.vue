<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.externalData.pageTitle"
    :subtitle="t.externalData.subtitle"
    :disable-anchor="true"
  >
    <template #actions>
      <div class="external-data-top-actions">
        <t-button variant="outline" size="large" :loading="pageLoading" @click="refresh">
          <template #icon><t-icon name="refresh" /></template>
          {{ t.common.refresh }}
        </t-button>
      </div>
    </template>

    <card-panel :title="t.externalData.listTitle" icon="server" icon-theme="secondary">
      <template #title-extra>
        <span class="external-data-total muted-caption">{{ t.externalData.totalLabel }} {{ total }}</span>
      </template>

      <div class="external-data-filters u-filter-panel">
        <div class="external-data-filter-field u-form-field">
          <span class="external-data-filter-label u-field-label">{{ t.externalData.filterSource }}</span>
          <t-select
            v-model="source"
            clearable
            :options="sourceOptions"
            :placeholder="t.externalData.filterSource"
            class="external-data-filter-select"
            @change="handleSearch"
          />
        </div>

        <div class="external-data-filter-field u-form-field">
          <span class="external-data-filter-label u-field-label">{{ t.externalData.filterChannel }}</span>
          <t-select
            v-model="channel"
            clearable
            :options="channelOptions"
            :placeholder="t.externalData.filterChannel"
            class="external-data-filter-select"
            @change="handleSearch"
          />
        </div>

        <div class="external-data-filter-field u-form-field">
          <span class="external-data-filter-label u-field-label">{{ t.externalData.filterKeyword }}</span>
          <t-input
            v-model="keyword"
            clearable
            :placeholder="t.externalData.keywordPlaceholder"
            class="external-data-filter-keyword"
            @enter="handleSearch"
          />
        </div>

        <div class="external-data-filter-actions">
          <t-button theme="primary" @click="handleSearch">
            <template #icon><t-icon name="search" /></template>
            {{ t.externalData.searchBtn }}
          </t-button>
          <t-button variant="outline" @click="resetFilters">
            <template #icon><t-icon name="rollback" /></template>
            {{ t.externalData.resetBtn }}
          </t-button>
        </div>
      </div>

      <external-data-batch-table
        :columns="batchColumns"
        :rows="batches"
        :loading="pageLoading"
        :can-edit="canEdit()"
        :empty-text="t.externalData.empty"
        :view-text="t.externalData.viewBtn"
        :delete-text="t.externalData.deleteBtn"
        :delete-confirm-text="t.externalData.deleteConfirm"
        @view="viewItems"
        @delete="deleteBatch"
      />

      <pagination-bar
        v-model:page="page"
        :total="total"
        :page-size="pageSize"
        @change="onPageChange"
      />
    </card-panel>

    <external-data-detail-drawer
      v-model:visible="drawerVisible"
      :t="t"
      :batch="currentBatch"
      :columns="itemColumns"
      :items="items"
      :loading="itemsLoading"
      @close="closeDrawer"
    />
  </page-layout>
</template>

<script setup lang="ts">
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import PaginationBar from '@/components/common/pagination-bar.vue';
import ExternalDataBatchTable from '@/components/external-data/external-data-batch-table.vue';
import ExternalDataDetailDrawer from '@/components/external-data/external-data-detail-drawer.vue';
import { useExternalDataModel } from '@/models/external-data-model';

const {
  t, pageLoading, batches, total, source, channel, keyword,
  sourceOptions, channelOptions, batchColumns, itemColumns, page, pageSize,
  items, currentBatch, itemsLoading, drawerVisible, canEdit, refresh,
  handleSearch, resetFilters, onPageChange, viewItems, deleteBatch, closeDrawer,
} = useExternalDataModel();
</script>

<style scoped>
@import "@/styles/views/external-data.css";
</style>
