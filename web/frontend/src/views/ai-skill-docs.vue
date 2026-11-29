<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.aiSkillDocs.pageTitle"
    :subtitle="t.aiSkillDocs.subtitle"
  >
    <template #actions>
      <t-button variant="outline" size="large" :loading="pageLoading" @click="reloadDocs">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.aiSkillDocs.reloadBtn }}
      </t-button>
    </template>

    <card-panel :title="t.aiSkillDocs.listTitle" icon="book" icon-theme="primary">
      <div class="filter-bar">
        <t-input
          v-model="keyword"
          :placeholder="t.aiSkillDocs.searchPlaceholder"
          clearable
          size="large"
          style="width: 260px;"
        >
          <template #prefix-icon><t-icon name="search" /></template>
        </t-input>
        <span class="text-xs" style="color: var(--text-muted); margin-left: auto;">
          {{ t.aiSkillDocs.sourceHint }}
        </span>
      </div>

      <t-table
        :data="filteredDocs"
        :columns="columns"
        row-key="name"
        hover
        stripe
        size="medium"
      >
        <template #effect="{ row }">
          <t-tag
            size="small"
            variant="light"
            :theme="row.effect === 'mutation' ? 'danger' : row.effect === 'action' ? 'warning' : 'success'"
          >
            {{ effectLabel(row.effect) }}
          </t-tag>
        </template>
        <template #tools="{ row }">
          <span class="text-xs" style="color: var(--text-muted);">
            {{ row.tools.length ? row.tools.slice(0, 3).join(', ') + (row.tools.length > 3 ? '…' : '') : '—' }}
          </span>
        </template>
        <template #enabled="{ row }">
          <t-tag size="small" variant="light" :theme="row.enabled ? 'success' : 'default'">
            {{ row.enabled ? t.aiSkillDocs.statusOn : t.aiSkillDocs.statusOff }}
          </t-tag>
        </template>
        <template #actions="{ row }">
          <t-button v-if="canEdit()" variant="text" size="small" @click="openEdit(row)">
            {{ t.common.edit }}
          </t-button>
          <t-popconfirm v-if="canEdit()" :content="t.aiSkillDocs.deleteConfirm" @confirm="removeDoc(row.name)">
            <t-button variant="text" size="small" theme="danger">{{ t.common.delete }}</t-button>
          </t-popconfirm>
        </template>
      </t-table>
    </card-panel>

    <form-drawer
      v-model="drawerVisible"
      :t="t"
      :header="t.aiSkillDocs.editHeader"
      :mode="docFormMode"
      :is-mobile="isMobile"
      :readonly="!canEdit()"
      desktop-size="60%"
      @confirm="submitForm"
      @close="closeDrawer"
    >
      <auto-form v-model="formData" :fields="formFields" />
    </form-drawer>

  </page-layout>
</template>

<script setup lang="ts">
import { useAiSkillDocModel } from '@/models/ai-skill-doc-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import AutoForm from '@/components/auto-form/index.vue';

const {
  t,
  pageLoading,
  isMobile,
  canEdit,
  keyword,
  filteredDocs,
  columns,
  drawerVisible,
  formData,
  formFields,
  docFormMode,
  effectLabel,
  openEdit,
  closeDrawer,
  submitForm,
  removeDoc,
  reloadDocs,
} = useAiSkillDocModel();
</script>

<style scoped>
@import "@/styles/common.css";
</style>
