import path from 'path';
import { PROJECT_DIR } from '@/utils/paths';

/**
 * 卡片脚本的临时输出目录：web/public/skill-images/
 * @description 业务脚本统一使用 card_utils.sh 暴出的 CARD_OUTPUT_DIR 写入此目录；
 *              Web 侧读取后立刻转存 hp_card_images 并删除文件，磁盘不再保留图片本体。
 */
export const TOOLS_IMAGES_DIR = path.join(PROJECT_DIR, 'web', 'public', 'skill-images');

/** 旧版卡片图片 URL 前缀（保留兼容，命中时同样从库内输出，本地文件仅作兜底） */
export const TOOLS_IMAGES_URL_PREFIX = '/skill-images';

/** 卡片图片对外 URL 前缀（图片本体存 hp_card_images，由 server.ts 动态输出） */
export const CARD_IMAGES_URL_PREFIX = '/card-images';

// ==============================
// 高德地图选点配置（GET /api/skill-map/amap-config）
// ==============================

/**
 * 常用地点（来自 hp_cache_amap_geocode 扁平行）
 * @description 脚本每次成功解析地址都会往库里写一条，前端地图选点把它作为「最近用过」的快捷候选
 */
export interface AmapRecentPlace {
  /** 地点名（缓存的 key，即原始输入地址） */
  name: string;
  /** 坐标 "经度,纬度" */
  location: string;
}

/**
 * 高德地图 JS API 前端配置
 * @description 由 GET /api/skill-map/amap-config 下发给前端，供地图选点组件初始化 SDK。
 *   JS API 的 Key 与服务端 REST Key 是两种类型，必须单独申请（控制台「Web端(JS API)」）
 */
export interface AmapJsConfig {
  /** 是否已配置 JS Key（未配置时前端降级为普通输入框） */
  configured: boolean;
  /** 高德 JS API Key（Web 端类型） */
  jsKey: string;
  /** JS API 安全密钥（securityJsCode）；为空表示走服务端代理或未开启安全密钥 */
  securityCode: string;
  /** 地图默认城市（取 WEATHER_CITY_NAME，用于限定搜索范围与初始视野） */
  city: string;
  /** 常用地点候选（按缓存顺序，最多 20 条） */
  recentPlaces: AmapRecentPlace[];
}
