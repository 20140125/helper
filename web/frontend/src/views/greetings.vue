<template>
  <page-layout :page-loading="pageLoading" :title="t.greetings.pageTitle" :subtitle="t.greetings.subtitle">
    <!-- 筛选栏 -->
    <div class="filter-bar">
      <t-select
        v-model="filterGroup"
        :options="groupOptions"
        :placeholder="t.greetings.filterGroupPlaceholder"
        filterable
        size="large"
        style="width: 180px;"
        clearable
      />
      <t-input
        v-model="keyword"
        :placeholder="t.greetings.keywordPlaceholder"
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

    <!-- 祝福语列表：按分组展示 -->
    <greetings-list-panel
      v-for="group in filteredGroups"
      :t="t"
      :key="group.group"
      :group="group"
      :columns="getColumns(group.group)"
      :can-edit="canEdit"
      :view-permission="'greetings:view'"
      :get-group-label="getGroupLabel"
      :get-date-rule-text="getDateRuleText"
      :get-row-preview-html="getRowPreviewHtml"
      :get-row-full-html="getRowFullHtml"
      @delete="removeItem"
    />

    <!-- 空状态 -->
    <card-panel
      v-if="filteredGroups.length === 0"
      :title="t.greetings.listTitle"
      icon="gift"
      icon-theme="secondary"
    >
      <empty-state icon="gift" :text="t.greetings.noItems" />
    </card-panel>
  </page-layout>
</template>

<script setup lang="ts">
import { useGreetingsModel } from '@/models/greetings-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import EmptyState from '@/components/common/empty-state.vue';
import GreetingsListPanel from '@/components/greetings/greetings-list-panel.vue';

const {
  t,
  pageLoading,
  canEdit,

  filterGroup,
  keyword,
  filteredGroups,
  groupOptions,

  loadItems,
  removeItem,
  getGroupLabel,
  getColumns,
  getDateRuleText,
  getRowPreviewHtml,
  getRowFullHtml,

} = useGreetingsModel();
</script>

<style scoped>
@import "@/styles/views/greetings.css";
</style>
