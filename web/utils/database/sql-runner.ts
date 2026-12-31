import { DATABASE_QUERY_ROWS_LIMIT, DATABASE_SQL_MAX_BYTES, type SqlExecution } from '@/types/database';
import { runConsoleQuery } from './console';
import { badRequest } from '@/utils/response';

/** 只读查询允许的起始关键字 */
const READ_STATEMENTS = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'WITH']);

/** 只读查询中禁止出现的写入动作与危险函数 */
const FORBIDDEN_READ_PATTERN = /\b(insert|update|delete|drop|alter|create|truncate|replace|grant|revoke|into\s+outfile|into\s+dumpfile|load_file|sleep|benchmark|lock\s+tables|set\s+global|lock\s+in\s+share\s+mode|for\s+share|get_lock|release_lock)\b/i;

/** 只读查询中禁止的用户变量赋值（@ 结尾不能用 \b 收尾，单独匹配） */
const FORBIDDEN_READ_ASSIGN_PATTERN = /\b(into\s+@|set\s+@)/i;

/**
 * 校验并规整单条 SQL
 * @param raw - 前端提交的 SQL 原文
 * @description 去掉行尾分号，剥离注释后检查是否含多条语句；执行时用剥离注释的版本，
 *   避免行注释把子查询包装的右括号吞掉
 */
const normalizeSql = (raw: string): string => {
  if (typeof raw !== 'string') throw badRequest('SQL 内容不合法');
  if (Buffer.byteLength(raw, 'utf8') > DATABASE_SQL_MAX_BYTES) throw badRequest('SQL 超过 64KB 限制');
  const sql = raw.trim().replace(/;+\s*$/, '');
  if (!sql) throw badRequest('SQL 不能为空');
  const bare = sql
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--[^\n]*/g, '')
    .replace(/#[^\n]*/g, '')
    .trim();
  if (!bare) throw badRequest('SQL 不能为空');
  if (bare.includes(';')) throw badRequest('一次只能执行一条 SQL 语句');
  return bare;
};

/**
 * 执行只读查询
 * @param raw - SELECT / SHOW / DESCRIBE / EXPLAIN / WITH 语句
 * @param requestId - 前端执行标识，用于中途取消
 * @description SELECT / WITH 一律包一层外层 LIMIT：用户自带的大 LIMIT 与 CTE 也受同一上限约束，
 *   避免百万行先进入 Node 内存再截断；统一走控制台独立连接池
 */
export const runReadOnlyQuery = async (raw: string, requestId = ''): Promise<SqlExecution> => {
  const sql = normalizeSql(raw);
  const keyword = sql.split(/\s+/)[0]?.toUpperCase() ?? '';
  if (!READ_STATEMENTS.has(keyword)) {
    throw badRequest('只读查询仅支持 SELECT / SHOW / DESCRIBE / EXPLAIN / WITH');
  }
  if (FORBIDDEN_READ_PATTERN.test(sql) || FORBIDDEN_READ_ASSIGN_PATTERN.test(sql)) {
    throw badRequest('只读查询不允许包含写入语句或危险函数');
  }
  const limit = DATABASE_QUERY_ROWS_LIMIT;
  const isRowSet = keyword === 'SELECT' || keyword === 'WITH';
  const statement = isRowSet
    ? `SELECT * FROM (${sql}) AS \`__helper_db_query\` LIMIT ${limit + 1}`
    : sql;
  return runConsoleQuery(statement, requestId, limit, 'read');
};

/**
 * 执行写 SQL（DDL / DML）
 * @param raw - 单条 SQL 语句，调用方需确保已通过超级管理员与 edit 权限校验
 * @param requestId - 前端执行标识，用于中途取消
 */
export const runWriteQuery = async (raw: string, requestId = ''): Promise<SqlExecution> => {
  const sql = normalizeSql(raw);
  return runConsoleQuery(sql, requestId, DATABASE_QUERY_ROWS_LIMIT, 'write');
};
