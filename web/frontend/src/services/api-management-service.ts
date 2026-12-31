import { BaseService } from './base-service';
import type {
  ApiCategoryListResponse,
  ApiItemListResponse,
  ApiExecuteRequest,
  ApiExecuteResponse,
} from '@/types/api-management';

// ==============================
// Service 类
// ==============================

/**
 * API 管理服务类
 * @description 封装 API 条目的只读查询以及服务端代理执行能力
 */
export class ApiManagementService extends BaseService {
  // ==============================
  // 接口分类（只读，用于下拉选择）
  // ==============================

  /**
   * 获取所有接口分类
   * @returns {Promise<ApiCategoryListResponse>} 分类列表响应
   * @description 只读接口，用于分类下拉选择
   * @example
   * const service = new ApiManagementService();
   * const result = await service.fetchCategories();
   * console.log('分类列表:', result.categories);
   */
  fetchCategories = async (): Promise<ApiCategoryListResponse> => {
    return this.get<ApiCategoryListResponse>('/api-management/categories');
  };

  // ==============================
  // API 条目
  // ==============================

  /**
   * 获取 API 条目列表
   * @param {string} [category_id] - 可选，按分类过滤
   * @returns {Promise<ApiItemListResponse>} API 条目列表响应
   * @description 从服务端拉取 API 条目列表，可按分类过滤
   * @example
   * const service = new ApiManagementService();
   * const result = await service.fetchItems('category-123');
   * console.log('API 条目列表:', result.items);
   */
  fetchItems = async (category_id?: string): Promise<ApiItemListResponse> => {
    return this.get<ApiItemListResponse>('/api-management/items', {
      params: category_id ? { category_id } : undefined,
    });
  };

  // ==============================
  // API 执行
  // ==============================

  /**
   * 执行 API 请求（服务端代理）
   * @param {ApiExecuteRequest} payload - API 执行参数（含请求方法、URL、参数等）
   * @returns {Promise<ApiExecuteResponse>} 接口执行响应结果
   * @description 由服务端代理发起实际 HTTP 请求，避免跨域问题并统一鉴权
   */
  executeApi = async (payload: ApiExecuteRequest): Promise<ApiExecuteResponse> => {
    return this.post<ApiExecuteResponse>('/api-management/items/execute', payload);
  };
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建 API 管理服务实例的工厂函数
 * @description 提供 ApiManagementService 类的实例，确保服务实例的一致性
 * @returns {ApiManagementService} API 管理服务实例
 */
export const createApiManagementService = (): ApiManagementService => new ApiManagementService();

/**
 * 默认导出的 API 管理服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createApiManagementService 工厂函数
 */
export default createApiManagementService();
