import { readEnvConfigMap } from '@/utils/env-config';
import { AUTH_CODE_MAIL_DEFAULTS } from '@/types/auth-code-mail';
import type { AuthCodeMailConfig } from '@/types/auth-code-mail';

/** 十六进制颜色格式 */
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

/**
 * 转义 HTML 特殊字符
 * @param {string} value - 原始文本
 * @returns {string} 可安全嵌入 HTML 的文本
 * @description 配置值由管理员编辑，插入邮件 HTML 前必须转义，避免注入标签
 */
const escapeHtml = (value: string): string => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

/**
 * 把配置项扁平表解析为验证码邮件配置
 * @param {Record<string, string>} map - hp_env_config 的键值对
 * @returns {AuthCodeMailConfig} 补齐默认值后的配置
 * @description 空值一律回退到默认值，颜色与有效期做格式校验，避免脏配置导致邮件异常
 */
export const resolveAuthCodeMailConfig = (map: Record<string, string>): AuthCodeMailConfig => {
  const pick = (key: keyof typeof AUTH_CODE_MAIL_DEFAULTS): string =>
    (map[key] ?? '').trim() || AUTH_CODE_MAIL_DEFAULTS[key];
  const color = pick('AUTH_CODE_MAIL_CODE_COLOR');
  const ttl = Number(pick('AUTH_CODE_TTL_MINUTES'));
  return {
    subject: pick('AUTH_CODE_MAIL_SUBJECT'),
    brand: pick('AUTH_CODE_MAIL_BRAND'),
    subtitle: pick('AUTH_CODE_MAIL_SUBTITLE'),
    codeLabel: pick('AUTH_CODE_MAIL_CODE_LABEL'),
    expiryHint: pick('AUTH_CODE_MAIL_EXPIRY_HINT').replace(/\{minutes\}/g, String(
      Number.isFinite(ttl) && ttl >= 1 && ttl <= 60 ? Math.floor(ttl) : 5,
    )),
    codeColor: COLOR_PATTERN.test(color) ? color : AUTH_CODE_MAIL_DEFAULTS.AUTH_CODE_MAIL_CODE_COLOR,
    ttlMinutes: Number.isFinite(ttl) && ttl >= 1 && ttl <= 60
      ? Math.floor(ttl)
      : Number(AUTH_CODE_MAIL_DEFAULTS.AUTH_CODE_TTL_MINUTES),
  };
};

/**
 * 读取登录验证码邮件配置
 * @returns {Promise<AuthCodeMailConfig>} 当前数据库配置
 * @description 每次发信直接查库，配置页保存后无需重启即刻生效；数据库不可用时使用默认值
 */
export const getAuthCodeMailConfig = async (): Promise<AuthCodeMailConfig> => {
  try {
    return resolveAuthCodeMailConfig(await readEnvConfigMap());
  } catch {
    return resolveAuthCodeMailConfig({});
  }
};

/**
 * 构建登录验证码邮件主题
 * @param {AuthCodeMailConfig} config - 邮件配置
 * @returns {string} 邮件主题
 */
export const buildAuthCodeMailSubject = (config: AuthCodeMailConfig): string => config.subject;

/**
 * 构建登录验证码邮件 HTML 内容
 * @param {string} code - 6 位验证码
 * @param {AuthCodeMailConfig} config - 邮件配置
 * @returns {string} 完整的 HTML 邮件正文
 * @description 文案、主题色与有效期提示全部来自 hp_env_config，避免在路由层硬编码 HTML
 */
export const buildAuthCodeMailHtml = (code: string, config: AuthCodeMailConfig): string => `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px; background: #f8f9fa; border-radius: 12px;">
          <h2 style="color: #1a1a1a; margin: 0 0 8px;">${escapeHtml(config.brand)}</h2>
          <p style="color: #666; margin: 0 0 24px; font-size: 14px;">${escapeHtml(config.subtitle)}</p>
          <div style="background: #fff; border-radius: 8px; padding: 24px; text-align: center; border: 1px solid #e5e7eb;">
            <p style="color: #666; font-size: 14px; margin: 0 0 12px;">${escapeHtml(config.codeLabel)}</p>
            <div style="font-size: 36px; font-weight: 700; letter-spacing: 8px; color: ${config.codeColor}; font-family: monospace;">${escapeHtml(code)}</div>
            <p style="color: #999; font-size: 12px; margin: 16px 0 0;">${escapeHtml(config.expiryHint)}</p>
          </div>
        </div>
      `;
