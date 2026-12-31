/**
 * 数据库运行健康指标
 * @description 从 SHOW GLOBAL STATUS / VARIABLES 与 information_schema 采集运维排障常用指标；
 *              走独立短连接，不占用业务主池；采集失败返回 null，不影响连接状态判定
 */

import mysql from 'mysql2/promise';
import type { RowDataPacket } from 'mysql2';
import { DATABASE_STATUS_TIMEOUT_MS, type DatabaseHealth } from '@/types/database';
import { createConnectionOptions, readDatabaseConfig } from './connection';

/** 把 SHOW ... 的 Variable_name / Value 两列转成字典 */
const toMap = (rows: RowDataPacket[]): Record<string, string> => {
  const map: Record<string, string> = {};
  for (const row of rows) map[String(row.Variable_name)] = String(row.Value ?? '');
  return map;
};

/**
 * 采集运行健康指标
 * @returns 指标集合，数据库不可用或权限不足时返回 null
 */
export const getDatabaseHealth = async (): Promise<DatabaseHealth | null> => {
  const config = readDatabaseConfig();
  if (!config) return null;
  let connection: Awaited<ReturnType<typeof mysql.createConnection>> | null = null;
  try {
    connection = await mysql.createConnection({
      ...createConnectionOptions(config),
      connectTimeout: DATABASE_STATUS_TIMEOUT_MS,
    });
    const [statusRows] = await connection.query<RowDataPacket[]>(
      "SHOW GLOBAL STATUS WHERE Variable_name IN ('Uptime', 'Threads_connected', 'Slow_queries', 'Questions')",
    );
    const [variableRows] = await connection.query<RowDataPacket[]>(
      "SHOW GLOBAL VARIABLES WHERE Variable_name IN ('max_connections', 'sql_mode', 'time_zone', 'character_set_server')",
    );
    const [sizeRows] = await connection.query<RowDataPacket[]>(
      `SELECT COALESCE(SUM(DATA_LENGTH), 0) AS data_size,
              COALESCE(SUM(INDEX_LENGTH), 0) AS index_size,
              COALESCE(SUM(DATA_FREE), 0) AS data_free
       FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?`,
      [config.database],
    );
    const status = toMap(statusRows);
    const variables = toMap(variableRows);
    const size = sizeRows[0] ?? {};
    const uptimeSeconds = Number(status.Uptime ?? 0);
    const questions = Number(status.Questions ?? 0);
    return {
      uptimeSeconds,
      threadsConnected: Number(status.Threads_connected ?? 0),
      maxConnections: Number(variables.max_connections ?? 0),
      slowQueries: Number(status.Slow_queries ?? 0),
      qps: uptimeSeconds > 0 ? Math.round((questions / uptimeSeconds) * 100) / 100 : 0,
      dataSize: Number(size.data_size ?? 0),
      indexSize: Number(size.index_size ?? 0),
      dataFree: Number(size.data_free ?? 0),
      sqlMode: variables.sql_mode ?? '',
      timeZone: variables.time_zone ?? '',
      charset: variables.character_set_server ?? '',
    };
  } catch (err) {
    console.warn('[DB] 健康指标采集失败：', err instanceof Error ? err.message : String(err));
    return null;
  } finally {
    await connection?.end().catch(() => undefined);
  }
};
