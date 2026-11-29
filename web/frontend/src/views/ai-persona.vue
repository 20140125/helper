<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.aiPersona.pageTitle"
    :subtitle="t.aiPersona.subtitle"
  >
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <t-button variant="outline" size="large" @click="loadPrompt()">
          <template #icon><t-icon name="refresh" /></template>
          {{ t.common.refresh }}
        </t-button>
        <t-popconfirm :content="t.aiPersona.resetConfirm" @confirm="resetToDefault">
          <t-button v-if="canEdit('config:view')" variant="outline" theme="warning" size="large">
            <template #icon><t-icon name="rollback" /></template>
            {{ t.aiPersona.resetBtn }}
          </t-button>
        </t-popconfirm>
        <t-button
          v-if="canEdit('config:view')"
          theme="primary"
          size="large"
          :loading="saving"
          @click="savePrompt"
        >
          <template #icon><t-icon name="save" /></template>
          {{ t.common.save }}
        </t-button>
      </div>
    </template>

    <card-panel :title="t.aiPersona.cardTitle" icon="chat" icon-theme="primary">
      <markdown-editor
        v-model="promptBody"
        :t="t"
        filename="jarvis-persona.md"
        :empty-content-text="t.aiPersona.fieldHelp"
        :content-help="t.aiPersona.fieldHelp"
        editor-height="min(60vh, 640px)"
      >
        <template #toolbar-left>
          <label class="field-label">{{ t.aiPersona.fieldLabel }}</label>
        </template>
      </markdown-editor>

      <div class="persona-footer">
        <span class="persona-hint">{{ t.aiPersona.sourceHint }}</span>
        <span class="persona-hint">{{ t.aiPersona.charCount }} {{ promptBody.length }}</span>
      </div>
    </card-panel>
  </page-layout>
</template>

<script setup lang="ts">
import { useAiPersonaModel } from '@/models/ai-persona-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import MarkdownEditor from '@/components/common/markdown-editor.vue';

const {
  t,
  pageLoading,
  canEdit,
  promptBody,
  saving,
  loadPrompt,
  savePrompt,
  resetToDefault,
} = useAiPersonaModel();
</script>

<style scoped>
@import "@/styles/common.css";

.field-label {
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
}

.persona-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 12px;
}

.persona-hint {
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.6;
}
</style>
