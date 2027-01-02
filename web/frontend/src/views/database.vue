<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.database.pageTitle"
    :subtitle="t.database.subtitle"
    :disable-anchor="true"
    :refresh-label="t.database.refreshAll"
    :refreshing="pageLoading"
    @refresh="refreshAll"
  >
    <template #actions>
      <div class="flex items-center gap-2 flex-shrink-0">
        <t-button
          v-if="authStore.isAdmin"
          variant="outline"
          size="large"
          :loading="backupLoading"
          @click="downloadBackup"
        >
          <template #icon><t-icon name="download" /></template>
          {{ t.database.backupBtn }}
        </t-button>
        <t-divider v-if="authStore.isAdmin && canEdit()" layout="vertical" />
        <t-button
          v-if="canEdit()"
          theme="danger"
          variant="outline"
          size="large"
          @click="openInitDrawer"
        >
          <template #icon><t-icon name="rollback" /></template>
          {{ t.database.initBtn }}
        </t-button>
      </div>
    </template>

    <database-status-card
      :t="t"
      :status="status"
      @refresh="loadStatus"
    />

    <database-table-browser
      v-model:keyword="tableKeyword"
      v-model:tab="activeTab"
      :t="t"
      :table-sort="tableSort"
      :tables="filteredTables"
      :selected-table="selectedTable"
      :schema="schema"
      :preview="preview"
      :offset="previewOffset"
      :estimated-rows="estimatedRows"
      :schema-columns="schemaColumns"
      :index-columns="indexColumns"
      :index-rows="indexRows"
      :result-columns="previewColumns"
      :result-rows="previewRows"
      @select="selectTable"
      @change-page="changePage"
      @toggle-sort="toggleTableSort"
      @export-csv="exportPreviewCsv"
    />

    <database-sql-console
      v-model:sql="sqlText"
      :t="t"
      :tables="tables"
      :result="queryResult"
      :columns="queryColumns"
      :rows="queryRows"
      :running="running"
      :can-edit="canEdit()"
      :history="sqlHistory"
      @run-query="runQuery"
      @execute="executeSql"
      @cancel="cancelQuery"
      @explain="explainQuery"
      @export-csv="exportQueryCsv"
      @apply-history="applySqlHistory"
      @clear-history="clearSqlHistory"
    />

    <database-scripts-panel
      v-model:keyword="scriptKeyword"
      :t="t"
      :scripts="filteredScripts"
      :selected-script="selectedScript"
      :content="scriptContent"
      @select="selectScript"
    />

    <database-audit-panel
      :t="t"
      :rows="auditRows"
      :columns="auditColumns"
      :total="auditTotal"
      :offset="auditOffset"
      :loading="auditsLoading"
      @refresh="loadAudits"
      @change-page="changeAuditPage"
    />

    <database-backup-panel
      :t="t"
      :status="backupStatus"
      :verifying-name="verifyingName"
      :verify-result="verifyResult"
      :restore-command="restoreCommand"
      @refresh="loadBackupStatus"
      @verify="verifyBackup"
      @copy-command="copyRestoreCommand"
    />

    <database-init-drawer
      v-model:visible="initDrawerVisible"
      v-model:form-data="initFormData"
      :t="t"
      :fields="initFields"
      :loading="initLoading"
      :database-name="databaseName"
      :impact="initImpact"
      :backup-ready="backupReady"
      :backup-checking="backupStatusLoading"
      :backup-error="backupStatusError"
      :is-mobile="isMobile"
      @confirm="submitInit"
    />
  </page-layout>
</template>

<script setup lang="ts">
import { useDatabaseModel } from '@/models/database-model';
import PageLayout from '@/components/common/page-layout.vue';
import DatabaseStatusCard from '@/components/database/database-status-card.vue';
import DatabaseTableBrowser from '@/components/database/database-table-browser.vue';
import DatabaseSqlConsole from '@/components/database/database-sql-console.vue';
import DatabaseScriptsPanel from '@/components/database/database-scripts-panel.vue';
import DatabaseAuditPanel from '@/components/database/database-audit-panel.vue';
import DatabaseBackupPanel from '@/components/database/database-backup-panel.vue';
import DatabaseInitDrawer from '@/components/database/database-init-drawer.vue';

const {
  t,
  authStore,
  pageLoading,
  isMobile,
  backupLoading,
  status,
  tables,
  filteredTables,
  tableKeyword,
  tableSort,
  toggleTableSort,
  selectedTable,
  schema,
  preview,
  previewOffset,
  activeTab,
  schemaColumns,
  indexColumns,
  indexRows,
  previewColumns,
  previewRows,
  sqlText,
  sqlHistory,
  applySqlHistory,
  clearSqlHistory,
  explainQuery,
  exportQueryCsv,
  queryResult,
  running,
  queryColumns,
  queryRows,
  filteredScripts,
  scriptKeyword,
  selectedScript,
  scriptContent,
  auditsLoading,
  auditRows,
  auditColumns,
  auditTotal,
  auditOffset,
  loadAudits,
  changeAuditPage,
  initDrawerVisible,
  initLoading,
  initFormData,
  backupStatus,
  verifyingName,
  verifyResult,
  restoreCommand,
  loadBackupStatus,
  verifyBackup,
  copyRestoreCommand,
  initFields,
  databaseName,
  initImpact,
  backupReady,
  backupStatusLoading,
  backupStatusError,
  canEdit,
  loadStatus,
  selectTable,
  changePage,
  estimatedRows,
  exportPreviewCsv,
  runQuery,
  executeSql,
  cancelQuery,
  selectScript,
  openInitDrawer,
  submitInit,
  downloadBackup,
  refreshAll,
} = useDatabaseModel();
</script>
