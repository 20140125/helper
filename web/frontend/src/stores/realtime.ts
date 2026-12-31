import { ref, type Ref } from 'vue';
import { defineStore } from 'pinia';
import type { ApprovalEventPayload, ChatEventPayload, UserMessage } from '@/types/messages';
import type { ApprovalStatus } from '@/types/ai-chat';

/** SSE 事件队列保留上限，防止极端情况下数组无界增长 */
const MAX_EVENT_QUEUE = 200;

/**
 * 全局实时消息状态
 * @description 登录后建立一条 SSE 长连接，任何页面都能实时收到公告、规则提醒、聊天消息与审批结果；
 *   EventSource 自动携带同源 Cookie 中的 JWT，并在断线后自动重连。
 *   聊天事件用「序号 + drain」投递：页面一次取走整批事件，避免只消费最后一条或数组无限增长。
 */
export const useRealtimeStore = defineStore('realtime', () => {
  /** 长连接是否已建立 */
  const connected = ref(false);
  /** 聊天事件批次序号，每到达一批 +1 */
  const chatEventSeq = ref(0);
  /** 断线后重连成功次数，页面据此补偿断线期间的增量 */
  const reconnectSeq = ref(0);
  /** 站内未读数 */
  const unread = ref(0);
  /** 聊天未读数 */
  const chatUnread = ref(0);
  /** 实时到达的站内消息（个人通知） */
  const messages = ref<UserMessage[]>([]);
  /** 新公告到达序号：公告不进收件箱，页面据此刷新公告板或给一条轻提示 */
  const announcementSeq = ref(0);
  /** 最近一条新公告的标题 */
  const lastAnnouncement = ref('');
  /** 审批结果到达序号：贾维斯会话与审批列表据此当场刷新 */
  const approvalSeq = ref(0);
  /** 最近一条审批结果事件 */
  const lastApproval = ref<ApprovalEventPayload | null>(null);
  /** 待页面消费的聊天事件队列 */
  const chatEvents = ref<ChatEventPayload[]>([]);
  /** 人工客服请求（客服侧） */
  const supportRequests = ref<Record<string, unknown>[]>([]);
  /** 客服会话状态变更（用户侧，含接入坐席号） */
  const supportStatus = ref<{ status: string; seatNo: string | null; displayName: string } | null>(null);
  /** 人工会话里用户的新消息（客服侧） */
  const supportMessages = ref<Record<string, unknown>[]>([]);
  /** 席位分配结果（坐席侧，用于自动切换到被分配的用户） */
  const supportAssigned = ref<{
    userEmail: string;
    conversationId: number;
    seatNo: string;
    displayName: string;
  } | null>(null);
  /** 人工会话已结束（坐席侧据此清掉服务状态并刷新待接入队列） */
  const supportClosed = ref<{ userEmail: string } | null>(null);

  let source: EventSource | null = null;
  /** 是否经历过断线：重连成功时只补偿一次，首次连接不触发 */
  let hasDisconnected = false;

  /**
   * 解析一条 SSE 事件数据
   * @param {string} raw - 事件数据文本
   * @returns {Record<string, unknown> | null} 解析结果
   */
  const parseEvent = (raw: string): Record<string, unknown> | null => {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return null;
    }
  };

  /**
   * 设置未读数
   * @param {number} inbox - 站内未读
   * @param {number} chat - 聊天未读
   * @returns {void}
   */
  const setUnread = (inbox: number, chat: number): void => {
    unread.value = inbox;
    chatUnread.value = chat;
  };

  /**
   * 向有界队列追加一条客服事件
   * @param {Ref<Record<string, unknown>[]>} list - 目标队列
   * @param {Record<string, unknown>} data - 事件数据
   * @returns {void}
   */
  const pushBounded = (list: Ref<Record<string, unknown>[]>, data: Record<string, unknown>): void => {
    list.value.push(data);
    if (list.value.length > MAX_EVENT_QUEUE) list.value.shift();
  };

  /**
   * 追加一条聊天事件并按 id 去重（重连或双推可能带来同一条消息）
   * @param {ChatEventPayload} data - 聊天事件
   * @returns {void}
   */
  const pushChatEvent = (data: ChatEventPayload): void => {
    if (chatEvents.value.some((item) => item.id === data.id)) return;
    chatEvents.value.push(data);
    if (chatEvents.value.length > MAX_EVENT_QUEUE) chatEvents.value.shift();
    chatEventSeq.value += 1;
  };

  /**
   * 取走并清空当前批次的聊天事件
   * @returns {ChatEventPayload[]} 待处理事件
   */
  const drainChatEvents = (): ChatEventPayload[] => {
    const pending = chatEvents.value;
    chatEvents.value = [];
    return pending;
  };

  /**
   * 建立长连接（重复调用不会创建多条连接）
   * @returns {void}
   */
  const connect = (): void => {
    if (source || typeof EventSource === 'undefined') return;
    source = new EventSource('/api/messages/stream', { withCredentials: true });
    source.addEventListener('connected', () => {
      connected.value = true;
      if (!hasDisconnected) return;
      hasDisconnected = false;
      reconnectSeq.value += 1;
    });
    source.addEventListener('message', (event) => {
      const data = parseEvent((event as MessageEvent<string>).data);
      if (!data) return;
      const id = Number(data.id ?? 0);
      if (id && messages.value.some((item) => item.id === id)) return;
      messages.value.unshift(data as unknown as UserMessage);
      unread.value += 1;
      // chatUnread 是 unread 的子集：客服消息等路径只推 message 不推 unread，这里同步增量；
      // 随后到达的 unread 事件或 loadOverview 会用服务端精确值覆盖
      if (data.type === 'chat') chatUnread.value += 1;
    }, false);
    source.addEventListener('unread', (event) => {
      const data = parseEvent((event as MessageEvent<string>).data);
      if (!data) return;
      setUnread(Number(data.unread ?? 0), Number(data.chatUnread ?? 0));
    });
    source.addEventListener('announcement', (event) => {
      const data = parseEvent((event as MessageEvent<string>).data);
      if (!data) return;
      lastAnnouncement.value = String(data.title ?? '');
      announcementSeq.value += 1;
    });
    source.addEventListener('approval', (event) => {
      const data = parseEvent((event as MessageEvent<string>).data);
      if (!data) return;
      lastApproval.value = {
        id: String(data.id ?? ''),
        conversationId: String(data.conversationId ?? ''),
        tool: String(data.tool ?? ''),
        status: String(data.status ?? 'failed') as ApprovalStatus,
        decidedBy: String(data.decidedBy ?? ''),
        result: String(data.result ?? ''),
      };
      approvalSeq.value += 1;
    });
    source.addEventListener('chat', (event) => {
      const data = parseEvent((event as MessageEvent<string>).data);
      if (!data) return;
      pushChatEvent({
        id: Number(data.id ?? 0),
        conversationId: Number(data.conversationId ?? 0),
        sender_email: String(data.sender_email ?? ''),
        content: String(data.content ?? ''),
        clientId: data.clientId ? String(data.clientId) : undefined,
        created_at: data.created_at ? String(data.created_at) : undefined,
      });
    });
    source.addEventListener('support_request', (event) => {
      const data = parseEvent((event as MessageEvent<string>).data);
      if (data) pushBounded(supportRequests, data);
    });
    source.addEventListener('support_status', (event) => {
      const data = parseEvent((event as MessageEvent<string>).data);
      if (data) supportStatus.value = {
        status: String(data.status ?? 'idle'),
        seatNo: String(data.seatNo ?? '') || null,
        displayName: String(data.displayName ?? ''),
      };
    });
    source.addEventListener('support_message', (event) => {
      const data = parseEvent((event as MessageEvent<string>).data);
      if (data) pushBounded(supportMessages, data);
    });
    source.addEventListener('support_assigned', (event) => {
      const data = parseEvent((event as MessageEvent<string>).data);
      if (data) supportAssigned.value = {
        userEmail: String(data.userEmail ?? ''),
        conversationId: Number(data.conversationId ?? 0),
        seatNo: String(data.seatNo ?? ''),
        displayName: String(data.displayName ?? ''),
      };
    });
    source.addEventListener('support_closed', (event) => {
      const data = parseEvent((event as MessageEvent<string>).data);
      if (data) supportClosed.value = { userEmail: String(data.userEmail ?? '') };
    });
    source.onerror = () => {
      connected.value = false;
      hasDisconnected = true;
    };
  };

  /**
   * 断开长连接并清空本地实时状态
   * @returns {void}
   */
  const disconnect = (): void => {
    source?.close();
    source = null;
    connected.value = false;
    hasDisconnected = false;
    unread.value = 0;
    chatUnread.value = 0;
    messages.value = [];
    chatEvents.value = [];
    supportRequests.value = [];
    supportMessages.value = [];
    supportStatus.value = null;
    supportAssigned.value = null;
    supportClosed.value = null;
    announcementSeq.value = 0;
    lastAnnouncement.value = '';
    approvalSeq.value = 0;
    lastApproval.value = null;
  };

  return {
    connected, chatEventSeq, reconnectSeq, unread, chatUnread, messages, chatEvents,
    announcementSeq, lastAnnouncement, approvalSeq, lastApproval,
    supportRequests, supportStatus, supportMessages, supportAssigned, supportClosed,
    setUnread, drainChatEvents, connect, disconnect,
  };
});
