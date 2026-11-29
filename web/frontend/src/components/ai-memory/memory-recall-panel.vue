<template>
  <card-panel :title="t.aiMemory.recallTitle" icon="search" icon-theme="primary">
    <template #title-extra>
      <span class="text-xs" style="color: var(--text-muted);">{{ t.aiMemory.recallSubtitle }}</span>
    </template>

    <div class="filter-bar recall-filter-bar">
      <t-input
        v-model="modelValue"
        :placeholder="t.aiMemory.recallPlaceholder"
        clearable
        size="large"
        style="width: 260px;"
        @enter="emit('recall')"
      >
        <template #prefix-icon><t-icon name="search" /></template>
      </t-input>
      <t-button theme="primary" size="large" :loading="loading" @click="emit('recall')">
        {{ t.aiMemory.recallBtn }}
      </t-button>
    </div>

    <div v-if="!performed" class="empty-tip">{{ t.aiMemory.recallIdle }}</div>
    <div v-else-if="hits.length === 0" class="empty-tip">{{ t.aiMemory.recallEmpty }}</div>
    <div v-else class="recall-list">
      <div
        v-for="(hit, index) in hits"
        :key="hit.id"
        class="recall-hit"
      >
        <div class="recall-hit-header">
          <span>{{ index + 1 }}. {{ hit.content }}</span>
          <span class="recall-hit-meta">
            <t-tag v-if="hit.reason === 'fallback'" size="small" variant="light">
              {{ t.aiMemory.fallbackTag }}
            </t-tag>
            <template v-else>{{ t.aiMemory.scoreLabel }} {{ hit.score.toFixed(3) }}</template>
          </span>
        </div>
        <div v-if="hit.matched.length > 0" class="recall-hit-matched">
          {{ hit.matched.join(' / ') }}
        </div>
      </div>
    </div>
  </card-panel>
</template>

<script setup lang="ts">
import CardPanel from '@/components/common/card-panel.vue';
import type { Locale } from '@/types/locale';
import type { AiMemoryRecallHit } from '@/types/ai-memory';

defineProps<{
  /** i18n 语言包（由父页面传入，响应式） */
  t: Locale;
  /** 召回命中明细，顺序即注入顺序 */
  hits: AiMemoryRecallHit[];
  /** 是否已执行过验证 */
  performed: boolean;
  /** 验证请求进行中 */
  loading: boolean;
}>();

const emit = defineEmits<{
  /** 点击验证召回按钮 */
  (e: 'recall'): void;
}>();

/** 模拟提问输入值（v-model，Vue 3.4+ defineModel 语法糖） */
const modelValue = defineModel<string>({ required: true });
</script>

<style scoped>
@import "@/styles/common.css";

/* 筛选栏与结果列表之间留出整行间距，避免第一条结果贴住输入框 */
.recall-filter-bar {
  margin-bottom: 16px;
}

.recall-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.recall-hit {
  padding: 12px 16px;
  border: 1px solid var(--td-component-stroke);
  border-radius: 8px;
}

.recall-hit-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  line-height: 1.6;
}

.recall-hit-meta {
  flex-shrink: 0;
  color: var(--text-muted);
  font-size: 12px;
}

.recall-hit-matched {
  margin-top: 8px;
  color: var(--text-muted);
  font-size: 12px;
  word-break: break-all;
}
</style>
