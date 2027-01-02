<template>
  <card-panel :title="t.database.backupPanelTitle" icon="cloud-download" icon-theme="amber">
    <template #actions>
      <t-button variant="outline" size="small" @click="emit('refresh')">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.common.refresh }}
      </t-button>
    </template>

    <div class="db-backup-meta">
      <span v-if="status?.scheduleTime">
        {{ t.database.backupScheduleOn(status.scheduleTime) }}
      </span>
      <span v-else>{{ t.database.backupScheduleOff }}</span>
      <span>{{ t.database.backupRetention(status?.retentionDays ?? 7) }}</span>
      <span>{{ t.database.backupDirLabel(status?.directory ?? '-') }}</span>
    </div>

    <div class="db-sub-title">{{ t.database.backupFilesTitle }}</div>
    <div v-if="!status || status.files.length === 0" class="empty-tip">
      {{ t.database.backupNoFiles }}
    </div>
    <div v-else class="db-backup-list">
      <div v-for="file in status.files" :key="file.name" class="db-backup-group">
        <div class="db-backup-item">
          <span class="db-backup-name" :title="file.name">{{ file.name }}</span>
          <span class="db-backup-meta-text">{{ formatSize(file.size) }} · {{ file.createdAt }}</span>
          <t-button
            size="small"
            variant="outline"
            :loading="verifyingName === file.name"
            @click="emit('verify', file.name)"
          >
            {{ t.database.backupVerifyBtn }}
          </t-button>
        </div>
        <t-alert
          v-if="verifyResult && verifyResult.name === file.name"
          class="db-backup-result"
          :theme="verifyResult.valid ? 'success' : 'error'"
          :message="verifyResult.valid
            ? t.database.backupVerifyOk(verifyResult.name, formatSize(verifyResult.bytes), verifyResult.sha256)
            : t.database.backupVerifyFail(verifyResult.name, verifyResult.message)"
        />
      </div>
    </div>

    <div class="db-sub-title">{{ t.database.restoreTitle }}</div>
    <p class="db-hint">{{ t.database.restoreHint }}</p>
    <pre class="db-restore-command custom-scrollbar-sm">{{ restoreCommand }}</pre>
    <t-button size="small" variant="outline" @click="emit('copy-command')">
      {{ t.database.restoreCopyBtn }}
    </t-button>
  </card-panel>
</template>

<script setup lang="ts">
import CardPanel from '@/components/common/card-panel.vue';
import { formatSize } from '@/utils/format';
import type { Locale } from '@/types/locale';
import type { DatabaseBackupStatus, DatabaseBackupVerifyResult } from '@/types/database';

defineProps<{
  /** i18n 文案集合 */
  t: Locale;
  /** 定时备份配置与落盘备份清单 */
  status: DatabaseBackupStatus | null;
  /** 正在校验的备份文件名 */
  verifyingName: string;
  /** 最近一次完整性校验结果 */
  verifyResult: DatabaseBackupVerifyResult | null;
  /** 恢复演练命令 */
  restoreCommand: string;
}>();

const emit = defineEmits<{
  /** 刷新备份状态 */
  (e: 'refresh'): void;
  /** 校验指定备份文件 */
  (e: 'verify', name: string): void;
  /** 复制恢复命令 */
  (e: 'copy-command'): void;
}>();
</script>

<style scoped>
@import "@/styles/components/database/database-backup-panel.css";
</style>
