/**
 * 技能表单下拉选项与贾维斯工具注册表的类型与表常量
 * @description 下拉选项的真源全部是数据库：`hp_ai_skill_dict`（等级 / 特殊选项）、
 *   `hp_permissions`（权限码）、`hp_ai_tools`（工具清单）。代码里不再硬编码选项列表。
 */

/** 技能表单字典表 */
export const AI_SKILL_DICT_TABLE = 'hp_ai_skill_dict';

/** 贾维斯工具注册表 */
export const AI_TOOLS_TABLE = 'hp_ai_tools';

/** 字典类型：副作用等级 */
export const AI_SKILL_DICT_EFFECT = 'skill_effect';

/** 字典类型：权限码特殊选项（不限制） */
export const AI_SKILL_DICT_SCOPE = 'skill_scope';

/** 字典表 DDL（与 49 号种子脚本共用） */
export const AI_SKILL_DICT_DDL = `CREATE TABLE IF NOT EXISTS \`${AI_SKILL_DICT_TABLE}\` (
  \`id\`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`dict_type\`   VARCHAR(64)  NOT NULL COMMENT '字典类型：skill_effect / skill_scope',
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

/** 工具注册表 DDL（与 49 号种子脚本共用） */
export const AI_TOOLS_DDL = `CREATE TABLE IF NOT EXISTS \`${AI_TOOLS_TABLE}\` (
  \`id\`                   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`name\`                 VARCHAR(191) NOT NULL COMMENT '工具名（与 ToolImpl.name 一致）',
  \`description\`          TEXT         NOT NULL COMMENT '工具说明（供下拉展示）',
  \`required_permissions\` JSON         NOT NULL COMMENT '工具所需权限码数组',
  \`enabled\`              TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '0=停用，不出现在下拉且校验拒绝',
  \`is_system\`            TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '1=由代码注册表同步 / 0=数据库手工新增',
  \`sort_order\`           INT          NOT NULL DEFAULT 0 COMMENT '展示顺序',
  \`created_at\`           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\`           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uk_tool_name\` (\`name\`),
  KEY \`idx_tool_enabled\` (\`enabled\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='贾维斯工具注册表（技能表单下拉与校验真源）'`;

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

/** 工具注册项 */
export interface AiToolRecord {
  /** 工具名 */
  name: string;
  /** 工具说明 */
  description: string;
  /** 所需权限码 */
  requiredPermissions: string[];
  /** 是否启用 */
  enabled: boolean;
  /** 展示顺序 */
  sortOrder: number;
}

/** 代码注册表同步到数据库时使用的工具种子 */
export interface AiToolSeed {
  /** 工具名 */
  name: string;
  /** 工具说明 */
  description: string;
  /** 所需权限码 */
  requiredPermissions?: string[];
}

/** 下拉选项 */
export interface AiSkillDocOption {
  /** 选项值 */
  value: string;
  /** 中文标签 */
  label: string;
  /** 英文标签 */
  labelEn: string;
  /** 补充说明（工具描述 / 权限分组） */
  description?: string;
}

/** 技能表单全部下拉选项 */
export interface AiSkillDocOptions {
  /** 副作用等级选项 */
  effects: AiSkillDocOption[];
  /** 权限码特殊选项（不限制） */
  scopes: AiSkillDocOption[];
  /** 权限码选项 */
  permissions: AiSkillDocOption[];
  /** 工具选项 */
  tools: AiSkillDocOption[];
  /** 各类选项数量，便于排障 */
  stats: { effects: number; scopes: number; permissions: number; tools: number };
}

/** 写入校验用的合法值集合 */
export interface AiSkillValidationSets {
  /** 合法的副作用等级 */
  effects: Set<string>;
  /** 合法的权限码 */
  permissions: Set<string>;
  /** 已启用且合法的工具名 */
  tools: Set<string>;
}
