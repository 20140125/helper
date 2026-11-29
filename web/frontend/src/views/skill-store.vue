<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.skillStore.pageTitle"
    :subtitle="t.skillStore.subtitle"
  >
    <template #actions>
      <t-button variant="outline" size="large" :loading="pageLoading" @click="refreshAll">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.common.refresh }}
      </t-button>
    </template>

    <card-panel :title="t.skillStore.listTitle" icon="app" icon-theme="primary">
      <div class="filter-bar">
        <t-select
          v-model="statusFilter"
          :options="statusOptions"
          size="large"
          style="width: 160px;"
        />
        <t-input
          v-model="keyword"
          :placeholder="t.skillStore.searchPlaceholder"
          clearable
          size="large"
          style="width: 260px;"
        >
          <template #prefix-icon><t-icon name="search" /></template>
        </t-input>
        <span class="text-xs" style="color: var(--text-muted); margin-left: auto;">
          {{ t.skillStore.totalLabel }} {{ items.length }} · {{ t.skillStore.installedLabel }} {{ installedCount }}
          · {{ t.skillStore.sourceHint }}
        </span>
      </div>

      <div v-if="filteredItems.length" class="skill-grid">
        <div
          v-for="item in filteredItems"
          :key="item.name"
          class="skill-card"
          :class="{ 'skill-card--installed': item.installed }"
          @click="openDetail(item)"
        >
          <div class="skill-card__head">
            <span class="skill-card__name">{{ item.name }}</span>
            <t-tag size="small" variant="light" :theme="statusTheme(item)">{{ statusLabel(item) }}</t-tag>
          </div>

          <p class="skill-card__desc">{{ item.description }}</p>

          <div class="skill-card__meta">
            <t-tag
              size="small"
              variant="light"
              :theme="item.effect === 'mutation' ? 'danger' : item.effect === 'action' ? 'warning' : 'success'"
            >
              {{ effectLabel(item.effect) }}
            </t-tag>
            <span class="skill-card__tools">{{ item.tools.length ? item.tools.slice(0, 2).join(', ') : '—' }}</span>
            <span class="skill-card__version">v{{ item.version }} · {{ item.author }}</span>
          </div>

          <div class="skill-card__actions">
            <t-button
              v-if="canEdit() && !item.builtin"
              size="small"
              :theme="item.installed ? 'default' : 'primary'"
              :variant="item.installed ? 'outline' : 'base'"
              :loading="busyName === item.name"
              @click.stop="toggleSkill(item)"
            >
              {{ item.installed ? t.skillStore.uninstallBtn : t.skillStore.installBtn }}
            </t-button>
            <t-button v-if="canEdit()" variant="text" size="small" @click.stop="openEdit(item)">
              {{ t.common.edit }}
            </t-button>
          </div>
        </div>
      </div>
      <div v-else class="skill-grid__empty">{{ t.common.noData }}</div>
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
        <div class="skill-detail__hero">
          <div class="skill-detail__title-row">
            <h2 class="skill-detail__title">{{ detail.name }}</h2>
            <t-tag size="small" variant="light" shape="round" :theme="statusTheme(detail)">
              {{ statusLabel(detail) }}
            </t-tag>
          </div>
          <p class="skill-detail__desc">{{ detail.description }}</p>
          <div class="skill-detail__chips">
            <t-tag
              size="small"
              variant="light"
              :theme="detail.effect === 'mutation' ? 'danger' : detail.effect === 'action' ? 'warning' : 'success'"
            >
              {{ effectLabel(detail.effect) }}
            </t-tag>
            <span class="skill-detail__chip">v{{ detail.version }}</span>
            <span class="skill-detail__chip">{{ detail.author }}</span>
          </div>
        </div>

        <div class="skill-detail__grid">
          <section class="skill-detail__section">
            <div class="skill-detail__label">{{ t.skillStore.fieldTools }}</div>
            <div class="skill-detail__tags">
              <t-tag v-for="tool in detail.tools" :key="tool" size="small" variant="outline">{{ tool }}</t-tag>
              <span v-if="!detail.tools.length" class="skill-detail__empty">—</span>
            </div>
          </section>
        </div>

        <section v-if="detail.parameters" class="skill-detail__section">
          <div class="skill-detail__label">{{ t.skillStore.fieldParameters }}</div>
          <div class="skill-detail__params">
            <div v-for="(def, key) in detail.parameters.properties" :key="key" class="skill-detail__param">
              <code class="skill-detail__param-name">{{ key }}</code>
              <t-tag size="small" variant="outline">{{ def.type }}</t-tag>
              <t-tag
                v-if="detail.parameters.required?.includes(String(key))"
                size="small"
                variant="light"
                theme="warning"
              >
                {{ t.common.required }}
              </t-tag>
              <span class="skill-detail__param-desc">{{ def.description }}</span>
            </div>
          </div>
        </section>

        <section class="skill-detail__section">
          <div class="skill-detail__label">{{ t.skillStore.fieldContent }}</div>
          <div class="skill-detail__markdown">
            <markdown-preview :t="t" :content="detailBody" />
          </div>
        </section>
      </div>
    </t-drawer>

    <form-drawer
      v-model="editDrawerVisible"
      :t="t"
      :header="t.aiSkillDocs.editHeader"
      :mode="editFormMode"
      :is-mobile="isMobile"
      :readonly="!canEdit()"
      desktop-size="60%"
      @confirm="submitEdit"
      @close="closeEdit"
    >
      <div class="skill-edit__toolbar">
        <t-button
          variant="outline"
          size="small"
          theme="primary"
          :loading="generating"
          :disabled="generating"
          @click="aiDraft"
        >
          {{ generating ? t.skillStore.aiDrafting : t.skillStore.aiDraftBtn }}
        </t-button>
      </div>
      <auto-form :key="editorKey" v-model="editFormData" :fields="editFormFields" />
    </form-drawer>
  </page-layout>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useSkillStoreModel } from '@/models/skill-store-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import MarkdownPreview from '@/components/common/markdown-preview.vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import AutoForm from '@/components/auto-form/index.vue';

const {
  t,
  pageLoading,
  canEdit,
  isMobile,
  items,
  installedCount,
  keyword,
  statusFilter,
  statusOptions,
  busyName,
  filteredItems,
  drawerVisible,
  detail,
  editDrawerVisible,
  editFormData,
  editFormFields,
  generating,
  editorKey,
  editFormMode,
  effectLabel,
  statusLabel,
  statusTheme,
  toggleSkill,
  refreshAll,
  openDetail,
  closeDetail,
  openEdit,
  closeEdit,
  aiDraft,
  submitEdit,
} = useSkillStoreModel();

/** 正文只展示「## 用法」及之后的内容：技能名与一句话说明已在头部展示，避免重复 */
const detailBody = computed(() => {
  const content = detail.value?.content ?? '';
  const heading = content.indexOf('\n## ');
  return (heading > 0 ? content.slice(heading) : content).trim();
});
</script>

<style scoped>
@import "@/styles/common.css";

.skill-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
  padding: 4px 0;
}

.skill-grid__empty {
  padding: 48px 0;
  text-align: center;
  font-size: 13px;
  color: var(--text-muted);
}

.skill-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 190px;
  padding: 16px;
  border: 1px solid var(--border-color, rgba(255, 255, 255, 0.12));
  border-radius: 12px;
  background: var(--bg-secondary, rgba(255, 255, 255, 0.03));
  cursor: pointer;
  transition: border-color 0.2s, box-shadow 0.2s;
}

.skill-card:hover {
  border-color: var(--td-brand-color, #0052d9);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
}

.skill-card--installed {
  border-left: 3px solid var(--td-success-color, #2ba471);
}

.skill-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.skill-card__name {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 14px;
  font-weight: 600;
  word-break: break-all;
}

.skill-card__desc {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  margin: 0;
  flex: 1;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-secondary, rgba(255, 255, 255, 0.7));
}

.skill-card__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: var(--text-muted);
}

.skill-card__tools {
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.skill-card__version {
  margin-left: auto;
}

.skill-card__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  padding-top: 8px;
  border-top: 1px solid var(--border-color, rgba(255, 255, 255, 0.08));
}

.skill-edit__toolbar {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 12px;
}

.skill-detail {
  display: flex;
  flex-direction: column;
  gap: 22px;
  padding: 4px 4px 24px;
}

.skill-detail__hero {
  padding-bottom: 20px;
  border-bottom: 1px solid var(--border-color, rgba(255, 255, 255, 0.08));
}

.skill-detail__title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.skill-detail__title {
  margin: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 22px;
  font-weight: 600;
  letter-spacing: -0.3px;
  word-break: break-all;
  color: var(--text-primary);
}

.skill-detail__desc {
  margin: 12px 0 14px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--text-secondary, var(--text-muted));
}

.skill-detail__chips {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.skill-detail__chip {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border: 1px solid var(--border-color, rgba(255, 255, 255, 0.12));
  border-radius: 999px;
  font-size: 12px;
  color: var(--text-muted);
}

.skill-detail__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 20px;
}

.skill-detail__section {
  min-width: 0;
}

.skill-detail__label {
  margin-bottom: 10px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.6px;
  color: var(--text-muted);
}

.skill-detail__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.skill-detail__params {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid var(--border-color, rgba(255, 255, 255, 0.08));
  border-radius: 10px;
  background: var(--bg-secondary, rgba(0, 0, 0, 0.04));
}

.skill-detail__param {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
}

.skill-detail__param-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--td-brand-color, #0052d9);
}

.skill-detail__param-desc {
  color: var(--text-muted);
}

.skill-detail__empty {
  font-size: 13px;
  color: var(--text-muted);
}

.skill-detail__markdown {
  max-height: 52vh;
  min-height: 140px;
  overflow: auto;
  padding: 20px 24px;
  border: 1px solid var(--border-color, rgba(255, 255, 255, 0.08));
  border-radius: 12px;
  background: var(--bg-secondary, rgba(0, 0, 0, 0.04));
}

.skill-detail__markdown :deep(.markdown-preview-wrap) {
  height: auto;
}

.skill-detail__markdown :deep(.markdown-body h2) {
  margin-top: 0;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border-color, rgba(255, 255, 255, 0.08));
  font-size: 15px;
}

.skill-detail__markdown :deep(.markdown-body code) {
  color: var(--td-brand-color, #0052d9);
}
</style>
