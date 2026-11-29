// ==============================
// 技能表单下拉选项与贾维斯工具注册表读写
// @description 选项真源是数据库：字典表 / hp_permissions / hp_ai_tools；代码只做读取与同步，不硬编码选项
// ==============================
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { getPool } from './connection';
import { normalizeSkillJsonList } from './ai-skill-docs';
import {
  AI_SKILL_DICT_DDL,
  AI_SKILL_DICT_EFFECT,
  AI_SKILL_DICT_SCOPE,
  AI_SKILL_DICT_TABLE,
  AI_TOOLS_DDL,
  AI_TOOLS_TABLE,
} from '@/types/ai-skill-meta';
import type {
  AiSkillDictItem,
  AiSkillDocOption,
  AiSkillDocOptions,
  AiSkillValidationSets,
  AiToolRecord,
  AiToolSeed,
} from '@/types/ai-skill-meta';

/** 字典表行 */
interface AiSkillDictRow extends RowDataPacket {
  /** 字典类型 */
  dict_type: string;
  /** 选项值 */
  item_key: string;
  /** 中文标签 */
  label_zh: string;
  /** 英文标签 */
  label_en: string;
  /** 展示顺序 */
  sort_order: number;
  /** 是否启用 */
  enabled: number;
}

/** 权限码行 */
interface PermissionRow extends RowDataPacket {
  /** 权限码 */
  code: string;
  /** 中文标签 */
  label: string;
  /** 权限分组 */
  group_name: string;
}

/** 工具注册表行 */
interface AiToolRow extends RowDataPacket {
  /** 工具名 */
  name: string;
  /** 工具说明 */
  description: string;
  /** 所需权限码（JSON） */
  required_permissions: unknown;
  /** 是否启用 */
  enabled: number;
  /** 展示顺序 */
  sort_order: number;
}

/**
 * 确保字典表与工具注册表结构就绪
 * @returns {Promise<void>}
 * @description 与 49 号种子脚本共用 DDL，重复执行不会删除或覆盖已有数据
 */
export const ensureAiSkillMetaSchema = async (): Promise<void> => {
  const pool = getPool();
  await pool.query(AI_SKILL_DICT_DDL);
  await pool.query(AI_TOOLS_DDL);
};

/**
 * 读取指定类型的启用字典项
 * @param {string} dictType - 字典类型
 * @returns {Promise<AiSkillDictItem[]>} 按 sort_order / item_key 排序的字典项
 */
export const listAiSkillDictItems = async (dictType: string): Promise<AiSkillDictItem[]> => {
  const [rows] = await getPool().query<AiSkillDictRow[]>(
    `SELECT \`dict_type\`, \`item_key\`, \`label_zh\`, \`label_en\`, \`sort_order\`, \`enabled\`
     FROM \`${AI_SKILL_DICT_TABLE}\` WHERE \`dict_type\` = ? AND \`enabled\` = 1
     ORDER BY \`sort_order\`, \`item_key\``,
    [dictType],
  );
  return rows.map((row) => ({
    dictType: row.dict_type,
    itemKey: row.item_key,
    labelZh: row.label_zh,
    labelEn: row.label_en,
    sortOrder: Number(row.sort_order),
    enabled: Number(row.enabled) === 1,
  }));
};

/**
 * 读取已启用的工具记录
 * @returns {Promise<AiToolRecord[]>} 按展示顺序与工具名排序
 */
export const listAiToolRecords = async (): Promise<AiToolRecord[]> => {
  const [rows] = await getPool().query<AiToolRow[]>(
    `SELECT \`name\`, \`description\`, \`required_permissions\`, \`enabled\`, \`sort_order\`
     FROM \`${AI_TOOLS_TABLE}\` WHERE \`enabled\` = 1 ORDER BY \`sort_order\`, \`name\``,
  );
  return rows.map((row) => ({
    name: row.name,
    description: row.description ?? '',
    requiredPermissions: normalizeSkillJsonList(row.required_permissions),
    enabled: true,
    sortOrder: Number(row.sort_order),
  }));
};

/**
 * 组装技能表单的全部下拉选项
 * @returns {Promise<AiSkillDocOptions>} 等级 / 特殊选项 / 权限码 / 工具四组选项
 * @description 权限码直接来自 hp_permissions（RBAC 真源），工具来自 hp_ai_tools，
 *   前端拿到的每一项都可直接在下拉里选，也能通过后端写入校验
 */
export const getAiSkillDocOptions = async (): Promise<AiSkillDocOptions> => {
  const [effectItems, scopeItems, permissionRows, toolRows] = await Promise.all([
    listAiSkillDictItems(AI_SKILL_DICT_EFFECT),
    listAiSkillDictItems(AI_SKILL_DICT_SCOPE),
    getPool().query<PermissionRow[]>(
      'SELECT `code`, `label`, `group_name` FROM `hp_permissions` ORDER BY `group_name`, `code`',
    ),
    listAiToolRecords(),
  ]);

  const toOption = (item: AiSkillDictItem): AiSkillDocOption => ({
    value: item.itemKey,
    label: item.labelZh,
    labelEn: item.labelEn,
  });
  const effects = effectItems.map(toOption);
  const scopes = scopeItems.map(toOption);
  const permissions: AiSkillDocOption[] = permissionRows[0].map((row) => ({
    value: row.code,
    label: `${row.label}（${row.code}）`,
    labelEn: row.code,
    description: row.group_name,
  }));
  const tools: AiSkillDocOption[] = toolRows.map((row) => ({
    value: row.name,
    label: row.name,
    labelEn: row.name,
    description: row.description,
  }));

  return {
    effects,
    scopes,
    permissions,
    tools,
    stats: {
      effects: effects.length,
      scopes: scopes.length,
      permissions: permissions.length,
      tools: tools.length,
    },
  };
};

/**
 * 读取写入校验所需的合法值集合
 * @returns {Promise<AiSkillValidationSets>} 等级 / 权限码 / 工具的集合
 * @description 校验只查这三张表，不再引用代码里的工具注册表常量
 */
export const loadSkillValidationSets = async (): Promise<AiSkillValidationSets> => {
  const pool = getPool();
  const [effectRows, permissionRows, toolRows] = await Promise.all([
    pool.query<RowDataPacket[]>(
      `SELECT \`item_key\` FROM \`${AI_SKILL_DICT_TABLE}\`
       WHERE \`dict_type\` = ? AND \`enabled\` = 1`,
      [AI_SKILL_DICT_EFFECT],
    ),
    pool.query<RowDataPacket[]>('SELECT `code` FROM `hp_permissions`'),
    pool.query<RowDataPacket[]>(
      `SELECT \`name\` FROM \`${AI_TOOLS_TABLE}\` WHERE \`enabled\` = 1`,
    ),
  ]);
  return {
    effects: new Set(effectRows[0].map((row) => String(row.item_key))),
    permissions: new Set(permissionRows[0].map((row) => String(row.code))),
    tools: new Set(toolRows[0].map((row) => String(row.name))),
  };
};

/**
 * 把代码注册表里的工具幂等补齐到数据库
 * @param {AiToolSeed[]} seeds - 代码注册表中的工具（name / description / requiredPermissions）
 * @returns {Promise<number>} 本次新增的工具数量
 * @description INSERT IGNORE 只补缺失项：库里维护过的说明与启用状态不会被代码覆盖；
 *   新增工具实现后无需改种子 SQL，服务启动时自动出现在下拉里
 */
export const syncAiTools = async (seeds: AiToolSeed[]): Promise<number> => {
  if (seeds.length === 0) return 0;
  const placeholders = seeds.map(() => '(?, ?, ?, 1, 1, 0)').join(', ');
  const params = seeds.flatMap((seed) => [
    seed.name,
    seed.description,
    JSON.stringify(seed.requiredPermissions ?? []),
  ]);
  const [result] = await getPool().query<ResultSetHeader>(
    `INSERT IGNORE INTO \`${AI_TOOLS_TABLE}\`
       (\`name\`, \`description\`, \`required_permissions\`, \`enabled\`, \`is_system\`, \`sort_order\`)
     VALUES ${placeholders}`,
    params,
  );
  return result.affectedRows;
};
