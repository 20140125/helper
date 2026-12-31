<template>
  <!--
    欢迎页（v2 产品视角调整）
    -----------------------------------------------------------------
    设计目标：让"打开抽屉但没历史消息"的这一屏从「装饰页」升级为「能力速览 + 快速恢复入口」。

    四段式信息架构（从上到下）：
    1) Header（极简）：图标 + 标题 + 副标题，纵向占比收紧到 ~80px，把空间让给下面
    2) 最近会话（仅回访用户）：只列最近 2 条有内容的会话，排在能力卡之前，给"接着上次聊"一条最短路径
    3) 能力卡片网格：把「日志/规则/寄语库/脚本/企微」等核心能力做成 2x3 卡片，
       既是产品介绍，也是能力域入口（点击把该域示例问法预填到输入框，不直接发送）
    4) 全部能力（可展开）：按用户场景分组 + 搜索 + 最近使用排序，点击即指定该能力
    5) 状态提示已合并到 header 副标题：用真实工具数 + 常用入口数描述系统能力

    交互协议：
    - fill-input: 点击能力卡片，把对应 prompt 预填到输入框（chips 仍走 select-example 直接发问）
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

    <!-- ===== 1.5) 今日待办：由审批 / 巡检 / 统计接口聚合，点击直达对应页面 ===== -->
    <section v-if="taskViews.length" class="ai-chat-welcome__section flex flex-col gap-2">
      <div class="ai-chat-welcome__tasks-head">
        <h4 class="ai-chat-welcome__section-title">
          {{ t.aiChat.welcomeTasksTitle(taskViews.length) }}
        </h4>
        <span class="ai-chat-welcome__tasks-hint">{{ t.aiChat.welcomeTasksHint }}</span>
      </div>
      <div class="ai-chat-welcome__task-list">
        <button
          v-for="task in taskViews"
          :key="task.kind"
          type="button"
          class="ai-chat-welcome__task"
          @click="emit('navigate', task.path)"
        >
          <t-icon :name="task.icon" size="14px" class="ai-chat-welcome__task-icon" />
          <span class="ai-chat-welcome__task-label">{{ task.label }}</span>
          <t-icon name="chevron-right" size="12px" class="ai-chat-welcome__task-arrow" />
        </button>
      </div>
    </section>

    <!-- ===== 2) 最近会话：回访用户优先恢复对话，首访用户此区不渲染 ===== -->
    <section v-if="recentConversations.length > 0" class="ai-chat-welcome__section flex flex-col gap-2">
      <h4 class="ai-chat-welcome__section-title">{{ t.aiChat.welcomeRecentTitle }}</h4>
      <div class="ai-chat-welcome__recent-list flex-col flex gap-1">
        <button
          v-for="c in recentConversations"
          :key="c.id"
          type="button"
          class="ai-chat-welcome__recent-item"
          :title="c.title"
          :aria-label="`${t.aiChat.welcomeRecentContinue} · ${c.title}`"
          @click="emit('select-conversation', c.id)"
        >
          <t-icon name="chat" size="14px" class="ai-chat-welcome__recent-icon u-muted-icon" />
          <span class="ai-chat-welcome__recent-title">{{ c.title }}</span>
          <span class="ai-chat-welcome__recent-meta">
            {{ c.message_count }}{{ t.aiChat.messagesUnit }}
            <span class="ai-chat-welcome__recent-dot opacity-60">·</span>
            {{ formatRelative(c.updated_at) }}
          </span>
          <span class="ai-chat-welcome__recent-continue">
            {{ t.aiChat.welcomeRecentContinue }}
            <t-icon name="chevron-right" size="12px" />
          </span>
        </button>
      </div>
    </section>

    <!-- ===== 3) 能力卡片网格 ===== -->
    <section class="ai-chat-welcome__section flex flex-col gap-2">
      <h4 class="ai-chat-welcome__section-title">{{ t.aiChat.welcomeCapabilitiesTitle }}</h4>
      <div class="ai-chat-welcome__grid">
        <button
          v-for="(cap, i) in t.aiChat.welcomeCapabilities"
          :key="i"
          type="button"
          class="ai-chat-welcome__card"
          :title="t.aiChat.welcomeCapabilityHint"
          :aria-label="`${cap.title} · ${t.aiChat.welcomeCapabilityHint}`"
          @click="emit('fill-input', cap.prompt)"
        >
          <t-icon :name="cap.icon" size="18px" class="ai-chat-welcome__card-icon" />
          <div class="ai-chat-welcome__card-text">
            <div class="ai-chat-welcome__card-title">
              {{ cap.title }}
              <span v-if="isSideEffect(cap)" class="ai-chat-welcome__card-badge">
                {{ t.aiChat.welcomeCapabilityConfirm }}
              </span>
            </div>
            <div class="ai-chat-welcome__card-desc">{{ cap.desc }}</div>
          </div>
          <t-icon name="edit" size="12px" class="ai-chat-welcome__card-edit" aria-hidden="true" />
        </button>
      </div>
    </section>

    <!-- ===== 3) 全部能力：按用户场景分组 + 搜索，默认收起避免铺满首屏 ===== -->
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
      <template v-if="allOpen">
        <p class="ai-chat-welcome__all-hint">{{ t.aiChat.welcomeAllCapabilitiesHint }}</p>
        <t-input
          v-model="toolSearch"
          clearable
          size="small"
          :placeholder="t.aiChat.welcomeToolSearch"
        >
          <template #prefix-icon><t-icon name="search" /></template>
        </t-input>
        <p v-if="toolSearch.trim() && !toolGroups.length" class="ai-chat-welcome__all-hint">
          {{ t.aiChat.welcomeToolSearchEmpty }}
        </p>
        <div v-else class="ai-chat-welcome__tool-groups">
          <div v-for="group in toolGroups" :key="group.key" class="ai-chat-welcome__tool-group">
            <button
              type="button"
              class="ai-chat-welcome__group-head"
              :aria-expanded="isGroupOpen(group.key)"
              @click="toggleGroup(group.key)"
            >
              <t-icon :name="groupIcon(group.key)" size="14px" class="ai-chat-welcome__group-icon" />
              <span class="ai-chat-welcome__group-name">{{ group.label }}</span>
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
      </template>
    </section>

    <!-- ===== 状态行 已合并到 header 副标题 =====
         底部不再单独保留"● 已就绪"行——避免与 header 出现两个绿色状态点。
         异常时 header 会切到 is-error 态，显示后端错误描述。 -->
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Locale } from '@/types/locale';
import type { AiToolMeta, AiWelcomeTask, ChatConversationSummary } from '@/types/ai-chat';
import { formatToolLabel, formatWelcomeRelativeTime, readRecentTools } from '@/utils/ai-chat';
import {
  TOOL_GROUP_SCENARIO,
  WELCOME_SCENARIO_ICON,
  WELCOME_SCENARIO_ORDER,
  WELCOME_SIDE_EFFECT_CAPABILITY_ICONS,
  WELCOME_TASK_ICON,
  WELCOME_TASK_PATH,
} from '@/constants/ai-chat';

const props = withDefaults(defineProps<{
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
  /** 今日待办（由父组件从审批 / 巡检 / 统计接口聚合，缺省为空） */
  tasks?: AiWelcomeTask[];
}>(), { tasks: () => [] });

const emit = defineEmits<{
  /** 点击能力卡片：把该能力域的示例问法填入输入框，由用户确认或修改后再发送 */
  (e: 'fill-input', text: string): void;
  /** 点击最近会话：恢复对话（父组件调用 selectConversation） */
  (e: 'select-conversation', id: string): void;
  /** 点击全部能力中的工具：指定该能力并把焦点交回输入框 */
  (e: 'select-tool', name: string): void;
  /** 点击今日待办：前往对应管理页 */
  (e: 'navigate', path: string): void;
}>();

/** 今日待办的展示视图：文案随语言切换，图标与跳转路径取自常量表 */
const taskViews = computed(() => props.tasks.map((task) => {
  const t = props.t.aiChat;
  const label = task.kind === 'pendingApprovals' ? t.welcomeTaskApprovals(task.count)
    : task.kind === 'inspectionFailed' ? t.welcomeTaskInspection
      : t.welcomeTaskFailures(task.count);
  return {
    kind: task.kind,
    label,
    icon: WELCOME_TASK_ICON[task.kind] ?? 'info-circle',
    path: WELCOME_TASK_PATH[task.kind] ?? '',
  };
}));

/** 「全部能力」折叠状态（默认收起，工具清单不占首屏） */
const allOpen = ref(false);

/** 能力搜索关键字 */
const toolSearch = ref('');

/** 已展开的场景分组 */
const expandedGroups = ref(new Set<string>());

/**
 * 判断场景分组是否展开
 * @param {string} key - 场景标识
 * @returns {boolean} 搜索时自动展开命中分组
 */
const isGroupOpen = (key: string): boolean =>
  Boolean(toolSearch.value.trim()) || expandedGroups.value.has(key);

/**
 * 切换场景分组展开状态（一次只展开用户点开的那几个组）
 * @param {string} key - 场景标识
 * @returns {void}
 */
const toggleGroup = (key: string): void => {
  const next = new Set(expandedGroups.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expandedGroups.value = next;
};

/**
 * 场景图标
 * @param {string} key - 场景标识
 * @returns {string} TDesign 图标名
 */
const groupIcon = (key: string): string => WELCOME_SCENARIO_ICON[key] ?? WELCOME_SCENARIO_ICON.other;

/**
 * 场景名称
 * @param {string} key - 场景标识
 * @returns {string} 当前语言下的场景名
 */
const groupLabel = (key: string): string => {
  const t = props.t.aiChat;
  return key === 'read' ? t.welcomeGroupRead
    : key === 'write' ? t.welcomeGroupWrite
      : key === 'execute' ? t.welcomeGroupExecute
        : t.welcomeGroupOther;
};

/**
 * 是否为副作用能力卡
 * @param {{ icon: string }} cap - 能力卡文案（icon 是稳定标识，不随语言变化）
 * @returns {boolean} 发送前需 consent / 审批时返回 true
 */
const isSideEffect = (cap: { icon: string }): boolean =>
  WELCOME_SIDE_EFFECT_CAPABILITY_ICONS.includes(cap.icon);

/** 工具说明 → 一句可读能力摘要（纯函数，见 utils/ai-chat/tool-label.ts） */
const toolLabel = formatToolLabel;

/**
 * 工具按用户场景分组（查数据 / 改配置 / 执行动作 / 其它）
 * @description props.tools 已由后端按 requiredPermissions 裁剪，天然满足「按权限可见」；
 *   搜索命中工具名或可读说明，组内把最近使用过的工具排前面，其余保持后端顺序
 */
const toolGroups = computed<{ key: string; label: string; tools: AiToolMeta[] }[]>(() => {
  const keyword = toolSearch.value.trim().toLowerCase();
  const recent = readRecentTools();
  const groups = new Map<string, AiToolMeta[]>();
  props.tools.forEach((tool) => {
    if (keyword && ![tool.name, toolLabel(tool)].some((s) => s.toLowerCase().includes(keyword))) return;
    const key = TOOL_GROUP_SCENARIO[tool.name.split('_')[0]] ?? 'other';
    const arr = groups.get(key) ?? [];
    arr.push(tool);
    groups.set(key, arr);
  });
  return WELCOME_SCENARIO_ORDER
    .filter((key) => groups.has(key))
    .map((key) => ({
      key,
      label: groupLabel(key),
      tools: (groups.get(key) ?? []).sort((a, b) => {
        const ai = recent.indexOf(a.name);
        const bi = recent.indexOf(b.name);
        return (ai === -1 ? recent.length : ai) - (bi === -1 ? recent.length : bi);
      }),
    }));
});

/**
 * 最近会话裁剪到 2 条
 * @description 过滤掉 0 条的空会话（刚点过「新对话」留下的占位行），只露最近 2 条有内容的会话；
 *              想看全部走 header 历史会话按钮，避免欢迎页变成第二个会话列表
 */
const recentConversations = computed<ChatConversationSummary[]>(() => {
  return props.conversations.filter((c) => c.message_count > 0).slice(0, 2);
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
  // 副标题只做行动引导，不再把「N 项能力」这类系统规模当卖点
  return props.toolsCount > 0 ? aiChat.welcomeSubtitleReady : aiChat.welcomeSubtitleReadyNoTools;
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
