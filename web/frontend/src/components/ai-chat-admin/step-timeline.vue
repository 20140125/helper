<template>
  <div class="step-timeline">
    <div v-if="steps.length === 0" class="step-empty">{{ t.aiChatAdmin.stepsEmpty }}</div>

    <div v-for="step in steps" :key="step.iteration" class="step-card">
      <div class="step-head">
        <span class="step-title u-strong-label">{{ t.aiChatAdmin.stepTitle(step.iteration + 1) }}</span>
        <span class="step-usage muted-caption">
          {{ t.aiChatAdmin.stepPrompt }}{{ formatAiTokens(step.usage.prompt_tokens) }}
          · {{ t.aiChatAdmin.stepCompletion }}{{ formatAiTokens(step.usage.completion_tokens) }}
          · {{ t.aiChatAdmin.stepTotal }}{{ formatAiTokens(step.usage.total_tokens) }}
        </span>
      </div>

      <div v-if="step.tool_calls.length === 0" class="step-no-tools muted-caption">
        {{ t.aiChatAdmin.stepNoTools }}
      </div>

      <div v-for="call in step.tool_calls" :key="call.id" class="tool-call">
        <div class="tool-call-head">
          <t-tag :theme="call.ok ? 'success' : 'danger'" variant="light" size="small">
            {{ call.ok ? t.aiChatAdmin.stepStatusOk : t.aiChatAdmin.stepStatusFailed }}
          </t-tag>
          <span class="tool-name">{{ call.name }}</span>
          <span>{{ formatAiDuration(call.duration_ms) }}</span>
          <span>{{ t.aiChatAdmin.stepArgsChars(call.args_chars) }}</span>
          <t-tag v-if="call.retried" theme="warning" variant="light" size="small">
            {{ t.aiChatAdmin.stepRetried }}
          </t-tag>
        </div>

        <details v-if="call.args" class="tool-detail">
          <summary>{{ t.aiChatAdmin.stepArgs }}</summary>
          <pre class="code-output">{{ prettifyAiText(call.args) }}</pre>
        </details>
        <details v-if="call.result" class="tool-detail">
          <summary>{{ t.aiChatAdmin.stepResult }}</summary>
          <pre class="code-output">{{ prettifyAiText(call.result) }}</pre>
        </details>
        <div v-if="call.error" class="tool-error">
          <span>{{ t.aiChatAdmin.stepError }}</span>
          <pre class="code-output">{{ prettifyAiText(call.error) }}</pre>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatAiDuration, formatAiTokens, prettifyAiText } from '@/utils/ai-chat-admin';
import type { Locale } from '@/types/locale';
import type { AiChatAdminStep } from '@/types/ai-chat-admin';

defineProps<{
  /** i18n 语言包（由父组件传入，响应式） */
  t: Locale;
  /** 逐轮迭代明细 */
  steps: AiChatAdminStep[];
}>();
</script>

<style scoped>
@import "@/styles/components/ai-chat-admin/step-timeline.css";
</style>
