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
        <span class="external-data-total">{{ t.externalData.totalLabel }} {{ total }}</span>
      </template>

      <div class="external-data-filters">
        <div class="external-data-filter-field">
          <span class="external-data-filter-label">{{ t.externalData.filterSource }}</span>
          <t-select
            v-model="source"
            clearable
            :options="sourceOptions"
            :placeholder="t.externalData.filterSource"
            class="external-data-filter-select"
            @change="handleSearch"
          />
        </div>

        <div class="external-data-filter-field">
          <span class="external-data-filter-label">{{ t.externalData.filterChannel }}</span>
          <t-select
            v-model="channel"
            clearable
            :options="channelOptions"
            :placeholder="t.externalData.filterChannel"
            class="external-data-filter-select"
            @change="handleSearch"
          />
        </div>

        <div class="external-data-filter-field">
          <span class="external-data-filter-label">{{ t.externalData.filterKeyword }}</span>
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

      <div v-if="total > pageSize" class="external-data-pagination">
        <t-pagination
          v-model="page"
          :total="total"
          :page-size="pageSize"
          :total-content="false"
          :show-page-size="false"
          size="large"
          @change="onPageChange"
        />
      </div>
    </card-panel>

    <external-data-detail-drawer
      v-model:visible="drawerVisible"
      :title="t.externalData.detailTitle"
      :list-title="t.externalData.itemListTitle"
      :back-text="t.externalData.backBtn"
      :empty-text="t.externalData.empty"
      :extra-json-label="t.externalData.extraJsonLabel"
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
import ExternalDataBatchTable from '@/components/external-data/external-data-batch-table.vue';
import ExternalDataDetailDrawer from '@/components/external-data/external-data-detail-drawer.vue';
import { useExternalDataModel } from '@/models/external-data-model';

const {
  t, pageLoading, batches, total, source, channel, keyword,
  sourceOptions, channelOptions, batchColumns, itemColumns, page, pageSize,
  items, itemsLoading, drawerVisible, canEdit, refresh,
  handleSearch, resetFilters, onPageChange, viewItems, deleteBatch, closeDrawer,
} = useExternalDataModel();
</script>

<style scoped>
.external-data-top-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.external-data-total {
  font-size: 12px;
  color: var(--text-muted);
}

.external-data-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px 16px;
  padding-bottom: 18px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--border-subtle, rgba(128, 128, 128, 0.16));
}

.external-data-filter-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.external-data-filter-label {
  font-size: 12px;
  line-height: 1;
  color: var(--text-muted);
}

.external-data-filter-select {
  width: 200px;
}

.external-data-filter-keyword {
  width: 240px;
}

.external-data-filter-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.external-data-pagination {
  display: flex;
  justify-content: center;
  padding-top: 18px;
}

@media (max-width: 768px) {
  .external-data-filter-actions,
  .external-data-filter-select,
  .external-data-filter-keyword {
    width: 100%;
  }

  .external-data-filter-actions {
    margin-left: 0;
  }
}
</style>
