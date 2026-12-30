import type { RowDataPacket } from 'mysql2';
import { getPool } from '@/utils/database/connection';
import type { HolidayConfigResult } from './helpers';

/** hp_holiday_data 的一行（与 holiday_config.sh 的加载口径一致） */
interface HolidayRow extends RowDataPacket {
  date: string;
  name: string;
  is_holiday: number;
  wage: number;
  target: string | null;
}

/**
 * 从 hp_holiday_data 读取当前年的假期列表（与脚本判断口径一致）
 * is_holiday=1 → 放假；is_holiday=0 且 wage=1 → 调休上班，连续假期日期合并为假期段
 */
export async function parseHolidayConfig(): Promise<HolidayConfigResult> {
  const emptyResult: HolidayConfigResult = { holidays: [], adjustDays: [] };
  const year = new Date().getFullYear();
  let rows: HolidayRow[];
  try {
    [rows] = await getPool().query<HolidayRow[]>(
      "SELECT DATE_FORMAT(date, '%Y-%m-%d') AS date, name, is_holiday, wage, target FROM hp_holiday_data WHERE year = ? ORDER BY date_key",
      [year],
    );
  } catch {
    return emptyResult;
  }

  const entries = rows.flatMap((row) => {
    if (row.is_holiday === 1) return [{ date: row.date, name: row.name, type: 2 }];
    if (row.wage === 1) {
      return [{ date: row.date, name: `${row.target ?? row.name}调休上班`, type: 3 }];
    }
    return [];
  });

  // 类型=2 → 假期，类型=3 → 调休上班日
  const holidays = entries.filter(e => e.type === 2).sort((a, b) => a.date.localeCompare(b.date));
  const adjustDays = entries
    .filter(e => e.type === 3)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(e => ({ date: e.date, name: e.name }));

  if (holidays.length === 0) return { holidays: [], adjustDays };

  // 合并连续日期为假期段（与脚本 get_holidays 一致，允许间隔<=3天）
  const result: import('./helpers').HolidayInfo[] = [];
  let segStart = holidays[0].date;
  let segEnd = holidays[0].date;
  let segNames = [holidays[0].name];

  const daysBetween = (a: string, b: string) =>
    Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);

  const mainHolidayNames = ['春节', '国庆', '劳动节', '元旦', '清明', '端午', '中秋'];

  const pickMainName = (names: string[]): string => {
    for (const main of mainHolidayNames) {
      if (names.includes(main)) return main;
    }
    return names[0];
  };

  for (let i = 1; i < holidays.length; i++) {
    const diff = daysBetween(segEnd, holidays[i].date);
    if (diff <= 3) {
      segEnd = holidays[i].date;
      if (!segNames.includes(holidays[i].name)) segNames.push(holidays[i].name);
    } else {
      result.push({
        start: segStart,
        end: segEnd,
        name: pickMainName(segNames),
        days: daysBetween(segStart, segEnd) + 1,
      });
      segStart = holidays[i].date;
      segEnd = holidays[i].date;
      segNames = [holidays[i].name];
    }
  }
  result.push({
    start: segStart,
    end: segEnd,
    name: pickMainName(segNames),
    days: daysBetween(segStart, segEnd) + 1,
  });

  return { holidays: result, adjustDays };
}
