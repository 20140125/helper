<template>
  <form-drawer
    v-model="visible"
    :t="t"
    :header="t.permissionRequests.rejectDialogHeader"
    :confirm-text="t.permissionRequests.rejectConfirmBtn"
    :loading="rejectSubmitting"
    @confirm="$emit('confirm')"
    @close="$emit('close')"
  >
    <div class="reject-body">
      <!-- 目标信息卡：展示"谁申请了哪个页面" -->
      <div class="reject-target-card">
        <div class="reject-target-avatar">
          <t-icon name="user-circle" size="22px" />
        </div>
        <div class="reject-target-main">
          <div class="reject-target-email">{{ rejectTarget?.email ?? '—' }}</div>
          <div class="reject-target-path">
            <t-icon name="link" size="12px" />
            <code>{{ rejectTarget?.fromPath ?? '—' }}</code>
          </div>
        </div>
      </div>

      <!-- 温馨提示条 -->
      <div class="reject-hint">
        <t-icon name="info-circle-filled" size="16px" class="reject-hint-icon" />
        <div class="reject-hint-text">
          <div class="reject-hint-title">{{ t.permissionRequests.rejectHintTitle }}</div>
          <div class="reject-hint-desc">{{ t.permissionRequests.rejectHintEmail }}</div>
        </div>
      </div>

      <!-- 拒绝理由 -->
      <div class="reject-field flex flex-col gap-2">
        <div class="reject-field-label">
          <span>{{ t.permissionRequests.rejectReasonLabel }}</span>
          <span class="reject-field-optional">{{ t.permissionRequests.rejectReasonOptional }}</span>
        </div>
        <t-textarea
          v-model="rejectReason"
          :placeholder="t.permissionRequests.rejectReasonPlaceholder"
          :maxlength="200"
          :autosize="{ minRows: 4, maxRows: 8 }"
        />
      </div>
    </div>
  </form-drawer>
</template>

<script setup lang="ts">
import FormDrawer from '@/components/common/form-drawer.vue';
import type { PermissionRequestItem } from '@/types/permission-request';
import type { Locale } from '@/types/locale';

defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 当前拒绝目标（包含申请人邮箱与来源路径），未选中时为 null */
  rejectTarget: PermissionRequestItem | null;
  /** 提交中状态，控制按钮 loading */
  rejectSubmitting: boolean;
}>();

defineEmits<{
  /** 确认提交拒绝 */
  (e: 'confirm'): void;
  /** 关闭抽屉 */
  (e: 'close'): void;
}>();

/** 抽屉显示状态（v-model:visible，Vue 3.4+ defineModel 语法糖） */
const visible = defineModel<boolean>('visible', { required: true });
/** 拒绝理由（v-model:rejectReason，Vue 3.4+ defineModel 语法糖） */
const rejectReason = defineModel<string>('rejectReason', { required: true });

</script>

<style scoped>
@import "@/styles/components/permission-requests/reject-form-drawer.css";
</style>
