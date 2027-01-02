import type { GreetingsGroup } from '@/types/greetings';

/**
 * 节日祝福语分组顺序（页面 Tab 及筛选下拉展示顺序）
 * @description 与后端 GREETINGS_GROUPS 保持一致
 */
export const GREETINGS_GROUPS: GreetingsGroup[] = [
  'solar_terms',
  'holidays',
  'lunar_festivals',
  'special_days',
  'birthday',
];

/**
 * 生日模板分组 key（特殊：无 name，只有 content）
 */
export const GREETINGS_BIRTHDAY_GROUP: GreetingsGroup = 'birthday';

/**
 * 带节日日期规则（date_rule）的分组
 * @description 仅农历节日与公历特殊日期在 hp_greetings.date_rule 存日期，其余分组不展示日期
 */
export const GREETINGS_DATE_RULE_GROUPS: GreetingsGroup[] = [
  'lunar_festivals',
  'special_days',
];

/**
 * 农历日期规则前缀（lunar:MM-DD）
 */
export const GREETINGS_LUNAR_DATE_RULE_PREFIX = 'lunar:';

/**
 * 分组 key → 对应的 i18n locale key 名
 * @description Model 通过查表 + localeStore.t.greetings[key] 获取展示文案，
 *              避免在 Model 里硬编码分组到文案的映射。
 */
export const GREETINGS_GROUP_LOCALE_KEYS: Record<GreetingsGroup, string> = {
  solar_terms: 'groupSolarTerms',
  holidays: 'groupHolidays',
  lunar_festivals: 'groupLunarFestivals',
  special_days: 'groupSpecialDays',
  birthday: 'groupBirthday',
};
