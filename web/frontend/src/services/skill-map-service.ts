// 本服务仅提供高德地图 JS API 配置，供 auto-map-picker 地图选点组件初始化 SDK

import { BaseService } from './base-service';
import type { SkillMapAmapConfigResponse } from '@/types/skill-map';

// ==============================
// Service 类
// ==============================

/**
 * 技能地图服务管理类
 * @description 封装 /api/skill-map/amap-config 接口，仅提供高德地图 JS API 配置查询能力
 */
export class SkillMapService extends BaseService {
  /**
   * 获取高德地图 JS API 配置
   * @returns {Promise<SkillMapAmapConfigResponse>} 地图配置响应（含常用地点）
   * @description 供地图选点组件初始化高德 SDK；configured=false 表示未配置 JS Key，应降级为文本输入
   * @example
   * const service = new SkillMapService();
   * const { configured, city } = await service.fetchAmapConfig();
   */
  fetchAmapConfig = async (): Promise<SkillMapAmapConfigResponse> => {
    return this.get<SkillMapAmapConfigResponse>('/skill-map/amap-config');
  };
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建技能地图服务实例的工厂函数
 * @description 提供 SkillMapService 类的实例，确保服务实例的一致性
 * @returns {SkillMapService} 技能地图服务实例
 */
export const createSkillMapService = (): SkillMapService => new SkillMapService();

/**
 * 默认导出的技能地图服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createSkillMapService 工厂函数
 */
export default createSkillMapService();
