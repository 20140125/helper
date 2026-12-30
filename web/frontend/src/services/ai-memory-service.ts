import { BaseService } from './base-service';
import type {
  AiMemoryListResponse,
  AiMemoryActionResponse,
  AiMemoryUsersResponse,
  AiMemoryRecallResponse,
  AiMemoryHitsResponse,
} from '@/types/ai-memory';

// ==============================
// Service 类
// ==============================

/**
 * AI 长期记忆管理服务类
 * @description 封装记忆列表、用户列表、删除/清空与召回验证接口；记忆由 AI 对话自动沉淀，
 *   因此不提供任何新增或改写正文的方法，user 参数用于管理员切换查看对象
 */
export class AiMemoryService extends BaseService {
  /**
   * 读取目标用户的全部长期记忆
   * @param {string} [user] - 目标用户邮箱，缺省为当前登录用户
   * @returns {Promise<AiMemoryListResponse>} 记忆集合响应
   * @description 后端按登录态隔离数据，普通用户传他人邮箱会被拒绝
   */
  fetchMemory = async (user?: string): Promise<AiMemoryListResponse> => {
    return this.get<AiMemoryListResponse>('/ai-memory', { params: user ? { user } : {} });
  };

  /**
   * 列出已有长期记忆的用户
   * @returns {Promise<AiMemoryUsersResponse>} 用户邮箱列表响应
   * @description 仅具备 ai-memory:edit 的角色可调用，用于管理页切换查看对象
   */
  fetchUsers = async (): Promise<AiMemoryUsersResponse> => {
    return this.get<AiMemoryUsersResponse>('/ai-memory/users');
  };

  /**
   * 删除单条记忆
   * @param {string} id - 记忆 ID
   * @param {string} [user] - 目标用户邮箱
   * @returns {Promise<AiMemoryActionResponse>} 删除结果响应
   * @description 用户有权清除模型记住的某条事实，记忆不存在时后端返回 404
   */
  deleteItem = async (id: string, user?: string): Promise<AiMemoryActionResponse> => {
    return this.del<AiMemoryActionResponse>(`/ai-memory/${encodeURIComponent(id)}`, { params: user ? { user } : {} });
  };

  /**
   * 清空目标用户的全部记忆
   * @param {string} [user] - 目标用户邮箱
   * @returns {Promise<AiMemoryActionResponse>} 清空结果响应
   * @description 直接删除用户的记忆条目，不可撤销
   */
  clearAll = async (user?: string): Promise<AiMemoryActionResponse> => {
    return this.del<AiMemoryActionResponse>('/ai-memory', { params: user ? { user } : {} });
  };

  /**
   * 预演本轮提问的召回结果
   * @param {{ query: string; user?: string; limit?: number }} payload - 模拟提问与目标用户
   * @returns {Promise<AiMemoryRecallResponse>} 会被注入的记忆明细
   * @description 只读接口，不递增命中次数；顺序与主聊天实际注入顺序一致
   */
  recall = async (payload: { query: string; user?: string; limit?: number }): Promise<AiMemoryRecallResponse> => {
    return this.post<AiMemoryRecallResponse>('/ai-memory/recall', payload);
  };

  /**
   * 读取某条记忆逐轮的召回命中明细
   * @param {string} memoryId - 记忆 ID
   * @param {string} [user] - 目标用户邮箱
   * @param {number} [limit] - 最多返回条数
   * @returns {Promise<AiMemoryHitsResponse>} 命中明细响应
   * @description 只读接口，按命中时间倒序；后端按登录态隔离数据
   */
  fetchHits = async (memoryId: string, user?: string, limit = 50): Promise<AiMemoryHitsResponse> => {
    return this.get<AiMemoryHitsResponse>('/ai-memory/hits', {
      params: { memory_id: memoryId, limit, ...(user ? { user } : {}) },
    });
  };
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建 AI 长期记忆服务实例的工厂函数
 * @description 提供 AiMemoryService 类的实例，确保服务实例的一致性
 * @returns {AiMemoryService} AI 长期记忆服务实例
 */
export const createAiMemoryService = (): AiMemoryService => new AiMemoryService();

/**
 * 默认导出的 AI 长期记忆服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createAiMemoryService 工厂函数
 */
export default createAiMemoryService();
