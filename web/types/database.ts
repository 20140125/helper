// ==============================
// 数据库管理模块：类型与常量
// @description 只放接口契约与常量，运行时逻辑放 web/utils/database/
// ==============================

/** 数据库连接配置（来自 web/.env 的 DB_* 变量） */
export interface DatabaseConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

/** 数据库运行健康指标（来自 SHOW GLOBAL STATUS / VARIABLES 与 information_schema） */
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
  /** 健康检查失败时为 null，不影响 connected 判定 */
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

/** SQL 执行结果（单元格统一序列化为字符串，避免二进制/大整数破坏 JSON） */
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

/** 数据库初始化结果 */
export interface DatabaseInitResult {
  entry: string;
  files: number;
  elapsedMs: number;
}

/** 查询 / 执行 SQL 请求体 */
export interface DatabaseSqlBody {
  sql: string;
  /** 前端生成的执行标识，用于中途取消（后端据此定位 CONNECTION_ID） */
  requestId: string;
  /** 写 SQL 的页面二次确认标记，后端强制校验，防止绕过页面直接调用 */
  confirmed?: boolean;
}

/** 取消 SQL 执行请求体 */
export interface DatabaseCancelBody {
  /** 与执行时传入的 requestId 一致 */
  requestId: string;
}

/** 初始化数据库请求体 */
export interface InitDatabaseBody {
  confirmName: string;
}

/** 数据预览默认及最大行数 */
export const DATABASE_ROWS_LIMIT = 100;

/** SQL 执行结果最大返回行数 */
export const DATABASE_QUERY_ROWS_LIMIT = 500;

/** 表清单最大数量 */
export const DATABASE_TABLES_LIMIT = 500;

/** 单条 SQL 最大字节数 */
export const DATABASE_SQL_MAX_BYTES = 64 * 1024;

/** SQL 控制台独立连接池大小（与业务主池隔离，避免慢查询占满全站连接） */
export const DATABASE_CONSOLE_POOL_SIZE = 2;

/** 控制台单条 SQL 最大执行时间（毫秒），服务端 max_execution_time 与客户端 KILL 双重兜底 */
export const DATABASE_CONSOLE_TIMEOUT_MS = 30 * 1000;

/** 连接状态探测超时（毫秒），用独立短连接探测，不占用业务连接池 */
export const DATABASE_STATUS_TIMEOUT_MS = 3 * 1000;

/** 初始化脚本展开后最大字节数 */
export const DATABASE_INIT_MAX_BYTES = 4 * 1024 * 1024;

/** 数据库初始化入口文件（相对项目根） */
export const DATABASE_INIT_ENTRY = 'helper_database.sql';

/** 库内备份脚本记录（hp_database_backup_scripts，运行时唯一真源） */
export interface DatabaseBackupScript {
  scriptKey: string;
  scriptName: string;
  description: string;
  content: string;
  enabled: boolean;
}

/** 库内备份脚本路径前缀（脚本清单里与 sql/ 文件脚本区分） */
export const DATABASE_BACKUP_SCRIPT_PREFIX = 'db://';

/** 「备份数据库」按钮执行的脚本标识 */
export const DATABASE_BACKUP_SCRIPT_KEY = 'backup_mysql';

/** 单份备份脚本正文上限（字节） */
export const DATABASE_BACKUP_SCRIPT_MAX_BYTES = 64 * 1024;

/** 备份下载超时（毫秒） */
export const DATABASE_BACKUP_TIMEOUT_MS = 10 * 60 * 1000;

/** 库内备份脚本正文的基准 sha256（防篡改；合法变更后可用同名环境变量覆盖） */
export const DATABASE_BACKUP_EXPECTED_SHA256 = 'db508132cea12b56a0cfe1c14c73bdaf13ed9f6d734d3144b09568e9ac69bcdc';

/** 初始化前必须完成的备份有效期（分钟） */
export const DATABASE_INIT_BACKUP_WINDOW_MINUTES = 30;

// ==============================
// 落盘备份可观测与恢复演练
// ==============================

/** 落盘备份文件摘要 */
export interface DatabaseBackupFileInfo {
  /** 文件名 */
  name: string;
  /** 文件大小（字节） */
  size: number;
  /** 修改时间（服务器本地时区） */
  createdAt: string;
}

/** 定时备份与落盘备份清单状态 */
export interface DatabaseBackupStatus {
  /** hp_env_config.SCHED_BACKUP_TIME，空串表示未启用 */
  scheduleTime: string;
  /** 落盘备份保留天数（BACKUP_RETENTION_DAYS，默认 7） */
  retentionDays: number;
  /** 备份目录（相对项目根） */
  directory: string;
  /** 最近的备份文件（按修改时间倒序） */
  files: DatabaseBackupFileInfo[];
  /**
   * 初始化窗口内是否已有成功备份（hasRecentSuccessfulBackup(DATABASE_INIT_BACKUP_WINDOW_MINUTES)）
   * @description 供数据库初始化抽屉判断已有近期备份，无需在本会话重新下载一次全库备份
   */
  hasRecentBackup: boolean;
}

/** 备份完整性校验结果 */
export interface DatabaseBackupVerifyResult {
  /** 文件名 */
  name: string;
  /** gzip 流是否完整可解压 */
  valid: boolean;
  /** 解压后字节数 */
  bytes: number;
  /** 解压内容 sha256 */
  sha256: string;
  /** 耗时（毫秒） */
  elapsedMs: number;
  /** 结果说明 */
  message: string;
}

/** 校验备份请求体 */
export interface DatabaseVerifyBody {
  name: string;
}

/** 落盘备份目录（相对项目根，与 scripts/backup_mysql.sh 的 BACKUP_DIR 默认值一致） */
export const DATABASE_BACKUP_DIR_REL = 'backups/mysql';

/** 备份清单最多返回文件数 */
export const DATABASE_BACKUP_FILES_LIMIT = 20;

/** 单份备份完整性校验超时（毫秒） */
export const DATABASE_BACKUP_VERIFY_TIMEOUT_MS = 60 * 1000;

/** 一次成功备份的产出信息（用于审计留痕） */
export interface DatabaseBackupFinishInfo {
  /** 下载文件名 */
  filename: string;
  /** gzip 后字节数 */
  bytes: number;
  /** gzip 后 sha256 */
  sha256: string;
  /** 耗时（毫秒） */
  elapsedMs: number;
  /** 备份脚本正文 sha256 */
  scriptSha256: string;
}

// ==============================
// 数据库管理操作审计
// ==============================

/** 需要留痕的操作类型 */
export type DatabaseAuditAction = 'query' | 'execute' | 'init' | 'backup' | 'cancel' | 'script' | 'verify';

/** 审计日志状态 */
export type DatabaseAuditStatus = 'success' | 'failed';

/** 审计日志条目（前端展示契约） */
export interface DatabaseAuditLog {
  id: number;
  action: DatabaseAuditAction;
  actor: string;
  statement: string;
  status: DatabaseAuditStatus;
  error: string;
  affectedRows: number;
  elapsedMs: number;
  createdAt: string;
}

/** 写审计日志的入参 */
export interface DatabaseAuditInput {
  action: DatabaseAuditAction;
  actor: string;
  statement: string;
  status: DatabaseAuditStatus;
  error: string;
  affectedRows: number;
  elapsedMs: number;
}

/** 审计列表每页行数 */
export const DATABASE_AUDIT_PAGE_LIMIT = 20;

/** 审计列表单次查询上限 */
export const DATABASE_AUDIT_PAGE_MAX = 100;

/** 单条审计 SQL 原文最大长度（字符） */
export const DATABASE_AUDIT_STATEMENT_MAX = 64 * 1024;
