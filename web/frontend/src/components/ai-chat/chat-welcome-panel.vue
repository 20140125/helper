<template>
  <!--
    欢迎页（v2 产品视角调整）
    -----------------------------------------------------------------
    设计目标：让"打开抽屉但没历史消息"的这一屏从「装饰页」升级为「能力速览 + 快速恢复入口」。

    四段式信息架构（从上到下）：
    1) Header（极简）：图标 + 标题 + 副标题，纵向占比收紧到 ~80px，把空间让给下面
    2) 能力卡片网格：把「日志/规则/寄语库/脚本/企微」等核心能力做成 2x3 卡片，
       既是产品介绍，也是快捷入口（点击即发对应 prompt）
    3) 全部能力（可展开）：按工具前缀分组列出当前用户可用的全部工具，点击即指定该能力
    4) 最近会话（仅当有历史时）：列出最近 2 条会话，给"打开抽屉就想接着上次聊"的用户
       一条最短路径——不需要再去 header 翻历史会话图标
    5) 状态提示已合并到 header 副标题：用真实工具数 + 常用入口数描述系统能力

    交互协议：
    - select-example: 点击能力卡片，发送对应 prompt（与 chat-quick-examples 协议一致，复用父组件 sendExample）
    - select-conversation: 点击最近会话，恢复该会话（父组件接到后调用 selectConversation）
    - select-tool: 点击全部能力中的工具，父组件指定 pinnedSkill 并聚焦输入框
    -----------------------------------------------------------------
  -->
  <div class="ai-chat-welcome">
    <!-- ===== 1) Header（v3：极简 · 时段问候 · 状态前置） =====
         产品改动说明：
         - 去掉 ⭐ 大图标：抽屉顶部 header 已有"贾维斯"产品名，欢迎页不再做产品自我介绍
         - 主标题改为时段问候（早上好/下午好/晚上好…）：每次打开都有变化，避免变成噪音
         - 副标题改为「随时待命 · N 项能力 / M 个工具」事实陈述：与下方卡片网格职责互补，不再重复
         - 异常态：副标题降级为后端错误描述 + 红色高亮，吃掉原来的底部状态行
         整体 header 高度从 ~80px 收到 ~50px，把空间还给卡片网格 -->
    <header class="ai-chat-welcome__header" :class="{ 'is-error': !healthy }">
      <h3 class="ai-chat-welcome__title">{{ greetingText }}</h3>
      <p class="ai-chat-welcome__subtitle">
        <span class="ai-chat-welcome__subtitle-dot" aria-hidden="true" />
        {{ subtitleText }}
      </p>
    </header>

    <!-- ===== 2) 能力卡片网格 ===== -->
    <section class="ai-chat-welcome__section flex flex-col gap-2">
      <h4 class="ai-chat-welcome__section-title">{{ t.aiChat.welcomeCapabilitiesTitle }}</h4>
      <div class="ai-chat-welcome__grid">
        <button
          v-for="(cap, i) in t.aiChat.welcomeCapabilities"
          :key="i"
          type="button"
          class="ai-chat-welcome__card"
          :title="cap.prompt"
          @click="emit('select-example', cap.prompt)"
        >
          <t-icon :name="cap.icon" size="18px" class="ai-chat-welcome__card-icon" />
          <div class="ai-chat-welcome__card-text">
            <div class="ai-chat-welcome__card-title">{{ cap.title }}</div>
            <div class="ai-chat-welcome__card-desc">{{ cap.desc }}</div>
          </div>
        </button>
      </div>
    </section>

    <!-- ===== 3) 全部能力：按工具前缀分组，默认收起避免铺满首屏 ===== -->
    <section v-if="tools.length > 0" class="ai-chat-welcome__section flex flex-col gap-2">
      <div class="ai-chat-welcome__all-head">
        <h4 class="ai-chat-welcome__section-title">{{ t.aiChat.welcomeAllCapabilities }}</h4>
        <button
          type="button"
          class="ai-chat-welcome__all-toggle"
          :aria-expanded="allOpen"
          @click="allOpen = !allOpen"
        >
          {{ t.aiChat.welcomeRecentMore }} · {{ tools.length }}
          <t-icon :name="allOpen ? 'chevron-up' : 'chevron-down'" size="12px" />
        </button>
      </div>
      <!-- 能力域目录：默认只显示分组摘要，展开某组才列出该组工具，避免一次性铺 37 个技术标识 -->
      <div v-if="allOpen" class="ai-chat-welcome__tool-groups">
        <div v-for="group in toolGroups" :key="group.key" class="ai-chat-welcome__tool-group">
          <button
            type="button"
            class="ai-chat-welcome__group-head"
            :aria-expanded="isGroupOpen(group.key)"
            @click="toggleGroup(group.key)"
          >
            <t-icon :name="groupIcon(group.key)" size="14px" class="ai-chat-welcome__group-icon" />
            <span class="ai-chat-welcome__group-name">{{ group.key }}</span>
            <span class="ai-chat-welcome__group-count">{{ group.tools.length }}</span>
            <t-icon
              :name="isGroupOpen(group.key) ? 'chevron-up' : 'chevron-down'"
              size="12px"
              class="ai-chat-welcome__group-chevron"
            />
          </button>
          <div v-if="isGroupOpen(group.key)" class="ai-chat-welcome__group-tools">
            <button
              v-for="tool in group.tools"
              :key="tool.name"
              type="button"
              class="ai-chat-welcome__tool-item"
              :title="tool.name"
              :aria-label="tool.name"
              @click="emit('select-tool', tool.name)"
            >
              <span class="ai-chat-welcome__tool-desc">{{ toolLabel(tool) }}</span>
              <span class="ai-chat-welcome__tool-name">{{ tool.name }}</span>
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- ===== 4) 最近会话（仅当有历史） ===== -->
    <section v-if="recentConversations.length > 0" class="ai-chat-welcome__section flex flex-col gap-2">
      <h4 class="ai-chat-welcome__section-title">{{ t.aiChat.welcomeRecentTitle }}</h4>
      <div class="ai-chat-welcome__recent-list flex-col flex gap-1">
        <button
          v-for="c in recentConversations"
          :key="c.id"
          type="button"
          class="ai-chat-welcome__recent-item"
          :title="c.title"
          @click="emit('select-conversation', c.id)"
        >
          <t-icon name="chat" size="14px" class="ai-chat-welcome__recent-icon u-muted-icon" />
          <span class="ai-chat-welcome__recent-title">{{ c.title }}</span>
          <span class="ai-chat-welcome__recent-meta">
            {{ c.message_count }}{{ t.aiChat.messagesUnit }}
            <span class="ai-chat-welcome__recent-dot opacity-60">·</span>
            {{ formatRelative(c.updated_at) }}
          </span>
        </button>
      </div>
    </section>

    <!-- ===== 状态行 已合并到 header 副标题 =====
         底部不再单独保留"● 已就绪"行——避免与 header 出现两个绿色状态点。
         异常时 header 会切到 is-error 态，显示后端错误描述。 -->
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Locale } from '@/types/locale';
import type { AiToolMeta, ChatConversationSummary } from '@/types/ai-chat';
import { formatToolLabel, formatWelcomeRelativeTime } from '@/utils/ai-chat';
import { TOOL_GROUP_DEFAULT_ICON, TOOL_GROUP_ICON } from '@/constants/ai-chat';

const props = defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 会话摘要列表，用于渲染"最近会话"区块 */
  conversations: ChatConversationSummary[];
  /** LLM 健康状态：用于渲染底部状态行 */
  health: { healthy: boolean; message: string } | null;
  /** 可用工具数量：用于状态行展示 */
  toolsCount: number;
  /** 当前用户可用工具清单：用于「全部能力」折叠区 */
  tools: AiToolMeta[];
}>();

const emit = defineEmits<{
  /** 点击能力卡片：发送对应 prompt（父组件复用 sendExample 处理） */
  (e: 'select-example', text: string): void;
  /** 点击最近会话：恢复对话（父组件调用 selectConversation） */
  (e: 'select-conversation', id: string): void;
  /** 点击全部能力中的工具：指定该能力并把焦点交回输入框 */
  (e: 'select-tool', name: string): void;
}>();

/** 「全部能力」折叠状态（默认收起，工具清单不占首屏） */
const allOpen = ref(false);

/** 已展开的能力域分组 */
const expandedGroups = ref(new Set<string>());

/**
 * 判断能力域是否展开
 * @param {string} key - 工具名前缀
 * @returns {boolean} 展开返回 true
 */
const isGroupOpen = (key: string): boolean => expandedGroups.value.has(key);

/**
 * 切换能力域展开状态（一次只展开用户点开的那几个组）
 * @param {string} key - 工具名前缀
 * @returns {void}
 */
const toggleGroup = (key: string): void => {
  const next = new Set(expandedGroups.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expandedGroups.value = next;
};

/**
 * 能力域图标
 * @param {string} key - 工具名前缀
 * @returns {string} TDesign 图标名
 */
const groupIcon = (key: string): string => TOOL_GROUP_ICON[key] ?? TOOL_GROUP_DEFAULT_ICON;

/** 工具说明 → 一句可读能力摘要（纯函数，见 utils/ai-chat/tool-label.ts） */
const toolLabel = formatToolLabel;

/**
 * 工具按名称前缀分组（query / manage / amap …），组内保持后端返回顺序
 * @description 组名取自工具名本身，不需要额外 i18n 文案；按工具数降序展示主要能力域
 */
const toolGroups = computed<{ key: string; tools: AiToolMeta[] }[]>(() => {
  const groups = new Map<string, AiToolMeta[]>();
  props.tools.forEach((tool) => {
    const key = tool.name.split('_')[0] || 'other';
    const arr = groups.get(key) ?? [];
    arr.push(tool);
    groups.set(key, arr);
  });
  return [...groups.entries()]
    .map(([key, tools]) => ({ key, tools }))
    .sort((a, b) => b.tools.length - a.tools.length || a.key.localeCompare(b.key));
});

/**
 * 最近会话裁剪到 2 条
 * @description 卡片栅格已经占用主要空间，这里只露最近 2 条作为"快速接续"入口；
 *              想看全部走 header 历史会话按钮，避免欢迎页变成第二个会话列表
 */
const recentConversations = computed<ChatConversationSummary[]>(() => {
  return props.conversations.slice(0, 2);
});

/** LLM 是否就绪（health 未拉到时给"乐观"默认值，避免闪一下红） */
const healthy = computed<boolean>(() => props.health?.healthy !== false);

/**
 * 主标题：时段问候
 * @description 根据当前时间返回不同的问候语
 */
const greetingText = computed<string>(() => {
  const aiChat = props.t.aiChat;
  const h = new Date().getHours();
  if (h >= 5 && h < 11) return aiChat.welcomeGreetingMorning;
  if (h >= 11 && h < 14) return aiChat.welcomeGreetingNoon;
  if (h >= 14 && h < 18) return aiChat.welcomeGreetingAfternoon;
  if (h >= 18 && h < 23) return aiChat.welcomeGreetingEvening;
  return aiChat.welcomeGreetingLateNight;
});

/**
 * 副标题：状态描述
 * @description 异常时显示后端错误描述，否则显示"就绪" + 工具数量
 */
const subtitleText = computed<string>(() => {
  const aiChat = props.t.aiChat;
  if (!healthy.value) {
    return props.health?.message || aiChat.welcomeStatusError;
  }
  const capN = String(aiChat.welcomeCapabilities.length);
  if (props.toolsCount > 0) {
    return aiChat.welcomeSubtitleReady
      .replace('{capabilities}', capN)
      .replace('{tools}', String(props.toolsCount));
  }
  return aiChat.welcomeSubtitleReadyNoTools.replace('{capabilities}', capN);
});

/**
 * 渲染最近会话条目所需的相对时间
 * @param {number} ts - 后端返回的时间戳（秒或毫秒）
 * @returns {string} 相对时间字符串；纯函数实现见 utils/ai-chat/formatWelcomeRelativeTime
 */
const formatRelative = (ts: number): string => {
  const aiChat = props.t.aiChat;
  return formatWelcomeRelativeTime(ts, {
    welcomeRelativeJustNow: aiChat.welcomeRelativeJustNow,
    welcomeRelativeMinutes: aiChat.welcomeRelativeMinutes,
    welcomeRelativeHours: aiChat.welcomeRelativeHours,
    welcomeRelativeDays: aiChat.welcomeRelativeDays,
  });
};
</script>

<style scoped>
@import "@/styles/components/ai-chat/chat-welcome-panel.css";
</style>
