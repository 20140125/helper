<template>
  <card-panel class="runtime-data-overview" :title="t.config.runtimeOverviewTitle" icon="info-circle" icon-color="#64748b">
    <template #title-extra>
      <span class="u-hint-text">{{ t.config.runtimeOverviewItems(entries.length + items.length) }}</span>
    </template>
    <p class="runtime-data-overview__hint">{{ t.config.runtimeOverviewHint }}</p>

    <!-- 有专属维护页的项：顶部唯一跳转入口，不重复出现在下方状态表 -->
    <section v-if="entries.length" class="runtime-data-overview__entries">
      <div class="runtime-data-overview__section-title">{{ t.config.runtimeOverviewEntriesTitle }}</div>
      <div class="runtime-data-overview__entry-list">
        <a
          v-for="entry in entries"
          :key="entry.key"
          class="runtime-data-overview__entry"
          :href="entry.route"
          :title="entry.label"
          @click.prevent="openEntry(entry)"
        >
          <code class="runtime-data-overview__key">{{ entry.key }}</code>
          <span class="runtime-data-overview__source" :title="entry.sourceLabel">{{ entry.sourceLabel }}</span>
          <span class="runtime-data-overview__badge" :class="{ 'is-empty': entry.empty }">{{ entry.status }}</span>
          <span v-if="entry.summary" class="runtime-data-overview__summary">{{ entry.summary }}</span>
          <t-icon name="chevron-right" size="14px" class="runtime-data-overview__arrow" />
        </a>
      </div>
    </section>

    <!-- 无专属入口的项：点击整行查看只读详情 -->
    <section v-if="items.length" class="runtime-data-overview__table-section">
      <div class="runtime-data-overview__section-title">{{ t.config.runtimeOverviewScriptOnly }}</div>
      <div class="runtime-data-overview__table">
        <div class="runtime-data-overview__row runtime-data-overview__row--head">
          <span>{{ t.config.runtimeOverviewColKey }}</span>
          <span>{{ t.config.runtimeOverviewColDesc }}</span>
          <span>{{ t.config.runtimeOverviewColStatus }}</span>
          <span>{{ t.config.runtimeOverviewDataTitle }}</span>
          <span />
        </div>
        <button
          v-for="item in items"
          :key="item.key"
          type="button"
          class="runtime-data-overview__row runtime-data-overview__row--clickable"
          :title="t.config.runtimeOverviewViewDetail"
          @click="openDetail(item)"
        >
          <code class="runtime-data-overview__key" :title="item.key">{{ item.key }}</code>
          <span class="runtime-data-overview__desc" :title="item.label">{{ item.label }}</span>
          <span class="runtime-data-overview__badge" :class="{ 'is-empty': item.empty }">{{ item.status }}</span>
          <span class="runtime-data-overview__summary" :title="item.data">{{ item.preview || '—' }}</span>
          <t-icon name="chevron-right" size="14px" class="runtime-data-overview__arrow" />
        </button>
      </div>
    </section>
  </card-panel>

  <detail-drawer v-model:visible="detailVisible" :t="t" :header="t.config.runtimeOverviewDetailTitle">
    <div v-if="detail" class="runtime-data-overview__detail">
      <div class="u-meta-stack">
        <span class="muted-caption">{{ t.config.runtimeOverviewColKey }}</span>
        <code class="u-code-chip">{{ detail.key }}</code>
      </div>
      <div class="u-meta-stack">
        <span class="muted-caption">{{ t.config.runtimeOverviewColDesc }}</span>
        <span class="u-value-text">{{ detail.label }}</span>
      </div>
      <div class="u-meta-stack">
        <span class="muted-caption">{{ t.config.runtimeOverviewColSource }}</span>
        <span class="u-value-text">{{ detail.sourceLabel }}</span>
      </div>
      <div class="u-meta-stack">
        <span class="muted-caption">{{ t.config.runtimeOverviewColStatus }}</span>
        <span class="runtime-data-overview__badge" :class="{ 'is-empty': detail.empty }">{{ detail.status }}</span>
      </div>
      <div class="u-meta-stack">
        <span class="muted-caption">{{ t.config.runtimeOverviewColValue }}</span>
        <span class="u-value-text">{{ detail.summary || '—' }}</span>
      </div>
      <div class="u-meta-stack">
        <span class="muted-caption">{{ t.config.runtimeOverviewDataTitle }}</span>
        <div v-if="detail.data && !editing" class="runtime-data-overview__data u-drawer-content-scroll custom-scrollbar">
          <markdown-preview v-if="detailIsMarkdown" :t="t" :content="detail.data" />
          <pre v-else class="runtime-data-overview__raw">{{ detail.data }}</pre>
        </div>
        <span v-else-if="!editing" class="u-hint-text">{{ detail.empty ? t.config.runtimeOverviewEmpty : t.config.runtimeOverviewDataMasked }}</span>
        <template v-if="editing">
          <textarea v-model="draft" class="runtime-data-overview__editor custom-scrollbar" spellcheck="false" />
          <span class="u-hint-text">{{ t.config.runtimeOverviewEditHint }}</span>
          <span v-if="error" class="runtime-data-overview__error">{{ error }}</span>
        </template>
      </div>
      <div v-if="canEdit" class="runtime-data-overview__actions">
        <template v-if="editing">
          <t-button theme="primary" :loading="saving" @click="saveDetail">{{ t.common.save }}</t-button>
          <t-button variant="outline" :disabled="saving" @click="cancelEdit">{{ t.common.cancel }}</t-button>
        </template>
        <t-button v-else variant="outline" @click="startEdit">{{ t.common.edit }}</t-button>
      </div>
    </div>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import CardPanel from '@/components/common/card-panel.vue';
import DetailDrawer from '@/components/common/detail-drawer.vue';
import MarkdownPreview from '@/components/common/markdown-preview.vue';
import type { RuntimeOverviewEntryItem, RuntimeOverviewItem } from '@/types/config';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 文案集合 */
  t: Locale;
  /** 顶部专属维护入口 */
  entries: RuntimeOverviewEntryItem[];
  /** 只读状态表条目 */
  items: RuntimeOverviewItem[];
  /** 是否可编辑运行时数据（config:edit） */
  canEdit: boolean;
  /** 保存运行时数据：由 Model 写运行库并同步种子 */
  saveData: (key: string, value: string) => Promise<void>;
}>();

const router = useRouter();
/** 当前查看详情的条目 */
const detail = ref<RuntimeOverviewItem | null>(null);
/** 只读详情抽屉显示状态 */
const detailVisible = ref(false);
/** 是否处于编辑态 */
const editing = ref(false);
/** 编辑中的全文（保存时原样写回运行库） */
const draft = ref('');
/** 保存中状态 */
const saving = ref(false);
/** 保存失败原因（格式校验由后端按 key 判定） */
const error = ref('');

/**
 * 详情数据本身是否为 Markdown
 * @description Markdown 直接渲染；JSON / 多行清单等按原文展示，不再包一层代码块，
 *   避免详情容器与 markdown-preview 的 pre 形成嵌套的边框与滚动层
 */
const detailIsMarkdown = computed(() =>
  /^\s*(#{1,6}\s|[-*+]\s|\d+\.\s|>|\|)/m.test(detail.value?.data ?? ''));

/** 跳转到专属维护页 */
const openEntry = (entry: RuntimeOverviewEntryItem): void => {
  void router.push(entry.route);
};

/** 打开脚本维护项的只读详情 */
const openDetail = (item: RuntimeOverviewItem): void => {
  detail.value = item;
  editing.value = false;
  error.value = '';
  detailVisible.value = true;
};

/** 进入编辑态：以详情里格式化后的全文为初值 */
const startEdit = (): void => {
  draft.value = detail.value?.data ?? '';
  error.value = '';
  editing.value = true;
};

/** 取消编辑，回到只读详情 */
const cancelEdit = (): void => {
  editing.value = false;
  error.value = '';
};

/** 保存全文：后端按 key 校验格式并同步种子，失败时原地显示原因 */
const saveDetail = async (): Promise<void> => {
  if (!detail.value) return;
  saving.value = true;
  error.value = '';
  try {
    await props.saveData(detail.value.key, draft.value);
    editing.value = false;
    detailVisible.value = false;
  } catch (err) {
    error.value = err instanceof Error ? err.message : props.t.config.runtimeOverviewSaveFailed;
  } finally {
    saving.value = false;
  }
};
</script>

<style scoped>
@import "@/styles/components/config/runtime-data-overview.css";
</style>
