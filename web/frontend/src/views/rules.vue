<template>
  <page-layout :page-loading="pageLoading" :title="t.rules.pageTitle" :subtitle="t.rules.subtitle">
    <template #actions>
      <t-button v-if="canEdit()" theme="primary" size="large" @click="openCreate">
        <template #icon><t-icon name="add" /></template>
        {{ t.rules.createBtn }}
      </t-button>
    </template>

    <!-- 规则类型说明 -->
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
      <div
        v-for="type in ruleTypes"
        :key="type.value"
        class="rule-type-card"
      >
        <div class="rule-type-card__top-line" />
        <div class="flex items-center gap-2 mb-1.5">
          <span class="rule-type-card__icon">{{ type.icon }}</span>
          <span class="text-sm font-semibold" style="color: var(--text-primary);">{{ type.label }}</span>
        </div>
        <p class="text-xs" style="color: var(--text-muted);">{{ type.desc }}</p>
      </div>
    </div>

    <!-- 规则列表 -->
    <card-panel :title="t.rules.listTitle"
      icon="filter"
      icon-theme="secondary"
    >
      <template #title-extra>
        <span class="text-sm" style="color: var(--text-muted);">{{ t.rules.count(rulesStore.rules.length) }}</span>
        <span v-if="canEdit()" class="text-xs ml-3" style="color: var(--text-muted); opacity: 0.8;">
          {{ t.rules.dragSortHint }}
        </span>
      </template>
      <template #actions>
        <t-button variant="outline" size="large" @click="rulesStore.fetchRules(true)">
          <template #icon><t-icon name="refresh" /></template>
          {{ t.common.refresh }}
        </t-button>
      </template>

      <!-- 空状态 -->
      <empty-state
        v-if="rulesStore.rules.length === 0"
        class="card-body"
        icon="list"
        :text="t.rules.noRules"
      />

      <!-- 规则卡片网格（挂载后由 Model 初始化 Sortable 实现拖拽排序） -->
      <div v-else :ref="setGridRef" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <rule-card
          v-for="rule in rulesStore.rules"
          :key="rule.id"
          :t="t"
          :icon="typeIcon[rule.type]"
          :name="rule.name"
          :tag-label="typeLabel[rule.type]"
          :tag-theme="typeTheme[rule.type]"
          :enabled="rule.enabled"
          :disabled="!rule.enabled"
          :condition="formatCondition(rule.type, rule.condition)"
          :time="rule.time || '09:00'"
          :message="rule.message"
          :custom-content="!!rule.custom_content"
          :template-label="!rule.custom_content ? templateNameMap[rule.template_id!] || '' : ''"
          :webhook-count="(rule.webhookIds || []).length"
          :created-at="rule.created_at"
          :updated-at="rule.updated_at"
          :executed-today="isExecutedToday(rule)"
          :last-triggered-at="rule.lastTriggeredAt"
          :testing="testingId === rule.id"
          :result="testResults[rule.id]"
          :show-actions="canEdit()"
          @toggle="(val: boolean) => toggleRule(rule.id, val)"
          @detail="openDetail(rule)"
          @test="testRuleRun(rule.id)"
          @edit="openEdit(rule)"
          @delete="rulesStore.removeRule(rule.id)"
          @clear-result="clearTestResult(rule.id)"
        />
      </div>
    </card-panel>

    <!-- 新建/编辑抽屉 -->
    <rule-form-drawer
      v-model:visible="ruleDrawerVisible"
      v-model:form-data="ruleFormData"
      :header="ruleDrawerHeader"
      :t="t"
      :mode="ruleFormMode"
      :is-mobile="isMobile"
      :form-fields="ruleFormFields"
      :set-form-ref="setRuleFormRef"
      :show-preview="showFormPreview"
      :preview-content="formPreviewContent"
      :preview-loading="formPreviewLoading"
      @confirm="submitForm"
      @close="closeDrawer"
    />

    <!-- 规则详情抽屉：点击卡片空白处打开，卡片内按钮/开关不冒泡 -->
    <form-drawer
      v-model="detailDrawerVisible"
      :t="t"
      :header="detailRule?.name ?? ''"
      :footer="false"
      :close-on-overlay-click="true"
      @close="closeDetail"
    >
      <div v-if="detailRule" class="rule-detail">
        <div class="rule-detail__hero">
          <div class="u-section-head">
            <h2 class="rule-detail__title">{{ detailRule.name }}</h2>
            <div class="rule-detail__tags">
              <t-tag size="small" variant="light" shape="round" :theme="isExecutedToday(detailRule) ? 'success' : 'default'">
                {{ isExecutedToday(detailRule) ? t.rules.executedToday : t.rules.notExecutedToday }}
              </t-tag>
              <t-tag size="small" variant="light" shape="round" :theme="typeTheme[detailRule.type]">
                {{ typeLabel[detailRule.type] }}
              </t-tag>
            </div>
          </div>
          <div class="rule-detail__chips">
            <span class="rule-detail__chip">{{ typeIcon[detailRule.type] }}</span>
            <span class="rule-detail__chip">{{ formatCondition(detailRule.type, detailRule.condition) }}</span>
            <span class="rule-detail__chip">{{ detailRule.time }}</span>
          </div>
        </div>

        <div class="rule-detail__grid">
          <div v-for="row in detailRows" :key="row.label" class="rule-detail__row min-w-0">
            <span class="rule-detail__label">{{ row.label }}</span>
            <span class="rule-detail__value">{{ row.value }}</span>
          </div>
        </div>

        <!-- 执行内容：当天实际推送出去的正文 -->
        <section class="rule-detail__section min-w-0">
          <div class="rule-detail__content-head">
            <div class="rule-detail__label">{{ t.playground.schema.ruleMessageLabel }}</div>
            <span v-if="detailContentPushedAt" class="rule-detail__content-time">{{ detailContentPushedAt }}</span>
          </div>
          <div v-if="detailContentLoading" class="rule-detail__content rule-detail__content--hint">{{ t.common.loading }}</div>
          <div v-else-if="detailContent" class="rule-detail__content rule-detail__content--md">
            <markdown-preview :t="t" :content="detailContent" />
          </div>
          <div v-else class="rule-detail__content rule-detail__content--hint">{{ t.rules.noContentHint }}</div>
        </section>
      </div>
    </form-drawer>
  </page-layout>
</template>

<script setup lang="ts">
import { useRulesModel } from '@/models/rules-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import EmptyState from '@/components/common/empty-state.vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import MarkdownPreview from '@/components/common/markdown-preview.vue';
import RuleCard from '@/components/rules/rule-card.vue';
import RuleFormDrawer from '@/components/rules/rule-form-drawer.vue';

const {
  t,
  rulesStore,
  canEdit,
  ruleDrawerVisible,
  ruleFormData,
  ruleDrawerHeader,
  ruleFormMode,
  ruleFormFields,
  showFormPreview,
  formPreviewContent,
  formPreviewLoading,
  detailDrawerVisible,
  detailRule,
  detailRows,
  detailContent,
  detailContentPushedAt,
  detailContentLoading,
  testingId,
  testResults,
  ruleTypes,
  typeLabel,
  typeIcon,
  typeTheme,
  templateNameMap,
  formatCondition,
  isExecutedToday,
  pageLoading,
  isMobile,
  openCreate,
  openEdit,
  openDetail,
  closeDetail,
  closeDrawer,
  submitForm,
  toggleRule,
  testRuleRun,
  clearTestResult,
  setRuleFormRef,
  setGridRef,
} = useRulesModel();
</script>

<style scoped>
@import "@/styles/views/rules.css";
</style>


