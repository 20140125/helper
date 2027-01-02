import { GREETINGS_DATE_RULE_GROUPS, GREETINGS_LUNAR_DATE_RULE_PREFIX } from '@/constants/greetings';
import type { GreetingsGroup } from '@/types/greetings';

/** 公历 / 农历日期主体格式 MM-DD */
const DATE_RULE_BODY = /^\d{2}-\d{2}$/;

/**
 * 判断分组是否需要展示节日日期
 * @description 只有 lunar_festivals / special_days 分组的条目带 date_rule
 * @param group - 分组 key
 * @returns 是否展示日期标签
 */
export const shouldShowGreetingDateRule = (group: GreetingsGroup): boolean =>
  GREETINGS_DATE_RULE_GROUPS.includes(group);

/**
 * 取条目的日期展示文本
 * @description 农历保留 lunar: 前缀以区分农历，公历直接显示 MM-DD；格式不符或为空时返回空串
 * @param dateRule - 条目的 date_rule 原始值
 * @returns 日期标签文本（纯数字与中性前缀，不依赖 i18n 文案）
 */
export const formatGreetingDateRule = (dateRule?: string): string => {
  const value = (dateRule ?? '').trim();
  if (DATE_RULE_BODY.test(value)) return value;
  if (
    value.startsWith(GREETINGS_LUNAR_DATE_RULE_PREFIX)
    && DATE_RULE_BODY.test(value.slice(GREETINGS_LUNAR_DATE_RULE_PREFIX.length))
  ) return value;
  return '';
};
