<template>
  <form-drawer
    v-model="drawerVisible"
    :t="t"
    :header="header"
    :mode="mode"
    :is-mobile="isMobile"
    @confirm="$emit('confirm')"
    @close="$emit('close')"
  >
    <auto-form
      :ref="setFormRef"
      v-model="formData"
      :fields="formFields"
    />

    <!-- 选择模板类型后展示该模板实际推送的内容（Markdown 渲染） -->
    <section v-if="showPreview" class="rule-form-preview">
      <div class="rule-form-preview__label">{{ t.common.preview }}</div>
      <div v-if="previewLoading" class="rule-form-preview__body rule-form-preview__body--hint">
        {{ t.common.loading }}
      </div>
      <div v-else-if="previewContent" class="rule-form-preview__body">
        <markdown-preview :t="t" :content="previewContent" />
      </div>
      <div v-else class="rule-form-preview__body rule-form-preview__body--hint">
        {{ t.messageTemplates.skillSuffix }}
      </div>
    </section>
  </form-drawer>
</template>

<script setup lang="ts">
import FormDrawer from '@/components/common/form-drawer.vue';
import AutoForm from '@/components/auto-form/index.vue';
import MarkdownPreview from '@/components/common/markdown-preview.vue';
import type { AutoFormField } from '@/types/auto-form';
import type { FormMode } from '@/constants/form';
import type { Locale } from '@/types/locale';

defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 抽屉标题 */
  header: string;
  /** 表单模式：Create=新增，Edit=编辑 */
  mode: FormMode;
  /** 是否为移动端 */
  isMobile: boolean;
  /** auto-form 字段配置 */
  formFields: AutoFormField[];
  /** 设置 auto-form ref 的回调 */
  setFormRef: (el: unknown) => void;
  /** 是否展示模板推送内容预览区 */
  showPreview?: boolean;
  /** 模板推送内容（占位符已替换为真实数据的 Markdown） */
  previewContent?: string;
  /** 模板预览加载状态 */
  previewLoading?: boolean;
}>();

/** 抽屉显示状态（v-model:visible，Vue 3.4+ defineModel 语法糖） */
const drawerVisible = defineModel<boolean>('visible', { required: true });
/** 表单数据（v-model:formData，Vue 3.4+ defineModel 语法糖） */
const formData = defineModel<Record<string, unknown>>('formData', { required: true });

defineEmits<{
  /** 确认提交 */
  (e: 'confirm'): void;
  /** 关闭抽屉 */
  (e: 'close'): void;
}>();
</script>

<style scoped>
@import "@/styles/components/rules/rule-form-drawer.css";
</style>
