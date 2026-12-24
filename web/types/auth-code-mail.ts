/**
 * 登录验证码邮件配置
 * @description 由 hp_env_config 提供，保存后下一次发送立即生效；空值回退到下面的默认值
 */
export interface AuthCodeMailConfig {
  /** 邮件主题 */
  subject: string;
  /** 邮件标题（品牌名） */
  brand: string;
  /** 标题下方副标题 */
  subtitle: string;
  /** 验证码卡片内提示语 */
  codeLabel: string;
  /** 有效期提示语，支持 {minutes} 占位符 */
  expiryHint: string;
  /** 验证码颜色（#RRGGBB） */
  codeColor: string;
  /** 验证码有效分钟数（1-60） */
  ttlMinutes: number;
}

/**
 * 登录验证码邮件配置项键名与默认值
 * @description 32 号种子与「系统配置 → 登录验证码邮件」表单的默认值以此为准
 */
export const AUTH_CODE_MAIL_DEFAULTS = {
  AUTH_CODE_MAIL_SUBJECT: '【智能提醒管理平台】登录验证码',
  AUTH_CODE_MAIL_BRAND: '智能提醒管理平台',
  AUTH_CODE_MAIL_SUBTITLE: '登录验证码',
  AUTH_CODE_MAIL_CODE_LABEL: '您的登录验证码为',
  AUTH_CODE_MAIL_EXPIRY_HINT: '验证码 {minutes} 分钟内有效，请勿泄露给他人',
  AUTH_CODE_MAIL_CODE_COLOR: '#2563eb',
  AUTH_CODE_TTL_MINUTES: '5',
} as const;

/** 登录验证码邮件配置项键名 */
export type AuthCodeMailConfigKey = keyof typeof AUTH_CODE_MAIL_DEFAULTS;
