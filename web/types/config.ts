/** 农历生日浏览态换算结果（与推送脚本共用 date_utils.py） */
export interface BirthdayLunarPreview {
  /** 当年对应的公历日期 YYYY-MM-DD */
  solarDate: string;
  /** 距下次生日的天数 */
  daysLeft: number;
}

/** 更新配置请求体 */
export interface UpdateConfigBody {
  updates?: Record<string, string>;
}

/**
 * 禁止通过配置页修改的键
 * @description 进程级系统变量 + DB_* 引导连接：后者只在 web/.env 生效，写库不会改变实际连接
 */
export const FORBIDDEN_KEYS = [
  'PATH', 'HOME', 'USER', 'SHELL',
  'DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME',
];

/**
 * 旧版 .env 模型配置键的前缀
 * @description 模型配置已全部迁到数据库 已有业务表（hp_ai_model_configs 表）；这里只保留前缀规则，
 *   用于挡住被手工写回 .env 的 LLM_* 键（尤其是 LLM_API_KEY 明文），不再维护具体键名清单
 */
export const LEGACY_LLM_KEY_PREFIX = 'LLM_';
