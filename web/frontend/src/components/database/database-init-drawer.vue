<template>
  <form-drawer
    v-model="visibleModel"
    :t="t"
    :header="t.database.initHeader"
    :mode="FormMode.Create"
    :is-mobile="isMobile"
    :loading="loading || backupChecking"
    :confirm-text="t.database.initConfirmBtn"
    @confirm="emit('confirm')"
    @close="emit('close')"
  >
    <t-alert theme="error" :message="t.database.initWarning" />
    <t-alert v-if="backupChecking" theme="info" :message="t.common.loading" />
    <t-alert v-else-if="backupError" theme="error" :message="t.common.operationFailedRetry" />
    <t-alert v-else-if="!backupReady" theme="warning" :message="t.database.initBackupRequired" />
    <t-alert v-else theme="success" :message="t.database.initBackupReady" />
    <p class="db-init-help">{{ impact }}</p>
    <p class="db-init-help">{{ t.database.initConfirmHelp(databaseName) }}</p>
    <auto-form v-model="formModel" :fields="fields" />
  </form-drawer>
</template>

<script setup lang="ts">
import FormDrawer from '@/components/common/form-drawer.vue';
import AutoForm from '@/components/auto-form/index.vue';
import { FormMode } from '@/constants/form';
import type { AutoFormField } from '@/types/auto-form';
import type { Locale } from '@/types/locale';

defineProps<{
  /** i18n 文案集合 */
  t: Locale;
  /** 初始化确认表单字段 */
  fields: AutoFormField[];
  /** 当前数据库名（用于提示用户输入） */
  databaseName: string;
  /** 初始化影响面摘要（表数、行数、体积） */
  impact: string;
  /** 后端推导的近期成功备份状态 */
  backupReady: boolean;
  /** 备份状态查询中标记 */
  backupChecking: boolean;
  /** 备份状态查询失败标记 */
  backupError: boolean;
  /** 是否为移动端 */
  isMobile: boolean;
  /** 初始化提交中标记 */
  loading: boolean;
}>();

const emit = defineEmits<{
  /** 点击确认初始化 */
  (e: 'confirm'): void;
  /** 关闭抽屉 */
  (e: 'close'): void;
}>();

/** 抽屉显示状态（v-model:visible，Vue 3.4+ defineModel 语法糖） */
const visibleModel = defineModel<boolean>('visible', { required: true });

/** 确认表单数据（v-model:formData，Vue 3.4+ defineModel 语法糖） */
const formModel = defineModel<Record<string, unknown>>('formData', { required: true });
</script>

<style scoped>
@import "@/styles/components/database/database-init-drawer.css";
</style>
