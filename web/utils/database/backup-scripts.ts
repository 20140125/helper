/**
 * 数据库备份脚本正文（库内真源）
 * @description hp_database_backup_scripts 存 Web「备份数据库」按钮实际执行的 Shell 正文；
 *              运行时只查库、不读文件，仓库 .sh 仅作为初始正文快照与参考副本。
 */

import type { RowDataPacket } from 'mysql2';
import {
  DATABASE_BACKUP_SCRIPT_PREFIX,
  type DatabaseBackupScript,
  type DatabaseScriptFile,
} from '@/types/database';
import { badRequest, notFound } from '@/utils/response';
import { getPool } from './connection';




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
