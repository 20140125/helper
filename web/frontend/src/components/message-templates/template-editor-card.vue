<template>
  <card-panel :title="title" icon="edit" icon-theme="secondary" class="templates-card" full-height>
    <template #actions>
      <t-button
        v-if="canEdit"
        theme="primary"
        size="large"
        :loading="saving"
        :disabled="saving"
        @click="handleSave"
      >
        <template #icon><t-icon name="save" /></template>
        {{ t.templates.saveBtn }}
      </t-button>
    </template>

    <div class="edit-layout">
      <!-- 选择器区域 -->
      <div class="selector-area shrink-0">
        <auto-form
          v-model="selectorValues"
          :fields="selectorFields"
          layout="inline"
        />
      </div>

      <!-- 编辑区：复用通用 Markdown 编辑预览组件，预览优先使用后端渲染结果 -->
      <div class="edit-panel">
        <markdown-editor
          v-model="content"
          :ref="editorRef"
          :t="t"
          filename="template.md"
          :empty-content-text="t.templates.editorPlaceholder"
          :preview-html="previewHtml"
          editor-height="500px"
        />
      </div>
    </div>
  </card-panel>
</template>

<script setup lang="ts">
import AutoForm from '@/components/auto-form/index.vue';
import CardPanel from '@/components/common/card-panel.vue';
import MarkdownEditor from '@/components/common/markdown-editor.vue';
import type { Locale } from '@/types/locale';
import type { AutoFormField } from '@/types/auto-form';

withDefaults(defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 卡片标题 */
  title: string;
  /** 是否允许编辑（权限控制保存按钮） */
  canEdit: boolean;
  /** 选择器表单字段配置 */
  selectorFields: AutoFormField[];
  /** 设置编辑器 ref 的回调 */
  editorRef?: (el: unknown) => void;
  /** 后端 preview 接口渲染后的 HTML，传入后编辑卡片的预览页优先使用 */
  previewHtml?: string;
  /** 保存中标记，控制保存按钮 loading 与禁用 */
  saving?: boolean;
}>(), {
  /** 默认不传后端预览 HTML，由通用组件本地渲染 */
  previewHtml: '',
  saving: false,
});
const emit = defineEmits<{
  /** 保存模板 */
  (e: 'save'): void;
}>();

/** 选择器字段值（v-model:selectorValues，Vue 3.4+ defineModel 语法糖） */
const selectorValues = defineModel<Record<string, unknown>>('selectorValues', { required: true });
/** 编辑器内容（v-model:content，Vue 3.4+ defineModel 语法糖） */
const content = defineModel<string>('content', { required: true });

const handleSave = () => {
  emit('save');
};
</script>

<style scoped>
@import "@/styles/components/message-templates/template-editor-card.css";
</style>
