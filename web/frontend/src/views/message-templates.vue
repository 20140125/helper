<template>
  <page-layout :page-loading="pageLoading" :title="t.templates.pageTitle" :subtitle="t.templates.subtitle">
    <template-editor-card
      class="templates-editor"
      :title="selectedTypeLabel"
      :t="t"
      :can-edit="canEdit()"
      :saving="saving"
      :selector-fields="selectorFields"
      :selector-values="selectorValues"
      :content="editTemplateContent"
      :preview-html="previewContentHtml"
      :editor-ref="setEditorRef"
      @update:selector-values="selectorValues = $event"
      @update:content="onEditorChange"
      @save="handleSaveTemplate"
    />
  </page-layout>
</template>

<script setup lang="ts">
import { useMessageTemplatesModel } from '@/models/message-templates-model';
import PageLayout from '@/components/common/page-layout.vue';
import TemplateEditorCard from '@/components/message-templates/template-editor-card.vue';

const {
  t,
  previewContentHtml,
  editTemplateContent,
  pageLoading,
  selectorFields,
  selectorValues,
  selectedTypeLabel,
  canEdit,
  saving,
  handleSaveTemplate,
  setEditorRef,
  onEditorChange,
} = useMessageTemplatesModel();
</script>

<style scoped>
@import "@/styles/views/message-templates.css";
</style>
