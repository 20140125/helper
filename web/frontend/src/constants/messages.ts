import type { MutablePushChannel } from '@/types/messages';
import type { TagTheme } from '@/types/theme';

/** 可配置推送渠道：一对一聊天固定在「用户沟通」tab，不设免打扰开关 */
export const MUTABLE_PUSH_CHANNELS: MutablePushChannel[] = ['rule', 'wecom'];

/** 消息类型 → 标签主题 */
export const MESSAGE_TYPE_THEME: Record<string, TagTheme> = {
  rule: 'warning',
  chat: 'success',
  wecom: 'primary',
};

/** 消息类型 → 标题行图标（替代直接展示 rule / chat 文本标签） */
export const MESSAGE_TYPE_ICON: Record<string, string> = {
  rule: 'notification',
  chat: 'chat',
  wecom: 'logo-wecom',
};

/** 公告级别 → 标签主题，与消息卡片标题行图标共用配色 */
export const ANNOUNCEMENT_LEVEL_THEME: Record<string, TagTheme> = {
  info: 'primary',
  warning: 'warning',
  critical: 'danger',
};

/** 公告级别 → 标题行图标 */
export const ANNOUNCEMENT_LEVEL_ICON: Record<string, string> = {
  info: 'info-circle',
  warning: 'notification',
  critical: 'error-circle',
};
