import type { ApprovalStatus } from '@/types/ai-chat';

// ==============================
// 类型定义
// ==============================

/**
 * 通用响应包装
 */
export interface MessagesEnvelope<T> {
  /** 业务状态码，0 表示成功 */
  code: number;
  /** 响应数据 */
  data: T;
  /** 提示信息 */
  message: string;
}

/**
 * 站内消息
 */
export interface UserMessage {
  /** 消息 ID */
  id: number;
  /** 消息类型 announcement / rule / chat */
  type: string;
  /** 标题 */
  title: string;
  /** 正文 */
  content: string;
  /** 关联 ID */
  ref_id: string;
  /** 是否已读 */
  is_read: number;
  /** 创建时间 */
  created_at: string;
}

/**
 * 系统公告
 */
export interface Announcement {
  /** 公告 ID */
  id: number;
  /** 标题 */
  title: string;
  /** 正文 */
  content: string;
  /** 级别 info / warning / critical */
  level: string;
  /** 发布人 */
  created_by: string;
  /** 创建时间 */
  created_at: string;
}

/** 推送频道（announcement 仅用于公告投递，不开放用户关闭） */
export type PushChannel = 'announcement' | 'rule' | 'chat' | 'wecom';

/** 用户可调整的推送频道 */
export type MutablePushChannel = Exclude<PushChannel, 'announcement'>;

/** 用户接收偏好 */
export type PushPreferences = Record<PushChannel, boolean>;

/** 单聊会话 */
export interface Conversation {
  /** 会话 ID */
  id: number;
  /** 用户 A */
  user_a: string;
  /** 用户 B */
  user_b: string;
  /** 最近消息时间 */
  last_message_at: string;
  /** 最后一条消息正文 */
  last_message: string;
  /** 最后一条消息发送人 */
  last_sender: string;
  /** 当前用户未读条数 */
  unread: number;
}

/** 侧栏会话条目（会话与未开聊联系人合并后的展示模型） */
export interface ConversationItem {
  /** 会话 ID，未开聊时为 null */
  id: number | null;
  /** 对方邮箱 */
  peer: string;
  /** 最后一条消息预览 */
  lastMessage: string;
  /** 最后一条消息发送人 */
  lastSender: string;
  /** 最近消息时间 */
  lastMessageAt: string;
  /** 展示用的短时间标签 */
  timeLabel: string;
  /** 未读条数 */
  unread: number;
  /** 是否在线 */
  online: boolean;
  /** 是否已有会话 */
  hasConversation: boolean;
}

/** 单聊消息 */
export interface ChatMessage {
  /** 消息 ID */
  id: number;
  /** 会话 ID */
  conversation_id: number;
  /** 发送人 */
  sender_email: string;
  /** 正文 */
  content: string;
  /** 是否已读 */
  is_read: number;
  /** 创建时间 */
  created_at: string;
}

/**
 * 聊天消息在列表中的展示模型
 * @description 服务端历史消息原样使用；乐观发送的临时消息带 clientId / status，
 *   服务端确认后按 clientId 替换，失败则保留气泡供重试
 */
export interface UiChatMessage extends ChatMessage {
  /** 本地临时 ID（仅乐观消息） */
  clientId?: string;
  /** 发送状态：sending 在途、failed 失败可重试；undefined 表示已落库 */
  status?: 'sending' | 'failed';
}

/**
 * SSE / 发送接口返回的聊天事件载荷
 * @description 后端主要回 id + conversationId + sender_email + content，
 *   与历史消息的 conversation_id / created_at 字段并不一致，单独定义避免类型谎言；
 *   本人消息回推时会带上发起页的 clientId，用来就地落定乐观气泡而不是再追加一条。
 */
export interface ChatEventPayload {
  /** 消息 ID */
  id: number;
  /** 会话 ID */
  conversationId: number;
  /** 发送人 */
  sender_email: string;
  /** 正文 */
  content: string;
  /** 乐观消息本地标识（仅本人消息回推携带，用于去重） */
  clientId?: string;
  /** 创建时间（部分事件不带，由前端补本地时间） */
  created_at?: string;
}

/**
 * SSE 审批结果事件载荷
 * @description 审批人拍板后推给发起人，用于当场刷新贾维斯会话与审批单列表；
 *   会话里的「审批结果通知」消息仍是离线兜底，本事件只负责在线时的实时性。
 */
export interface ApprovalEventPayload {
  /** 审批单 ID */
  id: string;
  /** 来源贾维斯会话 ID */
  conversationId: string;
  /** 待执行工具名 */
  tool: string;
  /** 终态（executed / rejected / failed） */
  status: ApprovalStatus;
  /** 审批人邮箱（系统作废时为 system） */
  decidedBy: string;
  /** 执行结果 / 驳回原因 */
  result: string;
}

/** 消息中心首屏聚合数据 */
export interface MessagesOverview {
  /** 公告列表 */
  announcements: Announcement[];
  /** 站内消息 */
  messages: UserMessage[];
  /** 站内未读数 */
  unread: number;
  /** 聊天未读数 */
  chatUnread: number;
  /** 本人接收偏好 */
  preferences: PushPreferences;
  /** 会话列表 */
  conversations: Conversation[];
  /** 其它用户邮箱 */
  users: string[];
  /** 在线用户 */
  online: string[];
  /** 是否可发布公告 */
  canPublish: boolean;
  /** 是否为人工坐席（仅聊天相关能力） */
  canSupport: boolean;
}

/** 公告发布请求体 */
export interface AnnouncementBody {
  /** 标题 */
  title: string;
  /** 正文 */
  content: string;
  /** 级别 */
  level: string;
}

/** 聊天历史响应 */
export interface ChatHistory {
  /** 会话 ID */
  conversationId: number;
  /** 消息列表 */
  messages: ChatMessage[];
}

/** 人工客服会话状态：idle 未接入、waiting_human 排队中、human 坐席已接入 */
export type SupportStatus = 'idle' | 'waiting_human' | 'human';

/** 人工客服坐席 */
export interface SupportSeat {
  /** 坐席工号 */
  seat_no: string;
  /** 用户侧显示名 */
  display_name: string;
  /** 绑定的真人账号，null 表示公共坐席 */
  user_email: string | null;
  /** 在线状态 online / offline */
  status: string;
  /** 最大同时服务会话数 */
  max_concurrent: number;
  /** 是否允许服务自己发起的会话 */
  allow_self_service: number;
}

/** 客服侧待接入会话 */
export interface SupportPendingItem {
  /** 提问用户邮箱 */
  user_email: string;
  /** 聊天会话 ID */
  conversation_id: number;
  /** 状态 */
  status: SupportStatus;
  /** 已接入坐席号 */
  seat_no: string | null;
  /** 更新时间 */
  updated_at: string;
}

/** 客服会话聚合数据 */
export interface SupportOverview {
  /** 当前状态 */
  status: SupportStatus;
  /** 已接入坐席号 */
  seatNo: string | null;
  /** 聊天会话 ID */
  conversationId: number;
  /** 当前登录人是否绑定了启用坐席（与 messages:support 权限解耦，用于收敛提问侧入口） */
  isSeat: boolean;
  /** 当前登录人可用坐席 */
  seats: SupportSeat[];
  /** 启用坐席的工号到绑定真人账号映射 */
  seatAccounts: Record<string, string>;
  /** 客服侧待接入列表 */
  pending: SupportPendingItem[];
  /** 当前用户前面还有几位在排队（0 表示队首或已接入） */
  queuePosition: number;
}

/** 客服发消息响应 */
export interface SupportChatResult {
  /** 最新状态 */
  status: SupportStatus;
  /** 本轮系统通知正文（已落库，人工接入后为空） */
  reply: string;
  /** 会话 ID */
  conversationId: number;
  /** 自动分配到的坐席号 */
  seatNo: string | null;
}
