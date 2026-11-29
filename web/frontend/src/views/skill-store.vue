<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.skillStore.pageTitle"
    :subtitle="t.skillStore.subtitle"
  >
    <template #actions>
      <t-button variant="outline" size="large" :loading="pageLoading" @click="loadList">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.common.refresh }}
      </t-button>
      <t-button v-if="canEdit()" variant="outline" size="large" :loading="pageLoading" @click="reloadSnapshot">
        <template #icon><t-icon name="sync" /></template>
        {{ t.skillStore.reloadBtn }}
      </t-button>
    </template>

    <card-panel :title="t.skillStore.listTitle" icon="app" icon-theme="primary">
      <div class="filter-bar">
        <t-input
          v-model="keyword"
          :placeholder="t.skillStore.searchPlaceholder"
          clearable
          size="large"
          style="width: 260px;"
        >
          <template #prefix-icon><t-icon name="search" /></template>
        </t-input>
        <t-select
          v-model="statusFilter"
          :options="statusOptions"
          size="large"
          style="width: 160px;"
        />
        <span class="text-xs" style="color: var(--text-muted); margin-left: auto;">
          {{ t.skillStore.totalLabel }} {{ items.length }} · {{ t.skillStore.installedLabel }} {{ installedCount }}
          · {{ t.skillStore.sourceHint }}
        </span>
      </div>

      <t-table
        :data="filteredItems"
        :columns="columns"
        row-key="name"
        hover
        stripe
        size="medium"
      >
        <template #name="{ row }">
          <span class="skill-name">{{ row.name }}</span>
        </template>
        <template #effect="{ row }">
          <t-tag
            size="small"
            variant="light"
            :theme="row.effect === 'mutation' ? 'danger' : row.effect === 'action' ? 'warning' : 'success'"
          >
            {{ effectLabel(row.effect) }}
          </t-tag>
        </template>
        <template #status="{ row }">
          <t-tag size="small" variant="light" :theme="statusTheme(row)">
            {{ statusLabel(row) }}
          </t-tag>
        </template>
        <template #actions="{ row }">
          <t-button variant="text" size="small" @click="openDetail(row)">
            {{ t.skillStore.detailBtn }}
          </t-button>
          <t-button
            v-if="canEdit() && row.available && !row.installed"
            variant="text"
            size="small"
            theme="primary"
            :loading="busyName === row.name"
            @click="installSkill(row.name)"
          >
            {{ t.skillStore.installBtn }}
          </t-button>
          <t-popconfirm
            v-if="canEdit() && row.installed && !row.builtin"
            :content="t.skillStore.uninstallConfirm"
            @confirm="uninstallSkill(row.name)"
          >
            <t-button variant="text" size="small" theme="danger" :loading="busyName === row.name">
              {{ t.skillStore.uninstallBtn }}
            </t-button>
          </t-popconfirm>
          <t-button
            v-if="canEdit() && !row.isSystem"
            variant="text"
            size="small"
            :loading="busyName === row.name"
            @click="publishSkill(row.name)"
          >
            {{ t.skillStore.publishBtn }}
          </t-button>
        </template>
      </t-table>
    </card-panel>

    <t-drawer
      v-model:visible="drawerVisible"
      :header="t.skillStore.detailHeader"
      :footer="false"
      size="60%"
      attach="body"
      @close="closeDetail"
    >
      <div v-if="detail" class="skill-detail">
        <p class="skill-detail__desc">{{ detail.description }}</p>
        <div class="skill-detail__meta">
          <span>{{ t.skillStore.colVersion }}：{{ detail.version }}</span>
          <span>{{ t.skillStore.colAuthor }}：{{ detail.author }}</span>
          <span>{{ t.skillStore.colEffect }}：{{ effectLabel(detail.effect) }}</span>
          <span>{{ t.skillStore.colStatus }}：{{ statusLabel(detail) }}</span>
        </div>
        <h3 class="skill-detail__label">{{ t.skillStore.fieldTools }}</h3>
        <p class="skill-detail__value">{{ detail.tools.length ? detail.tools.join(', ') : '—' }}</p>
        <h3 class="skill-detail__label">{{ t.skillStore.fieldPermissions }}</h3>
        <p class="skill-detail__value">{{ detail.permissions.length ? detail.permissions.join(', ') : '—' }}</p>
        <h3 class="skill-detail__label">{{ t.skillStore.fieldContent }}</h3>
        <pre class="skill-detail__body">{{ detail.content }}</pre>
      </div>
    </t-drawer>
  </page-layout>
</template>

<script setup lang="ts">
import { useSkillStoreModel } from '@/models/skill-store-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';

const {
  t,
  pageLoading,
  items,
  installedCount,
  keyword,
  statusFilter,
  statusOptions,
  busyName,
  filteredItems,
  columns,
  drawerVisible,
  detail,
  canEdit,
  effectLabel,
  statusLabel,
  statusTheme,
  loadList,
  installSkill,
  uninstallSkill,
  publishSkill,
  reloadSnapshot,
  openDetail,
  closeDetail,
} = useSkillStoreModel();
</script>

<style scoped>
@import "@/styles/common.css";

.skill-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
}

.skill-detail__desc {
  margin: 0 0 12px;
  font-size: 14px;
}

.skill-detail__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 20px;
  margin-bottom: 20px;
  font-size: 12px;
  color: var(--text-muted);
}

.skill-detail__label {
  margin: 16px 0 6px;
  font-size: 13px;
  font-weight: 600;
}

.skill-detail__value {
  margin: 0;
  font-size: 12px;
  color: var(--text-muted);
  word-break: break-all;
}

.skill-detail__body {
  max-height: 420px;
  overflow: auto;
  padding: 12px;
  border-radius: 8px;
  background: var(--bg-secondary, rgba(0, 0, 0, 0.04));
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
