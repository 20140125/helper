<template>
  <t-dialog
    :visible="visible"
    :close-btn="false"
    :close-on-overlay-click="false"
    :close-on-esc-keydown="false"
    :footer="false"
    :header="false"
    width="480px"
    attach="body"
    class="login-dialog"
  >
    <div class="login-card">
      <!-- 顶部 logo + 标题 -->
      <div class="login-card__hero">
        <div class="login-card__icon-wrap">
          <t-icon name="notification" size="28px" />
        </div>
        <span class="login-card__wordmark">{{ t.brand.wordmark }}</span>
        <h2 class="login-card__title">{{ t.login.appName }}</h2>
        <p class="login-card__tagline">{{ t.brand.tagline }}</p>
        <p class="login-card__desc">{{ t.login.desc }}</p>
      </div>

      <!-- 表单 -->
      <t-form
        :ref="registerFormRef"
        :data="formData"
        :rules="rules"
        label-align="top"
        class="login-form flex-col flex"
        @submit="handleFormSubmit"
      >
        <!-- 邮箱 -->
        <t-form-item name="email" class="login-form__item">
          <t-input
            v-model="email"
            size="large"
            :placeholder="t.login.emailPlaceholder"
            autocomplete="email"
            clearable
            class="login-form__input"
          >
            <template #prefix-icon>
              <t-icon name="mail" />
            </template>
          </t-input>
        </t-form-item>

        <!-- 验证码 -->
        <t-form-item name="code" class="login-form__item">
          <div class="login-form__code-row">
            <t-input
              v-model="code"
              :placeholder="t.login.codePlaceholder"
              maxlength="6"
              size="large"
              autocomplete="one-time-code"
              class="login-form__input"
              @enter="emit('verify')"
            >
              <template #prefix-icon>
                <t-icon name="lock-on" />
              </template>
            </t-input>
            <t-button
              variant="outline"
              size="large"
              :disabled="sendDisabled"
              :loading="sendLoading"
              class="login-form__send-btn"
              @click="emit('send-code')"
            >
              {{ sendBtnText }}
            </t-button>
          </div>
        </t-form-item>

        <!-- 发送成功提示 -->
        <div v-if="sendSuccess" class="login-form__send-success">
          <t-icon name="check-circle-filled" size="14px" />
          <span>{{ t.login.sendSuccess }}</span>
        </div>

        <!-- 登录按钮 -->
        <t-form-item class="login-form__item login-form__item--submit">
          <t-button
            theme="primary"
            type="submit"
            block
            size="large"
            :loading="verifyLoading"
            class="login-form__submit-btn"
          >
            {{ t.login.loginBtn }}
          </t-button>
        </t-form-item>
      </t-form>
    </div>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { FormInstanceFunctions, FormRules } from 'tdesign-vue-next';
import type { Locale } from '@/types/locale';

defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 是否显示弹框 */
  visible: boolean;
  /** 发送按钮 loading 状态 */
  sendLoading: boolean;
  /** 验证按钮 loading 状态 */
  verifyLoading: boolean;
  /** 验证码发送成功提示 */
  sendSuccess: boolean;
  /** 发送按钮是否禁用 */
  sendDisabled: boolean;
  /** 发送按钮文字 */
  sendBtnText: string;
  /** 表单校验规则（由 model 提供） */
  rules: FormRules;
  /** 将 formRef 注册回 model（由 model 提供） */
  registerFormRef: (instance: FormInstanceFunctions | undefined) => void;
}>();

/** 邮箱双向绑定（v-model:email，Vue 3.4+ defineModel 语法糖） */
const email = defineModel<string>('email', { required: true });
/** 验证码双向绑定（v-model:code，Vue 3.4+ defineModel 语法糖） */
const code = defineModel<string>('code', { required: true });

const emit = defineEmits<{
  /** 点击发送验证码按钮 */
  (e: 'send-code'): void;
  /** 提交登录（验证码校验） */
  (e: 'verify'): void;
}>();

/** 传给 t-form 的响应式 data（读取 v-model 值） */
const formData = computed(() => ({
  email: email.value,
  code: code.value,
}));

/** t-form submit 事件（type="submit" 触发），校验通过后 emit('verify') */
const handleFormSubmit = ({ validateResult }: { validateResult: boolean | Record<string, unknown> }): void => {
  if (validateResult === true) {
    emit('verify');
  }
};
</script>

<style scoped>
@import "@/styles/components/layout/login-dialog.css";
</style>
