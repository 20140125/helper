import type { RowDataPacket } from 'mysql2';
import type { PoolConnection } from 'mysql2/promise';
import { getPool } from '@/utils/database/connection';
import { syncSupportSeatsByRole } from '@/utils/support-seats';
import { formatDate } from '@/utils/script';
import { normalizeDbDateTime } from '@/utils/database/datetime';
import type { Permission } from '@/types/permission';
import type { PermissionMeta, PermissionType, RbacConfig, RoleConfig, UserRole } from '@/types/rbac';
import type { UserRecord, UsersStore } from '@/types/auth';

/**
 * 把权限码转换成 hp_permissions.enum_key
 * @param {string} code - 权限码
 * @returns {string} 枚举风格的大写下划线标识
 */
const toEnumKey = (code: string): string => code.toUpperCase().replace(/[^A-Z0-9]+/g, '_');

/**
 * 把数据库 DATETIME 转成统一的时间文本
 * @param {unknown} value - 数据库返回的单元格值
 * @returns {string} yyyy-MM-dd HH:mm:ss 格式文本
 */
const toDateText = (value: unknown): string => {
  if (value instanceof Date) return formatDate(value);
  if (value === null || value === undefined) return '';
  return String(value);
};


/**
 * 从数据库读取权限元信息
 * @returns {Promise<PermissionMeta[]>} 权限元信息列表
 */
export const readPermissionMetasFromDb = async (): Promise<PermissionMeta[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT code, group_id, group_name, label, description, type, route FROM hp_permissions ORDER BY id',
  );
  return rows.map((row) => {
    const meta: PermissionMeta = {
      code: String(row.code) as Permission,
      group_id: String(row.group_id),
      group_name: String(row.group_name),
      label: String(row.label),
      description: row.description === null ? '' : String(row.description),
      type: (row.type === 'edit' ? 'edit' : 'view') as PermissionType,
    };
    if (row.route) meta.route = String(row.route);
    return meta;
  });
};

/**
 * 把权限元信息全量 UPSERT 到数据库
 * @param {PermissionMeta[]} metas - 权限元信息列表
 * @returns {Promise<void>}
 */
export const writePermissionMetasToDb = async (metas: PermissionMeta[]): Promise<void> => {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    for (const meta of metas) {
      await conn.execute(
        `INSERT INTO hp_permissions (enum_key, code, group_id, group_name, label, description, type, route)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE group_id = VALUES(group_id), group_name = VALUES(group_name),
           label = VALUES(label), description = VALUES(description), type = VALUES(type), route = VALUES(route)`,
        [toEnumKey(meta.code), meta.code, meta.group_id, meta.group_name, meta.label,
          meta.description, meta.type, meta.route ?? null],
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

/**
 * 从数据库读取完整 RBAC 配置（角色 + 角色权限 + 用户角色绑定）
 * @returns {Promise<RbacConfig>} RBAC 配置
 */
export const readRbacConfigFromDb = async (): Promise<RbacConfig> => {
  const pool = getPool();
  const [roleRows] = await pool.query<RowDataPacket[]>(
    'SELECT role_key, name, description, builtin, created_at, updated_at FROM hp_roles ORDER BY id',
  );
  const [permissionRows] = await pool.query<RowDataPacket[]>(
    `SELECT r.role_key, p.code FROM hp_role_permissions rp
     JOIN hp_roles r ON r.id = rp.role_id
     JOIN hp_permissions p ON p.id = rp.permission_id
     ORDER BY rp.id`,
  );
  const [bindingRows] = await pool.query<RowDataPacket[]>(
    `SELECT u.email, r.role_key, ur.assigned_at FROM hp_user_roles ur
     JOIN hp_users u ON u.id = ur.user_id
     JOIN hp_roles r ON r.id = ur.role_id`,
  );

  const permissionsByRole = new Map<string, Permission[]>();
  for (const row of permissionRows) {
    const key = String(row.role_key);
    const list = permissionsByRole.get(key) ?? [];
    list.push(String(row.code) as Permission);
    permissionsByRole.set(key, list);
  }

  const roles: RoleConfig[] = roleRows.map((row) => ({
    id: String(row.role_key),
    name: String(row.name),
    description: row.description === null ? '' : String(row.description),
    permissions: permissionsByRole.get(String(row.role_key)) ?? [],
    builtin: Boolean(row.builtin),
    created_at: toDateText(row.created_at),
    updated_at: toDateText(row.updated_at),
  }));
  const userRoles: UserRole[] = bindingRows.map((row) => ({
    email: String(row.email),
    roleId: String(row.role_key),
    assignedAt: toDateText(row.assigned_at),
  }));
  return { roles, userRoles };
};

/**
 * 补齐单个权限码（缺少权限元信息时用自定义默认值）
 * @param {PoolConnection} conn - RBAC 写入事务的连接
 * @param {string} code - 角色中引用的权限码
 * @param {PermissionMeta | undefined} meta - 权限元信息，缺失时走自定义默认值
 * @returns {Promise<void>}
 * @description 已存在的权限码只刷新 label，其余列沿用整份覆盖前的口径
 */
const upsertPermissionCode = async (conn: PoolConnection, code: string, meta?: PermissionMeta): Promise<void> => {
  await conn.execute(
    `INSERT INTO hp_permissions (enum_key, code, group_id, group_name, label, description, type, route)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE label = VALUES(label)`,
    [toEnumKey(code), code, meta?.group_id ?? 'custom', meta?.group_name ?? '自定义',
      meta?.label ?? code, meta?.description ?? '', meta?.type ?? 'edit', meta?.route ?? null],
  );
};

/**
 * 补齐配置引用的权限码并读取权限码到数字主键的映射
 * @param {PoolConnection} conn - RBAC 写入事务的连接
 * @param {RbacConfig} config - 完整 RBAC 配置
 * @returns {Promise<Map<string, number>>} 权限码到 hp_permissions.id 的映射
 * @description 元信息从主池读取，写入与主键查询走同一事务连接
 */
const ensurePermissionCodes = async (conn: PoolConnection, config: RbacConfig): Promise<Map<string, number>> => {
  const metaByCode = new Map((await readPermissionMetasFromDb()).map((m) => [String(m.code), m]));
  const codes = new Set<string>();
  config.roles.forEach((role) => role.permissions.forEach((p) => codes.add(String(p))));
  for (const code of codes) {
    await upsertPermissionCode(conn, code, metaByCode.get(code));
  }
  const [permissionRows] = await conn.query<RowDataPacket[]>('SELECT id, code FROM hp_permissions');
  return new Map(permissionRows.map((row) => [String(row.code), Number(row.id)]));
};

/**
 * UPSERT 单个角色并重建其权限关联
 * @param {PoolConnection} conn - RBAC 写入事务的连接
 * @param {RoleConfig} role - 待写入的角色
 * @param {Map<string, number>} permissionIds - 权限码到数字主键的映射
 * @returns {Promise<void>}
 * @description 先清空该角色的旧关联，再按映射逐条补回权限
 */
const upsertRoleWithPermissions = async (
  conn: PoolConnection,
  role: RoleConfig,
  permissionIds: Map<string, number>,
): Promise<void> => {
  await conn.execute(
    `INSERT INTO hp_roles (role_key, name, description, builtin, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description),
       builtin = VALUES(builtin), updated_at = VALUES(updated_at)`,
    [role.id, role.name, role.description, role.builtin ? 1 : 0,
      normalizeDbDateTime(role.created_at) ?? formatDate(),
      normalizeDbDateTime(role.updated_at) ?? formatDate()],
  );
  const [roleRows] = await conn.query<RowDataPacket[]>('SELECT id FROM hp_roles WHERE role_key = ?', [role.id]);
  const roleId = Number(roleRows[0].id);
  await conn.execute('DELETE FROM hp_role_permissions WHERE role_id = ?', [roleId]);
  for (const code of role.permissions) {
    const permissionId = permissionIds.get(String(code));
    if (permissionId !== undefined) {
      await conn.execute(
        'INSERT IGNORE INTO hp_role_permissions (role_id, permission_id) VALUES (?, ?)',
        [roleId, permissionId],
      );
    }
  }
};

/**
 * 按配置顺序 UPSERT 全部角色并重建权限关联
 * @param {PoolConnection} conn - RBAC 写入事务的连接
 * @param {RbacConfig} config - 完整 RBAC 配置
 * @param {Map<string, number>} permissionIds - 权限码到数字主键的映射
 * @returns {Promise<void>}
 */
const upsertRolesAndPermissions = async (
  conn: PoolConnection,
  config: RbacConfig,
  permissionIds: Map<string, number>,
): Promise<void> => {
  for (const role of config.roles) {
    await upsertRoleWithPermissions(conn, role, permissionIds);
  }
};

/**
 * 删除已从配置中移除的角色（外键级联清理关联）
 * @param {PoolConnection} conn - RBAC 写入事务的连接
 * @param {RbacConfig} config - 完整 RBAC 配置
 * @returns {Promise<void>}
 * @description 配置为空时清空整张角色表
 */
const removeStaleRoles = async (conn: PoolConnection, config: RbacConfig): Promise<void> => {
  if (config.roles.length > 0) {
    const placeholders = config.roles.map(() => '?').join(', ');
    await conn.execute(
      `DELETE FROM hp_roles WHERE role_key NOT IN (${placeholders})`,
      config.roles.map((role) => role.id),
    );
  } else {
    await conn.execute('DELETE FROM hp_roles');
  }
};

/**
 * 用户-角色绑定整体重建（用户不存在时先补一条用户记录）
 * @param {PoolConnection} conn - RBAC 写入事务的连接
 * @param {RbacConfig} config - 完整 RBAC 配置
 * @returns {Promise<void>}
 * @description 用户与角色均存在时才写入绑定，assigned_at 走时间归一
 */
const rebuildUserRoleBindings = async (conn: PoolConnection, config: RbacConfig): Promise<void> => {
  await conn.execute('DELETE FROM hp_user_roles');
  for (const binding of config.userRoles) {
    await conn.execute(
      'INSERT INTO hp_users (email) VALUES (?) ON DUPLICATE KEY UPDATE email = VALUES(email)',
      [binding.email],
    );
    const [userRows] = await conn.query<RowDataPacket[]>('SELECT id FROM hp_users WHERE email = ?', [binding.email]);
    const [roleRows] = await conn.query<RowDataPacket[]>('SELECT id FROM hp_roles WHERE role_key = ?', [binding.roleId]);
    if (userRows.length > 0 && roleRows.length > 0) {
      await conn.execute(
        'INSERT IGNORE INTO hp_user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?)',
        [Number(userRows[0].id), Number(roleRows[0].id), normalizeDbDateTime(binding.assignedAt) ?? formatDate()],
      );
    }
  }
};

/**
 * 把 RBAC 配置整体持久化到数据库
 * @param {RbacConfig} config - 完整 RBAC 配置
 * @returns {Promise<void>}
 * @description 单事务内重建角色权限与用户绑定，并按客服角色用户集合对账坐席席位，
 *   保持与旧「整文件覆盖」一致的语义
 */
export const writeRbacConfigToDb = async (config: RbacConfig): Promise<void> => {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();

    // 1. 补齐角色中引用但权限表里尚不存在的权限码
    const permissionIds = await ensurePermissionCodes(conn, config);

    // 2. 角色 UPSERT + 权限重建
    await upsertRolesAndPermissions(conn, config, permissionIds);

    // 3. 删除已从配置中移除的角色（外键级联清理关联）
    await removeStaleRoles(conn, config);

    // 4. 用户-角色绑定整体重建（用户不存在时先补一条用户记录）
    await rebuildUserRoleBindings(conn, config);

    // 5. 坐席按客服角色对账：与角色绑定同事务，避免席位仍指向已不是客服的账号
    await syncSupportSeatsByRole(conn, config);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

/**
 * 从数据库读取用户列表
 * @returns {Promise<UsersStore>} 用户列表
 */
export const readUsersFromDb = async (): Promise<UsersStore> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT email, is_admin, first_login_at, last_login_at FROM hp_users ORDER BY id',
  );
  const users: UserRecord[] = rows.map((row) => ({
    email: String(row.email),
    isAdmin: Boolean(row.is_admin),
    firstLoginAt: toDateText(row.first_login_at),
    lastLoginAt: toDateText(row.last_login_at),
  }));
  return { users };
};

/**
 * 超级管理员邮箱内存快照
 * @description hp_users.is_admin 的投影，由 syncSuperAdminFromEnv 在启动时加载；
 *   运行时所有身份判定读该快照，不再直接比对 MAIL_USERNAME
 */
let superAdminEmails: Set<string> = new Set();

/**
 * 从 hp_users 重新加载超级管理员邮箱快照
 * @returns {Promise<void>}
 * @description 读取 is_admin = 1 的邮箱；调用点为启动对齐或显式身份刷新
 */
export const refreshSuperAdminEmails = async (): Promise<void> => {
  const [rows] = await getPool().query<RowDataPacket[]>('SELECT email FROM hp_users WHERE is_admin = 1');
  superAdminEmails = new Set(rows.map((row) => String(row.email)));
};

/**
 * 按 MAIL_USERNAME 对齐 hp_users.is_admin
 * @returns {Promise<void>}
 * @description MAIL_USERNAME 是超管的权威配置：该邮箱置 1、其余置 0，随后重载快照。
 *   对齐只在启动阶段执行，运行时判定一律读库表快照，保证身份口径唯一
 */
export const syncSuperAdminFromEnv = async (): Promise<void> => {
  const pool = getPool();
  const adminEmail = (process.env.MAIL_USERNAME ?? '').trim();
  if (adminEmail) {
    await pool.execute(
      `INSERT INTO hp_users (email, is_admin) VALUES (?, 1)
       ON DUPLICATE KEY UPDATE is_admin = 1`,
      [adminEmail],
    );
    await pool.execute('UPDATE hp_users SET is_admin = 0 WHERE email <> ?', [adminEmail]);
  }
  await refreshSuperAdminEmails();
};

/**
 * 同步判断邮箱是否为超级管理员
 * @param {string} email - 用户邮箱
 * @returns {boolean} 是否为超级管理员
 * @description 数据源为 hp_users.is_admin 快照；保持同步语义，供全局鉴权中间件与同步 map 使用
 */
export const isSuperAdminEmail = (email: string): boolean => superAdminEmails.has(email);

/**
 * 记录用户登录（存在则仅更新最近登录时间）
 * @param {string} email - 用户邮箱
 * @returns {Promise<void>}
 * @description 不再回写 is_admin：新用户按表默认值 0 创建，已有行保留库中原值，避免登录污染身份真源
 */
export const upsertUserLogin = async (email: string): Promise<void> => {
  const now = formatDate();
  await getPool().execute(
    `INSERT INTO hp_users (email, first_login_at, last_login_at) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE last_login_at = VALUES(last_login_at)`,
    [email, now, now],
  );
};
