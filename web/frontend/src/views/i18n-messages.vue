<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.i18nMessages.pageTitle"
    :subtitle="t.i18nMessages.subtitle"
    :disable-anchor="true"
  >
    <template #actions>
      <t-button variant="outline" size="large" :loading="pageLoading" @click="refresh">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.common.refresh }}
      </t-button>
    </template>

    <card-panel
      :title="t.i18nMessages.listTitle"
      icon="file-code"
      icon-theme="secondary"
    >
      <t-alert theme="info" :message="t.i18nMessages.pairHint" class="i18n-pair-hint" />

      <div class="i18n-filters u-filter-panel">
        <div class="i18n-filter-field u-form-field">
          <span class="i18n-filter-label u-field-label">{{ t.i18nMessages.colNamespace }}</span>
          <t-select
            v-model="namespace"
            :options="namespaceOptions"
            filterable
            class="i18n-filter-ns"
            @change="handleNamespaceChange"
          />
        </div>

        <div class="i18n-filter-field i18n-filter-field--grow u-form-field">
          <span class="i18n-filter-label u-field-label">{{ t.i18nMessages.filterKeyword }}</span>
          <t-input
            v-model="keyword"
            clearable
            :placeholder="t.i18nMessages.keywordPlaceholder"
            @enter="handleSearch"
          />
        </div>

        <div class="i18n-filter-actions flex items-center gap-2">
          <t-button theme="primary" @click="handleSearch">
            <template #icon><t-icon name="search" /></template>
            {{ t.i18nMessages.searchBtn }}
          </t-button>
          <t-button variant="outline" @click="resetFilters">
            <template #icon><t-icon name="rollback" /></template>
            {{ t.i18nMessages.resetBtn }}
          </t-button>
        </div>
      </div>

      <div class="i18n-table-wrap overflow-x-auto w-full">
        <paginated-table
          :data="rows"
          :columns="columns"
          :loading="pageLoading"
          :empty="t.i18nMessages.emptyHint"
          row-key="keyPath"
          hover
          stripe
          size="small"
          style="min-width: 980px;"
          remote
          :total="total"
          v-model:page="page"
          :page-size="pageSize"
          @page-change="onPageChange"
        >
          <template #zh="{ row }">
            <t-input
              v-model="draft[row.keyPath].zh"
              size="small"
              :disabled="!canEditMessages() || row.hasFunction"
            />
          </template>
          <template #en="{ row }">
            <t-input
              v-model="draft[row.keyPath].en"
              size="small"
              :disabled="!canEditMessages() || row.hasFunction"
            />
          </template>
          <template #type="{ row }">
            <t-tag :theme="row.hasFunction ? 'warning' : 'default'" variant="light" size="small">
              {{ row.hasFunction ? t.i18nMessages.typeFunction : t.i18nMessages.typeText }}
            </t-tag>
          </template>
          <template #actions="{ row }">
            <t-button
              v-if="canEditMessages() && !row.hasFunction"
              size="small"
              theme="primary"
              :disabled="!pairChanged(row)"
              :loading="savingKey === row.keyPath"
              @click="savePair(row)"
            >
              {{ t.common.save }}
            </t-button>
            <span v-else>—</span>
          </template>
        </paginated-table>
      </div>
    </card-panel>
  </page-layout>
</template>

<script setup lang="ts">
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import PaginatedTable from '@/components/common/paginated-table.vue';
import { useI18nMessagesModel } from '@/models/i18n-messages-model';

const {
  t, pageLoading, rows, columns, namespace, keyword, namespaceOptions,
  page, pageSize, total, draft, savingKey, canEditMessages,
  pairChanged, refresh, handleNamespaceChange, handleSearch, resetFilters,
  onPageChange, savePair,
} = useI18nMessagesModel();
</script>

<style scoped>
@import "@/styles/views/i18n-messages.css";
</style>
