<template>
  <page-layout :page-loading="pageLoading" :title="t.forbidden.pageTitle">
    <div class="forbidden-container">

      <!-- Icon -->
      <div class="forbidden-icon-wrap" :class="{ submitted: applySubmitted }">
        <t-icon :name="applySubmitted ? 'check-circle' : 'lock-on'" class="forbidden-icon" :class="{ submitted: applySubmitted }" />
      </div>

      <!-- Title -->
      <h2 class="forbidden-title">{{ applySubmitted ? t.forbidden.titleSubmitted : t.forbidden.titleText }}</h2>

      <!-- Description -->
      <p class="forbidden-desc">
        <template v-if="applySubmitted">{{ t.forbidden.descSubmitted }}</template>
        <template v-else-if="reason === 'api'">{{ t.forbidden.descApi }}</template>
        <template v-else>{{ t.forbidden.descRoute(fromPath) }}</template>
      </p>

      <!-- Admin contact -->
      <p v-if="adminEmail && !applySubmitted" class="forbidden-admin">
        {{ t.forbidden.admin }}<span class="forbidden-admin-email">{{ adminEmail }}</span>
      </p>

      <!-- Actions -->
      <div class="forbidden-actions">
        <t-button
          v-if="!applySubmitted"
          theme="primary"
          size="large"
          @click="applyPermission"
        >
          <template #icon><t-icon name="send" /></template>
          {{ t.forbidden.btnApply }}
        </t-button>
        <t-button variant="outline" size="large" @click="goBack">
          <template #icon><t-icon name="arrow-left" /></template>
          {{ t.forbidden.btnBack }}
        </t-button>
      </div>

      <!-- Source path hint -->
      <p v-if="fromPath && !applySubmitted" class="forbidden-from">
        {{ t.forbidden.fromLabel }}<span class="forbidden-from-path">{{ fromPath }}</span>
      </p>
    </div>
  </page-layout>
</template>

<script setup lang="ts">
import PageLayout from '@/components/common/page-layout.vue';
import { useForbiddenModel } from '@/models/forbidden-model';

const {
  pageLoading,
  fromPath,
  reason,
  adminEmail,
  applySubmitted,
  applyPermission,
  goBack,
  t,
} = useForbiddenModel();
</script>

<style scoped>
@import "@/styles/views/forbidden.css";
</style>
