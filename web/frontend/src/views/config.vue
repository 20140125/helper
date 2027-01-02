<template>
  <page-layout :page-loading="pageLoading" :title="t.config.pageTitle" :subtitle="t.config.subtitle">
    <div class="config-flow">
      <div
        v-for="(column, columnIndex) in sectionColumns"
        :key="columnIndex"
        :ref="getColumnRef(columnIndex)"
        class="config-column"
      >
        <config-section-card
          v-for="section in column"
          :key="section.key"
          :data-section-key="section.key"
          :title="section.title"
          :icon="section.icon"
          :icon-color="section.iconColor"
          :bar-color="section.barColor"
          draggable
          :drag-hint="t.config.dragSortHint"
        >
          <template #actions>
            <!-- Webhook card 操作按钮 -->
            <template v-if="section.key === 'webhook'">
              <t-button v-if="canEdit('webhook:view')" theme="primary" size="large" @click="startAddWebhook">
                <template #icon><t-icon name="add" /></template>
                {{ t.config.addWebhook }}
              </t-button>
            </template>

            <!-- 普通 section card 操作按钮（系统背景卡片自带上传 / 清除，不渲染编辑态） -->
            <template v-else-if="section.key !== 'background'">
              <template v-if="editingKey === section.key">
                <t-button variant="outline" size="large" @click="cancelEdit(section.key)">
                  <template #icon><t-icon name="close" /></template>
                  {{ t.common.cancel }}
                </t-button>
                <t-button v-if="canEdit('config:view')" theme="primary" size="large" @click="handleSaveWithValidate(section.key)">
                  <template #icon><t-icon name="check" /></template>
                  {{ t.common.save }}
                </t-button>
              </template>
              <template v-else>
                <t-button v-if="canEdit('config:view')" theme="primary" size="large" @click="toggleEdit(section.key)">
                  <template #icon><t-icon name="edit" /></template>
                  {{ t.common.edit }}
                </t-button>
              </template>
            </template>
          </template>

          <!-- Webhook 内容 -->
          <webhook-section
            v-if="section.key === 'webhook'"
            :t="t"
            :webhooks-store="webhooksStore"
            :editing-webhook-id="editingWebhookId"
            :is-adding-webhook="isAddingWebhook"
            :webhook-inline-form="webhookInlineForm"
            :fields="section.fields"
            :can-edit="canEdit('webhook:view')"
            @edit-webhook="startEditWebhook"
            @update:webhook-form="(val) => (webhookInlineForm = val as ConfigWebHook)"
            @set-webhook-form-ref="setWebhookFormRef"
            @cancel-webhook="cancelWebhookInline"
            @submit-webhook="submitWebhookInline"
          />

          <!-- 系统背景上传卡片：按登录用户隔离，能进入本页即可修改自己的背景 -->
          <background-section
            v-else-if="section.key === 'background'"
            :t="t"
            :can-edit="true"
          />

          <!-- 普通 section auto-form 内容 -->
          <template v-else-if="section.form">
            <auto-form
              :ref="(el) => setSectionFormRef(section.key, el)"
              :model-value="section.form.value"
              :fields="section.fields"
              :disabled="editingKey !== section.key"
              @update:model-value="(val) => (section.form!.value = val)"
            >
              <!-- 生日列表：用结构化行编辑器替换原始串文本框，底层仍读写 BIRTHDAY_LIST -->
              <template #content-BIRTHDAY_LIST="{ value }">
                <birthday-list-editor
                  :model-value="String(value ?? '')"
                  :disabled="editingKey !== 'birthday'"
                  :show-errors="birthdayShowErrors"
                  @update:model-value="setBirthdayList"
                />
              </template>
              <!-- 天气城市：只替换控件，label / 宽度 / 必填星号由 auto-form 统一渲染，保证与同卡片字段对齐 -->
              <template #content-WEATHER_CITY_NAME>
                <city-area-search
                  :t="t"
                  :value="String(weatherForm.WEATHER_CITY_NAME ?? '')"
                  :path="String(weatherForm.WEATHER_CITY_AREA_PATH ?? '')"
                  :disabled="editingKey !== section.key"
                  @select="applyCityAreaSelection"
                />
              </template>
            </auto-form>
          </template>

          <!-- 登录验证码邮件：编辑中的表单值实时驱动邮件预览 -->
          <auth-code-mail-preview
            v-if="section.key === 'authCodeMail'"
            :t="t"
            :form="authCodeMailForm"
          />
        </config-section-card>
      </div>
    </div>
    <runtime-data-overview
      :t="t"
      :entries="runtimeOverviewEntries"
      :items="runtimeOverviewItems"
      :can-edit="canEdit('config:edit')"
      :save-data="saveRuntimeData"
    />
  </page-layout>
</template>

<script setup lang="ts">
import { useConfigModel } from '@/models/config-model';
import type { ConfigWebHook } from '@/types/config';
import PageLayout from '@/components/common/page-layout.vue';
import ConfigSectionCard from '@/components/config/config-section-card.vue';
import AutoForm from '@/components/auto-form/index.vue';
import WebhookSection from '@/components/config/webhook-section.vue';
import BackgroundSection from '@/components/config/background-section.vue';
import AuthCodeMailPreview from '@/components/config/auth-code-mail-preview.vue';
import CityAreaSearch from '@/components/config/city-area-search.vue';
import BirthdayListEditor from '@/components/config/birthday-list-editor.vue';
import RuntimeDataOverview from '@/components/config/runtime-data-overview.vue';

const {
  t,
  pageLoading,
  authCodeMailForm,
  weatherForm,
  birthdayShowErrors,
  editingKey,
  sectionColumns,
  runtimeOverviewEntries,
  runtimeOverviewItems,
  getColumnRef,
  canEdit,
  setSectionFormRef,
  setBirthdayList,
  applyCityAreaSelection,
  handleSaveWithValidate,
  saveRuntimeData,
  toggleEdit,
  cancelEdit,
  webhooksStore,
  editingWebhookId,
  isAddingWebhook,
  webhookInlineForm,
  startAddWebhook,
  startEditWebhook,
  cancelWebhookInline,
  submitWebhookInline,
  setWebhookFormRef,
} = useConfigModel();
</script>

<style scoped>
@import "@/styles/views/config.css";
</style>
