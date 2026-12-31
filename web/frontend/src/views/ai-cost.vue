<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.aiCost.pageTitle"
    :subtitle="t.aiCost.subtitle"
    :refresh-label="t.aiCost.refresh"
    @refresh="loadStats"
  >
    <!-- 工具栏：统计范围 + 天数 -->
    <div class="ai-cost-toolbar">
      <t-radio-group :value="scope" @change="handleScopeChange">
        <t-radio-button value="me">{{ t.aiCost.scopeMe }}</t-radio-button>
        <t-radio-button
          value="all"
          :disabled="!canSeeAll"
        >
          {{ t.aiCost.scopeAll }}
        </t-radio-button>
      </t-radio-group>
      <t-select
        :value="days"
        :options="daysOptions"
        filterable
        class="ai-cost-days u-w-120"
        @change="handleDaysChange"
      />
    </div>

    <!-- 手动巡检：跑一轮只读 Agent，把系统健康简报直接呈现在本页 -->
    <inspection-panel
      v-model:focus="inspectionFocus"
      :t="t"
      :loading="inspecting"
      :result="inspectionResult"
      :duration-text="inspectionDurationText"
      :status="inspectionStatus"
      @run="runInspection"
    />

    <!-- 空态 -->
    <div v-if="isEmpty" class="ai-cost-empty">
      {{ t.aiCost.empty }}
    </div>

    <template v-else>
      <!-- 顶部核心指标：与自定义规则页说明卡片同风格（顶部渐变线 + hover 上浮） -->
      <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-6">
        <div v-for="card in statCards" :key="card.key" class="metric-card">
          <div class="metric-card__top-line" />
          <div class="flex items-center gap-1.5 mb-1">
            <t-icon :name="card.icon" class="metric-card__icon" />
            <span class="metric-card__label">{{ card.label }}</span>
          </div>
          <div class="metric-card__num">{{ card.value }}</div>
        </div>
      </div>

      <!-- 按模型 -->
      <div class="ai-cost-section">
        <h3 class="ai-cost-section-title">{{ t.aiCost.sectionByModel }}</h3>
        <t-table
          :data="summary.by_model"
          :columns="modelColumns"
          row-key="model"
          size="small"
          hover
          stripe
        />
      </div>

      <!-- 按工具 -->
      <div class="ai-cost-section">
        <h3 class="ai-cost-section-title">{{ t.aiCost.sectionByTool }}</h3>
        <paginated-table
          v-model:page="toolPage"
          :data="summary.by_tool"
          :columns="toolColumns"
          :page-size="toolPageSize"
          row-key="name"
          size="small"
          pager-size="small"
          hover
          stripe
        />
      </div>

      <!-- 按天 -->
      <div class="ai-cost-section">
        <h3 class="ai-cost-section-title">{{ t.aiCost.sectionByDay }}</h3>
        <t-table
          :data="summary.by_day"
          :columns="dayColumns"
          row-key="date"
          size="small"
          hover
          stripe
        />
      </div>
    </template>
  </page-layout>
</template>

<script setup lang="ts">
import PageLayout from '@/components/common/page-layout.vue';
import PaginatedTable from '@/components/common/paginated-table.vue';
import InspectionPanel from '@/components/ai-cost/inspection-panel.vue';
import { useAiCostModel } from '@/models/ai-cost-model';

const {
  t,
  days,
  scope,
  summary,
  pageLoading,
  toolPage,
  toolPageSize,
  daysOptions,
  canSeeAll,
  statCards,
  isEmpty,
  inspecting,
  inspectionFocus,
  inspectionResult,
  inspectionStatus,
  inspectionDurationText,
  modelColumns,
  toolColumns,
  dayColumns,
  loadStats,
  runInspection,
  handleScopeChange,
  handleDaysChange,
} = useAiCostModel();
</script>

<style scoped>
@import "@/styles/views/ai-cost.css";
</style>
