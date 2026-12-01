/**
 * 脚本配置读取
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
