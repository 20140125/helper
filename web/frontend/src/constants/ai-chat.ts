/** AI Chat 模块常量 */
import type { Locale } from '@/types/locale';

/** 默认会话标题（后端创建时也用同样的） */
export const DEFAULT_CONVERSATION_TITLE = '新对话';

/** 工具调用状态 → 颜色映射（用于 UI 标签 theme） */
export const TOOL_CALL_STATUS_THEME: Record<string, string> = {
  pending: 'default',
  executing: 'primary',
  success: 'success',
  failed: 'danger',
};

/**
 * 工具调用状态 → i18n key 后缀
 * 值类型收窄为 `keyof Locale['aiChat']`，便于消费方直接 `t.aiChat[key]` 索引而无需断言；
 * 同时拼错 key 时编译期即可发现。
 */
export const TOOL_CALL_STATUS_LABEL_KEY: Record<string, keyof Locale['aiChat']> = {
  pending: 'toolStatusPending',
  executing: 'toolStatusExecuting',
  success: 'toolStatusSuccess',
  failed: 'toolStatusFailed',
};

/** 工具调用状态 → 卡片边框色公共类（patterns.css 中的 u-*-border） */
export const TOOL_CALL_STATUS_BORDER_CLASS: Record<string, string> = {
  pending: '',
  executing: 'u-accent-border',
  success: 'u-success-border',
  failed: 'u-danger-border',
};

/** 工具名前缀 → 能力域图标（欢迎页「全部能力」目录，未命中用通用工具图标） */
export const TOOL_GROUP_ICON: Record<string, string> = {
  query: 'search',
  manage: 'setting',
  create: 'add',
  update: 'edit',
  trigger: 'play-circle',
  send: 'send',
  web: 'internet',
  request: 'time',
  load: 'app',
  skill: 'app',
  delegate: 'fork',
  list: 'tools',
};

/** 能力域分组的默认图标 */
export const TOOL_GROUP_DEFAULT_ICON = 'tools';

/** 「全部能力」场景顺序（按用户心智：先查、再改、后执行） */
export const WELCOME_SCENARIO_ORDER: string[] = ['read', 'write', 'execute', 'other'];

/** 工具名前缀 → 场景（未命中归 other） */
export const TOOL_GROUP_SCENARIO: Record<string, string> = {
  query: 'read', list: 'read', load: 'read', read: 'read',
  manage: 'write', create: 'write', update: 'write', delete: 'write', skill: 'write', request: 'write',
  trigger: 'execute', send: 'execute', delegate: 'execute', annual: 'execute', web: 'execute',
};

/** 场景图标 */
export const WELCOME_SCENARIO_ICON: Record<string, string> = {
  read: 'search', write: 'edit', execute: 'play-circle', other: 'tools',
};

/** 欢迎页中会带来副作用的能力卡图标：发送前需 consent / 审批，卡上要提前说明 */
export const WELCOME_SIDE_EFFECT_CAPABILITY_ICONS: string[] = ['play-circle', 'send'];

/** 贾维斯本轮入口来源（与后端 AI_CHAT_ENTRY_SOURCES 白名单一致） */
export const AI_CHAT_ENTRY_SOURCE = {
  INPUT: 'input',
  CAPABILITY_CARD: 'capability_card',
  QUICK_EXAMPLE: 'quick_example',
} as const;

/** 欢迎页待办图标（按待办类型） */
export const WELCOME_TASK_ICON: Record<string, string> = {
  pendingApprovals: 'check-circle',
  inspectionFailed: 'error-circle',
  toolFailures: 'chart-bubble',
};

/** 欢迎页待办点击后前往的页面（与 hp_nav_items.path 一致） */
export const WELCOME_TASK_PATH: Record<string, string> = {
  pendingApprovals: '/approvals',
  inspectionFailed: '/ai-cost',
  toolFailures: '/ai-chat-admin',
};

/** 工具名 → 显示图标（TDesign 图标名） */
export const TOOL_NAME_ICON: Record<string, string> = {
  query_logs: 'file-paste',
  query_rules: 'filter',
  query_reminder_quotes: 'chat',
  trigger_script: 'play-circle',
  list_apis: 'api',
  send_wecom_message: 'send',
  annual_update: 'setting',
  web_search: 'search',
  query_cache: 'file-search',
};

/** 输入框最大字符数（避免一次性发送超长内容耗尽 token） */
export const MAX_INPUT_LENGTH = 2000;

/** 导出分享内容时最多回溯的会话页数（每页 100 条，防止异常游标导致死循环） */
export const AI_CHAT_SHARE_MAX_PAGES = 20;

/** 输入草稿 localStorage key 前缀（拼接登录邮箱，避免多账号串草稿） */
export const AI_CHAT_DRAFT_KEY_PREFIX = 'helper-ai-chat-draft:';

/** 输入达到上限的该比例时显示剩余字数提示 */
export const INPUT_LENGTH_HINT_RATIO = 0.8;

/** 站内路由链接的 CSS 类名（Markdown 渲染时打在 <a> 上，供点击委托与样式识别） */
export const INTERNAL_LINK_CLASS = 'md-link-internal';

/** 站内路由链接的 DOM 标记属性（点击委托据此走 vue-router 跳转，不整页刷新） */
export const INTERNAL_LINK_ATTR = 'data-internal';
