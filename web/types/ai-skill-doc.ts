/**
 * md 技能说明书（SKILL.md）数据库真源相关类型与表常量
 * @description 技能正文与 frontmatter 元数据全部存 `hp_ai_skill_docs`，
 *   运行时由 `utils/ai-chat/skill-docs.ts` 载入内存快照，仓库里不再保留 SKILL.md 副本，
 *   运行时零文件依赖；初始化数据来自 `sql/ai/48_ai_skill_docs.sql` 种子。
 */
import type { AiSkillEffect } from '@/types/ai-chat-skill';

/** 技能文档表名 */
export const AI_SKILL_DOCS_TABLE = 'hp_ai_skill_docs';

/** 技能文档表 DDL（种子 SQL 与运行时 ensure 共用同一份定义） */
export const AI_SKILL_DOCS_DDL = `CREATE TABLE IF NOT EXISTS \`${AI_SKILL_DOCS_TABLE}\` (
  \`id\`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`name\`        VARCHAR(191) NOT NULL COMMENT '技能名（load_skill 入参，唯一）',
  \`description\` VARCHAR(500) NOT NULL DEFAULT '' COMMENT '一句话说明，注入 system prompt',
  \`effect\`      VARCHAR(16)  NOT NULL DEFAULT 'read' COMMENT '副作用等级：read / action / mutation',
  \`permissions\` JSON         NOT NULL COMMENT '加载所需权限码数组（任一命中即可）',
  \`tools\`       JSON         NOT NULL COMMENT '本技能说明的工具名数组',
  \`content\`     LONGTEXT     NOT NULL COMMENT 'Markdown 正文（不含 frontmatter）',
  \`enabled\`     TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '0=停用，不注入索引也不可加载',
  \`is_system\`   TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '1=由初始化种子导入 / 0=管理页新增',
  \`created_at\`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uk_skill_name\` (\`name\`),
  KEY \`idx_enabled\` (\`enabled\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='md 技能说明书（SKILL.md）数据库真源'`;

/** 技能名格式：小写字母 / 数字开头，仅含小写字母、数字、连字符与下划线 */
export const AI_SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{1,63}$/;

/** description 最大字符数（与提示词注入上限一致） */
export const AI_SKILL_DESCRIPTION_MAX = 200;

/** 正文最大字节数（UTF-8），防止单篇文档把上下文与数据库撑爆 */
export const AI_SKILL_CONTENT_MAX_BYTES = 64 * 1024;

/** 单篇技能可声明的工具名与权限码数量上限 */
export const AI_SKILL_LIST_MAX = 50;

/** 技能文档记录（数据库行映射后的形态） */
export interface AiSkillDocRecord {
  /** 自增主键 */
  id: number;
  /** 技能名 */
  name: string;
  /** 一句话说明 */
  description: string;
  /** 副作用等级 */
  effect: AiSkillEffect;
  /** 加载所需权限码 */
  permissions: string[];
  /** 本技能说明的工具名 */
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

/** 新建 / 编辑技能文档请求体 */
export interface AiSkillDocWriteBody {
  /** 技能名（新建时必填，编辑时以路径参数为准） */
  name?: string;
  /** 一句话说明 */
  description: string;
  /** 副作用等级 */
  effect: string;
  /** 加载所需权限码 */
  permissions: string[];
  /** 本技能说明的工具名 */
  tools: string[];
  /** Markdown 正文 */
  content: string;
  /** 是否启用 */
  enabled: boolean;
}

/** 技能文档校验结果 */
export interface AiSkillDocValidation {
  /** 是否合法 */
  ok: boolean;
  /** 不合法时的原因 */
  message: string;
  /** 规范化后的写入体 */
  value: AiSkillDocWriteBody | null;
}
