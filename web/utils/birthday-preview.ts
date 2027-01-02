import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type { RowDataPacket } from 'mysql2';
import { cachedQuery } from '@/utils/query-cache';
import { getPool } from '@/utils/database/connection';
import { SCRIPTS_DIR } from '@/utils/paths';
import type { BirthdayLunarPreview } from '@/types/config';

const execFileAsync = promisify(execFile);
const DATE_UTILS = path.join(SCRIPTS_DIR, 'date_utils.py');
/** 换算结果按当天缓存，避免配置页每次刷新都重复起 Python 进程 */
const PREVIEW_TTL_MS = 5 * 60 * 1000;

/** 读取运行时唯一真源里的生日列表 */
const readBirthdayList = async (): Promise<string> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT env_value FROM hp_env_config WHERE env_key = 'BIRTHDAY_LIST'",
  );
  return String(rows[0]?.env_value ?? '');
};

/**
 * 调与推送脚本同一份 date_utils.py 换算农历生日
 * @param {string} month - 农历月
 * @param {string} day - 农历日
 * @returns {Promise<BirthdayLunarPreview | null>} 当年公历日期与剩余天数；换算失败返回 null
 * @description 农历换算依赖 lunar_python，前端不做近似；失败时由界面回退到「每年自动换算」
 */
const convertLunar = async (month: string, day: string): Promise<BirthdayLunarPreview | null> => {
  try {
    const [date, days] = await Promise.all([
      execFileAsync('python3', [DATE_UTILS, 'birthday', month, day], { timeout: 5000 }),
      execFileAsync('python3', [DATE_UTILS, 'days_until_lunar', month, day], { timeout: 5000 }),
    ]);
    const solarDate = date.stdout.trim();
    const daysLeft = Number(days.stdout.trim());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(solarDate) || !Number.isInteger(daysLeft) || daysLeft < 0) return null;
    return { solarDate, daysLeft };
  } catch {
    return null;
  }
};

/** 解析 BIRTHDAY_LIST，只为农历条目算当年公历日期与倒计时 */
const loadBirthdayPreview = async (): Promise<Record<string, BirthdayLunarPreview>> => {
  const raw = await readBirthdayList();
  const result: Record<string, BirthdayLunarPreview> = {};
  const segments = raw.split(/[;\n]/).map((item) => item.trim()).filter(Boolean);
  await Promise.all(segments.map(async (segment) => {
    const [name = '', date = ''] = segment.split('|').map((item) => item.trim());
    const lunar = /^lunar:(\d{1,2})-(\d{1,2})$/.exec(date);
    if (!lunar || !name) return;
    const converted = await convertLunar(lunar[1], lunar[2]);
    if (converted) result[`${name}|lunar:${lunar[1].padStart(2, '0')}-${lunar[2].padStart(2, '0')}`] = converted;
  }));
  return result;
};

/**
 * 生日列表浏览态预览（农历换算）
 * @returns {Promise<Record<string, BirthdayLunarPreview>>} 以 `姓名|lunar:MM-DD` 为键的换算结果
 */
export const getBirthdayPreview = async (): Promise<Record<string, BirthdayLunarPreview>> =>
  cachedQuery('config:birthday-preview', loadBirthdayPreview, { ttlMs: PREVIEW_TTL_MS, cloneOnRead: true });
