import type { ApiResponse } from './api';
import type { SystemStatusData } from './status';
import type { WebServiceStatusData } from './web-service';
import type { Rule } from './rule';
import type { LogSourceInfo } from './log';
import type { Webhook } from './webhook';
import type { TemplateConfig } from './template';
import type { TemplateItem } from './playground';
import type { AmapJsConfig } from './skill-map';
import type { RbacRolesResponse } from './rbac';
import type { ApiCategoryListResponse, ApiItemListResponse } from './api-management';

/**
 * 首页首屏聚合数据
 * @description 后端按各子接口原有权限码逐块返回，未授权的块为 undefined
 */
export interface BootstrapData {
  /** 系统状态 */
  system?: SystemStatusData;
  /** Web 服务状态 */
  webService?: WebServiceStatusData;
  /** 自定义规则列表 */
  rules?: Rule[];
  /** 日志来源列表 */
  logs?: LogSourceInfo[];
  /** 运行时配置（与 GET /api/config 的 data 一致） */
  config?: { config: Record<string, string> };
  /** 脱敏后的 Webhook 列表（与 GET /api/webhooks 的 data 一致） */
  webhooks?: { webhooks: Webhook[] };
  /** 消息模板配置（与 GET /api/templates 的 data 一致） */
  templates?: TemplateConfig;
  /** Playground 表单模板列表（与 GET /api/playground 的 data 一致） */
  playground?: { data: TemplateItem[] };
  /** 高德 JS API 配置（与 GET /api/skill-map/amap-config 的 data 一致） */
  amapConfig?: AmapJsConfig;
  /** 角色管理页数据（与 GET /api/rbac/roles 的 data 一致） */
  rbacRoles?: RbacRolesResponse['data'];
  /** 接口分类列表（与 GET /api/api-management/categories 的 data 一致） */
  apiCategories?: ApiCategoryListResponse['data'];
  /** 接口条目列表（与 GET /api/api-management/items 的 data 一致） */
  apiItems?: ApiItemListResponse['data'];
}

/** 首屏聚合接口响应 */
export type BootstrapResponse = ApiResponse<BootstrapData>;
