import type { BirthdayEntry, BirthdayIssue } from '@/types/birthday';

/** 补零到两位 */
const pad = (value: string): string => value.padStart(2, '0');

/** 判断是否为合法月份 / 日期组合（公历按闰年 2000 的月天数，允许 02-29） */
const isValidDate = (entry: BirthdayEntry): boolean => {
  const month = Number(entry.month);
  const day = Number(entry.day);
  if (!Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12) return false;
  if (entry.calendar === 'lunar') return day >= 1 && day <= 30;
  if (entry.year && !/^\d{4}$/.test(entry.year)) return false;
  return day >= 1 && day <= new Date(2000, month, 0).getDate();
};

/** 把一条原始段解析为结构化条目 */
const toEntry = (segment: string): BirthdayEntry => {
  const [name = '', date = '', userId = ''] = segment.split('|').map((part) => part.trim());
  const base: BirthdayEntry = {
    name, calendar: 'solar', month: '', day: '', year: '', userId, raw: '',
  };

  const lunar = /^lunar:(\d{1,2})-(\d{1,2})$/.exec(date);
  if (lunar) return { ...base, calendar: 'lunar', month: pad(lunar[1]), day: pad(lunar[2]) };

  const full = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(date);
  if (full) return { ...base, month: pad(full[2]), day: pad(full[3]), year: full[1] };

  const short = /^(\d{1,2})-(\d{1,2})$/.exec(date);
  if (short) return { ...base, month: pad(short[1]), day: pad(short[2]) };

  return { ...base, raw: segment };
};

/**
 * 解析 BIRTHDAY_LIST 原始串
 * @param {string} raw - 配置原始值（多条用 ; 分隔，兼容历史换行写法）
 * @returns {BirthdayEntry[]} 结构化条目列表
 * @description 无法识别的段保留在 raw 中，供界面提示且不静默丢数据
 */
export const parseBirthdayList = (raw: string): BirthdayEntry[] =>
  (raw ?? '').split(/[;\n]/).map((segment) => segment.trim()).filter(Boolean).map(toEntry);

/**
 * 将结构化条目序列化回 BIRTHDAY_LIST
 * @param {BirthdayEntry[]} entries - 结构化条目列表
 * @returns {string} 配置原始值（脚本读取的既有格式）
 * @description 企业微信 ID 仅在历史数据存在时保留，新条目不再产生该段
 */
export const serializeBirthdayList = (entries: BirthdayEntry[]): string =>
  entries.map((entry) => {
    if (entry.raw) return entry.raw;
    const date = entry.calendar === 'lunar'
      ? `lunar:${entry.month}-${entry.day}`
      : `${entry.year ? `${entry.year}-` : ''}${entry.month}-${entry.day}`;
    return entry.userId
      ? `${entry.name.trim()}|${date}|${entry.userId}`
      : `${entry.name.trim()}|${date}`;
  }).join(';');

/**
 * 逐条校验生日条目
 * @param {BirthdayEntry[]} entries - 结构化条目列表
 * @returns {BirthdayIssue[]} 错误列表（含行序号与错误类型）
 */
export const validateBirthdayEntries = (entries: BirthdayEntry[]): BirthdayIssue[] => {
  const issues: BirthdayIssue[] = [];
  const seen = new Set<string>();
  entries.forEach((entry, index) => {
    if (!entry.name.trim()) issues.push({ index, code: 'name' });
    if (entry.raw) {
      issues.push({ index, code: 'raw' });
      return;
    }
    if (!isValidDate(entry)) issues.push({ index, code: 'date' });
    const key = `${entry.name.trim()}|${entry.calendar}|${entry.year}|${entry.month}|${entry.day}`;
    if (seen.has(key)) issues.push({ index, code: 'duplicate' });
    seen.add(key);
  });
  return issues;
};

/**
 * 取条目的展示日期（只显示月日）
 * @param {BirthdayEntry} entry - 结构化条目
 * @returns {string} MM-DD，历史完整公历日期的年份仅保留在存储值中
 */
export const getBirthdayDateText = (entry: BirthdayEntry): string =>
  entry.raw ? '—' : `${entry.month}-${entry.day}`;

/**
 * 计算公历条目距下次生日的天数
 * @param {BirthdayEntry} entry - 结构化条目
 * @param {Date} now - 当前时间（便于测试）
 * @returns {number | null} 天数，农历 / 非法日期返回 null
 * @description 农历需 Python 端按当年换算，前端不做近似，交由界面展示「每年自动换算」
 */
export const getSolarDaysLeft = (entry: BirthdayEntry, now: Date = new Date()): number | null => {
  if (entry.calendar !== 'solar' || entry.raw || !isValidDate(entry)) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const month = Number(entry.month);
  const day = Number(entry.day);
  // 02-29 在非闰年会落到 03-01，逐年后移到下一个真实存在的日期（最多 8 年）
  for (let offset = 0; offset <= 8; offset += 1) {
    const target = new Date(today.getFullYear() + offset, month - 1, day);
    if (target.getMonth() === month - 1 && target.getDate() === day && target >= today) {
      return Math.round((target.getTime() - today.getTime()) / 86400000);
    }
  }
  return null;
};
