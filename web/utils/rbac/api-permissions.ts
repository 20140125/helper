/**
 * 接口地址与所需权限码映射
 * @description 数据库 hp_api_permissions 为唯一真源：建表与初始播种由 sql/rbac/07_api_permissions.sql 负责，
 *              运行时不建表、不写数据，只加载内存快照；withPermission 按请求地址查出所需权限码，
 *              再与查库得到的用户权限列表比对
 */
import type { RowDataPacket } from 'mysql2';
import { getPool } from '@/utils/database/connection';
import type { RequiredPermissionResult } from '@/types/permission';

/** 单条映射规则（模块内部使用） */
interface ApiPermissionRule {
  /** 路由挂载前缀 */
  pathPrefix: string;
  /** 读方法所需权限码 */
  readCode: string | null;
  /** 写方法所需权限码 */
  writeCode: string | null;
  /** 写方法但按读权限放行的相对路径 */
  readPaths: string[];
}

/** 只读 HTTP 方法 */
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** 快照缓存时长（毫秒）；到期后中间件自动重新查库，管理页改映射无需重启 */
const CACHE_TTL_MS = 60_000;

/** 映射内存快照 */
let rules: Map<string, ApiPermissionRule> = new Map();

/** 是否已成功加载过快照 */
let loaded = false;

/** 快照加载时刻 */
let loadedAt = 0;

/** 仅超级管理员可访问的权限码前缀（来自 hp_nav_items.super_admin_only） */
let superAdminPrefixes: Set<string> = new Set();

/**
 * 从导航表加载超管专属页面的权限码前缀
 * @returns {Promise<void>}
 * @description 导航表由 41 号 SQL 播种、启动时幂等建表；表尚未就绪时只告警并保持空集合，
 *   不阻断接口权限映射加载，导航表初始化后由启动流程重载一次即可生效
 */
const loadSuperAdminPrefixes = async (): Promise<void> => {
  try {
    const [rows] = await getPool().query<RowDataPacket[]>(
      "SELECT permission_code FROM hp_nav_items WHERE super_admin_only = 1 AND permission_code <> ''",
    );
    superAdminPrefixes = new Set(rows.map((row) => String(row.permission_code).replace(/:(view|edit)$/, '')));
  } catch (err) {
    console.warn('[DB] hp_nav_items 暂不可用，超管专属接口兜底待导航表初始化后重载：', (err as Error).message);
    superAdminPrefixes = new Set();
  }
};

/**
 * 判断所需权限码是否属于超管专属页面
 * @param {string} permission - 接口所需权限码
 * @returns {boolean} 是否需要超级管理员身份
 * @description 按 resource:action 的资源前缀匹配，覆盖同一页面 view / edit 等全部权限码
 */
export const isSuperAdminOnlyPermission = (permission: string): boolean => {
  for (const prefix of superAdminPrefixes) {
    if (permission === prefix || permission.startsWith(`${prefix}:`)) return true;
  }
  return false;
};

/**
 * 从数据库加载映射快照
 * @returns {Promise<number>} 已启用的映射条数
 * @description 每次调用全量替换接口映射与超管专属前缀两份快照；表不存在时直接抛错，
 *              表为空时返回 0，由中间件拒绝放行，避免漏配导致越权
 */
export const loadApiPermissionRules = async (): Promise<number> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT path_prefix, read_permission_code, write_permission_code, read_paths FROM hp_api_permissions WHERE enabled = 1',
  );
  const next = new Map<string, ApiPermissionRule>();
  rows.forEach((row) => {
    let readPaths: string[] = [];
    const raw = row.read_paths;
    if (Array.isArray(raw)) {
      readPaths = raw.map(String);
    } else if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) readPaths = parsed.map(String);
      } catch {
        readPaths = [];
      }
    }
    next.set(String(row.path_prefix), {
      pathPrefix: String(row.path_prefix),
      readCode: row.read_permission_code === null ? null : String(row.read_permission_code),
      writeCode: row.write_permission_code === null ? null : String(row.write_permission_code),
      readPaths,
    });
  });
  rules = next;
  loaded = true;
  loadedAt = Date.now();
  await loadSuperAdminPrefixes();
  return rules.size;
};

/**
 * 快照是否可用
 * @returns {boolean} 非空且未过期返回 true
 * @description 空表或缓存到期都返回 false，触发重新查库：导入种子 / 修改映射后无需重启即可生效
 */
export const isApiPermissionRulesLoaded = (): boolean =>
  loaded && rules.size > 0 && Date.now() - loadedAt < CACHE_TTL_MS;

/**
 * 按请求地址解析所需权限码
 * @param {string} method - HTTP 方法
 * @param {string} baseUrl - 路由挂载前缀（Express req.baseUrl）
 * @param {string} path - 挂载点内的相对路径（Express req.path）
 * @returns {RequiredPermissionResult} 所需权限码与规则是否存在
 * @description 按最长路径前缀匹配；configured=false 表示该接口未登记映射，中间件应拒绝放行
 */
export const resolveRequiredPermission = (
  method: string,
  baseUrl: string,
  path: string,
): RequiredPermissionResult => {
  const fullPath = `${baseUrl}${path === '/' ? '' : path}`;
  let matched: ApiPermissionRule | undefined;
  let matchedLength = -1;
  rules.forEach((rule, prefix) => {
    const hit = fullPath === prefix || fullPath.startsWith(`${prefix}/`);
    if (hit && prefix.length > matchedLength) {
      matched = rule;
      matchedLength = prefix.length;
    }
  });
  if (!matched) return { required: null, configured: false };
  const isRead = READ_METHODS.has(method) || matched.readPaths.includes(path);
  return { required: isRead ? matched.readCode : matched.writeCode, configured: true };
};
