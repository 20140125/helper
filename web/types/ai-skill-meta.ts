/**
 * 技能表单下拉选项与写入校验集合的类型与表常量
 * @description 副作用等级来自数据库 `hp_ai_skill_dict`（可在库里维护文案与启停）；
 *   工具清单来自代码注册表 `ALL_TOOLS`，不再单独建表，代码里不硬编码选项清单。
 */

/** 技能表单字典表 */
export const AI_SKILL_DICT_TABLE = 'hp_ai_skill_dict';

/** 字典类型：副作用等级 */
export const AI_SKILL_DICT_EFFECT = 'skill_effect';

/** 字典表 DDL（与 49 号种子脚本共用） */
export const AI_SKILL_DICT_DDL = `CREATE TABLE IF NOT EXISTS \`${AI_SKILL_DICT_TABLE}\` (
  \`id\`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`dict_type\`   VARCHAR(64)  NOT NULL COMMENT '字典类型：skill_effect',
  \`item_key\`    VARCHAR(64)  NOT NULL COMMENT '选项值',
  \`label_zh\`    VARCHAR(100) NOT NULL COMMENT '中文标签',
  \`label_en\`    VARCHAR(100) NOT NULL COMMENT '英文标签',
  \`sort_order\`  INT          NOT NULL DEFAULT 0 COMMENT '展示顺序',
  \`enabled\`     TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '0=停用，不出现在下拉且校验拒绝',
  \`created_at\`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uk_dict_item\` (\`dict_type\`, \`item_key\`),
  KEY \`idx_dict_type\` (\`dict_type\`, \`enabled\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='技能表单下拉选项字典（数据库真源）'`;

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
