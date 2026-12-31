import { BaseService } from './base-service';
import type { ApiCategoryListResponse, ApiItemListResponse } from '@/types/api-management';

// ==============================
// Service 类
// ==============================

/**
 * 接口分类服务管理类
 * @description 封装接口分类列表及其分类下接口列表的只读查询能力
 */
export class ApiCategoriesService extends BaseService {
  /**
   * 获取所有接口分类
   * @returns {Promise<ApiCategoryListResponse>} 分类列表响应
   * @description 从服务端拉取全部接口分类，用于下拉选择与分类管理页
   * @example
   * const service = new ApiCategoriesService();
   * const result = await service.fetchCategories();
   * console.log('分类列表:', result.categories);
   */
  fetchCategories = async (): Promise<ApiCategoryListResponse> => {
    return this.get<ApiCategoryListResponse>('/api-management/categories');
  };

  /**
   * 获取指定分类下的接口列表
   * @param {string} categoryKey - 分类标识 category_key
   * @returns {Promise<ApiItemListResponse>} 该分类下的接口条目列表响应
   * @description 复用接口条目列表的 category_id 过滤能力，用于分类详情抽屉展示分类下的接口
   */
  fetchCategoryItems = async (categoryKey: string): Promise<ApiItemListResponse> => {
    return this.get<ApiItemListResponse>('/api-management/items', {
      params: { category_id: categoryKey },
    });
  };
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建接口分类服务实例的工厂函数
 * @description 提供 ApiCategoriesService 类的实例，确保服务实例的一致性
 * @returns {ApiCategoriesService} 接口分类服务实例
 */
export const createApiCategoriesService = (): ApiCategoriesService => new ApiCategoriesService();

/**
 * 默认导出的接口分类服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createApiCategoriesService 工厂函数
 */
export default createApiCategoriesService();
