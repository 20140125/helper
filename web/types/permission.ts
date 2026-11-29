// ==============================
// RBAC 权限码定义
// ==============================

/**
 * 系统权限码类型（数据库 hp_permissions 为唯一真源）
 * @description 权限码统一用字符串字面量声明，运行时由 withPermission / requirePermission
 *              与查库得到的用户权限列表比对；新增权限只需在权限管理页登记，无需生成本地常量
 */
export type Permission = string;

/**
 * 接口所需权限解析结果
 * @description 由 hp_api_permissions 的地址映射得出，供鉴权中间件比对用户权限
 */
export interface RequiredPermissionResult {
  /** 所需权限码；NULL 表示该接口不校验权限 */
  required: string | null;
  /** 是否已登记映射；false 时应拒绝放行，避免漏配导致越权 */
  configured: boolean;
}
