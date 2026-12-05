<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.aiChatAdmin.pageTitle"
    :subtitle="t.aiChatAdmin.subtitle"
  >
    <template #actions>
      <t-button variant="outline" size="large" @click="load">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.common.refresh }}
      </t-button>
    </template>

    <card-panel :title="t.aiChatAdmin.listTitle" icon="chart-bubble" icon-theme="primary">
      <template #title-extra>
        <span class="ai-admin-total">{{ t.aiChatAdmin.totalRuns(total) }}</span>
      </template>

      <div class="filter-bar">
        <t-radio-group :value="scope" @change="handleScopeChange">
          <t-radio-button value="me">{{ t.aiChatAdmin.scopeMe }}</t-radio-button>
          <t-radio-button value="all" :disabled="!canSeeAll">
            {{ t.aiChatAdmin.scopeAll }}
          </t-radio-button>
        </t-radio-group>
        <t-select
          :value="days"
          :options="daysOptions"
          class="ai-admin-days-select"
          @change="handleDaysChange"
        />
        <t-input
          v-model="keyword"
          :placeholder="t.aiChatAdmin.keywordPlaceholder"
          clearable
          class="ai-admin-keyword-input"
          @enter="onFilterChange"
          @clear="onFilterChange"
        />
        <t-button theme="primary" variant="outline" @click="onFilterChange">
          {{ t.common.search }}
        </t-button>
        <t-checkbox
          :checked="!onlyWithMessages"
          class="ai-admin-empty-toggle"
          @change="(checked: unknown) => handleOnlyWithMessagesChange(Boolean(checked))"
        >
          {{ t.aiChatAdmin.includeEmptyRuns }}
        </t-checkbox>
      </div>

      <paginated-table
        :data="items"
        :columns="columns"
        row-key="run_id"
        size="medium"
        :empty="t.aiChatAdmin.empty"
        hover
        stripe
        remote
        :total="total"
        v-model:page="page"
        :page-size="pageSize"
        @page-change="onPageChange"
        @row-click="onRowClick"
      >
        <template #status="{ row }">
          <t-tag :theme="statusTheme(row)" variant="light" size="small">{{ statusText(row) }}</t-tag>
        </template>
        <template #actions="{ row }">
          <t-button variant="text" theme="primary" size="small" @click.stop="openDetail(row)">
            {{ t.aiChatAdmin.viewDetail }}
          </t-button>
        </template>
      </paginated-table>
    </card-panel>

    <form-drawer
      v-model="drawerVisible"
      :t="t"
      :header="t.aiChatAdmin.detailTitle"
      :footer="false"
      :close-on-overlay-click="true"
      desktop-size="72%"
      @close="closeDetail"
    >
      <run-detail-panel
        :t="t"
        :detail="detail"
        :loading="detailLoading"
        :tool-stats="toolStats"
        :catalog-state="toolCatalogState"
        :can-view-skill-doc="canViewSkillDoc"
        :skill-docs="skillDocs"
        :skill-doc-state="skillDocState"
        :message-scope="messageScope"
        @change-scope="switchMessageScope"
        @retry="retryToolCatalog"
        @load-skill-doc="loadSkillDocs"
        @retry-skill-docs="retrySkillDocs"
      />
    </form-drawer>
  </page-layout>
</template>

<script setup lang="ts">
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import PaginatedTable from '@/components/common/paginated-table.vue';
import RunDetailPanel from '@/components/ai-chat-admin/run-detail-panel.vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import { useAiChatAdminModel } from '@/models/ai-chat-admin-model';

const {
  t,
  items,
  total,
  page,
  pageSize,
  days,
  scope,
  keyword,
  daysOptions,
  canSeeAll,
  canViewSkillDoc,
  columns,
  drawerVisible,
  detail,
  detailLoading,
  toolStats,
  toolCatalogState,
  messageScope,
  onlyWithMessages,
  pageLoading,
  load,
  onFilterChange,
  onPageChange,
  onRowClick,
  openDetail,
  closeDetail,
  switchMessageScope,
  handleScopeChange,
  handleDaysChange,
  handleOnlyWithMessagesChange,
  statusTheme,
  statusText,
  retryToolCatalog,
  skillDocs,
  skillDocState,
  loadSkillDocs,
  retrySkillDocs,
} = useAiChatAdminModel();
</script>

<style scoped>
@import "@/styles/views/ai-chat-admin.css";
</style>
