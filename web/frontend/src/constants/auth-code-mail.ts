/**
 * 登录验证码邮件表单默认值
 * @description 与 32 号种子 / 后端 AUTH_CODE_MAIL_DEFAULTS 保持一致，空值按这些值回退
 */
export const AUTH_CODE_MAIL_FORM_DEFAULTS: Record<string, string> = {
  AUTH_CODE_MAIL_SUBJECT: '【智能提醒管理平台】登录验证码',
  AUTH_CODE_MAIL_BRAND: '智能提醒管理平台',
  AUTH_CODE_MAIL_SUBTITLE: '登录验证码',
  AUTH_CODE_MAIL_CODE_LABEL: '您的登录验证码为',
  AUTH_CODE_MAIL_EXPIRY_HINT: '验证码 {minutes} 分钟内有效，请勿泄露给他人',
  AUTH_CODE_MAIL_CODE_COLOR: '#2563eb',
  AUTH_CODE_TTL_MINUTES: '5',
};

/** 预览用的示例验证码（不写入配置、不落库） */
export const AUTH_CODE_MAIL_SAMPLE_CODE = '291760';

/** 验证码颜色格式 */
export const AUTH_CODE_MAIL_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
