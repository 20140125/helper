<template>
  <!-- 说明与参数定义收进展开行：表格保持紧凑，点击工具行或「查看详情」才在该行下方展示 -->
  <t-table
    :data="stats"
    :columns="columns"
    row-key="name"
    size="small"
    :empty="t.aiChatAdmin.toolsEmpty"
    :expanded-row-keys="expandedRowKeys"
    :expand-icon="false"
    hover
    stripe
    @row-click="onRowClick"
  >
    <template #actions="{ row }">
      <t-button variant="text" theme="primary" size="small" @click.stop="toggleRow(row.name)">
        {{ expandedName === row.name ? t.common.close : t.aiChatAdmin.viewDetail }}
      </t-button>
    </template>
    <template #expandedRow="{ row }">
      <div class="tool-summary__detail" @click.stop>
        <div class="tool-summary__section">
          <div class="tool-summary__section-title">{{ t.navigationAdmin.fieldDescription }}</div>
          <div v-if="row.description" class="tool-summary__text">{{ row.description }}</div>
          <span v-else class="tool-summary__muted">{{ t.rbac.noDescription }}</span>
        </div>
        <div class="tool-summary__section">
          <div class="tool-summary__section-title">{{ t.aiChatAdmin.stepArgs }}</div>
          <div v-if="extractToolParameterDocs(row.parameters).length > 0" class="tool-summary__params">
            <div
              v-for="param in extractToolParameterDocs(row.parameters)"
              :key="param.name"
              class="tool-summary__param"
            >
              <code>{{ param.name }}</code>
              <span v-if="param.type" class="tool-summary__param-type">{{ param.type }}</span>
              <span :title="param.description">{{ param.description }}</span>
            </div>
          </div>
          <span v-else class="tool-summary__muted">—</span>
        </div>
      </div>
    </template>
  </t-table>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { formatAiDuration, formatAiPercent } from '@/utils/ai-chat-admin';
import { extractToolParameterDocs } from '@/utils/ai-chat';
import type { Locale } from '@/types/locale';
import type { AiChatAdminToolStat } from '@/types/ai-chat-admin';

const props = defineProps<{
  /** i18n 语言包（由父组件传入，响应式） */
  t: Locale;
  /** 按工具名聚合的调用统计（已合并工具说明与参数定义） */
  stats: AiChatAdminToolStat[];
}>();

/** 当前展开的工具名，空串表示全部收起 */
const expandedName = ref('');

/** 表格展开行 keys：只展开当前点击的那一行 */
const expandedRowKeys = computed<Array<string | number>>(() =>
  expandedName.value ? [expandedName.value] : [],
);

/**
 * 切换某一行工具的详情
 * @param {string} name - 工具名
 * @returns {void}
 * @description 点击同一行时收起，避免展开区常驻撑高表格
 */
const toggleRow = (name: string): void => {
  expandedName.value = expandedName.value === name ? '' : name;
};

/**
 * 表格行点击
 * @param {{ row: AiChatAdminToolStat }} ctx - TDesign 行点击上下文
 * @returns {void}
 * @description 与操作列按钮共用同一套展开逻辑
 */
const onRowClick = (ctx: { row: AiChatAdminToolStat }): void => {
  toggleRow(ctx.row.name);
};

/** 工具汇总表格列定义（随语言切换） */
const columns = computed<Array<Record<string, unknown>>>(() => {
  const t = props.t.aiChatAdmin;
  return [
    { colKey: 'name', title: t.toolColName, minWidth: 180 },
    { colKey: 'calls', title: t.toolColCalls, width: 120 },
    { colKey: 'failures', title: t.toolColFailures, width: 120 },
    {
      colKey: 'avg_duration_ms', title: t.toolColAvgDuration, width: 140,
      cell: (_h: unknown, ctx: { row: AiChatAdminToolStat }) => formatAiDuration(ctx.row.avg_duration_ms),
    },
    {
      colKey: 'success_rate', title: t.toolColSuccessRate, width: 140,
      cell: (_h: unknown, ctx: { row: AiChatAdminToolStat }) => formatAiPercent(ctx.row.success_rate),
    },
    { colKey: 'actions', title: t.colActions, width: 110 },
  ];
});
</script>

<style scoped>
/* 展开区在工具行下方：两栏自适应，长说明内部滚动，不再撑高统计行 */
.tool-summary__detail {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 16px;
  padding: 10px 12px;
  border-radius: 6px;
  background: var(--bg-secondary);
}

.tool-summary__section-title {
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
}

.tool-summary__text {
  max-height: 12em;
  overflow: auto;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-primary);
  white-space: pre-wrap;
  word-break: break-word;
}

.tool-summary__muted {
  font-size: 12px;
  color: var(--text-muted);
}

.tool-summary__params {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--text-secondary);
}

.tool-summary__param {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
}

.tool-summary__param code {
  font-family: 'JetBrains Mono', 'Source Code Pro', monospace;
  color: var(--text-primary);
}

.tool-summary__param-type {
  color: var(--accent-primary, #0052d9);
}
</style>
