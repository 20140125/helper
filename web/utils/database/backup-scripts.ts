/**
 * 数据库备份脚本正文（库内真源）
 * @description hp_database_backup_scripts 存 Web「备份数据库」按钮实际执行的 Shell 正文；
 *              运行时只查库、不读文件，仓库 .sh 仅作为初始正文快照与参考副本。
 */

import fs from 'fs';
import path from 'path';
import type { RowDataPacket } from 'mysql2';
import { PROJECT_DIR } from '@/utils/paths';
import {
  DATABASE_BACKUP_SCRIPT_KEY,
  DATABASE_BACKUP_SCRIPT_PREFIX,
  type DatabaseBackupScript,
  type DatabaseScriptFile,
} from '@/types/database';
import { badRequest, notFound } from '@/utils/response';
import { getPool } from './connection';

/** 幂等建表 DDL（与 sql/database/50_database_backup_scripts.sql 保持一致） */
const CREATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS hp_database_backup_scripts (
  script_key VARCHAR(64) NOT NULL,
  script_name VARCHAR(255) NOT NULL,
  description VARCHAR(512) NOT NULL DEFAULT '',
  content LONGTEXT NOT NULL,
  is_system TINYINT(1) NOT NULL DEFAULT 1,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (script_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='数据库备份脚本正文（仅超管可见，Web 下载按钮执行）'`;

/** 脚本正文初始快照（仓库参考副本；初始化种子见 50 号 SQL） */
const SCRIPT_SOURCE_FILE = path.join(PROJECT_DIR, 'scripts', 'backup_mysql_download.sh');

/**
 * 幂等建表并补齐初始脚本正文
 * @returns {Promise<void>}
 * @description 存量库未执行 50 号种子时也能开箱即用；INSERT IGNORE 不覆盖库内维护过的正文
 */
export const ensureBackupScriptSchema = async (): Promise<void> => {
  const pool = getPool();
  await pool.query(CREATE_TABLE_SQL);
  if (!fs.existsSync(SCRIPT_SOURCE_FILE)) return;
  const content = fs.readFileSync(SCRIPT_SOURCE_FILE, 'utf8');
  await pool.query(
    `INSERT IGNORE INTO hp_database_backup_scripts
      (script_key, script_name, description, content, is_system, enabled)
     VALUES (?, ?, ?, ?, 1, 1)`,
    [
      DATABASE_BACKUP_SCRIPT_KEY,
      'scripts/backup_mysql_download.sh',
      '按需导出全库备份：mysqldump 只写 stdout，后端 gzip 后直接下载，不在服务器生成备份文件',
      content,
    ],
  );
};

/**
 * 列出库内备份脚本，供数据库管理页脚本清单展示
 * @returns {Promise<DatabaseScriptFile[]>} 以 db:// 为路径前缀的脚本条目
 */
export const listBackupScripts = async (): Promise<DatabaseScriptFile[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT script_key, content FROM hp_database_backup_scripts WHERE enabled = 1 ORDER BY script_key',
  );
  return rows.map((row) => ({
    path: `${DATABASE_BACKUP_SCRIPT_PREFIX}${String(row.script_key)}`,
    module: 'database',
    size: Buffer.byteLength(String(row.content), 'utf8'),
  }));
};

/**
 * 读取库内备份脚本正文
 * @param {string} relPath - 形如 db://backup_mysql 的脚本路径
 * @returns {Promise<DatabaseBackupScript>} 脚本记录
 * @description 路径前缀与标识双重白名单，避免把任意文本当成可执行脚本
 */
export const readBackupScript = async (relPath: string): Promise<DatabaseBackupScript> => {
  if (!relPath.startsWith(DATABASE_BACKUP_SCRIPT_PREFIX)) {
    throw badRequest('库内备份脚本路径不合法');
  }
  const key = relPath.slice(DATABASE_BACKUP_SCRIPT_PREFIX.length);
  if (!/^[A-Za-z0-9_-]+$/.test(key)) {
    throw badRequest('库内备份脚本标识不合法');
  }
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT script_key, script_name, description, content, enabled
     FROM hp_database_backup_scripts WHERE script_key = ?`,
    [key],
  );
  if (rows.length === 0) throw notFound(`备份脚本不存在：${key}`);
  const row = rows[0];
  return {
    scriptKey: String(row.script_key),
    scriptName: String(row.script_name),
    description: String(row.description),
    content: String(row.content),
    enabled: Number(row.enabled) === 1,
  };
};
