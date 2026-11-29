/**
 * md 技能说明书管理页类型
 * @description 对应后端 `/api/ai-skill-docs`，数据真源是 `hp_ai_skill_docs`
 */

/** 副作用等级 */
export type AiSkillDocEffect = 'read' | 'action' | 'mutation';

/** 技能文档条目 */
export interface AiSkillDocItem {
  /** 自增主键 */
  id: number;
  /** 技能名（load_skill 入参） */
  name: string;
  /** 一句话说明 */
  description: string;
  /** 副作用等级 */
  effect: AiSkillDocEffect;
  /** 加载所需权限码 */
  permissions: string[];
  /** 本技能声明的工具名 */
  tools: string[];
  /** Markdown 正文 */
  content: string;
  /** 是否启用 */
  enabled: boolean;
  /** 是否由初始化种子导入 */
  isSystem: boolean;
  /** 创建时间 */
  createdAt: string;
  /** 更新时间 */
  updatedAt: string;
}

/** 技能列表响应 */
export interface AiSkillDocsResponse {
  /** 业务状态码 */
  code: number;
  /** 列表数据与表单下拉选项 */
  data: { items: AiSkillDocItem[]; total: number; revision: string; options?: AiSkillDocOptions };
  /** 提示信息 */
  message: string;
}

/** 写操作响应 */
export interface AiSkillDocMutationResponse {
  /** 业务状态码 */
  code: number;
  /** 技能名与当前启用数量 */
  data: { name?: string; total?: number };
  /** 提示信息 */
  message: string;
}

/** 编辑表单数据（等级单选、权限码与工具名多选） */
export interface AiSkillDocFormData {
  /** AutoForm v-model 所需的索引签名 */
  [key: string]: unknown;
  /** 技能名 */
  name: string;
  /** 一句话说明 */
  description: string;
  /** 副作用等级 */
  effect: string;
  /** 选中的权限码（含「不限制」特殊项） */
  permissions: string[];
  /** 选中的工具名 */
  tools: string[];
  /** Markdown 正文 */
  content: string;
  /** 是否启用 */
  enabled: boolean;
}

/** 下拉选项（来自数据库） */
export interface AiSkillDocOption {
  /** 选项值 */
  value: string;
  /** 中文标签 */
  label: string;
  /** 英文标签 */
  labelEn: string;
  /** 补充说明 */
  description?: string;
}

/** 技能表单全部下拉选项 */
export interface AiSkillDocOptions {
  /** 副作用等级 */
  effects: AiSkillDocOption[];
  /** 权限码特殊项（不限制） */
  scopes: AiSkillDocOption[];
  /** 权限码 */
  permissions: AiSkillDocOption[];
  /** 贾维斯工具 */
  tools: AiSkillDocOption[];
  /** 各类选项数量 */
  stats: { effects: number; scopes: number; permissions: number; tools: number };
}

/** 下拉选项响应 */
export interface AiSkillDocOptionsResponse {
  /** 业务状态码 */
  code: number;
  /** 选项数据 */
  data: { options: AiSkillDocOptions };
  /** 提示信息 */
  message: string;
}

