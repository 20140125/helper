/**
 * 生日历法类型
 * @description solar 公历（MM-DD 或 YYYY-MM-DD），lunar 农历（lunar:MM-DD，每年自动换算）
 */
export type BirthdayCalendar = 'solar' | 'lunar';

/**
 * 生日列表中的一位寿星
 * @description 与 BIRTHDAY_LIST 的单条 `姓名|日期|企业微信ID` 一一对应，仅用于界面编辑
 */
export interface BirthdayEntry {
  /** 姓名 */
  name: string;
  /** 历法类型 */
  calendar: BirthdayCalendar;
  /** 月份（MM） */
  month: string;
  /** 日期（DD） */
  day: string;
  /** 出生年份（YYYY，仅完整公历日期有值） */
  year: string;
  /** 企业微信 ID（历史数据兼容，界面不再展示与输入） */
  userId: string;
  /** 无法识别的原始段，保留以免静默丢数据 */
  raw: string;
}

/**
 * 生日行（带界面唯一标识）
 * @description id 只用于 Vue 列表渲染，不参与序列化
 */
export interface BirthdayRow extends BirthdayEntry {
  /** 行唯一标识 */
  id: string;
}

/** 生日校验错误类型 */
export type BirthdayIssueCode = 'name' | 'date' | 'raw' | 'duplicate';

/** 生日校验错误 */
export interface BirthdayIssue {
  /** 出错的行序号（0 起） */
  index: number;
  /** 错误类型 */
  code: BirthdayIssueCode;
}
