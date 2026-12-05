<template>
  <div class="plan-card u-card-shell">
    <collapsible-section
      v-model:expanded="expanded"
      :label="t.aiChat.planTitle"
      header-class="plan-card__header"
      body-class="plan-card__body"
      toggle-class="plan-card__toggle"
    >
      <template #header>
        <div class="plan-card__header-main">
          <t-icon name="task" class="plan-card__icon" />
          <span class="plan-card__title u-strong-label">{{ t.aiChat.planTitle }}</span>
          <span v-if="progressText" class="plan-card__progress">{{ progressText }}</span>
        </div>
      </template>

      <div class="plan-card__goal">
        <span class="plan-card__label">{{ t.aiChat.planGoal }}</span>
        <span class="plan-card__goal-text">{{ plan.goal }}</span>
      </div>

      <ol v-if="plan.steps.length > 0" class="plan-card__steps">
        <li
          v-for="s in plan.steps"
          :key="s.id"
          class="plan-card__step"
          :class="`plan-card__step--${s.status}`"
        >
          <t-icon :name="statusIcon(s.status)" class="plan-card__step-icon" />
          <span class="plan-card__step-title">{{ s.title }}</span>
          <span v-if="s.tool" class="plan-card__step-tool">{{ s.tool }}</span>
        </li>
      </ol>

      <div v-if="reflections && reflections.length > 0" class="plan-card__reflections">
        <div
          v-for="r in reflections"
          :key="r.round"
          class="plan-card__reflection"
          :class="{ 'plan-card__reflection--retry': !r.complete }"
        >
          <t-icon :name="r.complete ? 'check-circle' : 'error-circle'" />
          <span class="plan-card__reflection-text">
            {{ r.complete ? t.aiChat.reflectionComplete : t.aiChat.reflectionRetry }}
            <template v-if="!r.complete && r.missing"> · {{ r.missing }}</template>
          </span>
        </div>
      </div>
    </collapsible-section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import CollapsibleSection from '@/components/common/collapsible-section.vue';
import type { PlanStepStatus, UiPlan, UiReflection } from '@/types/ai-chat';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** 执行计划 */
  plan: UiPlan;
  /** 自我反思记录（可选） */
  reflections?: UiReflection[];
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
}>();

/** 是否展开详情 */
const expanded = ref(true);

/** 各状态对应的图标 */
const STATUS_ICON: Record<PlanStepStatus, string> = {
  pending: 'time',
  running: 'loading',
  done: 'check-circle',
  failed: 'close-circle',
  skipped: 'minus-circle',
};

/**
 * 步骤状态 → 图标名
 * @param {PlanStepStatus} status - 步骤状态
 * @returns {string} TDesign 图标名
 */
const statusIcon = (status: PlanStepStatus): string => STATUS_ICON[status] ?? 'time';

/** 已完成 / 总步骤 的进度文案（无步骤时不展示） */
const progressText = computed((): string => {
  const total = props.plan.steps.length;
  if (total === 0) return '';
  const done = props.plan.steps.filter((s) => s.status === 'done').length;
  return `${done}/${total}`;
});
</script>

<style scoped>
@import "@/styles/components/ai-chat/chat-plan-card.css";
</style>
