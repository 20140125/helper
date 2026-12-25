<template>
  <page-layout :page-loading="pageLoading" :title="t.reminderQuotes.pageTitle" :subtitle="t.reminderQuotes.subtitle">
    <div class="filter-bar">
      <t-select
        :value="filterScene"
        :options="sceneOptions"
        :placeholder="t.reminderQuotes.scenePlaceholder"
        filterable
        size="large"
        style="width: 160px;"
        clearable
        @change="onSceneChange"
      />
      <t-select
        v-model="filterBucket"
        :options="bucketOptions"
        :placeholder="t.reminderQuotes.bucketPlaceholder"
        size="large"
        style="width: 260px;"
        clearable
        filterable
      />
      <t-input
        v-model="keyword"
        :placeholder="t.reminderQuotes.keywordPlaceholder"
        size="large"
        clearable
        style="width: 260px;"
      >
        <template #prefix-icon><t-icon name="search" /></template>
      </t-input>
      <t-button variant="outline" size="large" @click="loadItems(true)">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.common.refresh }}
      </t-button>
    </div>

    <!-- 提醒寄语列表：按场景分组展示，每组一张 card-panel（对齐 api-management 风格） -->
    <reminder-quotes-list-panel
      v-for="group in filteredGroups"
      :key="group.scene"
      :t="t"
      :group="group"
      :columns="columns"
      :can-edit="canEdit"
      :view-permission="'reminder-quotes:view'"
      :get-bucket-label="getBucketLabel"
      :get-row-preview="getRowPreview"
      @delete="removeItem"
    />

    <!-- 没有任何条目 -->
    <card-panel
      v-if="filteredGroups.length === 0"
      :title="t.reminderQuotes.listTitle"
      icon="chat"
      icon-theme="secondary"
    >
      <empty-state icon="chat" :text="t.reminderQuotes.noItems" />
    </card-panel>
  </page-layout>
</template>

<script setup lang="ts">
import { useReminderQuotesModel } from '@/models/reminder-quotes-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import EmptyState from '@/components/common/empty-state.vue';
import ReminderQuotesListPanel from '@/components/reminder-quotes/reminder-quotes-list-panel.vue';
import '@/styles/common.css';

const {
  t,
  pageLoading,
  canEdit,

  filterScene,
  filterBucket,
  keyword,
  filteredGroups,
  sceneOptions,
  bucketOptions,
  columns,

  loadItems,
  onSceneChange,
  removeItem,
  getBucketLabel,
  getRowPreview,

} = useReminderQuotesModel();
</script>
