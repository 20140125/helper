import { BaseService } from './base-service';
import type {
  AnnouncementBody,
  ChatEventPayload,
  ChatHistory,
  MessagesEnvelope,
  MessagesOverview,
  MutablePushChannel,
  SupportChatResult,
  SupportOverview,
} from '@/types/messages';

// ==============================
// Service 类
// ==============================

/**
 * 消息中心服务
 * @description 读写 /api/messages；实时推送走独立 EventSource，不经本服务
 */
export class MessagesService extends BaseService {
  /**
   * 读取首屏聚合数据
   * @returns {Promise<MessagesEnvelope<MessagesOverview>>} 聚合响应
   */
  fetchOverview = async (): Promise<MessagesEnvelope<MessagesOverview>> => {
    return this.get<MessagesEnvelope<MessagesOverview>>('/messages/overview');
  };

  /**
   * 发布系统公告
   * @param {AnnouncementBody} body - 公告内容
   * @returns {Promise<MessagesEnvelope<{ id: number }>>} 发布结果
   */
  publishAnnouncement = async (body: AnnouncementBody): Promise<MessagesEnvelope<{ id: number }>> => {
    return this.post<MessagesEnvelope<{ id: number }>>('/messages/announcements', body);
  };

  /**
   * 标记站内消息已读
   * @param {number[]} [ids] - 指定消息；留空表示全部
   * @returns {Promise<MessagesEnvelope<Record<string, never>>>} 操作结果
   */
  markMessagesRead = async (ids?: number[]): Promise<MessagesEnvelope<Record<string, never>>> => {
    return this.post<MessagesEnvelope<Record<string, never>>>('/messages/messages/read', { ids });
  };

  /**
   * 设置本人接收偏好
   * @param {MutablePushChannel} channel - 可调整频道
   * @param {boolean} enabled - 是否接收
   * @returns {Promise<MessagesEnvelope<Record<string, never>>>} 操作结果
   */
  setPreference = async (
    channel: MutablePushChannel, enabled: boolean,
  ): Promise<MessagesEnvelope<Record<string, never>>> => {
    return this.put<MessagesEnvelope<Record<string, never>>>('/messages/preferences', { channel, enabled });
  };

  /**
   * 设置规则提醒实时推送总开关
   * @param {boolean} enabled - 是否启用
   * @returns {Promise<MessagesEnvelope<Record<string, never>>>} 操作结果
   */
  setGlobalSwitch = async (enabled: boolean): Promise<MessagesEnvelope<Record<string, never>>> => {
    return this.put<MessagesEnvelope<Record<string, never>>>('/messages/config', { enabled });
  };

  /**
   * 读取与某人的聊天历史
   * @param {string} peer - 对方邮箱
   * @returns {Promise<MessagesEnvelope<ChatHistory>>} 聊天历史
   */
  fetchChatHistory = async (peer: string): Promise<MessagesEnvelope<ChatHistory>> => {
    return this.get<MessagesEnvelope<ChatHistory>>(`/messages/chat/history?peer=${encodeURIComponent(peer)}`);
  };

  /**
   * 发送单聊消息
   * @param {string} peer - 对方邮箱
   * @param {string} content - 正文
   * @param {string} [clientId] - 乐观消息本地标识，随 SSE 回推用于去重
   * @returns {Promise<MessagesEnvelope<ChatEventPayload>>} 已发送消息事件
   */
  sendChatMessage = async (
    peer: string, content: string, clientId = '',
  ): Promise<MessagesEnvelope<ChatEventPayload>> => {
    return this.post<MessagesEnvelope<ChatEventPayload>>('/messages/chat/send', { peer, content, clientId });
  };

  /**
   * 读取客服会话状态与待接入列表
   * @returns {Promise<MessagesEnvelope<SupportOverview>>} 客服聚合数据
   */
  fetchSupportOverview = async (): Promise<MessagesEnvelope<SupportOverview>> => {
    return this.get<MessagesEnvelope<SupportOverview>>('/messages/support/overview');
  };

  /**
   * 坐席读取所服务会话的历史消息
   * @param {string} userEmail - 提问用户邮箱
   * @returns {Promise<MessagesEnvelope<ChatHistory>>} 会话历史
   */
  fetchSupportHistory = async (userEmail: string): Promise<MessagesEnvelope<ChatHistory>> => {
    return this.get<MessagesEnvelope<ChatHistory>>(
      `/messages/support/history?userEmail=${encodeURIComponent(userEmail)}`,
    );
  };

  /**
   * 向人工客服发消息：首次发言即排队并自动分配在线坐席
   * @param {string} content - 消息正文
   * @param {string} [clientId] - 乐观消息本地标识，随 SSE 回推用于去重
   * @returns {Promise<MessagesEnvelope<SupportChatResult>>} 最新状态与系统通知
   */
  sendSupportMessage = async (
    content: string, clientId = '',
  ): Promise<MessagesEnvelope<SupportChatResult>> => {
    return this.post<MessagesEnvelope<SupportChatResult>>(
      '/messages/support/chat', { content, clientId },
    );
  };

  /**
   * 申请接入人工客服：点入口即排队并通知在线坐席，不必先发消息
   * @returns {Promise<MessagesEnvelope<SupportChatResult>>} 最新状态与系统通知
   */
  requestSupport = async (): Promise<MessagesEnvelope<SupportChatResult>> => {
    return this.post<MessagesEnvelope<SupportChatResult>>('/messages/support/request', {});
  };

  /**
   * 坐席接入会话
   * @param {string} userEmail - 提问用户邮箱
   * @param {string} seatNo - 接入坐席号
   * @returns {Promise<MessagesEnvelope<{ conversationId: number; seatNo: string }>>} 接入结果
   */
  takeSupport = async (
    userEmail: string, seatNo: string,
  ): Promise<MessagesEnvelope<{ conversationId: number; seatNo: string }>> => {
    return this.post<MessagesEnvelope<{ conversationId: number; seatNo: string }>>(
      '/messages/support/take', { userEmail, seatNo },
    );
  };

  /**
   * 人工客服回复用户
   * @param {string} userEmail - 提问用户邮箱
   * @param {string} content - 回复正文
   * @returns {Promise<MessagesEnvelope<Record<string, never>>>} 操作结果
   */
  replySupport = async (userEmail: string, content: string): Promise<MessagesEnvelope<Record<string, never>>> => {
    return this.post<MessagesEnvelope<Record<string, never>>>('/messages/support/reply', { userEmail, content });
  };

  /**
   * 结束人工会话，回到未接入状态并自动接下一位排队用户
   * @param {string} userEmail - 提问用户邮箱
   * @returns {Promise<MessagesEnvelope<Record<string, never>>>} 操作结果
   */
  closeSupport = async (userEmail: string): Promise<MessagesEnvelope<Record<string, never>>> => {
    return this.post<MessagesEnvelope<Record<string, never>>>('/messages/support/close', { userEmail });
  };
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建消息中心服务实例
 * @returns {MessagesService} 服务实例
 */
export const createMessagesService = (): MessagesService => new MessagesService();

/** 默认导出的服务实例 */
export default createMessagesService();
