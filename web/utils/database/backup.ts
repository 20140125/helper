/**
 * 数据库全库备份下载流
 * @description 执行 hp_database_backup_scripts 里的 Shell 正文，mysqldump 的 stdout 经 gzip
 *              直接写 HTTP 响应；服务器只产生 600 权限的临时脚本文件，用完即删，不落备份文件。
 */

import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { Transform } from 'stream';
import zlib from 'zlib';
import type { Response } from 'express';
import {
  DATABASE_BACKUP_EXPECTED_SHA256,
  DATABASE_BACKUP_SCRIPT_MAX_BYTES,
  DATABASE_BACKUP_SCRIPT_PREFIX,
  DATABASE_BACKUP_TIMEOUT_MS,
  type DatabaseBackupFinishInfo,
} from '@/types/database';
import { ErrorCode, badRequest, returnResponse } from '@/utils/response';
import { readDatabaseConfig } from './connection';
import { readBackupScript } from './backup-scripts';

/** 两位补零 */
const pad2 = (value: number): string => String(value).padStart(2, '0');

/**
 * 生成下载文件名
 * @param {string} database - 当前库名
 * @returns {string} 形如 helper_20261129153000.sql.gz
 * @description 用服务器本地时间（与页面其它时间字段一致），不用 toISOString 的 UTC 时间戳
 */
const buildFileName = (database: string): string => {
  const safeName = database.replace(/[^A-Za-z0-9_-]/g, '_');
  const now = new Date();
  const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`
    + `${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
  return `${safeName}_${stamp}.sql.gz`;
};

/**
 * 执行库内备份脚本并把 dump 作为附件下载
 * @param {Response} res - Express 响应对象（直接写二进制流）
 * @param {string} scriptKey - 固定脚本标识，不接受前端传入任意值
 * @param onFinish - 下载完整结束后的产出信息回调，用于审计留痕（中断时不触发）
 * @returns {Promise<void>}
 * @description 准备阶段的异常交给路由统一处理；已开始下载后失败只能断开连接并记录日志
 */
export const streamDatabaseBackup = async (
  res: Response,
  scriptKey: string,
  onFinish?: (info: DatabaseBackupFinishInfo) => void,
): Promise<void> => {
  const config = readDatabaseConfig();
  if (!config) throw new Error('数据库未配置：请在 web/.env 中填写 DB_*');

  const script = await readBackupScript(`${DATABASE_BACKUP_SCRIPT_PREFIX}${scriptKey}`);
  if (!script.enabled) throw badRequest(`备份脚本已停用：${script.scriptKey}`);
  const { content } = script;
  if (!content.startsWith('#!/bin/bash') || Buffer.byteLength(content, 'utf8') > DATABASE_BACKUP_SCRIPT_MAX_BYTES) {
    throw badRequest('备份脚本正文格式不合法或超过 64KB');
  }
  // 正文存于库表，若被 SQL 控制台改写即等价于任意命令执行，执行前做签名硬校验
  const scriptSha256 = crypto.createHash('sha256').update(content, 'utf8').digest('hex');
  const expectedSha256 = process.env.DATABASE_BACKUP_SCRIPT_SHA256 || DATABASE_BACKUP_EXPECTED_SHA256;
  if (scriptSha256 !== expectedSha256) {
    throw badRequest('备份脚本正文签名不匹配，已拒绝执行（合法变更后请同步更新 DATABASE_BACKUP_SCRIPT_SHA256）');
  }

  const filename = buildFileName(config.database);
  const started = Date.now();
  const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'helper-db-backup-'));
  const scriptFile = path.join(tempDir, 'backup.sh');
  await fs.promises.writeFile(scriptFile, content, { mode: 0o600 });

  const cleanup = (): void => {
    void fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  };
  const child = spawn('bash', [scriptFile], {
    env: {
      ...process.env,
      HELPER_DB_HOST: config.host,
      HELPER_DB_PORT: String(config.port),
      HELPER_DB_USER: config.user,
      HELPER_DB_PASSWORD: config.password,
      HELPER_DB_NAME: config.database,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderr = '';
  let finished = false;
  let childSucceeded = false;
  let responseFinished = false;
  let notified = false;
  let bytes = 0;
  const hash = crypto.createHash('sha256');
  /** 子进程成功 + 响应写完，才认定备份完成并留痕（中断 / 超时不触发） */
  const maybeNotify = (): void => {
    if (notified || !childSucceeded || !responseFinished) return;
    notified = true;
    onFinish?.({ filename, bytes, sha256: hash.digest('hex'), elapsedMs: Date.now() - started, scriptSha256 });
  };
  const fail = (message: string): void => {
    if (finished) return;
    finished = true;
    cleanup();
    console.error('[DB] 备份下载失败：', message);
    if (!res.headersSent) {
      returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, message);
    } else {
      res.destroy();
    }
  };
  const timer = setTimeout(() => {
    child.kill('SIGKILL');
    fail('备份超时，已终止导出');
  }, DATABASE_BACKUP_TIMEOUT_MS);

  child.stderr?.on('data', (chunk: Buffer) => {
    stderr = `${stderr}${chunk.toString('utf8')}`.slice(-8192);
  });
  child.on('error', (err: Error) => {
    clearTimeout(timer);
    fail(`备份脚本启动失败：${err.message}`);
  });
  child.on('close', (code: number | null) => {
    clearTimeout(timer);
    if (finished) return;
    if (code !== 0) {
      fail(`mysqldump 执行失败：${stderr.trim() || `退出码 ${code ?? '未知'}`}`);
      return;
    }
    finished = true;
    childSucceeded = true;
    cleanup();
    maybeNotify();
  });
  res.on('finish', () => {
    responseFinished = true;
    maybeNotify();
  });
  res.on('close', () => {
    clearTimeout(timer);
    if (!child.killed) child.kill();
    cleanup();
  });

  res.setHeader('Content-Type', 'application/gzip');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const gzip = zlib.createGzip();
  if (!child.stdout) {
    clearTimeout(timer);
    fail('备份脚本没有输出流');
    return;
  }
  // 计量流：只在传输途中统计体积与 sha256，不落盘、不缓存备份内容
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, callback): void {
      bytes += chunk.length;
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  child.stdout.pipe(gzip).pipe(meter).pipe(res);
};
