/**
 * 技能库管理页类型
 * @description 对应后端 `/api/skill-store`；技能与说明书共用 `hp_ai_skill_docs` 一张表，
 *   未安装技能是 enabled=0 / is_system=0 的说明书行，安装 / 卸载只是启停该行，
 *   装卸完成后贾维斯内存快照立即刷新；改说明 / 正文由贾维斯 manage_skill_docs 工具经审批完成
 */

/** 工具入参 JSON Schema（真源 hp_ai_skill_docs.parameters） */
export interface SkillParameters {
  /** 固定为 object */
  type: 'object';
  /** 参数名 → 类型与说明 */
  properties: Record<string, { type?: string; description?: string }>;
  /** 必填参数名 */
  required?: string[];
}

/** 技能库条目（技能包 + 安装状态） */
export interface SkillStoreItem {
  /** 技能名 */
  name: string;
  /** 一句话说明 */
  description: string;
  /** 副作用等级 */
  effect: string;
  /** 本技能涉及的工具名 */
  tools: string[];
  /** 说明书正文（Markdown，只写工具与参数） */
  /** 对应工具的结构化入参定义 */
  parameters: SkillParameters | null;
  content: string;
  /** 版本号 */
  version: string;
  /** 发布者 */
  author: string;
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
