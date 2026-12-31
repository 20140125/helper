<template>
  <!-- 说明书就在工具展开行下方渲染：加载/失败/空态与正文都有可见反馈，不再跳到技能库页面 -->
  <div class="tool-skill-doc" @click.stop>
    <div class="tool-skill-doc__head">
      <span class="tool-skill-doc__name">{{ name }}</span>
      <span class="u-meta-caption">{{ t.skillStore.fieldContent }}</span>
    </div>
    <div v-if="state === 'idle' || state === 'loading'" class="tool-skill-doc__state">
      {{ t.common.loading }}
    </div>
    <div v-else-if="state === 'error'" class="tool-skill-doc__state">
      <span>{{ t.common.networkErrorRetry }}</span>
      <t-button size="small" variant="outline" @click="emit('retry')">
        {{ t.common.refresh }}
      </t-button>
    </div>
    <div v-else-if="!body" class="tool-skill-doc__state">
      {{ t.aiChatAdmin.toolDescMissing }}
    </div>
    <div v-else class="tool-skill-doc__body u-drawer-content-scroll">
      <markdown-preview :t="t" :content="body" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import MarkdownPreview from '@/components/common/markdown-preview.vue';
import { extractSkillDocBody } from '@/utils/ai-chat';
import type { Locale } from '@/types/locale';
import type { AiSkillDocLoadState } from '@/types/ai-chat-admin';

const props = defineProps<{
  /** i18n 语言包（由父组件传入，响应式） */
  t: Locale;
  /** 工具名（与技能库卡片名一致） */
  name: string;
  /** 该工具的说明书 Markdown 正文，未加载或不存在时为空串 */
  content: string;
  /** 说明书清单的加载状态 */
  state: AiSkillDocLoadState;
}>();

const emit = defineEmits<{
  /** 加载失败后重试拉取说明书清单 */
  (e: 'retry'): void;
}>();

/** 正文只展示「## 用法」及之后的内容：技能名与用途说明已在上方展示 */
const body = computed(() => extractSkillDocBody(props.content));
</script>

<style scoped>
@import "@/styles/components/ai-chat-admin/tool-skill-doc.css";
</style>
