/**
 * 技能表单下拉选项与写入校验集合的类型与表常量
 * @description 副作用等级来自数据库 `hp_ai_skill_dict`（可在库里维护文案与启停）；
 *   工具清单来自代码注册表 `ALL_TOOLS`，不再单独建表，代码里不硬编码选项清单。
 */

/** 技能表单字典表 */
export const AI_SKILL_DICT_TABLE = 'hp_ai_skill_dict';

/** 字典类型：副作用等级 */
export const AI_SKILL_DICT_EFFECT = 'skill_effect';


/** 字典项 */
export interface AiSkillDictItem {
  /** 字典类型 */
  dictType: string;
  /** 选项值 */
  itemKey: string;
  /** 中文标签 */
  labelZh: string;
  /** 英文标签 */
  labelEn: string;
  /** 展示顺序 */
  sortOrder: number;
  /** 是否启用 */
  enabled: boolean;
}

/** 下拉选项 */
export interface AiSkillDocOption {
  /** 选项值 */
  value: string;
  /** 中文标签 */
  label: string;
  /** 英文标签 */
  labelEn: string;
  /** 补充说明（工具描述） */
  description?: string;
}

/** 技能表单全部下拉选项 */
export interface AiSkillDocOptions {
  /** 副作用等级选项 */
  effects: AiSkillDocOption[];
  /** 工具选项 */
  tools: AiSkillDocOption[];
  /** 各类选项数量，便于排障 */
  stats: { effects: number; tools: number };
}

/** 写入校验用的合法值集合 */
export interface AiSkillValidationSets {
  /** 合法的副作用等级 */
  effects: Set<string>;
  /** 代码注册表中已注册的工具名 */
  tools: Set<string>;
}
