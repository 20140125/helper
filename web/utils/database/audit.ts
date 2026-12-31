/**
 * 数据库管理操作审计
 * @description 记录谁在什么时候执行了哪条 SQL / 初始化 / 备份，含结果、耗时与影响行数；
 *              审计写入失败只告警，绝不阻断主操作或把业务请求变成 500
 */

import type { RowDataPacket } from 'mysql2';
import {
  DATABASE_AUDIT_PAGE_LIMIT,
  DATABASE_AUDIT_PAGE_MAX,
  DATABASE_AUDIT_STATEMENT_MAX,
  type DatabaseAuditInput,
  type DatabaseAuditLog,
} from '@/types/database';
import { getPool } from './connection';

/**
 * 写入一条审计记录
 * @param entry - 操作人、语句、结果等
 */
export const recordDatabaseAudit = async (entry: DatabaseAuditInput): Promise<void> => {
  try {
    await getPool().execute(
      `INSERT INTO hp_database_audit_logs
        (action, actor, statement, status, error, affected_rows, elapsed_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.action,
        entry.actor.slice(0, 191),
        entry.statement.slice(0, DATABASE_AUDIT_STATEMENT_MAX),
        entry.status,
        entry.error.slice(0, 2000),
        Math.max(0, Math.trunc(entry.affectedRows) || 0),
        Math.max(0, Math.trunc(entry.elapsedMs) || 0),
      ],
    );
  } catch (err) {
    console.warn('[DB] 审计日志写入失败：', err instanceof Error ? err.message : String(err));
  }
};

/**
 * 近期是否有成功的全库备份
 * @param minutes - 回溯窗口（分钟）
 * @description 初始化会 DROP 全表，后端硬门控：窗口内必须留有一次成功备份的审计记录
 */
export const hasRecentSuccessfulBackup = async (minutes: number): Promise<boolean> => {
  const safe = Math.min(Math.max(Math.trunc(minutes) || 30, 1), 24 * 60);
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM hp_database_audit_logs
     WHERE action = 'backup' AND status = 'success'
       AND created_at >= DATE_SUB(NOW(), INTERVAL ${safe} MINUTE)`,
  );
  return Number(rows[0]?.total ?? 0) > 0;
};

/**
 * 分页读取审计记录（按时间倒序）
 * @param limit - 每页行数
 * @param offset - 偏移量
 * @returns 当前页记录与总条数
 */
export const listDatabaseAudits = async (
  limit: number,
  offset: number,
): Promise<{ logs: DatabaseAuditLog[]; total: number }> => {
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || DATABASE_AUDIT_PAGE_LIMIT, 1), DATABASE_AUDIT_PAGE_MAX);
  const safeOffset = Math.max(Math.trunc(offset) || 0, 0);
  const pool = getPool();
  const [countRows] = await pool.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS total FROM hp_database_audit_logs',
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, action, actor, COALESCE(statement, '') AS statement, status,
            COALESCE(error, '') AS error, affected_rows, elapsed_ms,
            DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at
     FROM hp_database_audit_logs ORDER BY id DESC LIMIT ? OFFSET ?`,
    [safeLimit, safeOffset],
  );
  const logs: DatabaseAuditLog[] = rows.map((row) => ({
    id: Number(row.id),
    action: String(row.action) as DatabaseAuditLog['action'],
    actor: String(row.actor ?? ''),
    statement: String(row.statement ?? ''),
    status: String(row.status) === 'failed' ? 'failed' : 'success',
    error: String(row.error ?? ''),
    affectedRows: Number(row.affected_rows ?? 0),
    elapsedMs: Number(row.elapsed_ms ?? 0),
    createdAt: String(row.created_at ?? ''),
  }));
  return { logs, total: Number(countRows[0]?.total ?? 0) };
};
