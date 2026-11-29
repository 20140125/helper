import type { ApiResponse } from './api';

// ==============================
// 高德地图选点配置
// ==============================

/** 常用地点（后端地理编码缓存） */
export interface AmapRecentPlace {
  /** 地点名 */
  name: string;
  /** 坐标 "经度,纬度" */
  location: string;
}

/** 高德地图 JS API 前端配置 */
export interface AmapJsConfig {
  /** 是否已配置 JS Key（false 时地图选点不可用，降级为文本输入） */
  configured: boolean;
  /** 高德 JS API Key（Web 端类型） */
  jsKey: string;
  /** JS API 安全密钥 */
  securityCode: string;
  /** 地图默认城市 */
  city: string;
  /** 常用地点候选 */
  recentPlaces: AmapRecentPlace[];
}

// ==============================
// 接口响应
// ==============================

/** GET /api/skill-map/amap-config 响应 */
export type SkillMapAmapConfigResponse = ApiResponse<AmapJsConfig>;
