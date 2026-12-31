<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.playground.pageTitle"
    :subtitle="t.playground.subtitle"
    :disable-anchor="true"
  >
    <!-- 主体布局 -->
    <div class="playground-layout">
      <!-- 左侧：JSON 编辑器 -->
      <playground-editor-panel
        :t="t"
        :templates="templates"
        :json-text="jsonText"
        :active-template-index="activeTemplateIndex"
        :can-edit="canEdit()"
        :is-adding-template="isAddingTemplate"
        :new-template-name="newTemplateName"
        @format-json="formatJson"
        @copy-json="copyJson"
        @save-template="saveTemplate"
        @apply-template="applyTemplate"
        @delete-template="deleteTemplate"
        @add-template="addTemplate"
        @cancel-add-template="cancelAddTemplate"
        @start-add-template="startAddTemplate"
        @editor-change="onEditorChange"
        @set-file-content-ref="setFileContentRef"
      />

      <!-- 右侧：表单预览（下方实时回显填写数据） -->
      <playground-preview-panel
        :t="t"
        v-model:form-data="formData"
        :parsed-fields="parsedFields"
        :is-json-valid="isJsonValid"
        :active-template-index="activeTemplateIndex"
        :label-align="labelAlign"
        :required-mark="requiredMark"
        :form-size="formSize"
        :show-colon="showColon"
        :formatted-form-data="formattedFormData"
        :permission-selection="permissionSelection"
        @reset-form="resetForm"
      />
    </div>
  </page-layout>
</template>

<script setup lang="ts">
import PageLayout from '@/components/common/page-layout.vue';
import PlaygroundEditorPanel from '@/components/playground-form/playground-editor-panel.vue';
import PlaygroundPreviewPanel from '@/components/playground-form/playground-preview-panel.vue';
import { useAutoFormPlaygroundModel } from '@/models/auto-form-playground-model';

const {
  t,
  setFileContentRef,
  templates,
  jsonText,
  formData,
  activeTemplateIndex,
  labelAlign,
  formSize,
  showColon,
  parsedFields,
  isJsonValid,
  formattedFormData,
  requiredMark,
  pageLoading,
  canEdit,
  applyTemplate,
  formatJson,
  resetForm,
  copyJson,
  saveTemplate,
  addTemplate,
  deleteTemplate,
  isAddingTemplate,
  newTemplateName,
  startAddTemplate,
  cancelAddTemplate,
  onEditorChange,
  permissionSelection,
} = useAutoFormPlaygroundModel();
</script>

<style scoped>
@import "@/styles/views/auto-form-playground.css";
</style>
