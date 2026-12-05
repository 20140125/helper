<template>
  <!-- 说明与参数定义收进展开行：表格保持紧凑，点击工具行或「查看详情」才在该行下方展示 -->
  <div class="tool-summary">
    <!-- 清单级状态单独成条：加载中 / 加载失败时所有行都拿不到说明，展开前就要看得见并可重试 -->
    <div
      v-if="catalogState !== 'ready'"
      class="tool-summary__notice"
      :class="{ 'tool-summary__notice--error': catalogState === 'error' }"
    >
      <span>{{ catalogState === 'loading' ? t.aiChatAdmin.toolCatalogLoading : t.aiChatAdmin.toolCatalogFailed }}</span>
      <t-button v-if="catalogState === 'error'" size="small" variant="outline" @click="emit('retry')">
        {{ t.common.operationFailedRetry }}
      </t-button>
    </div>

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
        <div @click.stop>
          <div class="tool-summary__detail">
            <div class="tool-summary__section">
              <div class="tool-summary__section-title">{{ t.navigationAdmin.fieldDescription }}</div>
              <div v-if="row.description" class="tool-summary__text">{{ row.description }}</div>
              <span v-else class="tool-summary__muted muted-caption">{{ descriptionHint(row.descriptionState) }}</span>
              <t-button
                v-if="canViewSkillDoc && (row.descriptionState === 'ok' || row.descriptionState === 'missing')"
                class="tool-summary__skill-link"
                variant="text"
                theme="primary"
                size="small"
                @click.stop="toggleSkillDoc(row.name)"
              >
                {{ skillDocName === row.name ? t.common.close : t.aiChatAdmin.viewSkillDoc }}
              </t-button>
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
                  <span v-if="param.type" class="tool-summary__param-type u-accent-text">{{ param.type }}</span>
                  <span :title="param.description">{{ param.description }}</span>
                </div>
              </div>
              <span v-else class="tool-summary__muted muted-caption">—</span>
            </div>
          </div>
          <tool-skill-doc
            v-if="skillDocName === row.name"
            :t="t"
            :name="row.name"
            :content="skillDocs[row.name] ?? ''"
            :state="skillDocState"
            @retry="emit('retry-skill-docs')"
          />
        </div>
      </template>
    </t-table>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { formatAiDuration, formatAiPercent } from '@/utils/ai-chat-admin';
import { extractToolParameterDocs } from '@/utils/ai-chat';
import type { Locale } from '@/types/locale';
import type {
  AiChatAdminToolStat,
  AiToolCatalogState,
  AiToolDescriptionState,
  AiSkillDocLoadState,
} from '@/types/ai-chat-admin';
import ToolSkillDoc from './tool-skill-doc.vue';

const props = defineProps<{
  /** i18n 语言包（由父组件传入，响应式） */
  t: Locale;
  /** 按工具名聚合的调用统计（已合并工具说明与参数定义） */
  stats: AiChatAdminToolStat[];
  /** 工具说明清单的加载状态 */
  catalogState: AiToolCatalogState;
  /** 是否可查看技能说明书 */
  canViewSkillDoc: boolean;
  /** 技能名到说明书正文的映射（首次点开时懒加载） */
  skillDocs: Record<string, string>;
  /** 技能说明书清单的加载状态 */
  skillDocState: AiSkillDocLoadState;
}>();

const emit = defineEmits<{
  /** 重试加载工具说明清单 */
  (e: 'retry'): void;
  /** 首次点开说明书时懒加载技能库清单 */
  (e: 'load-skill-doc'): void;
  /** 说明书清单加载失败后重试 */
  (e: 'retry-skill-docs'): void;
}>();

/** 当前展开的工具名，空串表示全部收起 */
const expandedName = ref('');

/** 当前就地展示说明书的工具名，空串表示不展示 */
const skillDocName = ref('');

/** 表格展开行 keys：只展开当前点击的那一行 */
const expandedRowKeys = computed<Array<string | number>>(() =>
  expandedName.value ? [expandedName.value] : [],
);

/**
 * 说明区按状态给出明确原因
 * @param {AiToolDescriptionState} state - 该工具说明的展示状态
 * @returns {string} 当前语言下的提示文案
 * @description 不再把「已下线」「无权限」「未配置」「加载失败」统一显示成「暂无描述」
 */
const descriptionHint = (state: AiToolDescriptionState): string => {
  const t = props.t.aiChatAdmin;
  if (state === 'pending') {
    return props.catalogState === 'error' ? t.toolCatalogFailed : t.toolDescPending;
  }
  if (state === 'missing') return t.toolDescMissing;
  if (state === 'unavailable') return t.toolDescUnavailable;
  return t.toolDescRetired;
};

/**
 * 切换某一行工具的详情
 * @param {string} name - 工具名
 * @returns {void}
 * @description 点击同一行时收起，避免展开区常驻撑高表格
 */
const toggleRow = (name: string): void => {
  expandedName.value = expandedName.value === name ? '' : name;
  skillDocName.value = '';
};

/**
 * 就地展开或收起某个工具的技能说明书
 * @param {string} name - 工具名
 * @returns {void}
 * @description 首次点开时通知 Model 懒加载清单，同一行再点即收起
 */
const toggleSkillDoc = (name: string): void => {
  if (skillDocName.value === name) {
    skillDocName.value = '';
    return;
  }
  skillDocName.value = name;
  emit('load-skill-doc');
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
@import "@/styles/components/ai-chat-admin/tool-summary.css";
</style>
