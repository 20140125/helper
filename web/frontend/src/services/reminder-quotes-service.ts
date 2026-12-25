import { BaseService } from './base-service';
import type {
  ReminderQuotesListResponse,
  ReminderQuoteResponse,
} from '@/types/reminder-quotes';

// ==============================
// Service 类
// ==============================

/**
 * 提醒寄语服务管理类
 * @description 封装寄语库相关的 API 接口，提供列表读取与条目删除能力
 */
export class ReminderQuotesService extends BaseService {
  /**
   * 获取所有寄语条目（扁平化）
   * @returns {Promise<ReminderQuotesListResponse>} 寄语列表响应
   * @description 从服务端拉取全部寄语条目，已按场景维度扁平化
   * @example
   * const service = new ReminderQuotesService();
   * const result = await service.fetchReminderQuotes();
   * console.log('寄语列表:', result.quotes);
   */
  fetchReminderQuotes = async (): Promise<ReminderQuotesListResponse> => {
    return this.get<ReminderQuotesListResponse>('/reminder-quotes');
  };

  /**
   * 删除寄语条目
   * @param {string} id - 寄语唯一标识
   * @returns {Promise<ReminderQuoteResponse>} 删除操作响应
   * @description 根据 ID 删除指定寄语条目
   * @example
   * const service = new ReminderQuotesService();
   * const result = await service.deleteReminderQuote('abc123');
   * if (result.code === 0) {
   *   console.log('删除成功');
   * }
   */
  deleteReminderQuote = async (id: string): Promise<ReminderQuoteResponse> => {
    return this.del<ReminderQuoteResponse>(`/reminder-quotes/${encodeURIComponent(id)}`);
  };
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建寄语服务实例的工厂函数
 * @description 提供 ReminderQuotesService 类的实例，确保服务实例的一致性
 * @returns {ReminderQuotesService} 寄语服务实例
 */
export const createReminderQuotesService = (): ReminderQuotesService => new ReminderQuotesService();

/**
 * 默认导出的寄语服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createReminderQuotesService 工厂函数
 */
export default createReminderQuotesService();
