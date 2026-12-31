/**
 * SQL 控制台独立执行通道
 * @description 用户手写 SQL 走独立连接池，单条语句带服务端执行时间上限与客户端超时；
 *              记录 requestId → CONNECTION_ID 映射，支持页面主动 KILL QUERY
 */

import mysql from 'mysql2/promise';
import type { RowDataPacket } from 'mysql2';
import {
  DATABASE_CONSOLE_TIMEOUT_MS,
  DATABASE_QUERY_ROWS_LIMIT,
  DATABASE_STATUS_TIMEOUT_MS,
  type SqlExecution,
} from '@/types/database';
import { badRequest } from '@/utils/response';
import { createConnectionOptions, formatSqlExecution, getConsolePool, readDatabaseConfig } from './connection';

/** 正在执行的控制台查询：requestId → MySQL 连接 ID */
const activeQueries = new Map<string, number>();

/** 控制台最大并发语句数（与独立连接池大小一致，超出时快速失败而非排队） */
const MAX_ACTIVE_QUERIES = 2;

/** 控制台执行模式：read 走只读事务会话，write 允许 DDL / DML */
export type ConsoleQueryMode = 'read' | 'write';

/**
 * 用独立短连接执行 KILL QUERY
 * @description 不占用业务主池，也不占用已被慢查询占满的控制台池；连接 ID 来自 CONNECTION_ID()
 */
const killQuery = async (connectionId: number): Promise<void> => {
  if (!Number.isSafeInteger(connectionId) || connectionId <= 0) return;
  const config = readDatabaseConfig();
  if (!config) return;
  const connection = await mysql.createConnection({
    ...createConnectionOptions(config),
    connectTimeout: DATABASE_STATUS_TIMEOUT_MS,
  });
  try {
    await connection.query(`KILL QUERY ${connectionId}`);
  } finally {
    await connection.end().catch(() => undefined);
  }
};

/**
 * 在控制台独立连接上执行一条 SQL
 * @param sql - 已完成白名单校验的语句
 * @param requestId - 前端生成的执行标识，用于中途取消
 * @param maxRows - 最多返回行数
 * @param mode - read 时开启 READ ONLY 事务会话，从服务端杜绝加锁与隐式写入
 * @description 服务端 max_execution_time 与客户端定时器双重兜底，超时自动 KILL；
 *   会话变量与事务特性在 release 前复位，避免池内连接复用时残留
 */
export const runConsoleQuery = async (
  sql: string,
  requestId: string,
  maxRows: number = DATABASE_QUERY_ROWS_LIMIT,
  mode: ConsoleQueryMode = 'read',
): Promise<SqlExecution> => {
  if (activeQueries.size >= MAX_ACTIVE_QUERIES) {
    throw badRequest('SQL 控制台并发已满，请等待当前语句结束或取消后再执行');
  }
  const connection = await getConsolePool().getConnection();
  const started = Date.now();
  let connectionId = 0;
  let timer: NodeJS.Timeout | undefined;
  try {
    const [idRows] = await connection.query<RowDataPacket[]>('SELECT CONNECTION_ID() AS id');
    connectionId = Number(idRows[0]?.id ?? 0);
    // MySQL 5.7.8+ / 8.0 服务端兜底；不支持该变量的分支降级为客户端超时 + KILL
    await connection.query(`SET SESSION max_execution_time = ${DATABASE_CONSOLE_TIMEOUT_MS}`)
      .catch(() => undefined);
    // 只读事务由 MySQL 侧兜底：SELECT ... FOR UPDATE / 隐式写入会直接被拒绝
    if (mode === 'read') await connection.query('SET SESSION TRANSACTION READ ONLY');
    if (requestId) activeQueries.set(requestId, connectionId);
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        void killQuery(connectionId).catch(() => undefined);
        reject(badRequest(`SQL 执行超时（${DATABASE_CONSOLE_TIMEOUT_MS / 1000}s），已终止`));
      }, DATABASE_CONSOLE_TIMEOUT_MS);
    });
    const [result, fields] = await Promise.race([
      connection.query<RowDataPacket[]>(sql),
      timeout,
    ]);
    return formatSqlExecution(result, fields, maxRows, started);
  } finally {
    if (timer) clearTimeout(timer);
    if (requestId) activeQueries.delete(requestId);
    if (mode === 'read') {
      await connection.query('SET SESSION TRANSACTION READ WRITE').catch(() => undefined);
    }
    await connection.query('SET SESSION max_execution_time = 0').catch(() => undefined);
    connection.release();
  }
};

/**
 * 取消一条正在执行的控制台 SQL
 * @param requestId - 与执行时传入的标识一致
 * @returns 是否命中并终止了正在执行的语句
 */
export const cancelConsoleQuery = async (requestId: string): Promise<boolean> => {
  const connectionId = requestId ? activeQueries.get(requestId) : undefined;
  if (!connectionId) return false;
  await killQuery(connectionId);
  return true;
};
