import { RUNTIME_OVERVIEW_ENTRIES, RUNTIME_OVERVIEW_HIDDEN_KEYS } from '@/constants/runtime-config-overview';
import type { RuntimeOverviewEntryItem, RuntimeOverviewItem } from '@/types/config';
import type { Locale } from '@/types/locale';

/** 键名命中这些片段时只回显字符数，不把明文带进只读概览 */
const SECRET_KEY_PATTERN = /(TOKEN|SECRET|PASSWORD|KEY|DSN|WEBHOOK)/;

/** 有专属维护页的键：顶部展示跳转入口，不进入下方状态表 */
const ENTRY_KEYS: ReadonlySet<string> = new Set(RUNTIME_OVERVIEW_ENTRIES.map((entry) => entry.key));

/**
 * 把配置项值折叠成安全的状态摘要
 * @param {string} key - 配置键名
 * @param {string} value - 配置值
 * @param {Locale} t - i18n 文案集合
 * @returns {string} 短值原文 / 行数 / 字符数 / 空串
 * @description 多行清单只报行数、长 JSON 只报字符数，敏感键不回显明文
 */
const summarize = (key: string, value: string, t: Locale): string => {
  if (value.includes('\n')) return t.config.runtimeOverviewRows(value.split('\n').length);
  if (value.length > 80 || SECRET_KEY_PATTERN.test(key)) return t.config.runtimeOverviewChars(value.length);
  return value;
};

/**
 * 把值格式化为可读的完整数据
 * @param {string} value - 配置值原文
 * @returns {string} JSON 美化后的文本或原文
 * @description 对象 / 数组型配置缩进展示，其余（含多行清单）保留原始换行
 */
const formatData = (value: string): string => {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? JSON.stringify(parsed, null, 2) : value;
  } catch {
    return value;
  }
};

/**
 * 构造表格用的单行预览
 * @param {string} value - 格式化后的完整数据
 * @returns {string} 压平换行并截断到 100 字的预览
 * @description 只用于列表，完整数据由详情抽屉展示
 */
const toPreview = (value: string): string => {
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat.length > 100 ? `${flat.slice(0, 100)}…` : flat;
};

/**
 * 构造条目的公共状态字段
 * @param {string} key - 配置键名
 * @param {string} raw - 配置值
 * @param {string} sourceLabel - 维护入口说明
 * @param {Locale} t - i18n 文案集合
 * @returns {RuntimeOverviewItem} 只读展示条目
 * @description 未登记描述的键回退显示键名；非敏感键带完整数据与单行预览，敏感键只回显字符数
 */
const buildItem = (key: string, raw: string, sourceLabel: string, t: Locale): RuntimeOverviewItem => {
  const value = String(raw ?? '').trim();
  const masked = SECRET_KEY_PATTERN.test(key);
  const data = value && !masked ? formatData(value) : '';
  return {
    key,
    label: t.config.runtimeOverviewDesc[key] ?? key,
    sourceLabel,
    empty: !value,
    status: value ? t.config.runtimeOverviewConfigured : t.config.runtimeOverviewEmpty,
    summary: value ? summarize(key, value, t) : '',
    data,
    preview: !value ? '' : (masked ? summarize(key, value, t) : toPreview(data)),
  };
};

/**
 * 构造「运行时数据概览」顶部的专属维护入口
 * @param {Record<string, string>} config - 下发给前端的配置映射
 * @param {Locale} t - i18n 文案集合
 * @returns {RuntimeOverviewEntryItem[]} 可跳转到专属页面的条目
 * @description 入口恒定展示（未配置时显示未配置），避免「页面上看不到入口却要去别处找」
 */
export const buildRuntimeOverviewEntries = (
  config: Record<string, string>,
  t: Locale,
): RuntimeOverviewEntryItem[] => RUNTIME_OVERVIEW_ENTRIES.map((entry) => {
  const sourceLabels: Record<string, string> = {
    persona: t.config.runtimeOverviewPersona,
    backup: t.config.runtimeOverviewBackup,
    script: t.config.runtimeOverviewScriptOnly,
  };
  return {
    ...buildItem(entry.key, config[entry.key] ?? '', sourceLabels[entry.source], t),
    route: entry.route,
  };
});

/**
 * 构造「运行时数据概览」下方只读状态表条目
 * @param {Record<string, string>} config - 下发给前端的配置映射
 * @param {ReadonlySet<string>} formKeys - 配置页表单已覆盖的字段名
 * @param {Locale} t - i18n 文案集合
 * @returns {RuntimeOverviewItem[]} 脚本维护、且未被表单覆盖的只读条目
 * @description 用「全量配置 - 表单字段 - 专属入口」自动计算，新增配置键不必登记即可在概览里看到状态
 */
export const buildRuntimeOverviewItems = (
  config: Record<string, string>,
  formKeys: ReadonlySet<string>,
  t: Locale,
): RuntimeOverviewItem[] =>
  Object.entries(config)
    .filter(([key]) => !formKeys.has(key) && !RUNTIME_OVERVIEW_HIDDEN_KEYS.has(key) && !ENTRY_KEYS.has(key))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, raw]) => buildItem(key, raw, t.config.runtimeOverviewScriptOnly, t));
