<template>
  <div class="apr-detail-panel">
    <div class="apr-detail-head">
      <span class="apr-detail-title">{{ t.approvals.detailTitle }}</span>
      <t-button variant="text" size="small" @click="emit('close')">
        <template #icon><t-icon name="close" /></template>
        {{ t.common.close }}
      </t-button>
    </div>

    <div class="apr-detail-fields">
      <div class="apr-detail-field u-meta-stack">
        <span class="apr-detail-label muted-caption">{{ t.approvals.colStatus }}</span>
        <t-tag
          class="apr-detail-status-tag"
          :theme="APPROVAL_STATUS_THEME[row.status] ?? 'default'"
          variant="light"
          size="small"
        >
          {{ statusText }}
        </t-tag>
      </div>
      <div v-for="field in fields" :key="field.label" class="apr-detail-field u-meta-stack">
        <span class="apr-detail-label muted-caption">{{ field.label }}</span>
        <span class="apr-detail-value u-value-text">{{ field.value }}</span>
      </div>
    </div>

    <!-- 表格里被省略的完整参数、申请理由与执行结果 -->
    <div class="apr-detail-block">
      <span class="apr-detail-label muted-caption">{{ t.approvals.colArgs }}</span>
      <pre class="apr-detail-pre">{{ argsText }}</pre>
    </div>

    <div class="apr-detail-block">
      <span class="apr-detail-label muted-caption">{{ t.approvals.colReason }}</span>
      <div class="apr-detail-text" :class="{ 'apr-detail-empty': !row.reason }">
        {{ row.reason || t.approvals.noReason }}
      </div>
    </div>

    <div class="apr-detail-block">
      <span class="apr-detail-label muted-caption">{{ t.approvals.colResult }}</span>
      <div class="apr-detail-text" :class="{ 'apr-detail-empty': !row.result }">
        {{ row.result || t.approvals.noResult }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { APPROVAL_STATUS_THEME } from '@/constants/approvals';
import { formatServerTime, prettifyJson } from '@/utils/format';
import type { Locale } from '@/types/locale';
import type { ApprovalRequest } from '@/types/ai-chat';

const props = defineProps<{
  /** i18n 语言包（由父页面通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 当前展开的审批单 */
  row: ApprovalRequest;
}>();

const emit = defineEmits<{
  /** 关闭详情面板 */
  (e: 'close'): void;
}>();

/** 完整工具参数：格式化 JSON，不做截断 */
const argsText = computed<string>(() => {
  const raw = JSON.stringify(props.row.args ?? {});
  return prettifyJson(raw) ?? raw;
});

/** 状态文案：与列表状态列取同一 i18n 键，缺文案时回退为状态原文 */
const statusText = computed<string>(() => {
  const dict = props.t.approvals;
  const status = props.row.status;
  const key = `tag${status.charAt(0).toUpperCase()}${status.slice(1)}` as keyof typeof dict;
  return String(dict[key] ?? status);
});

/** 详情字段列表：只展示有值的字段，标题随语言切换（状态单独用 t-tag 展示） */
const fields = computed<Array<{ label: string; value: string }>>(() => {
  const { row, t } = props;
  const dict = t.approvals;
  const all: Array<{ label: string; value: string }> = [
    { label: dict.colTool, value: row.tool },
    { label: dict.colUser, value: row.user },
    { label: dict.colCreated, value: formatServerTime(row.created_at) },
    { label: dict.fieldConversation, value: row.conversation_id },
    { label: dict.fieldDecidedAt, value: row.decided_at ? formatServerTime(row.decided_at) : '' },
    { label: dict.fieldDecidedBy, value: row.decided_by ?? '' },
  ];
  return all.filter((field) => field.value.trim() !== '');
});
</script>

<style scoped>
@import "@/styles/components/approvals/approval-detail-panel.css";
</style>
