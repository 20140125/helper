<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.knowledgeBase.pageTitle"
    :subtitle="t.knowledgeBase.subtitle"
  >
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <t-button
          v-if="canEdit()"
          variant="outline"
          size="large"
          :loading="pageLoading"
          @click="handleReindex"
        >
          <template #icon><t-icon name="refresh" /></template>
          {{ t.knowledgeBase.rebuildIndexBtn }}
        </t-button>
      </div>
    </template>

    <card-panel
      :title="t.knowledgeBase.docListTitle"
      icon="folder"
      icon-theme="secondary"
    >
      <template #actions>
        <t-button variant="outline" size="large" @click="loadOverview(true)">
          <template #icon><t-icon name="refresh" /></template>
          {{ t.common.refresh }}
        </t-button>
      </template>
      <template #title-extra>
        <span class="text-xs" style="color: var(--text-muted);">
          {{ t.knowledgeBase.docListSubtitle }}
        </span>
      </template>

      <empty-state
        v-if="docs.length === 0"
        icon="folder"
        :text="t.knowledgeBase.noDocs"
      />

      <t-table
        v-else
        :data="docs"
        :columns="docColumns"
        row-key="name"
        hover
        stripe
        size="medium"
        @row-click="onRowClick"
      >
        <template #actions="{ row }">
          <div class="flex gap-2" @click.stop>
            <template v-if="canEdit() && row.readonly">
              <t-button
                variant="text"
                size="small"
                @click="importDoc(row)"
              >
                <template #icon><t-icon name="upload" /></template>
                {{ t.knowledgeBase.importBtn }}
              </t-button>
            </template>
            <template v-else-if="canEdit()">
              <confirm-icon-button
                :content="t.knowledgeBase.deleteDocConfirm"
                @confirm="removeDoc(row.path)"
              />
            </template>
          </div>
        </template>
      </t-table>
    </card-panel>

    <card-panel
      :title="t.knowledgeBase.searchTitle"
      icon="search"
      icon-theme="primary"
    >
      <template #title-extra>
        <span class="text-xs" style="color: var(--text-muted);">
          {{ reindexInfo
            ? t.knowledgeBase.indexStatus(reindexInfo.chunkCount, reindexInfo.sources)
            : t.knowledgeBase.indexIdle }}
        </span>
      </template>

      <div class="filter-bar knowledge-search-bar">
        <t-input
          v-model="searchQuery"
          :placeholder="t.knowledgeBase.searchPlaceholder"
          clearable
          size="large"
          style="width: 260px;"
          @enter="handleSearch"
        >
          <template #prefix-icon><t-icon name="search" /></template>
        </t-input>
        <t-button theme="primary" size="large" :loading="searching" @click="handleSearch">
          {{ t.knowledgeBase.searchBtn }}
        </t-button>
      </div>

      <div v-if="!searchPerformed" class="empty-tip">
        {{ t.knowledgeBase.searchIdle }}
      </div>
      <div v-else-if="searchHits.length === 0" class="empty-tip">
        {{ t.knowledgeBase.searchEmpty }}
      </div>
      <div v-else>
        <p class="text-sm" style="color: var(--text-muted); margin-bottom: 12px;">
          {{ t.knowledgeBase.resultCount(searchHits.length) }}
        </p>
        <div
          v-for="(hit, index) in searchHits"
          :key="`${hit.source}-${index}`"
          class="knowledge-hit"
        >
          <div class="hit-header">
            <span class="hit-title font-semibold">{{ hit.title }}</span>
            <span class="hit-meta muted-caption">
              {{ hit.source }} · {{ t.knowledgeBase.scoreLabel }} {{ hit.score.toFixed(3) }}
            </span>
          </div>
          <div class="hit-text">
            <markdown-preview :t="t" :content="hit.text" />
          </div>
        </div>
      </div>
    </card-panel>

    <!-- 文档详情抽屉：点击表格行展示只读元信息与 Markdown 正文 -->
    <knowledge-doc-detail-drawer
      v-model:visible="detailDrawerVisible"
      :t="t"
      :detail="detailDoc"
      :content="detailContent"
      :loading="detailLoading"
      @close="closeDocDetail"
    />
  </page-layout>
</template>

<script setup lang="ts">
import ConfirmIconButton from '@/components/common/confirm-icon-button.vue';
import { useKnowledgeModel } from '@/models/knowledge-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import EmptyState from '@/components/common/empty-state.vue';
import MarkdownPreview from '@/components/common/markdown-preview.vue';
import KnowledgeDocDetailDrawer from '@/components/knowledge/knowledge-doc-detail-drawer.vue';

const {
  t,
  pageLoading,
  canEdit,
  docs,
  docColumns,
  detailDrawerVisible,
  detailDoc,
  detailContent,
  detailLoading,
  searchQuery,
  searchHits,
  searchPerformed,
  searching,
  reindexInfo,
  loadOverview,
  onRowClick,
  closeDocDetail,
  removeDoc,
  importDoc,
  handleReindex,
  handleSearch,
} = useKnowledgeModel();
</script>

<style scoped>
@import "@/styles/views/knowledge.css";
</style>
