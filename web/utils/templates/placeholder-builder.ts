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
} from './helpers';
import { parseHolidayConfig } from './holiday-parser';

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
  const fmtDate = (d: Date) => `${d.getMonth() + 1}月${d.getDate()}日`;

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
  const tomorrowStr = `${tomorrow.getFullYear()}年${String(tomorrow.getMonth() + 1).padStart(2, '0')}月${String(tomorrow.getDate()).padStart(2, '0')}日（${weekdays[tomorrow.getDay()]}）`;

  // ══════════════════════════════════════
  // 并行读取所有缓存条目（真源为 已有业务表，不再触碰磁盘）
  // ══════════════════════════════════════
  const [dailyData, quotesData, greetingsData, holidayConfig, rules] = await Promise.all([
    readDailyData(today),
    readReminderQuotesFile(),
    readGreetingsFile(),
    parseHolidayConfig(),
    readRules(),
  ]);
  const holidayList = holidayConfig.holidays;
  const adjustDaysList = holidayConfig.adjustDays;
  // 自定义规则占位符用一条真实规则做预览，优先挑有提醒正文的
  const sampleRule = rules.find(rule => rule.message) ?? rules[0];
  // 与 scripts/custom_rules/utils.sh 的 get_type_label 保持一致
  const ruleTypeLabels: Record<string, string> = {
    date: '公历日期', weekday: '每周', lunar_date: '农历日期', monthly: '每月定时',
    daily: '每日定时', workday: '工作日', countdown: '倒计时',
  };

  // ══════════════════════════════════════
  // 从 daily_data 缓存提取（天气/黄历/星座/历史/语录）
  // ══════════════════════════════════════
  const weatherContent = dailyData?.weather ? unescapePipe(dailyData.weather) : '';
  const almanacContent = dailyData?.almanac ? unescapePipe(dailyData.almanac) : '';
  const horoscopeContent = dailyData?.horoscope ? unescapePipe(dailyData.horoscope) : '';
  const historyContent = dailyData?.history ? unescapePipe(dailyData.history) : '';
  const quoteFromCache = dailyData?.inspirational_quote ? unescapePipe(dailyData.inspirational_quote).trim() : '';

  // ══════════════════════════════════════
  // 从 hp_reminder_quotes 动态选取（与脚本逻辑一致）
  // ══════════════════════════════════════

  // 每日励志语录：day_of_year % len（与脚本 inspirational_quotes.sh random 策略一致）
  const allQuotes = quotesData?.quotes?.quotes ?? [];
  const dynamicQuote = allQuotes.length > 0 ? pickByDaySeed(allQuotes, dayOfYear) : '';
  // 优先使用缓存中的语录，没有再用语录库
  const finalQuote = quoteFromCache || dynamicQuote;

  // 早餐：tips 随机 + nutrition_advice 按星期选取
  const breakfastTips = quotesData?.breakfast?.tips ?? [];
  const breakfastAdvice = quotesData?.breakfast?.nutrition_advice?.[weekdayKey] ?? [];
  const dynamicBreakfastGreeting = breakfastTips.length > 0 ? pickByDaySeed(breakfastTips, dayOfYear) : '';
  const dynamicBreakfastSuggestion = breakfastAdvice.length > 0 ? pickByDaySeed(breakfastAdvice, dayOfYear) : '';

  // 午餐：tips 随机 + nutrition_advice 按星期选取
  const lunchTips = quotesData?.lunch?.tips ?? [];
  const lunchAdvice = quotesData?.lunch?.nutrition_advice?.[weekdayKey] ?? [];
  const dynamicLunchGreeting = lunchTips.length > 0 ? pickByDaySeed(lunchTips, dayOfYear) : '';
  const dynamicLunchSuggestion = lunchAdvice.length > 0 ? pickByDaySeed(lunchAdvice, dayOfYear) : '';

  // 晚餐：tips 随机 + nutrition_advice 按星期选取
  const dinnerTips = quotesData?.dinner?.tips ?? [];
  const dinnerAdvice = quotesData?.dinner?.nutrition_advice?.[weekdayKey] ?? [];
  const dynamicDinnerGreeting = dinnerTips.length > 0 ? pickByDaySeed(dinnerTips, dayOfYear) : '';
  const dynamicDinnerSuggestion = dinnerAdvice.length > 0 ? pickByDaySeed(dinnerAdvice, dayOfYear) : '';

  // 周末寄语
  const weekendMessages = quotesData?.weekend?.messages ?? [];
  const dynamicWeekendGreeting = weekendMessages.length > 0 ? pickByDaySeed(weekendMessages, dayOfYear) : '';

  // 调休提醒寄语
  const advanceReminders = quotesData?.workday_adjust?.advance_reminders ?? [];
  const todayReminders = quotesData?.workday_adjust?.today_reminders ?? [];
  const dynamicAdjustTips = advanceReminders.length > 0 ? pickByDaySeed(advanceReminders, dayOfYear) : '';

  // ══════════════════════════════════════
  // 从 greetings.json 动态读取节日/节气/特殊日/生日问候语
  // ══════════════════════════════════════

  // 节气：使用24节气近似日期表，找到当前日期之后最近的节气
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
  const currentMMDD = (now.getMonth() + 1) * 100 + now.getDate();
  let nearestTermName = solarTermDates[0][2]; // 默认取明年小寒作为 fallback
  for (const [m, d, name] of solarTermDates) {
    if (m * 100 + d >= currentMMDD) {
      nearestTermName = name;
      break;
    }
  }
  const termGreeting = greetingsData?.solar_terms?.[nearestTermName] ?? '';

  // 农历节日：按当前月份选取合适的节日预览
  const lunarFestivalNames = Object.keys(greetingsData?.lunar_festivals ?? {});
  const dynamicFestivalName = lunarFestivalNames.length > 0 ? pickByDaySeed(lunarFestivalNames, now.getMonth()) : '';
  const lunarFestivalGreeting = greetingsData?.lunar_festivals?.[dynamicFestivalName] ?? '';

  // 节假日：按当前月份选取合适的节日预览
  const monthToHoliday: Record<number, string> = {
    1: '元旦', 2: '春节', 3: '清明节', 4: '清明节', 5: '劳动节',
    6: '端午节', 7: '端午节', 8: '中秋节', 9: '中秋节', 10: '国庆节', 11: '国庆节', 12: '元旦',
  };
  const nearestHolidayName = monthToHoliday[now.getMonth() + 1] ?? holidayList[0]?.name ?? '';
  let holidayGreeting = '';

  // 特殊日期：找到距今最近的特殊日期
  const specialDayDates: Record<string, string> = {
    '02-14': '情人节',
    '03-08': '妇女节',
    '06-01': '儿童节',
    '09-10': '教师节',
    '10-24': '程序员节',
    '12-25': '圣诞节',
  };
  const todayMMDD = `${currentMonth}-${String(now.getDate()).padStart(2, '0')}`;
  let dynamicDayName = '';
  {
    const sortedDates = Object.keys(specialDayDates).sort();
    let found = sortedDates.find(d => d >= todayMMDD);
    if (!found) {
      found = sortedDates[0];
    }
    dynamicDayName = specialDayDates[found] ?? Object.keys(greetingsData?.special_days ?? {}).sort()[0] ?? '';
  }
  const specialDayGreeting = greetingsData?.special_days?.[dynamicDayName] ?? '';

  // 生日：从模板中随机选取并替换 {name}
  const birthdayTemplates = greetingsData?.birthday?.templates ?? [];
  const previewName = '小明';
  let dynamicBirthdayWish = '';
  if (birthdayTemplates.length > 0) {
    const nameHash = Array.from(previewName).reduce((sum, c) => sum + c.charCodeAt(0), 0);
    const idx = (dayOfYear * 17 + nameHash) % birthdayTemplates.length;
    dynamicBirthdayWish = birthdayTemplates[idx].replace(/\{name\}/g, previewName);
  }

  // ══════════════════════════════════════
  // 从 holiday_config.sh 动态计算假期倒计时相关字段
  // ══════════════════════════════════════
  const todayEpoch = new Date(today).getTime();
  let nearestFutureHoliday: HolidayInfo | null = null;
  let currentOngoingHoliday: HolidayInfo | null = null;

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

  const targetHoliday = currentOngoingHoliday || nearestFutureHoliday || (holidayList.length > 0 ? holidayList[holidayList.length - 1] : null);

  const dynamicHolidayStart = targetHoliday?.start ?? '';
  const dynamicHolidayEnd = targetHoliday?.end ?? '';
  const dynamicHolidayDays = targetHoliday ? `${targetHoliday.days}天` : '';
  const dynamicHolidayName = targetHoliday?.name ?? nearestHolidayName;
  holidayGreeting = greetingsData?.holidays?.[dynamicHolidayName] ?? '';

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

  // ══════════════════════════════════════
  // 调休日动态计算
  // ══════════════════════════════════════
  let dynamicAdjustDate = '';
  let dynamicAdjustReason = '';

  const nearestAdjust = adjustDaysList.find(a => new Date(a.date).getTime() > todayEpoch);
  if (nearestAdjust) {
    const adjDate = new Date(nearestAdjust.date);
    const adjWeekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    dynamicAdjustDate = `${adjDate.getFullYear()}年${String(adjDate.getMonth() + 1).padStart(2, '0')}月${String(adjDate.getDate()).padStart(2, '0')}日（${adjWeekdays[adjDate.getDay()]}）`;
    const adjEpoch = adjDate.getTime();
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
    if (!dynamicAdjustReason) dynamicAdjustReason = dynamicHolidayName;
  } else {
    dynamicAdjustDate = tomorrowStr;
    dynamicAdjustReason = dynamicHolidayName;
  }

  // ══════════════════════════════════════
  // 清明节 / 中元节特殊用语处理
  // ══════════════════════════════════════
  const SOLEMN_HOLIDAYS = ['清明', '清明节', '中元节'];
  const isSolemnHoliday = SOLEMN_HOLIDAYS.some(s => dynamicHolidayName.includes(s));

  // ══════════════════════════════════════
  // greeting 占位符根据 type 动态设定
  // ══════════════════════════════════════
  let dynamicGreeting: string;
  switch (type) {
    case 'breakfast':
      dynamicGreeting = dynamicBreakfastGreeting;
      break;
    case 'lunch':
      dynamicGreeting = dynamicLunchGreeting;
      break;
    case 'dinner':
      dynamicGreeting = dynamicDinnerGreeting;
      break;
    case 'weekend':
      dynamicGreeting = dynamicWeekendGreeting;
      break;
    case 'holiday':
      dynamicGreeting = holidayGreeting;
      break;
    case 'solar_term':
      dynamicGreeting = termGreeting;
      break;
    case 'lunar_festival':
      dynamicGreeting = lunarFestivalGreeting;
      break;
    case 'special_day':
      dynamicGreeting = specialDayGreeting;
      break;
    default:
      dynamicGreeting = dynamicWeekendGreeting || dynamicLunchGreeting || '';
      break;
  }

  // ══════════════════════════════════════
  // 构建全量占位符映射
  // ══════════════════════════════════════
  const placeholders: Record<string, string> = {
    // ── 通用时间 ──
    date: now.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }),
    date_time: dateTime,
    weekday, week_day: weekday,
    city,
    week_start: fmtDate(monday), week_end: fmtDate(sunday),
    current_year: currentYear, current_month: currentMonth, year: currentYear,

    // ── 天气/黄历/星座/历史/语录（来自 daily_data 缓存，无数据即留空）──
    weather: weatherContent,
    history: historyContent,
    history_content: historyContent,
    almanac: almanacContent,
    almanac_content: almanacContent,
    almanac_title: '',
    horoscope: horoscopeContent,
    horoscope_content: horoscopeContent,
    horoscope_title: '',
    inspirational_quote: finalQuote,
    quote: finalQuote,

    // ── 餐食提醒（动态从 hp_reminder_quotes 读取，无数据即留空）──
    greeting: dynamicGreeting,
    breakfast_suggestion: dynamicBreakfastSuggestion,
    lunch_suggestion: dynamicLunchSuggestion,
    dinner_suggestion: dynamicDinnerSuggestion,
    tips: (() => {
      const tipsSeed = dayOfYear + 7;
      switch (type) {
        case 'breakfast':
          return breakfastTips.length > 0 ? pickByDaySeed(breakfastTips, tipsSeed) : '';
        case 'lunch':
          return lunchTips.length > 0 ? pickByDaySeed(lunchTips, tipsSeed) : '';
        case 'dinner':
          return dinnerTips.length > 0 ? pickByDaySeed(dinnerTips, tipsSeed) : '';
        case 'adjustment':
          return dynamicAdjustTips || (todayReminders.length > 0 ? pickByDaySeed(todayReminders, dayOfYear) : '');
        default:
          return dynamicAdjustTips;
      }
    })(),

    // ── 晚间问候（寄语库无对应桶，留空）──
    wish: '',
    tomorrow_tips: '',

    // ── 生日（动态从 hp_greetings 读取模板）──
    name: previewName,
    birthday_wish: dynamicBirthdayWish,
    days: dynamicCountdownDays !== '0' ? dynamicCountdownDays : String(Math.max(1, 30 - now.getDate())),
    birthday_date: `${currentYear}-${currentMonth}-${String(Math.min(28, now.getDate() + 15)).padStart(2, '0')}`,

    // ── 节假日（动态从 hp_greetings + 节假日配置读取）──
    holiday_name: isSolemnHoliday
      ? `${dynamicHolidayName}安康`
      : `${dynamicHolidayName}快乐`,
    holiday_tips: '',

    // ── 周末/周报（由 weekly_data.sh 计算，预览侧无数据即留空）──
    week_summary: '',
    next_monday_reminder: '',
    next_week_preview: '',

    // ── 调休提醒（从 holiday_config.sh 动态读取最近调休日）──
    adjustment_date: dynamicAdjustDate,
    reason: dynamicAdjustReason,

    // ── 月度（实时计算）──
    month_name: monthName,
    last_day: String(lastDay),
    monthly_workdays: String(estimatedWorkdays),
    rest_days: String(restDays),
    workday_ratio: workdayRatio,
    next_month: nextMonth,

    // ── 节气（动态从 greetings.json 读取）──
    term_name: nearestTermName,

    // ── 农历节日（动态从 greetings.json 读取）──
    festival_name: dynamicFestivalName,

    // ── 假期倒计时（从 holiday_config.sh 动态计算）──
    holiday_start: dynamicHolidayStart,
    holiday_end: dynamicHolidayEnd,
    holiday_days: dynamicHolidayDays,
    days_passed: dynamicDaysPassed,
    days_left: dynamicDaysLeft,

    // ── 自定义规则（取 hp_custom_rules 的一条真实规则）──
    rule_name: sampleRule?.name ?? '',
    condition_text: sampleRule?.condition ?? '',
    type_label: sampleRule?.type ? (ruleTypeLabels[sampleRule.type] ?? sampleRule.type) : '',
    rule_time: sampleRule?.time || `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    message: sampleRule?.message ?? '',

    // ── 特殊日期（动态从 hp_greetings 读取）──
    day_name: dynamicDayName,

    // ── 年度更新报告（由更新脚本产出，预览侧无数据即留空）──
    holiday_status: '',
    special_holiday_detail: '',
    month_status: '',
    solar_terms_status: '',
    lunar_festivals_status: '',
  };

  return placeholders;
};
