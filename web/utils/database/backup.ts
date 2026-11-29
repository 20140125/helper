/**
 * 数据库全库备份下载流
 * @description 执行 hp_database_backup_scripts 里的 Shell 正文，mysqldump 的 stdout 经 gzip
 *              直接写 HTTP 响应；服务器只产生 600 权限的临时脚本文件，用完即删，不落备份文件。
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import zlib from 'zlib';
import type { Response } from 'express';
import {
  DATABASE_BACKUP_SCRIPT_MAX_BYTES,
  DATABASE_BACKUP_SCRIPT_PREFIX,
  DATABASE_BACKUP_TIMEOUT_MS,
} from '@/types/database';
import { ErrorCode, badRequest, returnResponse } from '@/utils/response';
import { readDatabaseConfig } from './connection';
import { readBackupScript } from './backup-scripts';

/**
 * 生成下载文件名
 * @param {string} database - 当前库名
 * @returns {string} 形如 helper_20261129153000.sql.gz
 */
const buildFileName = (database: string): string => {
  const safeName = database.replace(/[^A-Za-z0-9_-]/g, '_');
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return `${safeName}_${stamp}.sql.gz`;
};

/**
 * 执行库内备份脚本并把 dump 作为附件下载
 * @param {Response} res - Express 响应对象（直接写二进制流）
 * @param {string} scriptKey - 固定脚本标识，不接受前端传入任意值
 * @returns {Promise<void>}
 * @description 准备阶段的异常交给路由统一处理；已开始下载后失败只能断开连接并记录日志
 */
export const streamDatabaseBackup = async (res: Response, scriptKey: string): Promise<void> => {
  const config = readDatabaseConfig();
  if (!config) throw new Error('数据库未配置：请在 web/.env 中填写 DB_*');

  const script = await readBackupScript(`${DATABASE_BACKUP_SCRIPT_PREFIX}${scriptKey}`);
  if (!script.enabled) throw badRequest(`备份脚本已停用：${script.scriptKey}`);
  const { content } = script;
  if (!content.startsWith('#!/bin/bash') || Buffer.byteLength(content, 'utf8') > DATABASE_BACKUP_SCRIPT_MAX_BYTES) {
    throw badRequest('备份脚本正文格式不合法或超过 64KB');
  }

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
    cleanup();
  });
  res.on('close', () => {
    clearTimeout(timer);
    if (!child.killed) child.kill();
    cleanup();
  });

  res.setHeader('Content-Type', 'application/gzip');
  res.setHeader('Content-Disposition', `attachment; filename="${buildFileName(config.database)}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const gzip = zlib.createGzip();
  if (!child.stdout) {
    clearTimeout(timer);
    fail('备份脚本没有输出流');
    return;
  }
  child.stdout.pipe(gzip).pipe(res);
};
