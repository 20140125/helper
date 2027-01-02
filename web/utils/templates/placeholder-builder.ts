import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type { RowDataPacket } from 'mysql2';
import { cachedQuery } from '@/utils/query-cache';
import { SCRIPTS_DIR } from '@/utils/paths';
import { getPool } from '@/utils/database/connection';
import { readDailyData } from '@/utils/database/calendar-cache';
import { readGreetingsFile } from '@/utils/greetings';
import { readReminderQuotesFile } from '@/utils/reminder-quotes';
import { readRules } from '@/utils/storage';
import {
  getDayOfYear,
  pickByDaySeed,
  getWeekdayKey,
  unescapePipe,
  type HolidayInfo,
  type AdjustWorkday,
} from './helpers';
import { parseHolidayConfig } from './holiday-parser';
import { buildStatusPlaceholders } from './status-placeholders';
import { loadContentPlaceholders, normalizeQuoteBlock } from './content-config';

/** 各取数函数的返回类型（不新增依赖，直接由函数签名推导） */
type DailyData = Awaited<ReturnType<typeof readDailyData>>;
type QuotesFile = Awaited<ReturnType<typeof readReminderQuotesFile>>;
type GreetingsFile = Awaited<ReturnType<typeof readGreetingsFile>>;
type HolidayConfig = Awaited<ReturnType<typeof parseHolidayConfig>>;
type RuleList = Awaited<ReturnType<typeof readRules>>;
/** 时间上下文类型：由当前时间一次性推导 */
type TimeContext = ReturnType<typeof buildTimeContext>;
/** 占位符构建状态：各上下文合并后的扁平对象 */
type PlaceholderState = ReturnType<typeof collectContexts>;

/** 按确定性种子从数组选取，空数组留空（与脚本侧空数据兜底一致） */
const pickSeed = (arr: string[], seed: number): string =>
  (arr.length > 0 ? pickByDaySeed(arr, seed) : '');

/** 格式化为「M月D日」 */
const formatMonthDay = (d: Date): string => `${d.getMonth() + 1}月${d.getDate()}日`;

/** 格式化为「YYYY年MM月DD日（周X）」 */
const formatFullDate = (d: Date, weekdays: string[]): string =>
  `${d.getFullYear()}年${String(d.getMonth() + 1).padStart(2, '0')}月${String(d.getDate()).padStart(2, '0')}日（${weekdays[d.getDay()]}）`;

/**
 * 从当前时间推导全部基础字段（时间/本周/本月/明天）
 * @param {Date} now - 当前时间
 * @returns {object} 时间上下文
 */
const buildTimeContext = (now: Date) => {
  const today = now.toLocaleDateString('sv-SE'); // YYYY-MM-DD
  const dayOfYear = getDayOfYear(now);
  const weekdayKey = getWeekdayKey(now);
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const weekday = weekdays[now.getDay()];
  const currentYear = String(now.getFullYear());
  const currentMonth = String(now.getMonth() + 1).padStart(2, '0');
  const dateTime = `${now.getFullYear()}年${currentMonth}月${String(now.getDate()).padStart(2, '0')}日 ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const city = process.env.WEATHER_CITY_NAME ?? '深圳';

  // ── 本周起止日期 ──
  const dow = now.getDay();
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(now); monday.setDate(now.getDate() + mondayOffset);
  const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6);

  // ── 本月相关 ──
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthNames = ['', '一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
  const monthName = monthNames[now.getMonth() + 1] ?? '';
  const nextMonthDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const nextMonth = `${nextMonthDate.getFullYear()}年${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}月`;
  const estimatedWorkdays = Math.min(22, lastDay - 8);
  const restDays = lastDay - estimatedWorkdays;
  const workdayRatio = ((estimatedWorkdays / lastDay) * 100).toFixed(1);

  // ── 明天（用于调休日期） ──
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);

  return {
    now, today, dayOfYear, weekdayKey, weekday, currentYear, currentMonth, dateTime, city,
    weekStart: formatMonthDay(monday), weekEnd: formatMonthDay(sunday),
    lastDay, monthName, nextMonth, estimatedWorkdays, restDays, workdayRatio,
    tomorrowStr: formatFullDate(tomorrow, weekdays),
    currentMMDD: (now.getMonth() + 1) * 100 + now.getDate(),
    todayMMDD: `${currentMonth}-${String(now.getDate()).padStart(2, '0')}`,
  };
};

/** 还原 daily_data 缓存中的单个字段（| → \n），无数据即留空 */
const readCacheText = (dailyData: DailyData, key: string): string =>
  (dailyData?.[key] ? unescapePipe(dailyData[key]) : '');

/**
 * 从 daily_data 缓存提取天气/黄历/星座/历史/语录
 * @param {DailyData} dailyData - 当天缓存数据
 * @returns {object} 缓存上下文
 */
const buildCacheContext = (dailyData: DailyData) => ({
  weatherContent: readCacheText(dailyData, 'weather'),
  almanacContent: readCacheText(dailyData, 'almanac'),
  horoscopeContent: readCacheText(dailyData, 'horoscope'),
  historyContent: readCacheText(dailyData, 'history'),
  // 每日励志语录优先使用缓存，没有再用语录库
  quoteFromCache: dailyData?.inspirational_quote ? unescapePipe(dailyData.inspirational_quote).trim() : '',
});

/**
 * 从 hp_reminder_quotes 选取每日语录（与脚本逻辑一致）
 * @param {QuotesFile} quotesData - 寄语库数据
 * @param {string} quoteFromCache - 缓存中的语录
 * @param {number} dayOfYear - 当年第几天（种子）
 * @returns {object} 语录上下文
 */
const buildQuotesContext = (quotesData: QuotesFile, quoteFromCache: string, dayOfYear: number) => {
  // 每日励志语录：day_of_year % len（与脚本 inspirational_quotes.sh random 策略一致）
  const allQuotes = quotesData?.quotes?.quotes ?? [];
  const dynamicQuote = pickSeed(allQuotes, dayOfYear);
  return { finalQuote: quoteFromCache || dynamicQuote };
};

/**
 * 周末寄语与调休提醒寄语桶
 * @param {QuotesFile} quotesData - 寄语库数据
 * @param {number} dayOfYear - 当年第几天（种子）
 * @returns {object} 寄语桶上下文
 */
const buildReminderBuckets = (quotesData: QuotesFile, dayOfYear: number) => {
  const weekendMessages = quotesData?.weekend?.messages ?? [];
  const advanceReminders = quotesData?.workday_adjust?.advance_reminders ?? [];
  const todayReminders = quotesData?.workday_adjust?.today_reminders ?? [];
  return {
    dynamicWeekendGreeting: pickSeed(weekendMessages, dayOfYear),
    dynamicAdjustTips: pickSeed(advanceReminders, dayOfYear),
    todayReminders,
  };
};

/** 单餐寄语：tips 随机 + nutrition_advice 按星期选取 */
const buildMealQuotes = (meal: QuotesFile['breakfast'], weekdayKey: string, dayOfYear: number) => ({
  greeting: pickSeed(meal?.tips ?? [], dayOfYear),
  suggestion: pickSeed(meal?.nutrition_advice?.[weekdayKey] ?? [], dayOfYear),
  tips: meal?.tips ?? [],
});

/**
 * 三餐提醒寄语与建议
 * @param {QuotesFile} quotesData - 寄语库数据
 * @param {string} weekdayKey - 星期映射 key
 * @param {number} dayOfYear - 当年第几天（种子）
 * @returns {object} 三餐上下文
 */
const buildMealsContext = (quotesData: QuotesFile, weekdayKey: string, dayOfYear: number) => {
  const breakfast = buildMealQuotes(quotesData?.breakfast, weekdayKey, dayOfYear);
  const lunch = buildMealQuotes(quotesData?.lunch, weekdayKey, dayOfYear);
  const dinner = buildMealQuotes(quotesData?.dinner, weekdayKey, dayOfYear);
  return {
    dynamicBreakfastGreeting: breakfast.greeting,
    dynamicBreakfastSuggestion: breakfast.suggestion,
    dynamicLunchGreeting: lunch.greeting,
    dynamicLunchSuggestion: lunch.suggestion,
    dynamicDinnerGreeting: dinner.greeting,
    dynamicDinnerSuggestion: dinner.suggestion,
    breakfastTips: breakfast.tips,
    lunchTips: lunch.tips,
    dinnerTips: dinner.tips,
  };
};

/** 使用 24 节气近似日期表，找到当前日期之后最近的节气；跨年默认取明年小寒 */
const findNearestSolarTerm = (currentMMDD: number): string => {
  const solarTermDates: Array<[number, number, string]> = [
    [1, 5, '小寒'], [1, 20, '大寒'],
    [2, 4, '立春'], [2, 19, '雨水'],
    [3, 5, '惊蛰'], [3, 20, '春分'],
    [4, 4, '清明'], [4, 20, '谷雨'],
    [5, 5, '立夏'], [5, 21, '小满'],
    [6, 5, '芒种'], [6, 21, '夏至'],
    [7, 7, '小暑'], [7, 22, '大暑'],
    [8, 7, '立秋'], [8, 23, '处暑'],
    [9, 7, '白露'], [9, 23, '秋分'],
    [10, 8, '寒露'], [10, 23, '霜降'],
    [11, 7, '立冬'], [11, 22, '小雪'],
    [12, 7, '大雪'], [12, 22, '冬至'],
  ];
  let nearestTermName = solarTermDates[0][2]; // 默认取明年小寒作为 fallback
  for (const [m, d, name] of solarTermDates) {
    if (m * 100 + d >= currentMMDD) {
      nearestTermName = name;
      break;
    }
  }
  return nearestTermName;
};

/**
 * 节气与农历节日：从 hp_greetings 动态读取
 * @param {GreetingsFile} greetingsData - 祝福语数据
 * @param {TimeContext} time - 时间上下文
 * @returns {object} 节气/农历节日上下文
 */
/** 按当年公历日期挑距今最近的农历节日；换算不可用或名称无祝福语时回退按月份挑选 */
const findNearestLunarFestivalName = (
  todayMMDD: string, dates: Record<string, string>, names: string[], month: number,
): string => {
  const sorted = Object.keys(dates).sort();
  if (sorted.length > 0) {
    const name = dates[sorted.find((d) => d >= todayMMDD) ?? sorted[0]];
    if (name && names.includes(name)) return name;
  }
  return pickSeed(names, month);
};

const buildTermAndFestivalContext = (
  greetingsData: GreetingsFile, time: TimeContext, lunarFestivalDates: Record<string, string>,
) => {
  const nearestTermName = findNearestSolarTerm(time.currentMMDD);
  const termGreeting = greetingsData?.solar_terms?.[nearestTermName] ?? '';
  // 农历节日：按 hp_greetings.date_rule 换算出的当年公历日期挑最近的一个，与 lunar.sh 触发口径一致
  const lunarFestivalNames = Object.keys(greetingsData?.lunar_festivals ?? {});
  const dynamicFestivalName = findNearestLunarFestivalName(
    time.todayMMDD, lunarFestivalDates, lunarFestivalNames, time.now.getMonth(),
  );
  const lunarFestivalGreeting = greetingsData?.lunar_festivals?.[dynamicFestivalName] ?? '';
  return { nearestTermName, termGreeting, dynamicFestivalName, lunarFestivalGreeting };
};

const execFileAsync = promisify(execFile);
const DATE_UTILS = path.join(SCRIPTS_DIR, 'date_utils.py');

/**
 * 节日日期清单：唯一真源是 hp_greetings.date_rule（与祝福语正文同表，脚本内无静态副本）
 * @description special_days 的公历 MM-DD 直接作为 key；lunar_festivals 去掉 `lunar:` 前缀后作为 key，
 *   交给 resolveLunarFestivalDates 换算成当年公历日期；其它分组的 date_rule 留空不参与
 * @returns {Promise<{specialDays: Record<string,string>, lunarFestivals: Record<string,string>}>} MM-DD → 名称
 */
const readFestivalDates = async (): Promise<{ specialDays: Record<string, string>; lunarFestivals: Record<string, string> }> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT category, name, date_rule FROM hp_greetings WHERE date_rule <> '' ORDER BY id",
  );
  const specialDays: Record<string, string> = {};
  const lunarFestivals: Record<string, string> = {};
  for (const row of rows) {
    const rule = String(row.date_rule ?? '').trim();
    const name = String(row.name ?? '').trim();
    if (!name) continue;
    if (String(row.category) === 'special_days' && /^\d{2}-\d{2}$/.test(rule)) {
      specialDays[rule] = name;
    } else if (String(row.category) === 'lunar_festivals' && rule.startsWith('lunar:')) {
      const mmdd = rule.slice('lunar:'.length);
      if (/^\d{2}-\d{2}$/.test(mmdd)) lunarFestivals[mmdd] = name;
    }
  }
  return { specialDays, lunarFestivals };
};

/** 农历节日换算为当年公历 MM-DD → 名称，复用推送脚本同一份 date_utils.py（按天缓存） */
const resolveLunarFestivalDates = async (lunarFestivals: Record<string, string>): Promise<Record<string, string>> =>
  cachedQuery('config:lunar-festival-dates', async () => {
    if (Object.keys(lunarFestivals).length === 0) return {};
    try {
      const { stdout } = await execFileAsync(
        'python3', [DATE_UTILS, 'lunar_festivals', JSON.stringify(lunarFestivals)], { timeout: 5000 },
      );
      const dates: Record<string, string> = {};
      for (const line of stdout.split('\n')) {
        const [mmdd, name] = line.split('|');
        if (/^\d{2}-\d{2}$/.test(mmdd ?? '') && name?.trim()) dates[mmdd] = name.trim();
      }
      return dates;
    } catch {
      return {};
    }
  }, { ttlMs: 5 * 60 * 1000 });

/** 找到距今最近的特殊日期；跨年回绕到第一个，配置缺失时回退祝福语库里的名称 */
const findSpecialDayName = (
  todayMMDD: string, greetingsData: GreetingsFile, specialDayDates: Record<string, string>,
): string => {
  const sortedDates = Object.keys(specialDayDates).sort();
  const found = sortedDates.find(d => d >= todayMMDD);
  return specialDayDates[found ?? sortedDates[0]]
    ?? Object.keys(greetingsData?.special_days ?? {}).sort()[0]
    ?? '';
};

/** 生日模板：按确定性哈希选取并替换 {name}，无模板时留空 */
const buildBirthdayWish = (birthdayTemplates: string[], previewName: string, dayOfYear: number): string => {
  if (birthdayTemplates.length === 0) return '';
  const nameHash = Array.from(previewName).reduce((sum, c) => sum + c.charCodeAt(0), 0);
  const idx = (dayOfYear * 17 + nameHash) % birthdayTemplates.length;
  return birthdayTemplates[idx].replace(/\{name\}/g, previewName);
};

/**
 * 特殊日期与生日：从 hp_greetings 动态读取
 * @param {GreetingsFile} greetingsData - 祝福语数据
 * @param {TimeContext} time - 时间上下文
 * @returns {object} 特殊日期/生日上下文
 */
const buildSpecialDayContext = (
  greetingsData: GreetingsFile, time: TimeContext, specialDayDates: Record<string, string>,
) => {
  const previewName = '小明';
  const dynamicDayName = findSpecialDayName(time.todayMMDD, greetingsData, specialDayDates);
  const specialDayGreeting = greetingsData?.special_days?.[dynamicDayName] ?? '';
  const birthdayTemplates = greetingsData?.birthday?.templates ?? [];
  const dynamicBirthdayWish = buildBirthdayWish(birthdayTemplates, previewName, time.dayOfYear);
  return { previewName, dynamicDayName, specialDayGreeting, dynamicBirthdayWish };
};

/** 节假日：按当前月份选取合适的节日预览 */
const findNearestHolidayName = (now: Date, holidayList: HolidayInfo[]): string => {
  const monthToHoliday: Record<number, string> = {
    1: '元旦', 2: '春节', 3: '清明节', 4: '清明节', 5: '劳动节',
    6: '端午节', 7: '端午节', 8: '中秋节', 9: '中秋节', 10: '国庆节', 11: '国庆节', 12: '元旦',
  };
  return monthToHoliday[now.getMonth() + 1] ?? holidayList[0]?.name ?? '';
};

/** 假期目标：当前进行中的假期优先，其次最近的未来假期 */
const findHolidayTargets = (holidayList: HolidayInfo[], todayEpoch: number) => {
  let currentOngoingHoliday: HolidayInfo | null = null;
  let nearestFutureHoliday: HolidayInfo | null = null;
  for (const h of holidayList) {
    const startEpoch = new Date(h.start).getTime();
    const endEpoch = new Date(h.end).getTime();
    if (todayEpoch >= startEpoch && todayEpoch <= endEpoch) {
      currentOngoingHoliday = h;
      break;
    }
    if (startEpoch > todayEpoch) {
      nearestFutureHoliday = h;
      break;
    }
  }
  return { currentOngoingHoliday, nearestFutureHoliday };
};

/** 目标假期兜底：无进行中/未来假期时取配置中最后一个 */
const findTargetHoliday = (holidayList: HolidayInfo[], todayEpoch: number) => {
  const { currentOngoingHoliday, nearestFutureHoliday } = findHolidayTargets(holidayList, todayEpoch);
  const targetHoliday = currentOngoingHoliday || nearestFutureHoliday || (holidayList.length > 0 ? holidayList[holidayList.length - 1] : null);
  return { currentOngoingHoliday, nearestFutureHoliday, targetHoliday };
};

/** 假期倒计时：进行中算已过/剩余天数，未来假期算倒计时天数 */
const buildHolidayProgress = (
  currentOngoingHoliday: HolidayInfo | null,
  nearestFutureHoliday: HolidayInfo | null,
  todayEpoch: number,
) => {
  let dynamicDaysPassed = '0';
  let dynamicDaysLeft = '0';
  let dynamicCountdownDays = '0';
  if (currentOngoingHoliday) {
    const startEpoch = new Date(currentOngoingHoliday.start).getTime();
    const endEpoch = new Date(currentOngoingHoliday.end).getTime();
    dynamicDaysPassed = String(Math.floor((todayEpoch - startEpoch) / 86400000));
    dynamicDaysLeft = String(Math.floor((endEpoch - todayEpoch) / 86400000));
    dynamicCountdownDays = '0';
  } else if (nearestFutureHoliday) {
    const startEpoch = new Date(nearestFutureHoliday.start).getTime();
    dynamicCountdownDays = String(Math.floor((startEpoch - todayEpoch) / 86400000));
    dynamicDaysPassed = '0';
    dynamicDaysLeft = String(nearestFutureHoliday.days);
  }
  return { dynamicDaysPassed, dynamicDaysLeft, dynamicCountdownDays };
};

/**
 * 从 hp_greetings + 节假日配置计算假期倒计时相关字段
 * @param {HolidayInfo[]} holidayList - 假期列表
 * @param {string} today - 当天日期（YYYY-MM-DD）
 * @param {GreetingsFile} greetingsData - 祝福语数据
 * @param {Date} now - 当前时间
 * @returns {object} 假期上下文
 */
const buildHolidayContext = (holidayList: HolidayInfo[], today: string, greetingsData: GreetingsFile, now: Date) => {
  const todayEpoch = new Date(today).getTime();
  const { currentOngoingHoliday, nearestFutureHoliday, targetHoliday } = findTargetHoliday(holidayList, todayEpoch);
  const nearestHolidayName = findNearestHolidayName(now, holidayList);
  const dynamicHolidayName = targetHoliday?.name ?? nearestHolidayName;
  // 清明节 / 中元节特殊用语处理
  const SOLEMN_HOLIDAYS = ['清明', '清明节', '中元节'];
  return {
    todayEpoch,
    dynamicHolidayStart: targetHoliday?.start ?? '',
    dynamicHolidayEnd: targetHoliday?.end ?? '',
    dynamicHolidayDays: targetHoliday ? `${targetHoliday.days}天` : '',
    dynamicHolidayName,
    holidayGreeting: greetingsData?.holidays?.[dynamicHolidayName] ?? '',
    isSolemnHoliday: SOLEMN_HOLIDAYS.some(s => dynamicHolidayName.includes(s)),
    ...buildHolidayProgress(currentOngoingHoliday, nearestFutureHoliday, todayEpoch),
  };
};

/** 从最近一个调休日反推所属假期：先找已结束的，再找未开始的 */
const findAdjustReason = (holidayList: HolidayInfo[], adjEpoch: number, dynamicHolidayName: string): string => {
  let dynamicAdjustReason = '';
  for (let i = holidayList.length - 1; i >= 0; i--) {
    if (new Date(holidayList[i].end).getTime() < adjEpoch) {
      dynamicAdjustReason = holidayList[i].name;
      break;
    }
  }
  if (!dynamicAdjustReason) {
    for (const h of holidayList) {
      if (new Date(h.start).getTime() > adjEpoch) {
        dynamicAdjustReason = h.name;
        break;
      }
    }
  }
  return dynamicAdjustReason || dynamicHolidayName;
};

/**
 * 调休日动态计算
 * @param {AdjustWorkday[]} adjustDaysList - 调休上班日列表
 * @param {HolidayInfo[]} holidayList - 假期列表
 * @param {number} todayEpoch - 当天零点时间戳
 * @param {string} tomorrowStr - 明天日期文案（无调休日时兜底）
 * @param {string} dynamicHolidayName - 当前目标假期名（原因兜底）
 * @returns {object} 调休上下文
 */
const buildAdjustContext = (
  adjustDaysList: AdjustWorkday[],
  holidayList: HolidayInfo[],
  todayEpoch: number,
  tomorrowStr: string,
  dynamicHolidayName: string,
) => {
  const nearestAdjust = adjustDaysList.find(a => new Date(a.date).getTime() > todayEpoch);
  // 无最近调休日时沿用明天的日期与当前假期名
  if (!nearestAdjust) return { dynamicAdjustDate: tomorrowStr, dynamicAdjustReason: dynamicHolidayName };
  const adjDate = new Date(nearestAdjust.date);
  const adjWeekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const dynamicAdjustDate = `${adjDate.getFullYear()}年${String(adjDate.getMonth() + 1).padStart(2, '0')}月${String(adjDate.getDate()).padStart(2, '0')}日（${adjWeekdays[adjDate.getDay()]}）`;
  const dynamicAdjustReason = findAdjustReason(holidayList, adjDate.getTime(), dynamicHolidayName);
  return { dynamicAdjustDate, dynamicAdjustReason };
};

/**
 * greeting 占位符根据 type 动态设定（数据驱动映射，查表限定自有属性）
 * @param {string | undefined} type - 提醒类型
 * @param {PlaceholderState} state - 占位符构建状态
 * @returns {string} 对应问候语
 */
const resolveGreeting = (type: string | undefined, state: PlaceholderState): string => {
  const greetingByType = new Map<string, string>([
    ['breakfast', state.dynamicBreakfastGreeting],
    ['lunch', state.dynamicLunchGreeting],
    ['dinner', state.dynamicDinnerGreeting],
    ['weekend', state.dynamicWeekendGreeting],
    ['holiday', state.holidayGreeting],
    ['solar_term', state.termGreeting],
    ['lunar_festival', state.lunarFestivalGreeting],
    ['special_day', state.specialDayGreeting],
  ]);
  if (type !== undefined && greetingByType.has(type)) return greetingByType.get(type) ?? '';
  return state.dynamicWeekendGreeting || state.dynamicLunchGreeting || '';
};

/**
 * tips 占位符根据 type 动态设定（三餐取 tipsSeed，调休日取当天寄语）
 * @param {string | undefined} type - 提醒类型
 * @param {PlaceholderState} state - 占位符构建状态
 * @returns {string} 对应提示语
 */
const resolveTips = (type: string | undefined, state: PlaceholderState): string => {
  const tipsSeed = state.dayOfYear + 7;
  const tipsByType = new Map<string, string[]>([
    ['breakfast', state.breakfastTips],
    ['lunch', state.lunchTips],
    ['dinner', state.dinnerTips],
  ]);
  if (type !== undefined && tipsByType.has(type)) return pickSeed(tipsByType.get(type) ?? [], tipsSeed);
  if (type === 'adjustment') return state.dynamicAdjustTips || pickSeed(state.todayReminders, state.dayOfYear);
  return state.dynamicAdjustTips;
};

/** 自定义规则占位符：取 hp_custom_rules 的一条真实规则（优先有提醒正文的） */
const buildRulePlaceholders = (rules: RuleList, now: Date): Record<string, string> => {
  const sampleRule = rules.find(rule => rule.message) ?? rules[0];
  // 与 scripts/custom_rules/utils.sh 的 get_type_label 保持一致
  const ruleTypeLabels: Record<string, string> = {
    date: '公历日期', weekday: '每周', lunar_date: '农历日期', monthly: '每月定时',
    daily: '每日定时', workday: '工作日', countdown: '倒计时',
  };
  return {
    rule_name: sampleRule?.name ?? '',
    condition_text: sampleRule?.condition ?? '',
    type_label: sampleRule?.type ? (ruleTypeLabels[sampleRule.type] ?? sampleRule.type) : '',
    rule_time: sampleRule?.time || `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    message: sampleRule?.message ?? '',
  };
};

/**
 * 合并各数据源上下文为扁平状态对象
 * @param {TimeContext} time - 时间上下文
 * @param {DailyData} dailyData - 当天缓存数据
 * @param {QuotesFile} quotesData - 寄语库数据
 * @param {GreetingsFile} greetingsData - 祝福语数据
 * @param {HolidayConfig} holidayConfig - 节假日配置
 * @param {RuleList} rules - 自定义规则列表
 * @param {Record<string, string>} specialDayDates - 特殊节日日期清单（hp_greetings.date_rule）
 * @param {Record<string, string>} lunarFestivalDates - 农历节日换算后的当年公历日期清单
 * @returns {object} 占位符构建状态
 */
const collectContexts = (
  time: TimeContext,
  dailyData: DailyData,
  quotesData: QuotesFile,
  greetingsData: GreetingsFile,
  holidayConfig: HolidayConfig,
  rules: RuleList,
  specialDayDates: Record<string, string>,
  lunarFestivalDates: Record<string, string>,
) => {
  const cache = buildCacheContext(dailyData);
  const quotes = buildQuotesContext(quotesData, cache.quoteFromCache, time.dayOfYear);
  const reminder = buildReminderBuckets(quotesData, time.dayOfYear);
  const meals = buildMealsContext(quotesData, time.weekdayKey, time.dayOfYear);
  const termAndFestival = buildTermAndFestivalContext(greetingsData, time, lunarFestivalDates);
  const specialDay = buildSpecialDayContext(greetingsData, time, specialDayDates);
  const holiday = buildHolidayContext(holidayConfig.holidays, time.today, greetingsData, time.now);
  const adjust = buildAdjustContext(
    holidayConfig.adjustDays, holidayConfig.holidays, holiday.todayEpoch, time.tomorrowStr, holiday.dynamicHolidayName,
  );
  return {
    ...time, ...cache, ...quotes, ...reminder, ...meals, ...termAndFestival, ...specialDay, ...holiday, ...adjust,
    rules,
  };
};

/**
 * 构建全量占位符映射
 * @param {string | undefined} type - 提醒类型
 * @param {PlaceholderState} state - 占位符构建状态
 * @returns {Record<string, string>} 占位符键值映射
 */
const buildPlaceholders = (type: string | undefined, state: PlaceholderState, status: Record<string, string>): Record<string, string> => ({
  // ── 通用时间 ──
  date: state.now.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }),
  date_time: state.dateTime,
  weekday: state.weekday, week_day: state.weekday,
  city: state.city,
  week_start: state.weekStart, week_end: state.weekEnd,
  current_year: state.currentYear, current_month: state.currentMonth, year: state.currentYear,

  // ── 天气/黄历/星座/历史/语录（来自 daily_data 缓存，无数据即留空）──
  weather: state.weatherContent,
  history: state.historyContent,
  history_content: state.historyContent,
  almanac: state.almanacContent,
  almanac_content: state.almanacContent,
  almanac_title: '',
  horoscope: state.horoscopeContent,
  horoscope_content: state.horoscopeContent,
  horoscope_title: '',
  inspirational_quote: state.finalQuote,
  quote: state.finalQuote,

  // ── 餐食提醒（动态从 hp_reminder_quotes 读取，无数据即留空）──
  greeting: resolveGreeting(type, state),
  breakfast_suggestion: state.dynamicBreakfastSuggestion,
  lunch_suggestion: state.dynamicLunchSuggestion,
  dinner_suggestion: state.dynamicDinnerSuggestion,
  tips: resolveTips(type, state),

  // ── 晚间问候（脚本 evening.sh 传固定短句与空值，预览侧跟随同一口径）──
  wish: status.wish ?? '',
  tomorrow_tips: '',

  // ── 生日（动态从 hp_greetings 读取模板）──
  name: state.previewName,
  birthday_wish: state.dynamicBirthdayWish,
  days: state.dynamicCountdownDays !== '0' ? state.dynamicCountdownDays : String(Math.max(1, 30 - state.now.getDate())),
  birthday_date: `${state.currentYear}-${state.currentMonth}-${String(Math.min(28, state.now.getDate() + 15)).padStart(2, '0')}`,

  // ── 节假日（动态从 hp_greetings + 节假日配置读取）──
  holiday_name: state.isSolemnHoliday ? `${state.dynamicHolidayName}安康` : `${state.dynamicHolidayName}快乐`,
  holiday_tips: status.holiday_tips ?? '',

  // ── 周末/周报（按 weekly_data.sh 口径从 hp_holiday_data 计算）──
  week_summary: status.week_summary ?? '',
  next_monday_reminder: status.next_monday_reminder ?? '',
  next_week_preview: status.next_week_preview ?? '',

  // ── 调休提醒（从 holiday_config.sh 动态读取最近调休日）──
  adjustment_date: state.dynamicAdjustDate,
  reason: state.dynamicAdjustReason,

  // ── 月度 / 年度提醒（阶段文案按对应脚本口径计算，按预览的模板类型选取）──
  month_phase: status.month_phase ?? '',
  year_phase: status.year_phase ?? '',
  year_workdays: status.year_workdays ?? '',

  // ── 月度（实时计算）──
  month_name: state.monthName,
  last_day: String(state.lastDay),
  monthly_workdays: String(state.estimatedWorkdays),
  rest_days: String(state.restDays),
  workday_ratio: state.workdayRatio,
  next_month: state.nextMonth,

  // ── 节气（动态从 greetings.json 读取）──
  term_name: state.nearestTermName,

  // ── 农历节日（动态从 greetings.json 读取）──
  festival_name: state.dynamicFestivalName,

  // ── 假期提醒（日期从 holiday_config.sh 动态计算，阶段文案由 status-placeholders 按脚本口径给出）──
  holiday_start: state.dynamicHolidayStart,
  holiday_end: state.dynamicHolidayEnd,
  holiday_days: state.dynamicHolidayDays,
  days_passed: state.dynamicDaysPassed,
  days_left: state.dynamicDaysLeft,
  holiday_phase: status.holiday_phase ?? '',
  phase_tip: status.phase_tip ?? '',

  // ── 自定义规则（取 hp_custom_rules 的一条真实规则）──
  ...buildRulePlaceholders(state.rules, state.now),

  // ── 特殊日期（动态从 hp_greetings 读取）──
  day_name: state.dynamicDayName,

  // ── 年度更新报告（按 send_annual_report.sh 口径从业务表核对）──
  holiday_status: status.holiday_status ?? '',
  special_holiday_detail: status.special_holiday_detail ?? '',
  month_status: status.month_status ?? '',
  solar_terms_status: status.solar_terms_status ?? '',
  lunar_festivals_status: status.lunar_festivals_status ?? '',
});

/**
 * 从 hp_daily_data + hp_reminder_quotes + hp_greetings + hp_custom_rules
 * 动态读取当天真实数据，构建全量占位符映射。
 *
 * 所有占位符值的来源与脚本推送时完全一致：
 * - 时间类：实时计算
 * - 天气/黄历/星座/历史/语录：从 daily_data 缓存读取
 * - 餐食 greeting/suggestion/tips：从 hp_reminder_quotes 动态随机读取
 * - 节气/节日/生日/特殊日等问候语：从 hp_greetings 动态读取
 * - 自定义规则示例：取 hp_custom_rules 的一条真实规则
 *
 * 数据库取不到数据时对应占位符留空，代码内不提供任何硬编码文案兜底
 *
 * @returns {Promise<Record<string, string>>} 占位符键值映射
 */
export const loadDailyPlaceholders = async (type?: string): Promise<Record<string, string>> => {
  const now = new Date();
  const time = buildTimeContext(now);

  // ══════════════════════════════════════
  // 并行读取所有缓存条目（真源为 已有业务表，不再触碰磁盘）
  // ══════════════════════════════════════
  const [dailyData, quotesData, greetingsData, holidayConfig, rules, festivalDates] = await Promise.all([
    readDailyData(time.today),
    readReminderQuotesFile(),
    readGreetingsFile(),
    parseHolidayConfig(),
    readRules(),
    readFestivalDates(),
  ]);
  // 农历节日换算依赖 lunar_python，失败时返回空表，由 buildTermAndFestivalContext 回退按月份挑选
  const lunarFestivalDates = await resolveLunarFestivalDates(festivalDates.lunarFestivals);
  const state = collectContexts(
    time, dailyData, quotesData, greetingsData, holidayConfig, rules,
    festivalDates.specialDays, lunarFestivalDates,
  );
  const status = await buildStatusPlaceholders({
    type, now,
    currentYear: state.currentYear, currentMonth: state.currentMonth,
    holidayName: state.dynamicHolidayName,
  });
  const base = buildPlaceholders(type, state, status);
  if (base.quote) base.quote = normalizeQuoteBlock(base.quote);
  return { ...base, ...(await loadContentPlaceholders(base)) };
};
