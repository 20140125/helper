import type { Request, Response, NextFunction, Router } from 'express';
import type { Permission } from '@/types/permission';
import { verifyJwt, isAdminEmail } from './auth';
import {
  getUserAuthInfo,
  resolveRequiredPermission,
  loadApiPermissionRules,
  isApiPermissionRulesLoaded,
  isSuperAdminOnlyPermission,
} from './rbac';
import { returnResponse, ErrorCode } from './response';

// ==============================
// Express Request 扩展
// ==============================

/**
 * 扩展 Express Request 接口，附加用户信息
 * @description JWT 中间件解析成功后，将用户邮箱和权限列表挂到 req 上
 */
declare global {
  namespace Express {
    interface Request {
      /** 当前登录用户的邮箱 */
      userEmail?: string;
      /** 当前用户的权限码列表 */
      userPermissions?: Permission[];
      /** 当前用户是否为超级管理员（hp_users.is_admin） */
      userIsAdmin?: boolean;
      /** 当前用户的角色 ID */
      userRoleId?: string;
    }
  }
}

// ==============================
// 权限中间件
// ==============================

/**
 * 从 Cookie 头中解析指定 cookie 的值
 * @description 与 server.ts 顶层鉴权中间件保持一致，避免新增依赖；地址栏直访场景仅有 Cookie，无 Authorization Header
 * @param cookieHeader - 原始 Cookie 头
 * @param name - cookie 名
 * @returns 解码后的 cookie 值；不存在返回 null
 */
export const readCookie = (cookieHeader: string | undefined, name: string): string | null => {
  if (!cookieHeader) return null;
  const segments = cookieHeader.split(';');
  for (const seg of segments) {
    const idx = seg.indexOf('=');
    if (idx === -1) continue;
    const key = seg.slice(0, idx).trim();
    if (key !== name) continue;
    const value = seg.slice(idx + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
};

/**
 * 从请求中获取认证 token
 * @param req - Express Request
 * @returns token 字符串；不存在返回 null
 */
export const getAuthToken = (req: Request): string | null => {
  const authHeader = req.headers['authorization'];
  const headerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const cookieToken = readCookie(req.headers.cookie, 'auth_token');
  return headerToken || cookieToken;
};

/**
 * 从请求中解析用户信息并挂载到 req 上
 * @description 在 JWT 鉴权中间件通过后调用，提取 email → 查 RBAC 配置 → 计算权限列表
 *              token 取值优先级：Authorization Header > auth_token Cookie（兼容浏览器地址栏直访）
 */
export const attachUserInfo = async (req: Request): Promise<void> => {
  const token = getAuthToken(req);
  if (!token) return;

  const payload = verifyJwt(token);
  if (!payload) return;

  const isSuperAdmin = isAdminEmail(payload.email);
  req.userEmail = payload.email;
  req.userIsAdmin = isSuperAdmin;
  const authInfo = await getUserAuthInfo(payload.email, isSuperAdmin);
  req.userRoleId = authInfo.roleId;
  req.userPermissions = authInfo.permissions;
};

/**
 * 权限校验中间件工厂函数（单路由级别使用）
 * @param requiredPermission - 当前接口所需的权限码
 * @returns Express 中间件
 * @description 检查 req.userPermissions 中是否包含所需权限，不具备则返回 403
 *
 * @example
 * ```ts
 * router.post('/start', requirePermission('daemon:edit'), (_req, res) => {
 *   // 仅 admin 可执行
 * });
 * ```
 */
export const requirePermission = (requiredPermission: Permission) =>
  (req: Request, res: Response, next: NextFunction): void => {
    const permissions = req.userPermissions ?? [];
    if (!permissions.includes(requiredPermission)) {
      returnResponse(res, ErrorCode.FORBIDDEN, { requiredPermission }, '权限不足，无法执行此操作');
      return;
    }
    next();
  };

// ==============================
// 路由级权限中间件
// ==============================

/**
 * 为路由模块包裹统一权限中间件
 * @param router - Express Router 实例
 * @returns {Router[]} [guard, router]，供 app.use(path, ...withPermission(router)) 展开
 * @description 不再接收读写权限配置：按 req.baseUrl 从 hp_api_permissions 查出所需权限码，
 *              再与查库得到的 req.userPermissions 比对；未登记映射或映射加载失败时拒绝放行；
 *              权限码属于超管专属页面（hp_nav_items.super_admin_only）时额外按身份兜底
 *
 * @example
 * ```ts
 * app.use('/api/config', ...withPermission(configRouter));
 * ```
 */
export const withPermission = (router: Router): Router[] => {
  const guard = (req: Request, res: Response, next: NextFunction): void => {
    const authorize = (): void => {
      const { required, configured } = resolveRequiredPermission(req.method, req.baseUrl, req.path);
      if (!configured) {
        returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, `接口 ${req.baseUrl} 未登记权限映射，请维护 hp_api_permissions`);
        return;
      }
      if (!required) {
        next();
        return;
      }

      const permissions = req.userPermissions ?? [];
      if (!permissions.includes(required)) {
        returnResponse(res, ErrorCode.FORBIDDEN, { requiredPermission: required }, '权限不足，无法执行此操作');
        return;
      }
      // 超管专属页面按身份兜底：即使权限码被误配给其他角色，也不放行对应接口
      if (isSuperAdminOnlyPermission(required) && !req.userIsAdmin) {
        returnResponse(res, ErrorCode.FORBIDDEN, { requiredPermission: required }, '仅超级管理员可执行此操作');
        return;
      }
      next();
    };

    if (!isApiPermissionRulesLoaded()) {
      loadApiPermissionRules().then(authorize).catch((err: unknown) => {
        returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, `接口权限映射加载失败：${(err as Error).message}`);
      });
      return;
    }
    authorize();
  };

  return [guard as unknown as Router, router];
};
