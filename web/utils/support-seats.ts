// ==============================
// 人工客服席位按角色对账（hp_support_seats）
// @description 坐席不手工指定账号：以 RBAC 配置里 support_agent 角色的用户集合为唯一真源，
//   在写角色配置的同一事务内对齐席位；释放的席位号可复用，不随角色变更累积。
// ==============================
import type { PoolConnection, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import type { RbacConfig } from '@/types/rbac';

/** 客服角色 ID（RBAC 内置角色） */
const SUPPORT_AGENT_ROLE_ID = 'support_agent';

/** 席位对账查询行（模块内部使用） */
interface SeatRow extends RowDataPacket {
  /** 坐席工号 */
  seat_no: string;
  /** 绑定的真人账号，NULL 表示未分配 */
  user_email: string | null;
  /** 是否启用 */
  enabled: number;
}

/**
 * 新建席位并返回工号
 * @param {PoolConnection} conn - RBAC 写入事务的连接
 * @param {string} email - 客服角色用户邮箱
 * @param {SeatRow[]} rows - 对账开始时的席位快照，用于推导下一个工号
 * @returns {Promise<string>} 新建的坐席工号
 * @description 用 INSERT IGNORE 重试，避免并发写配置时算出同一个工号或覆盖已有绑定
 */
const createSeat = async (conn: PoolConnection, email: string, rows: SeatRow[]): Promise<string> => {
  let seq = rows.reduce((max, row) => {
    const matched = /^K(\d+)$/.exec(String(row.seat_no));
    return matched ? Math.max(max, Number(matched[1])) : max;
  }, 0);
  for (let attempt = 0; attempt < 100; attempt += 1) {
    seq += 1;
    const seatNo = `K${String(seq).padStart(3, '0')}`;
    const [result] = await conn.execute<ResultSetHeader>(
      `INSERT IGNORE INTO hp_support_seats
         (\`seat_no\`, \`display_name\`, \`user_email\`, \`enabled\`, \`status\`, \`max_concurrent\`, \`allow_self_service\`)
       VALUES (?, ?, ?, 1, 'online', 1, 0)`,
      [seatNo, `人工客服 ${seatNo}`, email],
    );
    if (result.affectedRows > 0) return seatNo;
  }
  throw new Error('分配客服席位失败：席位号冲突次数过多');
};

/**
 * 按客服角色用户集合对账坐席
 * @param {PoolConnection} conn - RBAC 写入事务的连接
 * @param {RbacConfig} config - 即将落库的 RBAC 配置
 * @returns {Promise<void>} 无返回值
 * @description 角色写入与席位变更同事务：客服角色用户复用空席位或新建 K### 席位，
 *   不再属于客服角色的席位解绑并停用，由 reclaimStaleSupportSessions 惰性结束其会话。
 *   席位状态 / 并发上限等人工配置尽量保留，只纠正绑定关系与启用标志。
 */
export const syncSupportSeatsByRole = async (conn: PoolConnection, config: RbacConfig): Promise<void> => {
  const targets = [...new Set(config.userRoles
    .filter((binding) => binding.roleId === SUPPORT_AGENT_ROLE_ID && binding.email?.trim())
    .map((binding) => binding.email.trim()))];
  const [rows] = await conn.query<SeatRow[]>(
    'SELECT `seat_no`, `user_email`, `enabled` FROM `hp_support_seats` ORDER BY `seat_no` FOR UPDATE',
  );
  const targetSet = new Set(targets);
  const bound = new Set<string>();
  const free: string[] = [];

  for (const row of rows) {
    const email = row.user_email === null ? '' : String(row.user_email);
    if (!email) {
      free.push(String(row.seat_no));
    } else if (!targetSet.has(email)) {
      await conn.execute(
        'UPDATE `hp_support_seats` SET `enabled` = 0, `user_email` = NULL WHERE `seat_no` = ?',
        [row.seat_no],
      );
      free.push(String(row.seat_no));
    } else {
      bound.add(email);
      if (Number(row.enabled) !== 1) {
        await conn.execute('UPDATE `hp_support_seats` SET `enabled` = 1 WHERE `seat_no` = ?', [row.seat_no]);
      }
    }
  }

  for (const email of targets) {
    if (bound.has(email)) continue;
    const reusable = free.shift();
    if (reusable) {
      const [result] = await conn.execute<ResultSetHeader>(
        "UPDATE `hp_support_seats` SET `user_email` = ?, `enabled` = 1, `status` = 'online' "
        + 'WHERE `seat_no` = ? AND `user_email` IS NULL',
        [email, reusable],
      );
      if (result.affectedRows > 0) continue;
    }
    await createSeat(conn, email, rows);
  }
};
