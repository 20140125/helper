<template>
  <div class="auth-code-mail-preview">
    <div class="auth-code-mail-preview__header">
      <span class="auth-code-mail-preview__title">{{ t.config.authCodeMailPreview }}</span>
      <span class="u-hint-text">{{ t.config.authCodeMailPreviewHint }}</span>
    </div>

    <div class="auth-code-mail-preview__subject">
      <span class="auth-code-mail-preview__label">{{ t.config.authCodeMailPreviewSubject }}</span>
      <span>{{ subject }}</span>
    </div>

    <div class="auth-code-mail-preview__mail">
      <h2 class="auth-code-mail-preview__brand">{{ brand }}</h2>
      <p class="auth-code-mail-preview__subtitle">{{ subtitle }}</p>
      <div class="auth-code-mail-preview__card">
        <p class="auth-code-mail-preview__code-label">{{ codeLabel }}</p>
        <div class="auth-code-mail-preview__code" :style="{ color: codeColor }">
          {{ AUTH_CODE_MAIL_SAMPLE_CODE }}
        </div>
        <p class="auth-code-mail-preview__expiry">{{ expiryHint }}</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import {
  AUTH_CODE_MAIL_COLOR_PATTERN,
  AUTH_CODE_MAIL_FORM_DEFAULTS,
  AUTH_CODE_MAIL_SAMPLE_CODE,
} from '@/constants/auth-code-mail';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 文案集合 */
  t: Locale;
  /** 编辑中的登录验证码邮件配置表单（热值） */
  form: Record<string, unknown>;
}>();

/** 读取表单值，留空时回退到默认值 */
const pick = (key: string): string =>
  String(props.form[key] ?? '').trim() || AUTH_CODE_MAIL_FORM_DEFAULTS[key];

/** 有效分钟数（1-60，非法值回退 5） */
const ttlMinutes = computed((): string => {
  const value = Number(pick('AUTH_CODE_TTL_MINUTES'));
  return Number.isFinite(value) && value >= 1 && value <= 60
    ? String(Math.floor(value))
    : AUTH_CODE_MAIL_FORM_DEFAULTS.AUTH_CODE_TTL_MINUTES;
});

/** 邮件主题 */
const subject = computed((): string => pick('AUTH_CODE_MAIL_SUBJECT'));

/** 邮件标题（品牌名） */
const brand = computed((): string => pick('AUTH_CODE_MAIL_BRAND'));

/** 副标题 */
const subtitle = computed((): string => pick('AUTH_CODE_MAIL_SUBTITLE'));

/** 验证码提示语 */
const codeLabel = computed((): string => pick('AUTH_CODE_MAIL_CODE_LABEL'));

/** 有效期提示语（{minutes} 跟随有效期字段实时替换） */
const expiryHint = computed((): string =>
  pick('AUTH_CODE_MAIL_EXPIRY_HINT').replace(/\{minutes\}/g, ttlMinutes.value));

/** 验证码颜色（仅接受 #RRGGBB，避免非法 CSS 注入） */
const codeColor = computed((): string => {
  const color = pick('AUTH_CODE_MAIL_CODE_COLOR');
  return AUTH_CODE_MAIL_COLOR_PATTERN.test(color)
    ? color
    : AUTH_CODE_MAIL_FORM_DEFAULTS.AUTH_CODE_MAIL_CODE_COLOR;
});
</script>

<style scoped>
@import "@/styles/components/config/auth-code-mail-preview.css";
</style>
