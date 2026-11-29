import type { Permission } from './permission';

// ==============================
// 脚本分类
// ==============================

/** 脚本分类标识（与 hp_trigger_scripts.category 对应） */
export type ScriptCategory = 'daily' | 'festival' | 'system';

// ==============================
// 脚本元数据定义
// ==============================

/**
 * 脚本完整元数据
 * @description hp_trigger_scripts 单行的运行时镜像，数据库为唯一真源；
 *              label/desc 等用户可见文案由前端 locale 维护（按 key 索引），
 *              后端仅保留行为相关字段（路径、参数、图标、分类、权限）
 */
export interface ScriptMeta {
  /** 脚本唯一标识（也是前端 locale 索引键） */
  key: string;
  /** 脚本文件路径（同时作为可执行脚本白名单） */
  scriptPath: string;
  /** 脚本子命令参数 */
  args: string[];
  /** 图标 */
  icon: string;
  /** 脚本文件名（卡片展示用） */
  scriptName: string;
  /** 所属分类 */
  category: ScriptCategory;
  /** 查看权限码 */
  viewPermission: Permission;
  /** 执行权限码 */
  editPermission: Permission;
}
