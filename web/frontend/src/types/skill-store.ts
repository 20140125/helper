/**
 * 技能库管理页类型
 * @description 对应后端 `/api/skill-store`；技能包真源是 `hp_ai_skill_packages`，
 *   安装结果写入 `hp_ai_skill_docs`，写操作完成后贾维斯内存快照立即刷新
 */

/** 技能库条目（技能包 + 安装状态） */
export interface SkillStoreItem {
  /** 技能名 */
  name: string;
  /** 一句话说明 */
  description: string;
  /** 副作用等级 */
  effect: string;
  /** 加载所需权限码 */
  permissions: string[];
  /** 本技能涉及的工具名 */
  tools: string[];
  /** 说明书正文（含 capability 配置块） */
  content: string;
  /** 版本号 */
  version: string;
  /** 发布者 */
  author: string;
  /** 是否在技能库上架 */
  available: boolean;
  /** 是否内置技能包 */
  isSystem: boolean;
  /** 是否已安装（说明书启用） */
  installed: boolean;
  /** 已安装时是否为内置说明书（不允许卸载） */
  builtin: boolean;
}

/** 技能库列表响应 */
export interface SkillStoreListResponse {
  /** 业务状态码 */
  code: number;
  /** 列表与统计 */
  data: {
    items: SkillStoreItem[];
    total: number;
    installedCount: number;
    revision: string;
  };
  /** 提示信息 */
  message: string;
}

/** 安装 / 卸载 / 发布 / 重载响应 */
export interface SkillStoreMutationResponse {
  /** 业务状态码 */
  code: number;
  /** 技能名与当前启用说明书数量 */
  data: { name?: string; total?: number };
  /** 提示信息 */
  message: string;
}
