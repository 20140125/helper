<template>
  <div class="tool-call u-card-shell" :class="[`tool-call--${tc.status}`, statusBorderClass]">
    <collapsible-section
      v-model:expanded="expanded"
      :label="tc.name"
      header-class="tool-call__header u-collapsible-header"
      body-class="tool-call__body"
      toggle-class="tool-call__toggle u-row-toggle"
    >
      <template #header>
        <div class="tool-call__header-main u-header-main">
          <t-icon :name="iconName" class="tool-call__icon u-accent-icon" />
          <span class="tool-call__name">{{ tc.name }}</span>
          <t-tag size="small" :theme="statusTheme">
            <t-icon v-if="tc.status === 'executing'" name="loading" />
            <span>{{ statusLabel }}</span>
          </t-tag>
          <span v-if="tc.summary" class="tool-call__summary" :title="tc.summary">{{ tc.summary }}</span>
        </div>
      </template>

      <template #after-header>
        <!-- 图片预览（折叠/展开均常驻展示，便于第一眼就看到卡片图） -->
        <div v-if="imageUrl" class="tool-call__image" @click.stop>
          <image-previewer
            :src="imageUrl"
            :alt="tc.name"
            :hover-text="t.aiChat.toolViewCard"
            :always-show-mask="false"
            max-height="320px"
            radius="8px"
          />
        </div>
      </template>

      <div v-if="tc.arguments" class="tool-call__section">
        <div class="tool-call__section-title">{{ t.aiChat.toolArguments }}</div>
        <pre class="tool-call__code">{{ formatToolArgs(tc.arguments) }}</pre>
      </div>
      <div v-if="tc.result !== undefined" class="tool-call__section">
        <div class="tool-call__section-title">{{ t.aiChat.toolResult }}</div>
        <pre class="tool-call__code">{{ formatToolResult(tc.result) }}</pre>
      </div>
    </collapsible-section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import CollapsibleSection from '@/components/common/collapsible-section.vue';
import ImagePreviewer from '@/components/common/image-previewer.vue';
import { TOOL_CALL_STATUS_BORDER_CLASS, TOOL_CALL_STATUS_LABEL_KEY, TOOL_CALL_STATUS_THEME, TOOL_NAME_ICON } from '@/constants/ai-chat';
import type { UiToolCall } from '@/types/ai-chat';
import type { Locale } from '@/types/locale';
import { extractToolImageUrl, formatToolArgs, formatToolResult } from '@/utils/ai-chat';

const props = defineProps<{
  /** 工具调用对象 */
  tc: UiToolCall;
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
}>();

/** 是否展开详情 */
const expanded = ref(false);

/** 状态标签的 theme */
const statusTheme = computed(() =>
  TOOL_CALL_STATUS_THEME[props.tc.status] ?? 'default',
);

/** 状态对应的卡片边框公共类 */
const statusBorderClass = computed(() =>
  TOOL_CALL_STATUS_BORDER_CLASS[props.tc.status] ?? '',
);

/** 状态文案 */
const statusLabel = computed(() => {
  const key = TOOL_CALL_STATUS_LABEL_KEY[props.tc.status];
  return key ? props.t.aiChat[key] : props.tc.status;
});

/** 工具图标 */
const iconName = computed(() => TOOL_NAME_ICON[props.tc.name] ?? 'tools');

/**
 * 从 tc.result 安全地解析出 image_url（仅 trigger_script 等工具会带）
 * @description 仅做组件层 props 解包，纯解析逻辑见 utils/ai-chat/extractToolImageUrl
 */
const imageUrl = computed((): string => extractToolImageUrl(props.tc.result));
</script>

<style scoped>
@import "@/styles/components/ai-chat/chat-tool-call-card.css";
</style>
