import mysql from 'mysql2/promise';
import type { FieldPacket, ResultSetHeader, RowDataPacket } from 'mysql2';
import {
  DATABASE_CONSOLE_POOL_SIZE,
  DATABASE_QUERY_ROWS_LIMIT,
  DATABASE_STATUS_TIMEOUT_MS,
  type DatabaseConfig,
  type DatabaseStatus,
  type SqlExecution,
} from '@/types/database';
import { serializeCell } from './cell-format';

/** 连接池缓存（主池与控制台池各自按配置快照复用，.env 变更后自动重建） */
const poolCache = new Map<string, { pool: ReturnType<typeof mysql.createPool>; configKey: string }>();

/**
 * 读取数据库连接配置
 * @description 依赖 server.ts 启动时加载的 dotenv；缺少必要变量时返回 null，功能降级而非报错
 */
export const readDatabaseConfig = (): DatabaseConfig | null => {
  const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME } = process.env;
  if (!DB_HOST || !DB_USER || !DB_NAME) return null;
  return {
    host: DB_HOST,
    port: Number(DB_PORT) || 3306,
    user: DB_USER,
    password: DB_PASSWORD ?? '',
    database: DB_NAME,
  };
};

/** 连接基础配置（连接池与独立探测连接共用） */
export const createConnectionOptions = (config: DatabaseConfig) => ({
  host: config.host,
  port: config.port,
  user: config.user,
  password: config.password,
  database: config.database,
  charset: 'utf8mb4',
});

/** 连接池配置：禁止多语句，避免只读/写接口绕过语句白名单 */
export const createPoolOptions = (config: DatabaseConfig, connectionLimit: number) => ({
  ...createConnectionOptions(config),
  waitForConnections: true,
  connectionLimit,
  multipleStatements: false,
});

/**
 * 按用途获取隔离的连接池
 * @param name - 池标识（main / console）
 * @param connectionLimit - 池大小
 * @description 主池服务全站业务；控制台池专供用户手写 SQL，慢查询不会拖垮业务
 */
const getCachedPool = (name: string, connectionLimit: number): ReturnType<typeof mysql.createPool> => {
  const config = readDatabaseConfig();
  if (!config) {
    throw new Error('数据库未配置：请在 web/.env 中填写 DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME');
  }
  const key = JSON.stringify(config);
  const cached = poolCache.get(name);
  if (cached && cached.configKey === key) return cached.pool;
  if (cached) cached.pool.end().catch(() => undefined);
  const pool = mysql.createPool(createPoolOptions(config, connectionLimit));
  poolCache.set(name, { pool, configKey: key });
  return pool;
};

/** 全站业务主连接池 */
export const getPool = (): ReturnType<typeof mysql.createPool> => getCachedPool('main', 4);

/** SQL 控制台独立连接池 */
export const getConsolePool = (): ReturnType<typeof mysql.createPool> =>
  getCachedPool('console', DATABASE_CONSOLE_POOL_SIZE);

/**
 * 把 mysql2 原始结果规整为统一结构
 * @param result - 查询结果集或写操作结果头
 * @param fields - 字段元信息
 * @param maxRows - 最多返回的行数，超出时置 truncated 标记
 * @param startedAt - 执行开始时间戳
 * @description 控制台独立连接与业务主池共用同一套单元格序列化逻辑
 */
export const formatSqlExecution = (
  result: RowDataPacket[] | ResultSetHeader,
  fields: FieldPacket[],
  maxRows: number,
  startedAt: number,
): SqlExecution => {
  const columns: string[] = Array.isArray(fields)
    ? fields.map((field: FieldPacket) => field.name)
    : [];
  const columnTypes: number[] = Array.isArray(fields)
    ? fields.map((field: FieldPacket) => Number(field.columnType ?? field.type ?? 0))
    : [];
  const rawRows: RowDataPacket[] = Array.isArray(result) ? result : [];
  const rows = rawRows
    .slice(0, maxRows)
    .map((row) => columns.map((column, colIndex) => serializeCell(row[column], columnTypes[colIndex])));
  const header = !Array.isArray(result) ? (result as ResultSetHeader) : null;
  return {
    columns,
    rows,
    affectedRows: header ? header.affectedRows : rawRows.length,
    insertId: header ? Number(header.insertId ?? 0) : 0,
    elapsedMs: Date.now() - startedAt,
    truncated: rawRows.length > maxRows,
  };
};

/**
 * 执行一条 SQL 并把结果规整为统一结构
 * @param sql - SQL 语句（调用方需已完成校验）
 * @param params - 参数化占位符的值
 * @param maxRows - 最多返回的行数，超出时置 truncated 标记
 */
export const executeSql = async (
  sql: string,
  params: Array<string | number> = [],
  maxRows: number = DATABASE_QUERY_ROWS_LIMIT,
): Promise<SqlExecution> => {
  const started = Date.now();
  const [result, fields] = await getPool().query<RowDataPacket[]>(sql, params);
  return formatSqlExecution(result, fields, maxRows, started);
};

/**
 * 探测数据库连接状态
 * @description 连接失败时返回 connected=false 与错误文本，不抛异常，便于页面给出可操作提示
 */
export const getDatabaseStatus = async (): Promise<DatabaseStatus> => {
  const config = readDatabaseConfig();
  if (!config) {
    return {
      configured: false,
      connected: false,
      host: '',
      port: 0,
      database: '',
      version: '',
      error: '未配置 DB_* 环境变量',
    };
  }
  const base = {
    configured: true,
    host: config.host,
    port: config.port,
    database: config.database,
  };
  try {
    // 独立短连接探测：主池被业务打满时仍能给出「连接不可用」结论，而不是一起排队卡死
    const connection = await mysql.createConnection({
      ...createConnectionOptions(config),
      connectTimeout: DATABASE_STATUS_TIMEOUT_MS,
    });
    const timer = setTimeout(() => connection.destroy(), DATABASE_STATUS_TIMEOUT_MS);
    try {
      const [rows] = await connection.query<RowDataPacket[]>('SELECT VERSION() AS version');
      return { ...base, connected: true, version: String(rows[0]?.version ?? ''), error: '' };
    } finally {
      clearTimeout(timer);
      await connection.end().catch(() => undefined);
    }
  } catch (err) {
    return { ...base, connected: false, version: '', error: (err as Error).message.slice(0, 300) };
  }
};
