import type { RowDataPacket } from 'mysql2';
import { getPool } from '@/utils/database/connection';

/** hp_holiday_data 的一行（与 holiday_config.sh / parseHolidayConfig 同一口径） */
interface HolidayRow extends RowDataPacket {
  date: string;
  name: string;
  is_holiday: number;
  wage: number;
  target: string | null;
}

/** 状态类占位符计算所需的确定性上下文（由 placeholder-builder 传入） */
type StatusArgs = {
  type: string | undefined;
  now: Date;
  currentYear: string;
  currentMonth: string;
  holidayName: string;
};

/** YYYY-MM-DD（本地时区） */
const dateKey = (d: Date): string => d.toLocaleDateString('sv-SE');

/** 日期加天数 */
const addDays = (d: Date, n: number): Date => {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
};

/** 本周一 / 下周一 */
const mondayOf = (now: Date, weekOffset = 0): Date => {
  const dow = now.getDay();
  const monday = addDays(now, (dow === 0 ? -6 : 1 - dow) + weekOffset * 7);
  return new Date(monday.getFullYear(), monday.getMonth(), monday.getDate());
};

/** 读取当年节假日原始行：放假(is_holiday=1) 与调休上班(wage=1) 都在这里 */
const readHolidayRows = async (year: string): Promise<HolidayRow[]> => {
  try {
    const [rows] = await getPool().query<HolidayRow[]>(
      "SELECT DATE_FORMAT(date, '%Y-%m-%d') AS date, name, is_holiday, wage, target FROM hp_holiday_data WHERE year = ?",
      [year],
    );
    return rows;
  } catch {
    return [];
  }
};

/** 读取单个环境配置值（缺配置返回空串） */
const readEnvValue = async (key: string): Promise<string> => {
  try {
    const [rows] = await getPool().query<RowDataPacket[]>(
      'SELECT env_value FROM hp_env_config WHERE env_key = ?', [key],
    );
    return String(rows[0]?.env_value ?? '');
  } catch {
    return '';
  }
};

/** 读取某张业务表当年的行数 */
const readYearRowCount = async (table: string, year: string): Promise<number> => {
  try {
    const [rows] = await getPool().query<RowDataPacket[]>(
      `SELECT COUNT(*) AS c FROM ${table} WHERE year = ?`, [year],
    );
    return Number(rows[0]?.c ?? 0);
  } catch {
    return 0;
  }
};

/** 节假日行 → 日期集合与逐日工作日判断（与 is_workday 口径一致） */
const buildHolidayCalendar = (rows: HolidayRow[]) => {
  const holidayDates = new Set(rows.filter(r => r.is_holiday === 1).map(r => r.date));
  const adjustDates = new Set(rows.filter(r => r.is_holiday === 0 && r.wage === 1).map(r => r.date));
  const holidayNames = new Map(rows.filter(r => r.is_holiday === 1).map(r => [r.date, r.name]));
  const isWorkday = (d: Date): boolean => {
    const key = dateKey(d);
    if (holidayDates.has(key)) return false;
    if (adjustDates.has(key)) return true;
    const dow = d.getDay();
    return dow >= 1 && dow <= 5;
  };
  return { holidayDates, holidayNames, isWorkday };
};

type Calendar = ReturnType<typeof buildHolidayCalendar>;

/** 全年上班天数：逐日判断 1/1 ~ 12/31 */
const countYearWorkdays = (year: number, isWorkday: (d: Date) => boolean): number => {
  const jan1 = new Date(year, 0, 1).getTime();
  const dec31 = new Date(year, 11, 31).getTime();
  let count = 0;
  for (let t = jan1; t <= dec31; t += 86400000) {
    if (isWorkday(new Date(t))) count += 1;
  }
  return count;
};

/** 假期阶段：与 holiday_countdown.sh 的倒计时 / 进行中 / 收心三种状态一致 */
const buildHolidayPhase = (a: StatusArgs, cal: Calendar): { phase: string; tip: string } => {
  const today = dateKey(a.now);
  const dayMs = 86400000;
  const base = new Date(`${today}T00:00:00`);
  const dayDiff = (to: string): number => Math.round((new Date(`${to}T00:00:00`).getTime() - base.getTime()) / dayMs);
  const upcoming = [...cal.holidayDates].filter(d => d > today).sort()[0] ?? '';
  const inHoliday = cal.holidayDates.has(today);
  const name = (inHoliday && cal.holidayNames.get(today))
    || (upcoming && cal.holidayNames.get(upcoming)) || a.holidayName || '假期';

  let passed = 0;
  while (passed < 15 && cal.holidayDates.has(dateKey(addDays(base, -(passed + 1))))) passed += 1;
  let left = 0;
  while (left < 15 && cal.holidayDates.has(dateKey(addDays(base, left + 1)))) left += 1;

  const days = upcoming ? dayDiff(upcoming) : 0;
  if (!inHoliday && days >= 1 && days <= 3) {
    return { phase: `距${name}还有 ${days} 天`, tip: '建议在放假前完成工作交接与行程安排。' };
  }
  if (inHoliday && left > 0) {
    return { phase: `${name}进行中，已过 ${passed} 天、还剩 ${left} 天`, tip: '返程和收心提前想一下，剩下的日子更好好过。' };
  }
  if (inHoliday) {
    return { phase: `${name}今天最后一天，明日恢复上班`, tip: '今晚调整作息、列好待办，明早从容一些。' };
  }
  return { phase: '今日无假期状态提醒', tip: '' };
};

/** 阶段文案与建议：按正在预览的模板类型选，与对应脚本同一套文案 */
const buildPhaseContext = (a: StatusArgs, cal: Calendar): Record<string, string> => {
  const year = Number(a.currentYear);
  const monthDay = dateKey(a.now).slice(5);
  const phases: Record<string, string> = { year_phase: '', month_phase: '', holiday_phase: '' };
  let tip = '';

  if (a.type === 'year_all') {
    const isYearEnd = monthDay === '12-31';
    phases.year_phase = `${year}年${isYearEnd ? '最后一天' : '第一天'}`;
    tip = isYearEnd
      ? '建议今日内提交年度总结，归档文档并清理遗留事项。'
      : '建议明确全年方向与第一周计划，跨年事项做好交接。';
  } else if (a.type === 'monthly_all') {
    const isStart = a.now.getDate() === 1;
    phases.month_phase = `${year}年${a.currentMonth}月${isStart ? '第一天' : '最后一天'}`;
    tip = isStart
      ? '建议先明确本月重点与交付时间，把上月遗留排进计划。'
      : '建议今日内完成月度总结、报表与报销，跨月事项做好交接。';
  } else if (a.type === 'holiday_all') {
    const holiday = buildHolidayPhase(a, cal);
    phases.holiday_phase = holiday.phase;
    tip = holiday.tip;
  }
  return { ...phases, phase_tip: tip };
};

/** 周报三项：复刻 weekly_data.sh 的本周 7 天 / 下周一 / 下周假期口径 */
const buildWeekContext = (now: Date, cal: Calendar): Record<string, string> => {
  const monday = mondayOf(now);
  let weekWorkdays = 0;
  for (let i = 0; i < 7; i += 1) if (cal.isWorkday(addDays(monday, i))) weekWorkdays += 1;
  const weekSummary = [
    `> 📍 **本周工作日**: **${weekWorkdays}天**`,
    `> 🎯 **周末休息**: **${7 - weekWorkdays}天**`,
    `> 📊 **工作强度**: ${((weekWorkdays * 100) / 7).toFixed(1)}%`,
  ].join('\n');

  const nextMonday = mondayOf(now, 1);
  const nextWeekHolidays: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const d = addDays(nextMonday, i);
    const name = cal.holidayNames.get(dateKey(d));
    if (name) nextWeekHolidays.push(`${name}(${dateKey(d).slice(5)})`);
  }
  const nextWeekPreview = nextWeekHolidays.length > 0
    ? `下周有假期！放假${nextWeekHolidays.length}天（${nextWeekHolidays.join(', ')}）`
    : '下周正常工作，继续加油！';
  const display = `${nextMonday.getMonth() + 1}月${nextMonday.getDate()}日`;
  const nextMondayReminder = cal.holidayDates.has(dateKey(nextMonday))
    ? `🎉 下周一（${display}）是放假日，好好享受假期！`
    : `下周一（${display}）早上8:00，我们继续！\n🎉 *祝您周末愉快！下周见！*`;
  return { week_summary: weekSummary, next_week_preview: nextWeekPreview, next_monday_reminder: nextMondayReminder };
};

/** 年度更新报告状态：复刻 send_annual_report.sh 的核对口径 */
const buildReportStatus = async (rows: HolidayRow[], year: string): Promise<Record<string, string>> => {
  const officialRows = rows.filter(r => r.name !== '公司特别假').length;
  const holidayStatus = officialRows >= 20
    ? `✅ 成功（${officialRows} 条官方节假日）`
    : `❌ 未更新（官方节假日仅 ${officialRows} 条）`;
  const special = rows.find(r => r.name === '公司特别假');
  const specialHolidayDetail = special ? `日期：${special.date}（公司特别假）` : `未配置（${year} 年无公司特别假）`;
  const monthRows = await readYearRowCount('hp_month_config', year);
  const monthStatus = monthRows === 12 ? '✅ 成功更新（12 个月）' : `❌ 未更新（仅 ${monthRows} 个月）`;
  return {
    holiday_status: holidayStatus,
    special_holiday_detail: specialHolidayDetail,
    month_status: monthStatus,
    solar_terms_status: '✅ 运行时天文算法动态计算，无需年度更新',
    lunar_festivals_status: '✅ 运行时农历转换动态计算，无需年度更新',
  };
};

/** 节日小贴士：hp_env_config.HOLIDAY_TIPS 的 today_normal（与 holiday.sh 同口径） */
const buildHolidayTips = async (holidayName: string): Promise<string> => {
  const tipsJson = await readEnvValue('HOLIDAY_TIPS');
  if (!tipsJson) return '';
  try {
    const tips = JSON.parse(tipsJson) as Record<string, string>;
    return (tips.today_normal ?? '').replace(/\{holiday_name\}/g, holidayName);
  } catch {
    return '';
  }
};

/**
 * 计算状态类占位符（与脚本推送口径一致，供消息模板页预览使用）
 * @param {StatusArgs} a - 确定性上下文
 * @returns {Promise<Record<string, string>>} 状态类占位符键值映射
 * @description 数据源为 hp_holiday_data / hp_month_config / hp_env_config 与当前日期，
 *   取不到数据时对应项留空；阶段文案与三个 *_all 脚本对齐
 */
export const buildStatusPlaceholders = async (a: StatusArgs): Promise<Record<string, string>> => {
  // 年末的假期倒计时会命中次年 1 月的假期段，日历需跨年；年度报告仍只核对当年
  const [rows, nextRows] = await Promise.all([
    readHolidayRows(a.currentYear),
    readHolidayRows(String(Number(a.currentYear) + 1)),
  ]);
  const cal = buildHolidayCalendar([...rows, ...nextRows]);
  const [report, holidayTips] = await Promise.all([
    buildReportStatus(rows, a.currentYear),
    buildHolidayTips(a.holidayName),
  ]);
  return {
    year_workdays: String(countYearWorkdays(Number(a.currentYear), cal.isWorkday)),
    ...buildPhaseContext(a, cal),
    ...buildWeekContext(a.now, cal),
    ...report,
    holiday_tips: holidayTips,
    // 脚本 evening.sh 的固定短句，预览侧跟随同一口径
    wish: '辛苦了一天，该下班啦！',
  };
};
