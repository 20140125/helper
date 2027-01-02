export type { Rule } from '@/types/rule';
export type { Webhook } from '@/types/webhook';

export { PROJECT_DIR } from '@/utils/paths';

// 通用响应（从独立模块重导出，避免循环依赖）
export {
  ErrorCode,
  returnResponse,
  createHttpError,
  badRequest,
  notFound,
  resolveHttpErrorCode,
} from '@/utils/response';

// 统一异步 handler 包装与全局错误中间件（避免 async 路由的 rejection 变成未处理异常）
export { asyncHandler, errorHandler } from '@/utils/http-error';
export { setupTimestampLogger } from '@/utils/logger';
export { getLocalIp } from '@/utils/network';

// 从各 utils 模块重新导出，保持路由文件的引用路径不变
export { ENV_FILE } from '@/types/env';
export { readEnvFile, writeEnvFile, formatEnvValue } from '@/utils/env';
export { ScriptResult, formatDate, runScript } from '@/utils/script';
export type { LauncherStatus } from '@/types/launcher';
export { readRules, writeRules } from '@/utils/storage';
export { readWebhooks, readMaskedWebhooks, writeWebhooks } from '@/utils/storage';
export type {
  AiModelGroup,
  AiModelEntry,
  AiModelGroupBody,
  AiModelPricing,
  AiModelFetchBody,
  AiModelTestBody,
  AiModelTestResult,
  AiModelEntryTestResult,
  RemoteModelOption,
} from '@/types/ai-model-config';
export {
  readAiModelGroups,
  writeAiModelGroups,
  maskAiModelGroup,
  validateAiModelGroupBody,
  buildAiModelGroup,
  findAiModelGroupByModel,
  ensureSingleDefaultModel,
  parseModelKey,
} from '@/utils/ai-model-config';
export { fetchRemoteModels } from '@/utils/ai-model-config-fetch';
export { testModelAvailability } from '@/utils/ai-model-config-test';
export {
  saveAuthCode,
  getAuthCode,
  consumeAuthCode,
  getAuthTargetEmail,
  getAuthMailFromName,
  createMailTransporter,
  generateAuthCode,
  isAdminEmail,
  signJwt,
  verifyJwt,
  readUsers,
  recordUserLogin,
  setAuthCookie,
  clearAuthCookie,
} from '@/utils/auth';
export {
  buildAuthCodeMailHtml,
  buildAuthCodeMailSubject,
  getAuthCodeMailConfig,
} from '@/utils/auth-code-mail';
export {
  DEFAULT_AUTH_CODE_KEY,
  AI_PERSONA_KEY,
  ensureEnvConfigSeed,
  readEnvConfigMap,
  readPublicEnvConfig,
  upsertEnvConfig,
  getDefaultAuthCode,
} from '@/utils/env-config';
// 生日列表浏览态预览：农历生日换算为当年公历日期与倒计时
export { getBirthdayPreview } from '@/utils/birthday-preview';
export type { BirthdayLunarPreview } from '@/types/config';
// 贾维斯完整 system prompt：Web「贾维斯人设」页写库后刷新同步快照，下一次对话即时生效
export { getAiPrompt, refreshAiPrompt } from '@/utils/ai-chat/persona-store';
export { type TemplateData, type PlaygroundTemplateInput } from '@/types/playground';
export {
  listTemplates,
  getTemplateById,
  createTemplate,
  updateTemplateFields,
  deleteTemplateById,
  parseAndValidateFields,
} from '@/utils/playground';
export { runDaemonScript } from '@/utils/daemon';
export { ensureRuntimeDir, resolvePidFile, readPidFile } from '@/utils/runtime';
export {
  runWebScript,
  readLauncherPid,
  readWebServiceStatus,
  startWebService,
  stopWebService,
  restartWebServiceByNode,
} from '@/utils/web-service';
export { WebServiceStatus } from '@/types/web-service';
export {
  readLauncherStatus,
  webScriptExists,
  startWebServiceByLauncher,
  scheduleWebServiceRestart,
} from '@/utils/launcher';
export { DEFAULT_LOG_PAGE_SIZE } from '@/types/log';
export {
  listLogSources,
  isLogSourceValid,
  readSourceLogRows,
  clearLogSource,
} from '@/utils/logs';
export {
  insertRunLog,
  flushRunLogs,
  getLogRetentionDays,
  listRunLogSources,
  readRunLogRows,
  listRunLogRows,
  getRunLogById,
  renderRunLogRows,
  clearRunLogs,
  purgeExpiredRunLogs,
} from '@/utils/run-log';
export { notifyAllWebhooks } from '@/utils/wecom-notify';
export { getOsRelease, getMemoryInfo, getDiskInfo, getSystemUptime, readDaemonPidInfo, readAnnualPid } from '@/utils/system';
export { handleFileUpload, handleSkinBackgroundUpload } from '@/utils/upload';
export {
  handleAppBackgroundUpload,
  readAppBackground,
  saveAppBackground,
  clearAppBackground,
  isSafeAppBackgroundUrl,
} from '@/utils/app-background';
export {
  normalizeSurfaceOpacity,
  readUserAppearance,
  upsertUserAppearance,
} from '@/utils/user-appearance';
export {
  validateRequiredArgs,
  buildFinalArgs,
  execUpdateScript,
  resolveUpdateScriptPath,
  updateScriptExists,
} from '@/utils/update-tools';
export {
  readTemplates as readMsgTemplates,
  writeTemplates as writeMsgTemplates,
  readRawTemplates,
  writeRawTemplates,
  renderTemplate,
  loadDailyPlaceholders,
} from '@/utils/templates';
export { attachUserInfo, requirePermission, withPermission } from '@/utils/permission';
export { accessLogMiddleware } from '@/utils/access-log';
export type { Permission } from '@/types/permission';
export {
  readRbacConfig,
  writeRbacConfig,
  getUserPermissionsByEmail,
  getUserRoleId,
  getUserRoleConfig,
  readPermissionMetas,
  writePermissionMetas,
  createPermissionMeta,
  updatePermissionMeta,
  readAllPermissionCodes,
  getRbacRolesView,
  validatePermissionFields,
} from '@/utils/rbac';
export type { RbacConfig, RoleConfig, UserRole, PermissionMeta, PermissionBody, RbacRolesView } from '@/types/rbac';
export {
  readPermissionRequests,
    writePermissionRequests,
  createPermissionRequest,
  findPendingRequest,
  approveRequest,
  buildApplyMarkdown,
  buildApprovedMarkdown,
  alreadyResolvedHtml,
  approveSuccessHtml,
  sendApprovalEmail,
  sendRejectionEmail,
} from '@/utils/permission-request';
export type {
  PermissionRequest,
  PermissionRequestsStore,
  ApplyPermissionBody,
  ApprovePermissionBody,
  RejectPermissionBody,
} from '@/types/permission-request';
export {
  readApiCategories,
  writeApiCategories,
} from '@/utils/api-categories';
export {
  readApiItems,
  writeApiItems,
  updateApiItemDoc,
  executeProxyRequest,
  generateAiApiDoc,
  resolveDocOnCreate,
  resolveDocOnUpdate,
} from '@/utils/api-management';
export type { ProxyError } from '@/types/api-management';
export type {
  ApiCategory,
  ApiItem,
  CreateApiCategoryBody,
  UpdateApiCategoryBody,
  CreateApiItemBody,
  UpdateApiItemBody,
  GenerateApiDocBody,
  ExecuteApiBody,
  ExecuteApiResult,
} from '@/types/api-management';
export { GREETINGS_GROUPS } from '@/types/greetings';
export { generateGreetingDraft } from '@/utils/ai-chat/greeting-draft';
export {
  readGreetingsFile,
  writeGreetingsFile,
  flattenGreetings,
  rebuildGreetingsFile,
  readGreetingItems,
} from '@/utils/greetings';
export type {
  GreetingItem,
  GreetingsGroup,
  GreetingsFile,
  CreateGreetingBody,
  UpdateGreetingBody,
  GreetingAiDraftBody,
  GreetingAiDraftInput,
  GreetingAiDraft,
} from '@/types/greetings';
export { REMINDER_QUOTES_BUCKETS } from '@/types/reminder-quotes';
export {
  readReminderQuotesFile,
  writeReminderQuotesFile,
  flattenReminderQuotes,
  rebuildReminderQuotesFile,
  isValidReminderBucket,
  readReminderQuoteItems,
} from '@/utils/reminder-quotes';
export type {
  ReminderQuoteItem,
  ReminderQuotesBucket,
  ReminderQuotesFile,
  CreateReminderQuoteBody,
  UpdateReminderQuoteBody,
} from '@/types/reminder-quotes';
export { TOOLS_IMAGES_DIR, TOOLS_IMAGES_URL_PREFIX } from '@/types/skill-map';
export { getAmapJsConfig } from '@/utils/skill-map';
export { getAmapKey } from '@/utils/ai-chat/tools/_amap-shared';

export {
  listConversations,
  readConversation,
  readConversationPage,
  createConversation,
  deleteConversation,
  writeConversation,
  replaceMessages,
  validateLlmConfig,
  getAvailableModels,
  isVisionModel,
  sanitizeImageDataUrls,
  sanitizeChatDocuments,
  buildUserContent,
  getAvailableTools,
  ALL_TOOLS,
  buildSystemPrompt,
  BASE_TOOL_NAMES,
  rankToolMatches,
  rerankTools,
  selectToolsByScenario,
  runAgentLoop,
  handleGenerativeModel,
  isGenerativeModel,
  appendRunTrace,
  flushRunTraces,
  listRunTraces,
  pruneRunTraces,
  summarizeTraces,
  runInspection,
  buildInspectionPrompt,
  readInspectorConfig,
  getInspectorStatus,
  startInspectionNow,
  handleIncomingMessage,
  verifyWebhookToken,
  readMemory,
  clearMemory,
  pickMemoryForPrompt,
  rememberFromTurn,
  isMemoryEnabled,
  rankMemoriesByQuery,
  planMemoryRecall,
  removeMemoryItem,
  previewMemoryRecall,
  listMemoryUsers,
  listMemoryHits,
  extractMessageText,
  listApprovals,
  updateApproval,
  executeApproval,
  deleteFailedApproval,
  notifyApprovalResult,
  listSkillMetas,
  findSkillDoc,
  findSkillDocByTool,
  searchKnowledge,
  buildKnowledgeIndex,
  resetKnowledgeIndex,
  validateAiChatSkinBody,
  readAiChatSkin,
  upsertAiChatSkin,
  isValidAiChatSkinKey,
  validateAiChatSkinPresetBody,
  normalizeAiChatSkinPresetVars,
  listAiChatSkinPresets,
  upsertAiChatSkinPreset,
} from '@/utils/ai-chat';

// 贾维斯工具参数 Schema 与工具裁剪类型（BASE_TOOL_NAMES 已由上方 ai-chat barrel 导出）
export {
  getToolRecord,
  listToolRecords,
  getToolSchema,
  refreshToolSchemas,
} from '@/utils/ai-chat/tool-schemas';
export type { ToolScopeResult, ToolTriggerDoc } from '@/utils/ai-chat/tool-scope';

// 数据库模块统一重导出（连接池、库表浏览、SQL 执行、建表脚本初始化与各管理页读库工具）
export {
  // 数据库管理（连接池、库表浏览、SQL 执行、建表脚本初始化）
  getDatabaseStatus,
  getDatabaseHealth,
  getBackupStatus,
  verifyBackupFile,
  listTables,
  describeTable,
  previewTableRows,
  runReadOnlyQuery,
  runWriteQuery,
  cancelConsoleQuery,
  recordDatabaseAudit,
  listDatabaseAudits,
  hasRecentSuccessfulBackup,
  listSqlScripts,
  readSqlScript,
  expandInitScript,
  initializeDatabase,
  streamDatabaseBackup,
  // 前端 i18n 语言包（运行时读库与管理页读写）
  isI18nLang,
  readAllI18nTranslations,
  listI18nMessages,
  updateI18nMessage,
  listI18nPairs,
  updateI18nPair,
  // 外部数据管理页（按批次检索 hp_external_batch / hp_external_item，事务内删除整批数据）
  listExternalBatches,
  listExternalItems,
  deleteExternalBatch,
  validateExternalBatchKey,
  validateExternalSlotDate,
  // 高德地理编码缓存独立页（hp_cache_amap_geocode）
  listAmapGeocodeEntries,
  writeAmapGeocodeEntry,
  deleteAmapGeocodeEntry,
  validateAmapGeocodeWrite,
  // md 技能说明书（hp_ai_skill_docs 唯一真源：行读写与工具选项）
  listAiSkillDocRows,
  getAiSkillDocRow,
  getAiSkillDocRevision,
  insertAiSkillDocRow,
  updateAiSkillDocRow,
  deleteAiSkillDocRow,
  setAiSkillDocEnabled,
  updateAiSkillDocText,
  getAiSkillDocOptions,
} from '@/utils/database';
export { DATABASE_BACKUP_SCRIPT_KEY } from '@/types/database';
export type {
  DatabaseStatus,
  DatabaseTable,
  DatabaseTableSchema,
  DatabaseScriptFile,
  SqlExecution,
  DatabaseInitResult,
} from '@/types/database';

// 前端 i18n 语言包类型
export type {
  I18nLang,
  I18nTranslation,
  I18nTranslationsMap,
  I18nMessage,
  I18nMessageList,
  I18nMessageQuery,
  I18nPair,
  I18nPairList,
  I18nPairQuery,
  I18nValueType,
} from '@/types/i18n';

// 外部数据管理页类型
export type {
  ExternalBatchQuery,
  ExternalBatchItem,
  ExternalBatchList,
  ExternalBatchListResponse,
  ExternalItemQuery,
  ExternalItem,
  ExternalItemList,
  ExternalItemListResponse,
  ExternalBatchDeleteQuery,
  ExternalBatchDeleteResult,
  ExternalBatchDeleteResponse,
} from '@/types/external-data';

export type { AmapGeocodeEntry, AmapGeocodeWriteBody } from '@/types/amap-geocode';

export {
  normalizeDocName,
  listKnowledgeDocs,
  readDocRecord,
  isEditableDoc,
  readDocByPath,
  normalizeKnowledgeDocPath,
  writeKnowledgeDoc,
  deleteKnowledgeDoc,
  importSystemDoc,
  getDocContentBytes,
  initKnowledgeDocs,
  refreshKnowledgeDocs,
  getKnowledgeDocEntries,
} from '@/utils/knowledge';

// md 技能说明书（hp_ai_skill_docs 为唯一真源，Web 管理页维护，改完即时生效）
export {
  initAiSkillDocs,
  refreshAiSkillDocs,
  startAiSkillDocsAutoRefresh,
  stopAiSkillDocsAutoRefresh,
} from '@/utils/ai-chat/skill-docs';
export { validateAiSkillDocBody } from '@/utils/ai-skill-docs';
export { generateSkillDraft } from '@/utils/ai-chat/skill-draft';
// 技能库与 hp_ai_skill_docs 共用一份数据：安装 / 卸载只是启停说明书行
export type { AiSkillDocRecord, AiSkillDocWriteBody, AiSkillDocValidation } from '@/types/ai-skill-doc';
export type { AiSkillDocOption, AiSkillDocOptions } from '@/types/ai-skill-meta';

// 首页首屏聚合
export type { BootstrapData, BootstrapDataKey, SystemStatusSnapshot } from '@/types/bootstrap';
export { getSystemStatus, buildBootstrapData, parseBootstrapOnly } from '@/utils/bootstrap';

// AI 回话管理页（运行追踪 + 消息流水，只读）
export { listAiChatAdminRuns, getAiChatAdminRunDetail } from '@/utils/ai-chat/admin-queries';
// 贾维斯会话分享快照（导出正文落库，供 /share/:token 只读页使用）
export {
  AI_CHAT_SHARE_MAX_CONTENT_CHARS,
  AI_CHAT_SHARE_MAX_TITLE_CHARS,
  isSafeAiChatShareToken,
  createAiChatShare,
  readAiChatShare,
} from '@/utils/ai-chat/share-store';
export type { AiChatShare } from '@/utils/ai-chat/share-store';
export type {
  AiChatAdminRunRow,
  AiChatAdminRunQuery,
  AiChatAdminRunPage,
  AiChatAdminMessage,
  AiChatAdminRunDetail,
} from '@/types/ai-chat-admin';

// 实时消息中心（SSE 长连接 / 站内消息 / 客服坐席 / 规则反馈）
export { addRealtimeClient, listOnlineUsers, pushToUser } from '@/utils/realtime';
// listConversations 与贾维斯会话存储同名，按消息中心语义别名导出
export {
  listUserEmails,
  listPushPreferences,
  setPushPreference,
  deliverMessage,
  listUserMessages,
  markMessagesRead,
  unreadCount,
  chatUnreadCount,
  createAnnouncement,
  listAnnouncements,
  getOrCreateConversation,
  listConversations as listChatConversations,
  listChatMessages,
  insertChatMessage,
  markChatMessagesRead,
  markMessagesReadByRef,
  readTodayRulePush,
  MUTABLE_PUSH_CHANNELS,
  type MutablePushChannel,
} from '@/utils/messaging';
export {
  getOrCreateSupportSession,
  listPendingSupport,
  listSeats,
  listSeatAccounts,
  getSeat,
  getSeatByNo,
  claimSupportSession,
  notifyAssigned,
  forwardToSeat,
  queuePositionOf,
  startSupportRequest,
  pushSupportMessage,
  announceSeatJoined,
  endSupportSession,
  reclaimStaleSupportSessions,
  SYSTEM_NOTICE_SENDER,
  seatSender,
  type SupportSeat,
} from '@/utils/support';
export { isFeedbackVote, readRuleFeedback, saveRuleFeedback } from '@/utils/rule-feedback';

// 侧边栏导航与页面注册表（数据库唯一真源）
export {
  listNavigation,
  filterNavigationForUser,
  buildRouteRules,
  normalizeNavGroup,
  normalizeNavItem,
  saveNavGroup,
  saveNavItem,
  deleteNavGroup,
  deleteNavItem,
} from '@/utils/navigation';
export type { NavGroup, NavItem, NavData } from '@/types/navigation';

// 脚本配置与执行记录（数据库唯一真源）
export {
  listTriggerScripts,
  getTriggerScriptByKey,
} from '@/utils/trigger';

// 五级行政区划（数据库唯一真源）
export { listCityAreas, searchCityAreas } from '@/utils/city-area';
export type { CityArea, CityAreaQuery, CityAreaSearchItem } from '@/types/city-area';

// 皮肤背景 / 系统背景图片（数据库唯一真源）
export {
  getCardImage,
  handleCardImage,
} from '@/utils/card-images';
export { CARD_IMAGES_URL_PREFIX } from '@/types/skill-map';
export type { CardImageMeta } from '@/types/card-image';
