/**
 * 手动触发脚本配置读取
 * @description hp_trigger_scripts 是脚本清单与可执行路径白名单的唯一真源；
 *              每次请求直接查库、不做内存缓存，数据库里改配置即时生效。
 */

import type { RowDataPacket } from 'mysql2';
import { getPool } from '@/utils/database/connection';
import type { Permission } from '@/types/permission';
import type { ScriptCategory, ScriptMeta } from '@/types/trigger';

/** 脚本配置查询列 */
const COLUMNS = [
  'script_key', 'script_path', 'args_json', 'icon', 'script_name',
  'category', 'view_permission_code', 'edit_permission_code',
].join(', ');

/**
 * 解析 args_json 列
 * @param {unknown} raw - mysql2 对 JSON 列可能返回已解析数组或原始字符串
 * @returns {string[]} 参数数组，空值/非法 JSON 一律返回空数组
 */
const parseArgs = (raw: unknown): string[] => {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return Array.isArray(parsed) ? parsed.map(String) : [];
};

/**
 * 数据库行转运行时元数据
 * @param {RowDataPacket} row - hp_trigger_scripts 的一行
 * @returns {ScriptMeta} 脚本元数据
 */
const toScriptMeta = (row: RowDataPacket): ScriptMeta => ({
  key: String(row.script_key),
  scriptPath: String(row.script_path),
  args: parseArgs(row.args_json),
  icon: String(row.icon ?? ''),
  scriptName: String(row.script_name),
  category: String(row.category) as ScriptCategory,
  viewPermission: String(row.view_permission_code) as Permission,
  editPermission: String(row.edit_permission_code) as Permission,
});

/**
 * 读取手动触发页可见的脚本清单
 * @returns {Promise<ScriptMeta[]>} 按 sort_order 排好序的启用脚本
 * @description in_list=0 的配置（如单条规则测试用的 custom_rules）不出现在列表
 */
export const listTriggerScripts = async (): Promise<ScriptMeta[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM hp_trigger_scripts WHERE in_list = 1 AND enabled = 1 ORDER BY sort_order, script_key`,
  );
  return rows.map(toScriptMeta);
};

/**
 * 按 key 读取任一启用的脚本配置
 * @param {string} key - 脚本标识
 * @returns {Promise<ScriptMeta | null>} 未登记或已停用返回 null
 * @description 供专用路由（如 custom_rules 单条规则测试）查找配置，不要求 in_list
 */
export const getTriggerScriptByKey = async (key: string): Promise<ScriptMeta | null> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM hp_trigger_scripts WHERE script_key = ? AND enabled = 1`,
    [key],
  );
  return rows.length > 0 ? toScriptMeta(rows[0]) : null;
};

/**
 * 按 key 读取可由通用触发路由执行的脚本
 * @param {string} key - 脚本标识
 * @returns {Promise<ScriptMeta | null>} 不在白名单或已停用返回 null
 * @description 保留原 SCRIPT_META_MAP 的安全语义：只有库里登记且列表可见的脚本才能执行
 */
export const getExecutableScript = async (key: string): Promise<ScriptMeta | null> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM hp_trigger_scripts WHERE script_key = ? AND in_list = 1 AND enabled = 1`,
    [key],
  );
  return rows.length > 0 ? toScriptMeta(rows[0]) : null;
};

/**
 * 启动时幂等建表
 * @returns {Promise<void>}
 * @description 存量库无需全库重建；种子由 sql/trigger/43、44 号脚本播种。
 *              两张表都用 CREATE TABLE IF NOT EXISTS，不覆盖已有配置与执行记录。
 */
export const ensureTriggerScriptSchema = async (): Promise<void> => {
  const pool = getPool();
  await pool.query(
    `CREATE TABLE IF NOT EXISTS hp_trigger_scripts (
      script_key VARCHAR(64) NOT NULL,
      script_path VARCHAR(255) NOT NULL,
      args_json JSON NULL,
      icon VARCHAR(16) NOT NULL DEFAULT '',
      script_name VARCHAR(128) NOT NULL,
      category VARCHAR(24) NOT NULL,
      view_permission_code VARCHAR(64) NOT NULL,
      edit_permission_code VARCHAR(64) NOT NULL,
      in_list TINYINT(1) NOT NULL DEFAULT 1,
      enabled TINYINT(1) NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (script_key),
      KEY idx_category_sort (category, sort_order)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='手动触发脚本配置（数据库唯一真源）'`,
  );
  await pool.query(
    `CREATE TABLE IF NOT EXISTS hp_trigger_runs (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      script_key VARCHAR(64) NOT NULL,
      script_path VARCHAR(255) NOT NULL,
      trigger_source VARCHAR(16) NOT NULL DEFAULT 'system',
      status VARCHAR(16) NOT NULL DEFAULT 'success',
      args_json JSON NULL,
      stdout MEDIUMTEXT NULL,
      stderr MEDIUMTEXT NULL,
      error_message TEXT NULL,
      duration_ms INT UNSIGNED NULL,
      triggered_by VARCHAR(191) NULL,
      started_at DATETIME(3) NOT NULL,
      finished_at DATETIME(3) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_key_time (script_key, started_at),
      KEY idx_started_at (started_at),
      KEY idx_source_time (trigger_source, started_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='手动触发脚本执行记录（含 AI 工具触发）'`,
  );
};
