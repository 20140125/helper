import { Router } from 'express';
import type { Request, Response } from 'express';
import {
  ErrorCode,
  returnResponse,
  badRequest,
  resolveHttpErrorCode,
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
  initializeDatabase,
  streamDatabaseBackup,
  DATABASE_BACKUP_SCRIPT_KEY,
} from './utils';
import {
  DATABASE_BACKUP_SCRIPT_PREFIX,
  DATABASE_ROWS_LIMIT,
  DATABASE_AUDIT_PAGE_LIMIT,
  DATABASE_INIT_BACKUP_WINDOW_MINUTES,
  type DatabaseSqlBody,
  type DatabaseCancelBody,
  type InitDatabaseBody,
  type DatabaseVerifyBody,
  type DatabaseAuditAction,
  type DatabaseBackupStatus,
} from '@/types/database';

const router = Router();

/**
 * 客户端错误消息脱敏
 * @description 审计保留原文便于排障，响应里去掉账号主机与报错携带的 SQL 片段
 */
const sanitizeMessage = (message: string): string => message
  .replace(/Access denied for user '[^']*'@'[^']*'/gi, 'Access denied for user')
  .replace(/near '[\s\S]{0,400}'/gi, "near '<SQL 已省略>'")
  .slice(0, 300);

/** 一次操作的审计上下文 */
interface AuditContext {
  /** 操作类型 */
  action: DatabaseAuditAction;
  /** 操作人邮箱 */
  actor: string;
  /** SQL 原文或操作说明 */
  statement: string;
  /** 开始时间戳 */
  startedAt: number;
}

/**
 * 构造审计上下文
 * @description 只记录需要留痕的高危 / SQL 类接口，普通状态与清单查询不写审计
 */
const buildAuditContext = (req: Request, action: DatabaseAuditAction, statement: string): AuditContext => ({
  action,
  actor: req.userEmail ?? '',
  statement,
  startedAt: Date.now(),
});

/** 记录一次成功操作 */
const auditSuccess = (ctx: AuditContext, affectedRows = 0): void => {
  void recordDatabaseAudit({
    ...ctx,
    status: 'success',
    error: '',
    affectedRows,
    elapsedMs: Date.now() - ctx.startedAt,
  });
};

/**
 * 统一处理接口异常
 * @description 校验失败返回 400、表/脚本不存在返回 404、连接与服务端故障保留 500；
 *   有审计上下文时同步记 failed，便于追溯「谁尝试过什么」
 */
const handleError = (res: Response, err: unknown, ctx?: AuditContext): Response => {
  const message = err instanceof Error ? err.message : String(err);
  if (ctx) {
    void recordDatabaseAudit({
      ...ctx,
      status: 'failed',
      error: message,
      affectedRows: 0,
      elapsedMs: Date.now() - ctx.startedAt,
    });
  }
  return returnResponse(res, resolveHttpErrorCode(err), {}, sanitizeMessage(message));
};

/**
 * 超管身份硬校验
 * @description withPermission 已按 database:view + super_admin_only 拦截，这里再按 hp_users.is_admin 兜一层
 */
const requireSuperAdmin = (req: Request, res: Response): boolean => {
  if (req.userIsAdmin) return true;
  returnResponse(res, ErrorCode.FORBIDDEN, {}, '仅超级管理员可执行此操作');
  return false;
};

/** @route GET /status - 连接状态 */
router.get('/status', async (_req: Request, res: Response) => {
  try {
    const status = await getDatabaseStatus();
    status.health = status.connected ? await getDatabaseHealth() : null;
    return returnResponse(res, ErrorCode.SUCCESS, { status } as Record<string, unknown>, '');
  } catch (err) {
    return handleError(res, err);
  }
});

/** @route GET /tables - 表与视图清单 */
router.get('/tables', async (_req: Request, res: Response) => {
  try {
    const tables = await listTables();
    return returnResponse(res, ErrorCode.SUCCESS, { tables } as Record<string, unknown>, '');
  } catch (err) {
    return handleError(res, err);
  }
});

/** @route GET /tables/:name - 表结构（字段、索引、建表语句） */
router.get('/tables/:name', async (req: Request, res: Response) => {
  try {
    const schema = await describeTable(req.params.name ?? '');
    return returnResponse(res, ErrorCode.SUCCESS, { schema } as Record<string, unknown>, '');
  } catch (err) {
    return handleError(res, err);
  }
});

/** @route GET /tables/:name/rows - 表数据预览 */
router.get('/tables/:name/rows', async (req: Request, res: Response) => {
  try {
    const limit = Number(req.query.limit) || DATABASE_ROWS_LIMIT;
    const offset = Number(req.query.offset) || 0;
    const result = await previewTableRows(req.params.name ?? '', limit, offset);
    return returnResponse(res, ErrorCode.SUCCESS, { result } as Record<string, unknown>, '');
  } catch (err) {
    return handleError(res, err);
  }
});

/** @route GET /scripts - 建表 SQL 脚本与库内备份脚本清单 */
router.get('/scripts', async (_req: Request, res: Response) => {
  try {
    const scripts = await listSqlScripts();
    return returnResponse(res, ErrorCode.SUCCESS, { scripts } as Record<string, unknown>, '');
  } catch (err) {
    return handleError(res, err);
  }
});

/** @route GET /audits - 分页读取数据库操作审计记录 */
router.get('/audits', async (req: Request, res: Response) => {
  try {
    const limit = Number(req.query.limit) || DATABASE_AUDIT_PAGE_LIMIT;
    const offset = Number(req.query.offset) || 0;
    const { logs, total } = await listDatabaseAudits(limit, offset);
    return returnResponse(res, ErrorCode.SUCCESS, { logs, total } as Record<string, unknown>, '');
  } catch (err) {
    return handleError(res, err);
  }
});

/** @route GET /backup-status - 定时备份配置与落盘备份清单 */
router.get('/backup-status', async (_req: Request, res: Response) => {
  try {
    // 抽屉打开时即可判断窗口内是否已有成功备份，不必要求本会话重新下载一次
    const status: DatabaseBackupStatus = {
      ...await getBackupStatus(),
      hasRecentBackup: await hasRecentSuccessfulBackup(DATABASE_INIT_BACKUP_WINDOW_MINUTES),
    };
    return returnResponse(res, ErrorCode.SUCCESS, { status } as Record<string, unknown>, '');
  } catch (err) {
    return handleError(res, err);
  }
});

/** @route POST /verify-backup - 流式校验落盘备份的 gzip 完整性与 sha256 */
router.post('/verify-backup', async (req: Request, res: Response) => {
  const { name } = (req.body ?? {}) as DatabaseVerifyBody;
  const ctx = buildAuditContext(req, 'verify', `校验备份完整性：${String(name ?? '')}`);
  try {
    const result = await verifyBackupFile(String(name ?? ''));
    if (result.valid) ctx.statement = `${ctx.statement}（${result.bytes} 字节 · sha256=${result.sha256}）`;
    void recordDatabaseAudit({
      ...ctx,
      status: result.valid ? 'success' : 'failed',
      error: result.valid ? '' : result.message,
      affectedRows: 0,
      elapsedMs: result.elapsedMs,
    });
    return returnResponse(res, ErrorCode.SUCCESS, { result } as Record<string, unknown>, '');
  } catch (err) {
    return handleError(res, err, ctx);
  }
});

/** @route GET /script?path= - 读取单个脚本内容（db:// 前缀为库内备份脚本，仅超管可读） */
router.get('/script', async (req: Request, res: Response) => {
  const relPath = String(req.query.path ?? '');
  // 库内备份脚本正文属于敏感资产，读取单独留痕
  const ctx = relPath.startsWith(DATABASE_BACKUP_SCRIPT_PREFIX)
    ? buildAuditContext(req, 'script', relPath)
    : undefined;
  try {
    if (ctx && !requireSuperAdmin(req, res)) return;
    const content = await readSqlScript(relPath);
    if (ctx) auditSuccess(ctx);
    return returnResponse(res, ErrorCode.SUCCESS, { path: relPath, content } as Record<string, unknown>, '');
  } catch (err) {
    return handleError(res, err, ctx);
  }
});

/** @route GET /backup - 执行库内备份脚本，dump 流式下载（仅超管，服务器不落备份文件） */
router.get('/backup', async (req: Request, res: Response) => {
  if (!requireSuperAdmin(req, res)) return;
  const ctx = buildAuditContext(req, 'backup', '下载全库备份');
  try {
    await streamDatabaseBackup(res, DATABASE_BACKUP_SCRIPT_KEY, (info) => {
      ctx.statement = `${info.filename} · ${info.bytes} 字节 · sha256=${info.sha256} · 脚本 sha256=${info.scriptSha256}`;
      void recordDatabaseAudit({
        ...ctx,
        status: 'success',
        error: '',
        affectedRows: 0,
        elapsedMs: info.elapsedMs,
      });
    });
  } catch (err) {
    if (res.headersSent) {
      console.error('[DB] 备份下载中断：', err instanceof Error ? err.message : String(err));
      res.destroy();
      return;
    }
    return handleError(res, err, ctx);
  }
});

/** @route POST /query - 只读 SQL 查询（按 view 权限放行） */
router.post('/query', async (req: Request, res: Response) => {
  const { sql, requestId } = (req.body ?? {}) as DatabaseSqlBody;
  const ctx = buildAuditContext(req, 'query', String(sql ?? ''));
  try {
    const result = await runReadOnlyQuery(sql ?? '', String(requestId ?? ''));
    auditSuccess(ctx, result.affectedRows);
    return returnResponse(res, ErrorCode.SUCCESS, { result } as Record<string, unknown>, '');
  } catch (err) {
    return handleError(res, err, ctx);
  }
});

/** @route POST /execute - 执行写 SQL（超级管理员 + edit 权限 + 页面二次确认） */
router.post('/execute', async (req: Request, res: Response) => {
  const { sql, requestId, confirmed } = (req.body ?? {}) as DatabaseSqlBody;
  const ctx = buildAuditContext(req, 'execute', String(sql ?? ''));
  try {
    if (confirmed !== true) throw badRequest('执行写 SQL 需要页面二次确认（confirmed=true）');
    const result = await runWriteQuery(sql ?? '', String(requestId ?? ''));
    auditSuccess(ctx, result.affectedRows);
    return returnResponse(res, ErrorCode.SUCCESS, { result } as Record<string, unknown>, '');
  } catch (err) {
    return handleError(res, err, ctx);
  }
});

/** @route POST /cancel - 取消正在执行的控制台 SQL（按 view 权限放行） */
router.post('/cancel', async (req: Request, res: Response) => {
  const { requestId } = (req.body ?? {}) as DatabaseCancelBody;
  const ctx = buildAuditContext(req, 'cancel', String(requestId ?? ''));
  try {
    const cancelled = await cancelConsoleQuery(String(requestId ?? ''));
    auditSuccess(ctx);
    return returnResponse(res, ErrorCode.SUCCESS, { cancelled } as Record<string, unknown>, '');
  } catch (err) {
    return handleError(res, err, ctx);
  }
});

/** @route POST /init - 执行 helper_database.sql 初始化（需输入库名二次确认） */
router.post('/init', async (req: Request, res: Response) => {
  const { confirmName } = (req.body ?? {}) as InitDatabaseBody;
  const ctx = buildAuditContext(req, 'init', `初始化数据库：${String(confirmName ?? '')}`);
  try {
    // 硬门控：DROP 全表前必须有一次近期成功备份，且把影响面写进审计证据
    const backedUp = await hasRecentSuccessfulBackup(DATABASE_INIT_BACKUP_WINDOW_MINUTES);
    if (!backedUp) {
      throw badRequest(`初始化前请先下载一次全库备份（${DATABASE_INIT_BACKUP_WINDOW_MINUTES} 分钟内有效）`);
    }
    const tables = await listTables();
    const rows = tables.reduce((sum, table) => sum + table.rows, 0);
    ctx.statement = `${ctx.statement}（影响 ${tables.length} 张表 / 约 ${rows} 行）`;
    const result = await initializeDatabase(confirmName ?? '');
    auditSuccess(ctx);
    return returnResponse(res, ErrorCode.SUCCESS, { result } as Record<string, unknown>, '数据库初始化完成');
  } catch (err) {
    return handleError(res, err, ctx);
  }
});

export default router;
