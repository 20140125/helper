<template>
  <form-drawer
    v-model="visible"
    :t="t"
    :header="t.aiMemory.hitsDetailTitle"
    :footer="false"
    :close-on-overlay-click="true"
    @close="emit('close')"
  >
    <div class="memory-hit-detail">
      <div class="memory-hit-detail__content">{{ content }}</div>
      <span class="memory-hit-detail__subtitle">{{ t.aiMemory.hitsDetailSubtitle }}</span>

      <div v-if="rows.length === 0 && !loading" class="empty-tip">
        {{ t.aiMemory.hitsDetailEmpty }}
      </div>
      <t-table
        v-else
        :data="rows"
        :columns="columns"
        row-key="id"
        hover
        stripe
        size="small"
        :loading="loading"
      >
        <template #query="{ row }">
          <span class="memory-hit-detail__query" :title="row.query">{{ row.query || '—' }}</span>
        </template>
        <template #matched="{ row }">
          <span :title="row.matched.join(' / ')">{{ row.matched.join(' / ') || '—' }}</span>
        </template>
        <template #reason="{ row }">
          <t-tag size="small" variant="light">{{ reasonText(row.reason) }}</t-tag>
        </template>
      </t-table>
    </div>
  </form-drawer>
</template>

<script setup lang="ts">
/**
 * AI 记忆召回命中明细抽屉
 * @description 点记忆表格「命中次数」打开，按时间倒序展示每轮注入的会话、提问、
 *   相关度得分、命中词元与入选原因；数据来自只读的 /ai-memory/hits 接口
 */
import { computed } from 'vue';
import type { TableColumn } from '@/types/table';
import type { Locale } from '@/types/locale';
import type { AiMemoryHitLog } from '@/types/ai-memory';
import FormDrawer from '@/components/common/form-drawer.vue';

/** 抽屉显隐（v-model:visible，Vue 3.4+ defineModel 语法糖） */
const visible = defineModel<boolean>('visible', { required: true });

const props = withDefaults(defineProps<{
  /** 语言包 */
  t: Locale;
  /** 逐轮命中明细 */
  hits: AiMemoryHitLog[];
  /** 明细加载中 */
  loading?: boolean;
  /** 当前记忆正文 */
  content?: string;
}>(), {
  loading: false,
  content: '',
});

const emit = defineEmits<{
  /** 抽屉关闭时清空父级状态 */
  (e: 'close'): void;
}>();

/** 表格行（补一列格式化后的命中时间） */
const rows = computed(() => props.hits.map((hit) => ({
  ...hit,
  hitText: hit.hit_at ? new Date(hit.hit_at).toLocaleString() : '-',
})));

/** 明细表格列定义 */
const columns = computed<TableColumn[]>(() => [
  { colKey: 'hitText', title: props.t.aiMemory.hitColTime, width: 170 },
  { colKey: 'conversation_id', title: props.t.aiMemory.hitColConversation, width: 220, ellipsis: true },
  { colKey: 'run_id', title: props.t.aiMemory.hitColRun, width: 220, ellipsis: true },
  { colKey: 'query', title: props.t.aiMemory.hitColQuery, ellipsis: true },
  { colKey: 'score', title: props.t.aiMemory.hitColScore, width: 100 },
  { colKey: 'matched', title: props.t.aiMemory.hitColMatched, width: 180, ellipsis: true },
  { colKey: 'reason', title: props.t.aiMemory.hitColReason, width: 120 },
]);

/** 入选原因标签文案：relevance / fallback / heat */
const reasonText = (reason: string): string => {
  if (reason === 'fallback') return props.t.aiMemory.hitReasonFallback;
  if (reason === 'heat') return props.t.aiMemory.hitReasonHeat;
  return props.t.aiMemory.hitReasonRelevance;
};
</script>

<style scoped>
@import "@/styles/components/ai-memory/memory-hit-detail-drawer.css";
</style>
