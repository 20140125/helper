<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.aiMemory.pageTitle"
    :subtitle="t.aiMemory.subtitle"
  >
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <t-popconfirm :content="t.aiMemory.clearConfirm" @confirm="clearAll">
          <t-button v-if="canEdit()" variant="outline" theme="danger" size="large">
            <template #icon><t-icon name="delete" /></template>
            {{ t.aiMemory.clearBtn }}
          </t-button>
        </t-popconfirm>
      </div>
    </template>

    <card-panel :title="t.aiMemory.listTitle" icon="user" icon-theme="secondary">
      <template #actions>
        <t-button variant="outline" size="large" @click="loadMemory()">
          <template #icon><t-icon name="refresh" /></template>
          {{ t.common.refresh }}
        </t-button>
      </template>

      <div class="filter-bar memory-filter-bar">
        <t-select
          v-if="canSwitchUser"
          v-model="selectedUser"
          :options="userOptions"
          :placeholder="t.aiMemory.userPlaceholder"
          style="width: 260px;"
          @change="handleUserChange"
        />
        <t-input
          v-model="keyword"
          :placeholder="t.aiMemory.keywordPlaceholder"
          clearable
          size="large"
          style="width: 260px;"
        >
          <template #prefix-icon><t-icon name="search" /></template>
        </t-input>
        <span class="text-xs" style="color: var(--text-muted); margin-left: auto;">
          {{ filteredItems.length }} / {{ items.length }}
        </span>
      </div>

      <div v-if="filteredItems.length === 0" class="empty-tip">
        {{ t.aiMemory.noItems }}
      </div>
      <t-table
        v-else
        :data="filteredItems"
        :columns="columns"
        row-key="id"
        hover
        stripe
        size="medium"
      >
        <template #actions="{ row }">
          <t-popconfirm :content="t.aiMemory.deleteConfirm" @confirm="removeItem(row.id)">
            <t-button v-if="canEdit()" variant="text" theme="danger" size="small">
              <template #icon><t-icon name="delete" /></template>
            </t-button>
          </t-popconfirm>
        </template>
      </t-table>
    </card-panel>

    <memory-recall-panel
      v-model="recallQuery"
      :t="t"
      :hits="recallHits"
      :performed="recallPerformed"
      :loading="recalling"
      @recall="handleRecall"
    />
  </page-layout>
</template>

<script setup lang="ts">
import { useAiMemoryModel } from '@/models/ai-memory-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import MemoryRecallPanel from '@/components/ai-memory/memory-recall-panel.vue';

const {
  t,
  pageLoading,
  canEdit,
  items,
  selectedUser,
  keyword,
  recallQuery,
  recallHits,
  recallPerformed,
  recalling,
  canSwitchUser,
  userOptions,
  filteredItems,
  columns,
  loadMemory,
  handleUserChange,
  removeItem,
  clearAll,
  handleRecall,
} = useAiMemoryModel();
</script>

<style scoped>
@import "@/styles/common.css";

/* 筛选栏与下方表格拉开间距，保持两个卡片视觉节奏一致 */
.memory-filter-bar {
  margin-bottom: 16px;
}
</style>
