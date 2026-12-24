import type { MutablePushChannel } from '@/types/messages';
import type { TagTheme } from '@/types/theme';

/** 可配置推送渠道 */
export const MUTABLE_PUSH_CHANNELS: MutablePushChannel[] = ['rule', 'chat'];

/** 消息类型 → 标签主题 */
export const MESSAGE_TYPE_THEME: Record<string, TagTheme> = {
  rule: 'warning',
  chat: 'success',
};
