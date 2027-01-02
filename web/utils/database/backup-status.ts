/**
 * 落盘备份可观测与完整性校验
 * @description 与 scripts/backup_mysql.sh 的 SCHED_BACKUP_TIME / BACKUP_DIR / BACKUP_RETENTION_DAYS
 *              对齐；定时时间与保留天数均以 hp_env_config 为准（系统配置页维护）；
 *              只读文件、流式 gzip 解压校验，解压内容不落盘、不缓存
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Transform } from 'stream';
import zlib from 'zlib';
import type { RowDataPacket } from 'mysql2';
import {
  DATABASE_BACKUP_DIR_REL,
  DATABASE_BACKUP_FILES_LIMIT,
  DATABASE_BACKUP_VERIFY_TIMEOUT_MS,
  type DatabaseBackupFileInfo,
  type DatabaseBackupStatus,
  type DatabaseBackupVerifyResult,
} from '@/types/database';
import { PROJECT_DIR } from '@/utils/paths';
import { badRequest, notFound } from '@/utils/response';
import { getPool } from './connection';
import { toDateText } from './datetime';

/** 落盘备份目录：与 backup_mysql.sh 一致，支持 BACKUP_DIR 环境变量覆盖 */
const backupDir = (): string =>
  process.env.BACKUP_DIR || path.join(PROJECT_DIR, DATABASE_BACKUP_DIR_REL);

/** 展示用目录名（不向页面暴露服务器绝对路径） */
const displayDirectory = (dir: string): string => {
  const rel = path.relative(PROJECT_DIR, dir);
  return rel && !rel.startsWith('..') ? rel : DATABASE_BACKUP_DIR_REL;
};

/** 文件名白名单 + 目录内校验，避免路径穿越 */
const resolveBackupFile = (name: string): string => {
  if (typeof name !== 'string' || !/^[A-Za-z0-9_.-]+\.sql\.gz$/.test(name) || name.includes('..')) {
    throw badRequest('备份文件名不合法');
  }
  const abs = path.resolve(backupDir(), name);
  if (!abs.startsWith(backupDir() + path.sep)) throw badRequest('备份文件名不合法');
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw notFound(`备份文件不存在：${name}`);
  return abs;
};

/**
 * 读取定时备份配置与落盘备份清单
 * @description 目录不存在（未启用定时备份）时返回空清单，不报错
 */
// hasRecentBackup 由路由层按 DATABASE_INIT_BACKUP_WINDOW_MINUTES 计算后并入响应
export const getBackupStatus = async (): Promise<Omit<DatabaseBackupStatus, 'hasRecentBackup'>> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT env_key, env_value FROM hp_env_config WHERE env_key IN (?, ?)',
    ['SCHED_BACKUP_TIME', 'BACKUP_RETENTION_DAYS'],
  );
  const config = new Map(rows.map((row) => [String(row.env_key), String(row.env_value ?? '')]));
  const scheduleTime = (config.get('SCHED_BACKUP_TIME') ?? '').trim();
  const rawRetention = Number(config.get('BACKUP_RETENTION_DAYS') || process.env.BACKUP_RETENTION_DAYS);
  const retentionDays = Number.isFinite(rawRetention) && rawRetention > 0
    ? Math.min(Math.trunc(rawRetention), 365)
    : 7;
  const dir = backupDir();
  const files: DatabaseBackupFileInfo[] = [];
  try {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.sql.gz')) continue;
      const stat = await fs.promises.stat(path.join(dir, entry.name));
      files.push({ name: entry.name, size: stat.size, createdAt: toDateText(stat.mtime) });
    }
  } catch {
    // 未启用定时备份时目录可能不存在
  }
  files.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    scheduleTime,
    retentionDays,
    directory: displayDirectory(dir),
    files: files.slice(0, DATABASE_BACKUP_FILES_LIMIT),
  };
};

/**
 * 流式校验一份备份的 gzip 完整性与内容签名
 * @param name - 备份文件名（不含路径）
 * @returns 校验结果（失败时 valid=false 并带原因，不抛异常，便于审计留痕）
 */
export const verifyBackupFile = async (name: string): Promise<DatabaseBackupVerifyResult> => {
  const abs = resolveBackupFile(name);
  const started = Date.now();
  let bytes = 0;
  const hash = crypto.createHash('sha256');
  return new Promise<DatabaseBackupVerifyResult>((resolve) => {
    let settled = false;
    const source = fs.createReadStream(abs);
    const gunzip = zlib.createGunzip();
    const meter = new Transform({
      transform(chunk: Buffer, _encoding, callback): void {
        bytes += chunk.length;
        hash.update(chunk);
        callback(null, chunk);
      },
    });
    const finish = (valid: boolean, message: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        name,
        valid,
        bytes,
        sha256: valid ? hash.digest('hex') : '',
        elapsedMs: Date.now() - started,
        message,
      });
    };
    const timer = setTimeout(() => {
      source.destroy();
      gunzip.destroy();
      finish(false, '备份校验超时，已终止');
    }, DATABASE_BACKUP_VERIFY_TIMEOUT_MS);
    source.on('error', (err: Error) => finish(false, `读取失败：${err.message}`));
    gunzip.on('error', (err: Error) => finish(false, `gzip 校验失败：${err.message}`));
    meter.on('error', (err: Error) => finish(false, `校验流异常：${err.message}`));
    meter.on('end', () => finish(true, 'gzip 完整，可用于恢复演练'));
    meter.on('data', () => undefined);
    source.pipe(gunzip).pipe(meter);
  });
};
