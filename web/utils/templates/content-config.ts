import type { RowDataPacket } from 'mysql2';
import { getPool } from '@/utils/database/connection';

/** 默认落款（与 scripts/template_utils.sh 的兜底保持一致） */
const DEFAULT_FOOTER = '💡 *此消息由智能提醒系统发送*';
/** 早安模板「今日参考」固定包含的四个模块，无配置开关 */
const REFERENCE_MODULES = ['horoscope', 'almanac', 'history', 'quote'] as const;

/**
 * 读取消息内容配置
 * @returns {Promise<Record<string, string>>} env_key → env_value
 */
const readContentConfig = async (): Promise<Record<string, string>> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT env_key, env_value FROM hp_env_config WHERE env_key IN ('BRAND_FOOTER','MESSAGE_LANG')",
  );
  return Object.fromEntries(rows.map((row) => [String(row.env_key), String(row.env_value ?? '')]));
};

/**
 * 读取骨架通用文案
 * @param {string} lang - 语言代码
 * @returns {Promise<Record<string, string>>} key_path → value
 */
const readContentLabels = async (lang: string): Promise<Record<string, string>> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT key_path, value FROM hp_i18n_messages WHERE lang = ? AND (key_path LIKE 'messageTemplates.labels.%' OR key_path LIKE 'messageTemplates.actions.%')",
    [lang],
  );
  return Object.fromEntries(rows.map((row) => [String(row.key_path), String(row.value ?? '')]));
};

/**
 * 从 hp_daily_data.weather 里取当天的天气短句
 * @param {string} weather - 预取的天气 Markdown 全文
 * @param {Date} now - 当前时间（用于定位「未来天气」段里的当天行）
 * @returns {string} 当天天气短句；预取缺失或格式变化时返回空串
 * @description 三餐提醒只补一条当天事实，不放整段天气（含未来三天与来源）；
 *   与 scripts/template_utils.sh 的 CONTENT_DAILY_WEATHER_BRIEF 同口径
 */
export const buildWeatherBrief = (weather: string, now: Date = new Date()): string => {
  if (!weather) return '';
  const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const dayLine = weather.split('\n').find((line) => line.startsWith('📅') && line.includes(`**${ymd}**`));
  if (dayLine) return dayLine.replace(/^📅\s+/, '📅 ').replace(/\\\//g, '/').trim();
  const temp = weather.match(/\*\*当前温度\*\*：([^\n]+)/)?.[1]?.trim() ?? '';
  const condition = weather.match(/\*\*天气状况\*\*：([^\n]+)/)?.[1]?.trim() ?? '';
  if (!temp && !condition) return '';
  return `🌤️ ${[temp, condition].filter(Boolean).join(' · ')}`;
};

/**
 * 生成内容配置层占位符（与脚本渲染同口径）
 * @param {Record<string, string>} base - 已构建的业务占位符
 * @returns {Promise<Record<string, string>>} 落款、骨架标签、双语动作句与参考模块块
 * @description 动作句允许携带业务占位符，用 base 预渲染一次；参考块固定四个模块、按有无数据拼装
 */
export const loadContentPlaceholders = async (base: Record<string, string>): Promise<Record<string, string>> => {
  const cfg = await readContentConfig();
  const lang = cfg.MESSAGE_LANG === 'en' ? 'en' : 'zh';
  const labels = await readContentLabels(lang);
  const result: Record<string, string> = {
    footer_brand: cfg.BRAND_FOOTER || DEFAULT_FOOTER,
    label_action: labels['messageTemplates.labels.action'] || '现在做',
    label_time: labels['messageTemplates.labels.time'] || '当前时间',
    label_reference: labels['messageTemplates.labels.reference'] || '今日参考（娱乐向，按需看）',
    // 三餐等模板的当天事实：来自已预取的 hp_daily_data.weather，取不到即空串
    daily_weather_brief: buildWeatherBrief(base.weather ?? ''),
  };

  for (const [key, value] of Object.entries(labels)) {
    if (!key.startsWith('messageTemplates.actions.')) continue;
    result[`action_${key.slice(key.lastIndexOf('.') + 1)}`] = value;
  }
  for (const [key, value] of Object.entries(result)) {
    if (key.startsWith('action_')) result[key] = value.replace(/\{([a-z_]+)\}/g, (match, name: string) => base[name] ?? match);
  }

  const parts: string[] = [];
  for (const mod of REFERENCE_MODULES) {
    const value = base[mod === 'quote' ? 'quote' : `${mod}_content`];
    if (!value) continue;
    // 寄语库文案自带图标（quotes 桶统一 💪），这里只套引用块样式，不再叠一个图标
    parts.push(mod === 'quote' ? `> ${value}` : value);
  }
  result.reference_modules = parts.length > 0
    ? `**📎 ${result.label_reference}**\n\n${parts.join('\n\n')}`
    : '';
  return result;
};

/**
 * 读取模板行级翻译表（zh 原文 → en 译文）
 * @returns {Promise<Map<string, string>>} 按整行精确匹配的映射
 */
const readTemplatePhrases = async (): Promise<Map<string, string>> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT value FROM hp_i18n_messages WHERE lang = 'zh' AND key_path LIKE 'messageTemplates.phrases.%'",
  );
  const map = new Map<string, string>();
  for (const row of rows) {
    try {
      const phrase = JSON.parse(String(row.value)) as { zh?: string; en?: string };
      if (phrase.zh && phrase.en) map.set(phrase.zh, phrase.en);
    } catch {
      // 单条翻译损坏时跳过，不影响其余行
    }
  }
  return map;
};

/**
 * 语录归一化：去掉数据自带的 > 前缀与空行，合并成单个连续引用块
 * @param {string} value - 原始语录文本
 * @returns {string} 每行以 > 开头的引用块；空输入返回空串
 * @description 与 scripts/template_utils.sh 的 normalize_quote 同口径，避免模板引用样式叠加
 */
export const normalizeQuoteBlock = (value: string): string => {
  const lines = value.split('\n')
    .map((line) => line.trim())
    .map((line) => (line.startsWith('> ') ? line.slice(2).trim() : (line.startsWith('>') ? line.slice(1).trim() : line)))
    .filter(Boolean);
  return lines.map((line) => `> ${line}`).join('\n');
};

/**
 * 预览时按 MESSAGE_LANG 覆盖模板固定中文行
 * @param {string} template - 模板正文（占位符尚未替换）
 * @returns {Promise<string>} 英文模式下替换过的模板正文
 * @description 与 scripts/template_utils.sh 的 apply_template_phrases 同口径；模板页仍展示中文原文
 */
export const applyPreviewTemplatePhrases = async (template: string): Promise<string> => {
  const cfg = await readContentConfig();
  if (cfg.MESSAGE_LANG !== 'en') return template;
  const phrases = await readTemplatePhrases();
  return template.split('\n').map((line) => phrases.get(line.trim()) ?? line).join('\n');
};
