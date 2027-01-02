import fs from 'fs';
import path from 'path';
import { PROJECT_DIR } from '@/utils/paths';

/**
 * 运行时数据：由 shell 取数脚本直接读 hp_env_config，格式写坏会让取数与展示立即失效
 * @description 概览详情页、POST /api/config 与贾维斯 update_config 共用同一份校验与种子回写
 */
const RUNTIME_DATA_KEYS = new Set([
  'CITY_SLUG_MAP',
  'HOLIDAY_TIPS',
  'SKILL_TEXT_LLM_PROMPT',
  'AIR_QUALITY_LEVELS',
  'HOLIDAY_API_URL',
]);

/** JSON 型数据的结构与字段校验 */
const JSON_CHECKS: Record<string, (data: Record<string, unknown>) => string | null> = {
  HOLIDAY_TIPS: (data) => {
    const keys = ['advance_solemn', 'advance_normal', 'today_solemn', 'today_normal'];
    const missing = keys.filter((key) => typeof data[key] !== 'string' || !data[key]);
    return missing.length ? `HOLIDAY_TIPS 缺少文案组：${missing.join('、')}` : null;
  },
  SKILL_TEXT_LLM_PROMPT: (data) => {
    if (typeof data.sys !== 'string' || !data.sys.trim()) return 'SKILL_TEXT_LLM_PROMPT.sys 不能为空';
    if (typeof data.user !== 'string' || !data.user.includes('{title}') || !data.user.includes('{payload}')) {
      return 'SKILL_TEXT_LLM_PROMPT.user 必须包含 {title} 与 {payload} 占位符';
    }
    return null;
  },
  AIR_QUALITY_LEVELS: (data) => {
    const levels = data.levels;
    if (!Array.isArray(levels) || levels.length === 0) return 'AIR_QUALITY_LEVELS.levels 必须是非空数组';
    let previous = 0;
    for (const [index, level] of levels.entries()) {
      if (!level || typeof level !== 'object' || typeof (level as { level?: unknown }).level !== 'string') {
        return `AIR_QUALITY_LEVELS 第 ${index + 1} 档缺少 level`;
      }
      const max = (level as { max?: unknown }).max;
      if (max !== null && (typeof max !== 'number' || max <= previous)) {
        return `AIR_QUALITY_LEVELS 第 ${index + 1} 档的 max 必须是递增数字（最后一档可为 null）`;
      }
      if (typeof max === 'number') previous = max;
    }
    return null;
  },
};

/** 城市别名清单每行格式：别名1|别名2...=拼音slug */
const CITY_LINE_PATTERN = /^[^|=\n]+(?:\|[^|=\n]+)*=[a-z0-9-]+$/;

/**
 * 校验运行时数据格式
 * @param {string} key - 配置键名
 * @param {string} value - 待写入的值
 * @returns {string | null} 错误说明；非运行时数据键或格式正确返回 null
 * @description 空值允许（对应「未配置」状态），但非空值必须满足脚本消费端的格式约定
 */
export const validateRuntimeData = (key: string, value: string): string | null => {
  if (!RUNTIME_DATA_KEYS.has(key) || !value.trim()) return null;
  const text = value.trim();
  if (key === 'HOLIDAY_API_URL') {
    try {
      const url = new URL(text);
      return url.protocol === 'http:' || url.protocol === 'https:' ? null : 'HOLIDAY_API_URL 必须是 http(s) 地址';
    } catch {
      return 'HOLIDAY_API_URL 不是合法 URL';
    }
  }
  if (key === 'CITY_SLUG_MAP') {
    const aliases = new Set<string>();
    for (const [index, line] of text.split('\n').entries()) {
      if (!line.trim()) continue;
      if (!CITY_LINE_PATTERN.test(line)) return `CITY_SLUG_MAP 第 ${index + 1} 行格式应为 别名1|别名2=slug`;
      const [names, slug] = line.split('=');
      for (const name of names.split('|')) {
        if (aliases.has(name)) return `CITY_SLUG_MAP 第 ${index + 1} 行的别名 ${name} 重复`;
        aliases.add(name);
      }
      if (!slug) return `CITY_SLUG_MAP 第 ${index + 1} 行缺少 slug`;
    }
    return null;
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return `${key} 不是合法 JSON`;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return `${key} 必须是 JSON 对象`;
  const check = JSON_CHECKS[key];
  return check ? check(data as Record<string, unknown>) : null;
};

/** 种子文件里 SQL 字符串字面量的转义：反斜杠加倍、单引号写成两个 */
const toSqlLiteral = (value: string): string => value.replace(/\\/g, '\\\\').replace(/'/g, "''");

/**
 * 把运行时数据的新值回写 53 号种子
 * @param {string} key - 配置键名
 * @param {string} value - 已写入数据库的值
 * @returns {boolean} 是否成功同步
 * @description 运行库是真源，种子同步失败只告警不阻断保存（容器内可能没有仓库挂载）；
 *   SKILL_TEXT_LLM_PROMPT 另有一条幂等升级 UPDATE，一并改写避免两处措辞漂移
 */
export const syncRuntimeDataSeed = (key: string, value: string): boolean => {
  if (!RUNTIME_DATA_KEYS.has(key)) return true;
  const file = path.join(PROJECT_DIR, 'sql/config/53_runtime_data.sql');
  try {
    const content = fs.readFileSync(file, 'utf8');
    const literal = toSqlLiteral(value);
    const insert = new RegExp(`(VALUES \\('${key}', ')([\\s\\S]*?)(', '[^']*', '[^']*', \\d+, \\d+\\))`);
    if (!insert.test(content)) {
      console.warn(`[runtime-data] 53 号种子未找到 ${key} 的 INSERT，跳过同步`);
      return false;
    }
    let next = content.replace(insert, (_all, head, _old, tail) => `${head}${literal}${tail}`);
    if (key === 'SKILL_TEXT_LLM_PROMPT') {
      const upgrade = new RegExp("(UPDATE `hp_env_config` SET `env_value` = ')([\\s\\S]*?)(' WHERE `env_key` = 'SKILL_TEXT_LLM_PROMPT')");
      if (upgrade.test(next)) next = next.replace(upgrade, (_all, head, _old, tail) => `${head}${literal}${tail}`);
    }
    fs.writeFileSync(file, next);
    return true;
  } catch (err) {
    console.warn(`[runtime-data] 种子同步失败 ${key}：`, (err as Error).message);
    return false;
  }
};

/** 是否为结构敏感的运行时数据键 */
export const isRuntimeDataKey = (key: string): boolean => RUNTIME_DATA_KEYS.has(key);
