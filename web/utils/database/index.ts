// ==============================
// 数据库管理工具函数 barrel
// @description routes/utils.ts 统一从这里重导出，路由文件不直接引用子模块
// ==============================

export { readDatabaseConfig, getPool, executeSql, getDatabaseStatus } from './connection';
export { toDateText, normalizeDbDateTime } from './datetime';
export {
  readGreetingsFromDb,
  readReminderQuotesFromDb,
  readTemplatesFromDb,
} from './content-library';
export {
  readCalendarCacheJson,
  listApiResponseFilesFromDb,
  listDailyDataFilesFromDb,
  readApiResponseEntriesFromDb,
} from './calendar-cache';
export { listTables, describeTable, previewTableRows } from './schema';
export { runReadOnlyQuery, runWriteQuery } from './sql-runner';
export { runConsoleQuery, cancelConsoleQuery } from './console';
export { recordDatabaseAudit, listDatabaseAudits, hasRecentSuccessfulBackup } from './audit';
export { getDatabaseHealth } from './health';
export { getBackupStatus, verifyBackupFile } from './backup-status';
export { listSqlScripts, readSqlScript, expandInitScript, initializeDatabase } from './scripts';
export {
  listBackupScripts,
  readBackupScript,
} from './backup-scripts';
export { streamDatabaseBackup } from './backup';
// 语言包读走缓存层（TTL + 写后失效），写仍直接落库并在成功后失效缓存
export { isI18nLang, updateI18nMessage, updateI18nPair } from './i18n';
export { readAllI18nTranslations, listI18nMessages, listI18nPairs } from './i18n-cache';
export {
  listExternalBatches,
  listExternalItems,
  deleteExternalBatch,
  validateExternalBatchKey,
  validateExternalSlotDate,
} from './external-data';
export {
  listAmapGeocodeEntries,
  writeAmapGeocodeEntry,
  deleteAmapGeocodeEntry,
  validateAmapGeocodeWrite,
} from './amap-geocode';
export type { AmapGeocodeEntry, AmapGeocodeWriteBody } from '@/types/amap-geocode';
export {
  listKnowledgeDocRows,
  saveUserKnowledgeDoc,
  markKnowledgeDocEditable,
  deleteKnowledgeDocRow,
} from './knowledge';
export {
  listAiSkillDocRows,
  getAiSkillDocRow,
  getAiSkillDocRevision,
  insertAiSkillDocRow,
  updateAiSkillDocRow,
  deleteAiSkillDocRow,
  setAiSkillDocEnabled,
  updateAiSkillDocText,
  normalizeSkillJsonList,
} from './ai-skill-docs';
export {
  getAiSkillDocOptions,
  listAiSkillDictItems,
  loadSkillValidationSets,
} from './ai-skill-meta';
// 技能库与 hp_ai_skill_docs 共用一份数据：安装 / 卸载只是启停说明书行
