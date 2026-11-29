// ==============================
// 数据库管理工具函数 barrel
// @description routes/utils.ts 统一从这里重导出，路由文件不直接引用子模块
// ==============================

export { readDatabaseConfig, getPool, executeSql, getDatabaseStatus } from './connection';
export { toDateText, normalizeDbDateTime } from './datetime';
export {
  normalizeCacheKey,
  readTableBody,
  writeTableBody,
  tableKeyExists,
  deleteTableKey,
  listTableEntries,
  tableKeyMtime,
  readCacheBody,
  readCacheJson,
  writeCacheBody,
  writeCacheJson,
  deleteCacheKey,
  cacheKeyExists,
  listCacheKeys,
  listCacheEntries,
} from './cache-tables';
export {
  readGreetingsFromDb,
  readReminderQuotesFromDb,
  readTemplatesFromDb,
} from './content-library';
export {
  readCalendarCacheJson,
  listCalendarCacheKeys,
  listApiResponseFilesFromDb,
  listDailyDataFilesFromDb,
  readApiResponseEntriesFromDb,
} from './calendar-cache';
export { listTables, describeTable, previewTableRows } from './schema';
export { runReadOnlyQuery, runWriteQuery } from './sql-runner';
export { listSqlScripts, readSqlScript, expandInitScript, initializeDatabase } from './scripts';
export {
  ensureBackupScriptSchema,
  listBackupScripts,
  readBackupScript,
} from './backup-scripts';
export { streamDatabaseBackup } from './backup';
export {
  isI18nLang,
  readAllI18nTranslations,
  listI18nMessages,
  updateI18nMessage,
  listI18nPairs,
  updateI18nPair,
} from './i18n';
export {
  listExternalBatches,
  listExternalItems,
  deleteExternalBatch,
  validateExternalBatchKey,
} from './external-data';
export {
  listAmapGeocodeEntries,
  writeAmapGeocodeEntry,
  deleteAmapGeocodeEntry,
  validateAmapGeocodeWrite,
} from './amap-geocode';
export type { AmapGeocodeEntry, AmapGeocodeWriteBody } from '@/types/amap-geocode';
export {
  ensureKnowledgeDocSchema,
  listKnowledgeDocRows,
  saveUserKnowledgeDoc,
  deleteKnowledgeDocRow,
} from './knowledge';
export {
  ensureAiSkillDocSchema,
  listAiSkillDocRows,
  getAiSkillDocRow,
  getAiSkillDocRevision,
  insertAiSkillDocRow,
  updateAiSkillDocRow,
  deleteAiSkillDocRow,
  setAiSkillDocEnabled,
  normalizeSkillJsonList,
} from './ai-skill-docs';
export {
  ensureAiSkillMetaSchema,
  getAiSkillDocOptions,
  listAiSkillDictItems,
  listAiToolRecords,
  loadSkillValidationSets,
  syncAiTools,
} from './ai-skill-meta';
// 技能库与 hp_ai_skill_docs 共用一份数据：安装 / 卸载只是启停说明书行
