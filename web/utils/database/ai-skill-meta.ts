// ==============================
// 技能表单下拉选项与写入校验集合
// @description 等级来自数据库 hp_ai_skill_dict；工具清单来自代码注册表 ALL_TOOLS，
//   工具入参 Schema 与权限码并入 hp_ai_skill_docs（由 tool-schemas.ts 载入）。ALL_TOOLS 只在函数体内读取。
// ==============================
import type { RowDataPacket } from 'mysql2';
import { cachedQuery } from '@/utils/query-cache';
import { getPool } from './connection';
import {
  AI_SKILL_DICT_EFFECT,
  AI_SKILL_DICT_TABLE,
} from '@/types/ai-skill-meta';
import type {
  AiSkillDictItem,
  AiSkillDocOption,
  AiSkillDocOptions,
  AiSkillValidationSets,
} from '@/types/ai-skill-meta';
import { ALL_TOOLS } from '@/utils/ai-chat/tools';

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


/**
 * 从数据库读取指定类型的启用字典项（缓存加载器）
 * @param {string} dictType - 字典类型
 * @returns {Promise<AiSkillDictItem[]>} 按 sort_order / item_key 排序的字典项
 */
const loadAiSkillDictItemsFromDb = async (dictType: string): Promise<AiSkillDictItem[]> => {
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
 * 读取指定类型的启用字典项（缓存）
 * @param {string} dictType - 字典类型
 * @returns {Promise<AiSkillDictItem[]>} 按 sort_order / item_key 排序的字典项
 * @description 字典项在库内维护、Node 侧无写口，命中内存不查库，外部改库由 60 秒 TTL 兜底
 */
export const listAiSkillDictItems = async (dictType: string): Promise<AiSkillDictItem[]> =>
  cachedQuery(`skill-dict:items:${dictType}`, () => loadAiSkillDictItemsFromDb(dictType), { cloneOnRead: true });

/**
 * 代码注册表里的工具选项
 * @returns {AiSkillDocOption[]} 按工具名排序的选项
 */
const listToolOptions = (): AiSkillDocOption[] =>
  ALL_TOOLS
    .map((tool) => ({
      value: tool.name,
      label: tool.name,
      labelEn: tool.name,
    }))
    .sort((a, b) => a.value.localeCompare(b.value));

/**
 * 组装技能表单的全部下拉选项
 * @returns {Promise<AiSkillDocOptions>} 等级 / 工具两组选项
 * @description 等级来自 hp_ai_skill_dict，工具来自代码注册表 ALL_TOOLS
 */
export const getAiSkillDocOptions = async (): Promise<AiSkillDocOptions> => {
  const effectItems = await listAiSkillDictItems(AI_SKILL_DICT_EFFECT);
  const toOption = (item: AiSkillDictItem): AiSkillDocOption => ({
    value: item.itemKey,
    label: item.labelZh,
    labelEn: item.labelEn,
  });
  const effects = effectItems.map(toOption);
  const tools = listToolOptions();
  return {
    effects,
    tools,
    stats: { effects: effects.length, tools: tools.length },
  };
};

/**
 * 读取写入校验所需的合法值集合（缓存）
 * @returns {Promise<AiSkillValidationSets>} 等级 / 工具的集合
 * @description 等级查字典表，工具名取代码注册表；等级集合为空（表尚未初始化）时不做存在性拦截。
 *   返回含 Set 的对象，调用方只读，不做 JSON 副本克隆
 */
export const loadSkillValidationSets = async (): Promise<AiSkillValidationSets> =>
  cachedQuery('skill-dict:validation', async () => {
    const [rows] = await getPool().query<RowDataPacket[]>(
      `SELECT \`item_key\` FROM \`${AI_SKILL_DICT_TABLE}\`
       WHERE \`dict_type\` = ? AND \`enabled\` = 1`,
      [AI_SKILL_DICT_EFFECT],
    );
    return {
      effects: new Set(rows.map((row) => String(row.item_key))),
      tools: new Set(ALL_TOOLS.map((tool) => tool.name)),
    };
  });
