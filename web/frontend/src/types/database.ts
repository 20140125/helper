/** 数据库运行健康指标 */
export interface DatabaseHealth {
  uptimeSeconds: number;
  threadsConnected: number;
  maxConnections: number;
  slowQueries: number;
  qps: number;
  dataSize: number;
  indexSize: number;
  dataFree: number;
  sqlMode: string;
  timeZone: string;
  charset: string;
}

/** 数据库连接状态 */
export interface DatabaseStatus {
  configured: boolean;
  connected: boolean;
  host: string;
  port: number;
  database: string;
  version: string;
  error: string;
  /** 健康检查失败时为 null */
  health?: DatabaseHealth | null;
}

/** 库表概要信息 */
export interface DatabaseTable {
  name: string;
  type: 'table' | 'view';
  engine: string;
  rows: number;
  collation: string;
  comment: string;
  dataSize: number;
  indexSize: number;
  /** DATA_FREE：可回收的碎片空间（字节） */
  dataFree: number;
}

/** 表字段信息 */
export interface DatabaseColumn {
  field: string;
  type: string;
  nullable: string;
  key: string;
  default: string | null;
  extra: string;
  comment: string;
}

/** 表索引信息 */
export interface DatabaseIndex {
  name: string;
  column: string;
  unique: boolean;
  seq: number;
}

/** 表结构详情 */
export interface DatabaseTableSchema {
  name: string;
  columns: DatabaseColumn[];
  indexes: DatabaseIndex[];
  createSql: string;
}

/** SQL 执行结果 */
export interface SqlExecution {
  columns: string[];
  rows: Array<Array<string | null>>;
  affectedRows: number;
  insertId: number;
  elapsedMs: number;
  truncated: boolean;
}

/** 建表 SQL 脚本文件 */
export interface DatabaseScriptFile {
  path: string;
  module: string;
  size: number;
}

/** 初始化结果 */
export interface DatabaseInitResult {
  entry: string;
  files: number;
  elapsedMs: number;
}

/** 连接状态响应 */
export interface DatabaseStatusResponse {
  code: number;
  data: { status: DatabaseStatus };
  message: string;
}

/** 表清单响应 */
export interface DatabaseTablesResponse {
  code: number;
  data: { tables: DatabaseTable[] };
  message: string;
}

/** 表结构响应 */
export interface DatabaseSchemaResponse {
  code: number;
  data: { schema: DatabaseTableSchema };
  message: string;
}

/** 数据预览 / SQL 执行响应 */
export interface DatabaseSqlResponse {
  code: number;
  data: { result: SqlExecution };
  message: string;
}

/** 数据库操作审计记录 */
export interface DatabaseAuditLog {
  id: number;
  action: string;
  actor: string;
  statement: string;
  status: 'success' | 'failed';
  error: string;
  affectedRows: number;
  elapsedMs: number;
  createdAt: string;
}

/** 审计列表响应 */
export interface DatabaseAuditsResponse {
  code: number;
  data: { logs: DatabaseAuditLog[]; total: number };
  message: string;
}

/** 取消 SQL 执行响应 */
export interface DatabaseCancelResponse {
  code: number;
  data: { cancelled: boolean };
  message: string;
}

/** 脚本清单响应 */
export interface DatabaseScriptsResponse {
  code: number;
  data: { scripts: DatabaseScriptFile[] };
  message: string;
}

/** 脚本内容响应 */
export interface DatabaseScriptResponse {
  code: number;
  data: { path: string; content: string };
  message: string;
}

/** 初始化响应 */
export interface DatabaseInitResponse {
  code: number;
  data: { result: DatabaseInitResult };
  message: string;
}

/** 落盘备份文件摘要 */
export interface DatabaseBackupFileInfo {
  name: string;
  size: number;
  createdAt: string;
}

/** 定时备份与落盘备份清单状态 */
export interface DatabaseBackupStatus {
  scheduleTime: string;
  retentionDays: number;
  directory: string;
  files: DatabaseBackupFileInfo[];
  /** 后端按审计窗口推导：近期是否已有成功全库备份，用于初始化前置校验 */
  hasRecentBackup: boolean;
}

/** 备份完整性校验结果 */
export interface DatabaseBackupVerifyResult {
  name: string;
  valid: boolean;
  bytes: number;
  sha256: string;
  elapsedMs: number;
  message: string;
}

/** 备份状态响应 */
export interface DatabaseBackupStatusResponse {
  code: number;
  data: { status: DatabaseBackupStatus };
  message: string;
}

/** 备份校验响应 */
export interface DatabaseVerifyResponse {
  code: number;
  data: { result: DatabaseBackupVerifyResult };
  message: string;
}

/** 全库备份下载结果（浏览器 Blob 与服务端建议文件名） */
export interface DatabaseBackupDownload {
  blob: Blob;
  filename: string;
}
