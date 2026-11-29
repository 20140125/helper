<template>
  <page-layout :page-loading="pageLoading" :title="t.apiManagement.pageTitle" :subtitle="t.apiManagement.apiPageSubtitle">
    <template #actions>
      <t-button
        v-if="canEdit()"
        theme="primary"
        size="large"
        @click="openCreateItem"
      >
        <template #icon><t-icon name="add" /></template>
        {{ t.apiManagement.createApiBtn }}
      </t-button>
    </template>

    <!-- 分类过滤 -->
    <div class="filter-bar">
      <t-select
        v-model="selectedCategoryId"
        :placeholder="t.apiManagement.filterAllCategories"
        clearable
        size="large"
        style="width: 200px;"
      >
        <t-option
          v-for="opt in categoryOptions"
          :key="opt.value"
          :value="opt.value"
          :label="opt.label"
        />
      </t-select>
      <t-button variant="outline" size="large" @click="loadItems(true)">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.common.refresh }}
      </t-button>
    </div>

    <!-- API 列表：按分类分组展示 -->
    <api-list-panel
      v-for="group in groupedItems"
      :key="group.category_id"
      :group="group"
      :api-columns="apiColumns"
      :category-name-map="categoryNameMap"
      :can-edit="canEdit()"
      @execute="openExecuteDrawer"
      @view-doc="openDocDrawer"
      @edit="openEditItem"
      @delete="removeItem"
      @toggle-enabled="({ itemKey, val }) => toggleItemEnabled(itemKey, val)"
    />

    <!-- 没有任何 API -->
    <card-panel
      v-if="groupedItems.length === 0"
      :title="t.apiManagement.apiListTitle"
      icon="api"
      icon-theme="primary"
    >
      <div
        class="flex flex-col items-center py-12"
        style="color: var(--text-muted);"
      >
        <t-icon name="api" size="40px" style="opacity: 0.3; margin-bottom: 12px;" />
        <p class="text-sm">{{ t.apiManagement.noApis }}</p>
      </div>
    </card-panel>

    <!-- API 条目抽屉 -->
    <form-drawer
      v-model="itemDrawerVisible"
      :header="editingItem ? t.apiManagement.editApiHeader : t.apiManagement.createApiHeader"
      :t="t"
      :mode="itemFormMode"
      :is-mobile="isMobile"
      :readonly="!canEdit()"
      @confirm="submitItemForm(itemFormData)"
      @close="closeItemDrawer"
    >
      <auto-form
        :ref="setItemFormRef"
        v-model="itemFormData"
        :fields="itemFormFields"
      >
        <template #content-doc_markdown>
          <markdown-editor
            v-model="itemFormData.doc_markdown"
            :t="t"
            filename="api-doc.md"
            :empty-content-text="t.apiManagement.docEmpty"
            editor-height="320px"
            :readonly="!canEdit()"
          >
            <template #toolbar-left>
              <t-popconfirm
                v-if="editingItem && canEdit() && hasExistingDoc"
                :content="t.apiManagement.aiOverwriteConfirm"
                @confirm="generateItemDoc(true)"
              >
                <t-button
                  variant="outline"
                  size="small"
                  theme="primary"
                  :loading="generatingDoc"
                  :disabled="generatingDoc"
                >
                  {{ generatingDoc ? t.apiManagement.aiGenerating : t.apiManagement.aiGenerateDocBtn }}
                </t-button>
              </t-popconfirm>
              <t-button
                v-else-if="editingItem && canEdit()"
                variant="outline"
                size="small"
                theme="primary"
                :loading="generatingDoc"
                :disabled="generatingDoc"
                @click="generateItemDoc(false)"
              >
                {{ generatingDoc ? t.apiManagement.aiGenerating : t.apiManagement.aiGenerateDocBtn }}
              </t-button>
            </template>
          </markdown-editor>
        </template>
      </auto-form>
    </form-drawer>

    <!-- API 执行抽屉 -->
    <form-drawer
      v-model="executeDrawerVisible"
      :t="t"
      :header="t.apiManagement.executeDrawerTitle"
      :confirm-text="t.apiManagement.executeSendBtn"
      :is-mobile="isMobile"
      :readonly="!canEdit()"
      @confirm="executeApi"
      @close="closeExecuteDrawer"
    >
      <api-execute-panel
        v-model:url="executeUrl"
        :executing-item="executingItem"
        :body-initial="executeBodyInitial"
        :headers="executeHeaders"
        :params="executeParams"
        :executing="executing"
        :result="executeResult"
        :error-message="executeError"
        :formatted-response-body="formattedResponseBody"
        :response-filename="responseFilename"
        :is-response-success="isResponseSuccess"
        @body-change="handleExecuteBodyChange"
        @add-header="addHeaderRow"
        @remove-header="removeHeaderRow"
        @add-param="addParamRow"
        @remove-param="removeParamRow"
        @execute="executeApi"
      />
    </form-drawer>

    <!-- API 使用说明文档抽屉（只读 Markdown 渲染） -->
    <form-drawer
      v-model="docDrawerVisible"
      :header="docDrawerTitle"
      :t="t"
      :is-mobile="isMobile"
      :readonly="true"
      desktop-size="60%"
      :show-header-close="true"
      @close="closeDocDrawer"
    >
      <div v-if="canEdit()" class="api-doc-toolbar">
        <t-button variant="outline" size="small" @click="editDocFromDrawer">
          <template #icon><t-icon name="edit" /></template>
          {{ t.apiManagement.docEditBtn }}
        </t-button>
      </div>
      <div class="api-doc-body">
        <markdown-preview v-if="docContent.trim()" :t="t" :content="docContent" />
        <div v-else class="api-doc-empty">
          <t-icon name="file-copy" size="32px" style="opacity: 0.35;" />
          <p>{{ t.apiManagement.docEmpty }}</p>
        </div>
      </div>
    </form-drawer>
  </page-layout>
</template>

<script setup lang="ts">
import { useApiManagementModel } from '@/models/api-management-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import AutoForm from '@/components/auto-form/index.vue';
import ApiListPanel from '@/components/api-management/api-list-panel.vue';
import ApiExecutePanel from '@/components/api-management/api-execute-panel.vue';
import MarkdownPreview from '@/components/common/markdown-preview.vue';
import MarkdownEditor from '@/components/common/markdown-editor.vue';

const {
  t,
  pageLoading,
  isMobile,
  canEdit,
  categoryOptions,
  categoryNameMap,
  groupedItems,
  selectedCategoryId,
  itemDrawerVisible,
  editingItem,
  itemFormMode,
  itemFormData,
  generatingDoc,
  hasExistingDoc,
  generateItemDoc,
  setItemFormRef,
  loadItems,
  openCreateItem,
  openEditItem,
  closeItemDrawer,
  submitItemForm,
  removeItem,
  toggleItemEnabled,
  executingItem,
  executeDrawerVisible,
  executing,
  executeUrl,
  executeBodyInitial,
  handleExecuteBodyChange,
  executeHeaders,
  executeParams,
  executeResult,
  executeError,
  formattedResponseBody,
  responseFilename,
  isResponseSuccess,
  openExecuteDrawer,
  closeExecuteDrawer,
  docDrawerVisible,
  docDrawerTitle,
  docContent,
  openDocDrawer,
  closeDocDrawer,
  editDocFromDrawer,
  addHeaderRow,
  removeHeaderRow,
  addParamRow,
  removeParamRow,
  executeApi,
  apiColumns,
  itemFormFields,
} = useApiManagementModel();
</script>

<style scoped>
@import "@/styles/common.css";

.api-doc-toolbar {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 12px;
}

.api-doc-body {
  min-height: 60vh;
  max-height: 72vh;
  overflow: auto;
  padding: 4px 8px;
}

.api-doc-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  color: var(--text-muted);
  font-size: 13px;
}
</style>