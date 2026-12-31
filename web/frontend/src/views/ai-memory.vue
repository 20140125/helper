<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.aiMemory.pageTitle"
    :subtitle="t.aiMemory.subtitle"
  >
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <confirm-icon-button
          v-if="canEdit()"
          :content="t.aiMemory.clearConfirm"
          variant="outline"
          size="large"
          :label="t.aiMemory.clearBtn"
          @confirm="clearAll"
        />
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
          filterable
          :placeholder="t.aiMemory.userPlaceholder"
          style="width: 260px;"
          size="large"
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
      <paginated-table
        v-else
        v-model:page="page"
        :data="filteredItems"
        :columns="columns"
        row-key="id"
        hover
        stripe
        size="medium"
      >
        <template #hits="{ row }">
          <t-button variant="text" size="small" theme="primary" @click="openHitsDetail(row)">
            {{ row.hits }} · {{ t.aiMemory.hitsViewBtn }}
          </t-button>
        </template>
        <template #actions="{ row }">
          <confirm-icon-button
            v-if="canEdit()"
            :content="t.aiMemory.deleteConfirm"
            @confirm="removeItem(row.id)"
          />
        </template>
      </paginated-table>
    </card-panel>

    <memory-recall-panel
      v-model="recallQuery"
      :t="t"
      :hits="recallHits"
      :performed="recallPerformed"
      :loading="recalling"
      @recall="handleRecall"
    />

    <memory-hit-detail-drawer
      v-model:visible="hitsDetailVisible"
      :t="t"
      :hits="hitLogs"
      :loading="hitsLoading"
      :content="hitsDetailContent"
      @close="closeHitsDetail"
    />
  </page-layout>
</template>

<script setup lang="ts">
import ConfirmIconButton from '@/components/common/confirm-icon-button.vue';
import { useAiMemoryModel } from '@/models/ai-memory-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import PaginatedTable from '@/components/common/paginated-table.vue';
import MemoryRecallPanel from '@/components/ai-memory/memory-recall-panel.vue';
import MemoryHitDetailDrawer from '@/components/ai-memory/memory-hit-detail-drawer.vue';

const {
  t,
  pageLoading,
  canEdit,
  items,
  selectedUser,
  keyword,
  page,
  recallQuery,
  recallHits,
  recallPerformed,
  recalling,
  hitsDetailVisible,
  hitsDetailContent,
  hitLogs,
  hitsLoading,
  canSwitchUser,
  userOptions,
  filteredItems,
  columns,
  loadMemory,
  handleUserChange,
  removeItem,
  clearAll,
  handleRecall,
  openHitsDetail,
  closeHitsDetail,
} = useAiMemoryModel();
</script>

<style scoped>
@import "@/styles/views/ai-memory.css";
</style>
