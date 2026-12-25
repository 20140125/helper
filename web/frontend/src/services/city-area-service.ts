import { BaseService } from './base-service';
import type { CityAreaListResult, CityAreaSearchResult } from '@/types/city-area';

// ==============================
// Service 类
// ==============================

/**
 * 五级行政区划服务类
 * @description 封装 /api/city-areas 的只读查询，供配置页天气城市联动使用
 */
export class CityAreaService extends BaseService {
  /**
   * 查询行政区划节点
   * @param {{ parent?: string; maxLevel?: number }} params - parent 取直接子级，maxLevel 取前三级全量
   * @returns {Promise<CityAreaListResult>} 节点列表响应
   * @description 数据源为 hp_city_areas；村级节点必须按 parent 懒加载
   * @example
   * const service = new CityAreaService();
   * const { data } = await service.fetchAreas({ parent: '110101' });
   */
  fetchAreas = async (params: { parent?: string; maxLevel?: number }): Promise<CityAreaListResult> => {
    return this.get<CityAreaListResult>('/city-areas', { params });
  };

  /**
   * 按地名关键字搜索五级行政区划
   * @param {string} keyword - 地名关键字（省 / 市 / 区县 / 乡镇街道 / 村居社区名称片段）
   * @returns {Promise<CityAreaSearchResult>} 匹配节点及其完整链路
   * @description 供配置页「快速定位」输入框远程搜索使用
   */
  searchAreas = async (keyword: string): Promise<CityAreaSearchResult> => {
    return this.get<CityAreaSearchResult>('/city-areas/search', { params: { keyword } });
  };
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建五级行政区划服务实例的工厂函数
 * @description 提供服务实例，确保服务实例的一致性
 * @returns {CityAreaService} 服务实例
 */
export const createCityAreaService = (): CityAreaService => {
  return new CityAreaService();
};

/**
 * 默认导出的服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createCityAreaService 工厂函数
 */
export default createCityAreaService();
