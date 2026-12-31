<template>
  <card-panel :title="t.database.statusTitle" icon="server" icon-theme="primary">
    <template #actions>
      <t-button variant="outline" size="small" @click="emit('refresh')">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.common.refresh }}
      </t-button>
    </template>

    <div class="db-status-grid">
      <t-tag :theme="tagTheme">{{ tagText }}</t-tag>
      <span><b>{{ t.database.statusHost }}:</b> {{ hostText }}</span>
      <span><b>{{ t.database.statusDatabase }}:</b> {{ status?.database || '-' }}</span>
      <span><b>{{ t.database.statusVersion }}:</b> {{ status?.version || '-' }}</span>
    </div>
    <p v-if="status?.error" class="db-status-error">
      {{ t.database.statusError }}: {{ status.error }}
    </p>
    <p v-if="status && !status.configured" class="db-status-hint">
      {{ t.database.statusHint }}
    </p>

    <div v-if="health" class="db-health">
      <div class="db-sub-title">{{ t.database.statusHealthTitle }}</div>
      <div class="db-health-grid">
        <span>{{ t.database.statusUptime(uptimeDays) }}</span>
        <span>{{ t.database.statusConnections(health.threadsConnected, health.maxConnections) }}</span>
        <span>{{ t.database.statusSlowQueries(health.slowQueries) }}</span>
        <span>{{ t.database.statusQps(health.qps) }}</span>
        <span>{{ t.database.statusTableSize(sizeText, freeText) }}</span>
        <span :title="health.sqlMode" class="db-health-ellipsis">{{ t.database.statusSqlMode(health.sqlMode) }}</span>
        <span>{{ t.database.statusTimeZone(health.timeZone || '-', health.charset || '-') }}</span>
      </div>
    </div>
  </card-panel>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import CardPanel from '@/components/common/card-panel.vue';
import { formatSize } from '@/utils/format';
import type { Locale } from '@/types/locale';
import type { DatabaseStatus } from '@/types/database';

const props = defineProps<{
  /** i18n 文案集合 */
  t: Locale;
  /** 数据库连接状态，null 表示尚未加载 */
  status: DatabaseStatus | null;
}>();

const emit = defineEmits<{
  /** 重新探测连接状态 */
  (e: 'refresh'): void;
}>();

const tagText = computed(() => {
  if (!props.status) return props.t.database.statusUnknown;
  if (!props.status.configured) return props.t.database.statusNotConfigured;
  return props.status.connected ? props.t.database.statusConnected : props.t.database.statusDisconnected;
});

const tagTheme = computed<'success' | 'danger' | 'warning'>(() => {
  if (!props.status || !props.status.configured) return 'warning';
  return props.status.connected ? 'success' : 'danger';
});

const hostText = computed(() =>
  props.status?.host ? `${props.status.host}:${props.status.port}` : '-',
);

/** 运行健康指标，采集失败时不渲染指标区 */
const health = computed(() => props.status?.health ?? null);

/** 运行时长（天） */
const uptimeDays = computed(() => ((health.value?.uptimeSeconds ?? 0) / 86400).toFixed(1));

/** 数据与索引体积 */
const sizeText = computed(() => formatSize((health.value?.dataSize ?? 0) + (health.value?.indexSize ?? 0)));

/** 可回收的碎片空间 */
const freeText = computed(() => formatSize(health.value?.dataFree ?? 0));
</script>

<style scoped>
@import "@/styles/components/database/database-status-card.css";
</style>
