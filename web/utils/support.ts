import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { getPool } from '@/utils/database/connection';
import {
  getOrCreateConversation,
  insertChatMessage,
  deliverMessage,
} from './messaging';
import { pushToUser } from './realtime';

/**
 * 人工客服与坐席队列
 * @description 用户与固定的「人工客服号」会话：发言即创建服务请求并进入排队，
 *   在线坐席自动或手动接入后在同一会话里回复，结束会话释放席位并接下一位。
 *   消息正文复用 hp_chat_messages，站内留档复用 hp_user_messages；排队 / 接入等
 *   状态提示以系统通知落在同一会话里，刷新后仍可见。
 *   AI 助手只在点击弹出的全局抽屉里，不参与消息中心的任何会话。
 */

/** 人工客服号（虚拟账号，仅用于消息落库） */
export const SUPPORT_AGENT = 'support@helper.local';

/** 系统通知虚拟账号：状态提示由前端渲染为居中提示条，不冒充真人回复 */
export const SYSTEM_NOTICE_SENDER = 'system@helper.local';

/** 坐席多久没有回应就自动结束会话（分钟）：以坐席最后一次回复时间为准 */
const SUPPORT_NO_REPLY_TIMEOUT_MINUTES = 2;

/** 会话结束提示：手动 / 用户自助结束 */
const SUPPORT_CLOSE_NOTICE = '本次人工服务已结束，如需继续咨询可以重新发起。';

/** 会话结束提示：坐席超时未回应，分钟数跟随阈值常量，避免调参后文案失真 */
const SUPPORT_NO_REPLY_NOTICE =
  `坐席超过 ${SUPPORT_NO_REPLY_TIMEOUT_MINUTES} 分钟未回应，本次人工服务已自动结束，如需继续咨询可以重新发起。`;

/** 会话结束提示：坐席离线 / 被禁用 / 席位记录缺失 */
const SUPPORT_SEAT_OFFLINE_NOTICE =
  '坐席已离线，本次人工服务已结束，如需继续咨询可以重新发起。';

/**
 * 生成坐席消息虚拟账号
 * @description 用户侧只见坐席号，不暴露坐席背后真人员的登录邮箱
 * @param {string} seatNo - 坐席工号
 * @returns {string} 落库用的 sender 邮箱
 */
export const seatSender = (seatNo: string): string => `seat:${seatNo}@helper.local`;

/** 客服会话状态：idle 未接入、waiting_human 排队中、human 坐席已接入 */
export type SupportStatus = 'idle' | 'waiting_human' | 'human';

/** 客服会话记录 */
export interface SupportSession {
  /** 记录 ID */
  id: number;
  /** 提问用户邮箱 */
  user_email: string;
  /** 复用的聊天会话 ID */
  conversation_id: number;
  /** 当前状态 */
  status: SupportStatus;
  /** 接入坐席号（DB 历史列名 agent_email） */
  seat_no: string | null;
}

/** 人工坐席（对外服务身份，与登录账号解耦） */
export interface SupportSeat {
  /** 坐席工号 */
  seat_no: string;
  /** 用户侧显示名 */
  display_name: string;
  /** 绑定的真人账号，NULL 表示公共坐席 */
  user_email: string | null;
  /** 是否启用 */
  enabled: number;
  /** 在线状态 online / offline */
  status: string;
  /** 最大同时服务会话数 */
  max_concurrent: number;
  /** 是否允许服务自己发起的会话 */
  allow_self_service: number;
}

/**
 * 统计某用户前面还有几位在排队
 * @description 按请求时间先进先出；未排队 / 已接入时返回 0
 * @param {string} userEmail - 提问用户邮箱
 * @returns {Promise<number>} 前面等待的人数
 */
export const queuePositionOf = async (userEmail: string): Promise<number> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT COUNT(*) AS ahead FROM hp_support_sessions
     WHERE status = 'waiting_human'
       AND IFNULL(requested_at, updated_at) < (
         SELECT IFNULL(requested_at, updated_at) FROM hp_support_sessions WHERE user_email = ?
       )`,
    [userEmail],
  );
  return Number(rows[0]?.ahead ?? 0);
};

/**
 * 读取或创建某用户的客服会话
 * @param {string} userEmail - 提问用户邮箱
 * @returns {Promise<SupportSession>} 客服会话
 */
export const getOrCreateSupportSession = async (userEmail: string): Promise<SupportSession> => {
  const conversationId = await getOrCreateConversation(userEmail, SUPPORT_AGENT);
  await getPool().execute(
    `INSERT INTO hp_support_sessions (user_email, conversation_id, status) VALUES (?, ?, 'idle')
     ON DUPLICATE KEY UPDATE conversation_id = VALUES(conversation_id)`,
    [userEmail, conversationId],
  );
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT id, user_email, conversation_id, status, agent_email AS seat_no '
    + 'FROM hp_support_sessions WHERE user_email = ?', [userEmail],
  );
  return rows[0] as unknown as SupportSession;
};

/**
 * 更新客服会话状态
 * @param {string} userEmail - 提问用户邮箱
 * @param {SupportStatus} status - 目标状态
 * @param {string | null} [seatNo] - 接入坐席号，结束会话时传 null
 * @returns {Promise<void>}
 */
export const updateSupportStatus = async (
  userEmail: string, status: SupportStatus, seatNo: string | null = null,
): Promise<void> => {
  await getPool().execute(
    `UPDATE hp_support_sessions
     SET status = ?, agent_email = ?,
         requested_at = IF(? = 'waiting_human', NOW(), requested_at),
         taken_at = IF(? = 'human', NOW(), taken_at)
     WHERE user_email = ?`,
    [status, seatNo, status, status, userEmail],
  );
};

/**
 * 列出待接入 / 已接入的客服会话（客服侧）
 * @description 待接入按 requested_at 先进先出，保证排队公平
 * @param {string} [viewerEmail] - 当前客服邮箱；传入时排除其自己发起的请求
 * @returns {Promise<RowDataPacket[]>} 会话列表
 */
export const listPendingSupport = async (viewerEmail?: string): Promise<RowDataPacket[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT user_email, conversation_id, status, agent_email AS seat_no, '
    + 'DATE_FORMAT(requested_at, \'%Y-%m-%d %H:%i:%s\') AS requested_at, '
    + 'DATE_FORMAT(updated_at, \'%Y-%m-%d %H:%i:%s\') AS updated_at '
    + 'FROM hp_support_sessions WHERE status IN (\'waiting_human\', \'human\') '
    + 'AND user_email <> ? '
    + 'ORDER BY (status = \'waiting_human\') DESC, requested_at ASC, updated_at ASC LIMIT 50',
    [viewerEmail ?? ''],
  );
  return rows;
};

/**
 * 列出当前登录人绑定的坐席
 * @description 席位必须绑定具体账号；未分配（user_email 为 NULL）的席位不允许任何人接入
 * @param {string} operatorEmail - 当前登录人邮箱
 * @returns {Promise<SupportSeat[]>} 坐席列表
 */
export const listSeats = async (operatorEmail: string): Promise<SupportSeat[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT seat_no, display_name, user_email, enabled, status, max_concurrent, allow_self_service '
    + 'FROM hp_support_seats WHERE enabled = 1 AND user_email = ? '
    + 'ORDER BY seat_no', [operatorEmail],
  );
  return rows as unknown as SupportSeat[];
};

/**
 * 读取启用坐席的工号与绑定账号映射
 * @description 申请人侧据此在会话激活期间收敛入口：服务自己的坐席真人账号不再作为
 *   第二个可聊对象出现，避免「人工客服会话」与「坐席私聊」两条并行通道造成漏消息
 * @returns {Promise<Record<string, string>>} 坐席工号到真人账号的映射
 */
export const listSeatAccounts = async (): Promise<Record<string, string>> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT seat_no, user_email FROM hp_support_seats '
    + 'WHERE enabled = 1 AND user_email IS NOT NULL',
  );
  return rows.reduce<Record<string, string>>((acc, row) => {
    acc[String(row.seat_no)] = String(row.user_email);
    return acc;
  }, {});
};

/**
 * 读取指定坐席
 * @param {string} seatNo - 坐席工号
 * @param {string} operatorEmail - 当前登录人邮箱，用于校验绑定账号
 * @returns {Promise<SupportSeat | null>} 坐席或 null
 */
export const getSeat = async (seatNo: string, operatorEmail: string): Promise<SupportSeat | null> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT seat_no, display_name, user_email, enabled, status, max_concurrent, allow_self_service '
    + 'FROM hp_support_seats WHERE seat_no = ? AND enabled = 1 AND user_email = ?',
    [seatNo, operatorEmail],
  );
  return (rows[0] as unknown as SupportSeat) ?? null;
};

/**
 * 按坐席号读取坐席（提问用户侧转发消息用）
 * @description 用户继续发言时会话已绑定 seat_no，只需据此找到坐席；
 *   不能拿提问用户邮箱去校验坐席绑定账号，否则消息永远转发不到坐席。
 *   坐席身份校验只发生在 history / take / reply / close 等坐席侧接口。
 * @param {string} seatNo - 坐席工号
 * @returns {Promise<SupportSeat | null>} 坐席或 null
 */
export const getSeatByNo = async (seatNo: string): Promise<SupportSeat | null> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT seat_no, display_name, user_email, enabled, status, max_concurrent, allow_self_service '
    + 'FROM hp_support_seats WHERE seat_no = ? AND enabled = 1',
    [seatNo],
  );
  return (rows[0] as unknown as SupportSeat) ?? null;
};

/**
 * 挑选可分配的在线坐席
 * @description 只选启用且在线、并发未满、自服务策略允许的坐席；按上次分配时间轮询（最闲优先）
 * @param {string} userEmail - 提问用户邮箱
 * @returns {Promise<SupportSeat | null>} 可用坐席或 null
 */
export const pickAvailableSeat = async (userEmail: string): Promise<SupportSeat | null> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT s.seat_no, s.display_name, s.user_email, s.enabled, s.status, '
    + 's.max_concurrent, s.allow_self_service, '
    + '(SELECT COUNT(*) FROM hp_support_sessions ss '
    + 'WHERE ss.agent_email = s.seat_no AND ss.status = \'human\') AS active_count '
    + 'FROM hp_support_seats s '
    + 'WHERE s.enabled = 1 AND s.status = \'online\' '
    + 'AND s.user_email IS NOT NULL '
    + 'AND (s.allow_self_service = 1 OR s.user_email <> ?) '
    + 'HAVING active_count < s.max_concurrent '
    + 'ORDER BY s.last_assigned_at IS NULL DESC, s.last_assigned_at ASC, s.seat_no ASC LIMIT 1',
    [userEmail],
  );
  return (rows[0] as unknown as SupportSeat) ?? null;
};

/**
 * 原子接单：把会话绑定到坐席
 * @description 条件更新保证多人同时点「接入」只有一个成功；并复核并发上限与自服务策略
 * @param {string} userEmail - 提问用户邮箱
 * @param {SupportSeat} seat - 拟接入坐席
 * @param {string | null} operatorEmail - 手动接单的登录人；自动分配时传 null
 * @returns {Promise<boolean>} 是否接单成功
 */
export const claimSupportSession = async (
  userEmail: string, seat: SupportSeat, operatorEmail: string | null,
): Promise<boolean> => {
  const actor = operatorEmail ?? seat.user_email;
  if (Number(seat.allow_self_service) !== 1 && actor && actor === userEmail) return false;
  const [active] = await getPool().query<RowDataPacket[]>(
    'SELECT COUNT(*) AS total FROM hp_support_sessions '
    + 'WHERE agent_email = ? AND status = \'human\'', [seat.seat_no],
  );
  if (Number(active[0].total) >= Number(seat.max_concurrent)) return false;
  const [result] = await getPool().execute<ResultSetHeader>(
    `UPDATE hp_support_sessions
     SET status = 'human', agent_email = ?,
         requested_at = IFNULL(requested_at, NOW()), taken_at = NOW()
     WHERE user_email = ? AND status IN ('idle', 'waiting_human')`,
    [seat.seat_no, userEmail],
  );
  if (result.affectedRows === 0) return false;
  await getPool().execute(
    'UPDATE hp_support_seats SET last_assigned_at = NOW() WHERE seat_no = ?', [seat.seat_no],
  );
  return true;
};

/**
 * 通知在线坐席有新请求（在线推 SSE，离线写站内消息留档）
 * @param {string} userEmail - 提问用户邮箱
 * @param {string} preview - 请求内容摘要
 * @param {number} conversationId - 会话 ID
 * @returns {Promise<boolean>} 是否存在在线坐席
 */
export const notifySeats = async (
  userEmail: string, preview: string, conversationId: number,
): Promise<boolean> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT user_email FROM hp_support_seats '
    + 'WHERE enabled = 1 AND status = \'online\' AND user_email IS NOT NULL',
  );
  // 不过滤申请人本人：坐席可能在另一个窗口用同一账号值守，也需要收到队列通知
  const recipients = new Set(rows.map((row) => String(row.user_email)));
  for (const email of recipients) {
    pushToUser(email, 'support_request', { userEmail, conversationId, preview });
  }
  if (recipients.size > 0) {
    await deliverMessage(
      [...recipients], 'chat', 'chat', `人工客服请求：${userEmail}`, preview, String(conversationId),
    );
  }
  return recipients.size > 0;
};

/**
 * 发起一次人工客服接入请求
 * @description 有空闲在线坐席则直接接入，否则进入队列并通知所有在线坐席；
 *   /support/request（点入口即申请）与 /support/chat（直接发消息）共用这一套状态机。
 * @param {string} userEmail - 提问用户邮箱
 * @param {number} conversationId - 客服会话 ID
 * @param {string} preview - 请求摘要
 * @returns {Promise<{ status: SupportStatus; seatNo: string | null; notice: string }>} 最新状态与系统通知
 */
export const startSupportRequest = async (
  userEmail: string, conversationId: number, preview: string,
): Promise<{ status: SupportStatus; seatNo: string | null; notice: string }> => {
  // 先回收陈旧会话再挑席位，否则被占死的席位会让后续用户一直排队
  await reclaimStaleSupportSessions();
  const seat = await pickAvailableSeat(userEmail);
  const claimed = seat ? await claimSupportSession(userEmail, seat, null) : false;
  if (claimed && seat) {
    await announceSeatJoined(userEmail, conversationId, seat);
    notifyAssigned(seat, userEmail, conversationId);
    return { status: 'human', seatNo: seat.seat_no, notice: '' };
  }
  await updateSupportStatus(userEmail, 'waiting_human');
  const online = await notifySeats(userEmail, preview, conversationId);
  const ahead = await queuePositionOf(userEmail);
  pushToUser(userEmail, 'support_status', { status: 'waiting_human', seatNo: null, displayName: '' });
  return {
    status: 'waiting_human',
    seatNo: null,
    notice: online
      ? `已收到你的问题，正在为你接入人工客服；前面还有 ${ahead} 位，坐席接入前可以继续留言。`
      : '当前没有在线坐席，你的留言已保留；坐席上线后会从这里继续回复你。',
  };
};

/**
 * 把用户消息转给已接入坐席
 * @param {SupportSeat} seat - 接入坐席
 * @param {string} userEmail - 提问用户
 * @param {string} content - 消息正文
 * @param {number} conversationId - 会话 ID
 * @returns {Promise<void>}
 */
export const forwardToSeat = async (
  seat: SupportSeat, userEmail: string, content: string, conversationId: number,
): Promise<void> => {
  const recipients = seat.user_email ? [seat.user_email] : [];
  for (const email of recipients) {
    pushToUser(email, 'support_message', { userEmail, conversationId, content, seatNo: seat.seat_no });
  }
  if (recipients.length > 0) {
    await deliverMessage(
      recipients, 'chat', 'chat', `用户 ${userEmail}`, content, String(conversationId),
    );
  }
};

/**
 * 写入一条客服消息并实时推送给提问用户
 * @param {string} userEmail - 提问用户
 * @param {number} conversationId - 会话 ID
 * @param {string} sender - 消息身份（用户 / 坐席 / 系统通知虚拟号）
 * @param {string} content - 正文
 * @param {string} [clientId] - 发起页乐观消息标识，随回推用于去重
 * @returns {Promise<number>} 消息 ID
 */
export const pushSupportMessage = async (
  userEmail: string, conversationId: number, sender: string, content: string, clientId = '',
): Promise<number> => {
  const id = await insertChatMessage(conversationId, sender, content);
  pushToUser(userEmail, 'chat', {
    id, conversationId, sender_email: sender, content,
    ...(clientId ? { clientId } : {}),
  });
  return id;
};

/**
 * 广播坐席接入：写入系统消息并推送状态变更给用户侧
 * @param {string} userEmail - 提问用户
 * @param {number} conversationId - 会话 ID
 * @param {SupportSeat} seat - 接入坐席
 * @returns {Promise<void>}
 */
export const announceSeatJoined = async (
  userEmail: string, conversationId: number, seat: SupportSeat,
): Promise<void> => {
  // 接入是状态变更而非坐席本人发言：用系统通知身份落库，用户侧渲染成居中提示条，
  // 坐席侧也不会把自己没发过的问候语显示在「我方」气泡里
  await pushSupportMessage(
    userEmail, conversationId, SYSTEM_NOTICE_SENDER,
    `坐席 ${seat.seat_no}（${seat.display_name || '人工客服'}）已接入，请问有什么可以帮你？`,
  );
  pushToUser(userEmail, 'support_status', {
    status: 'human', seatNo: seat.seat_no, displayName: seat.display_name,
  });
};


/**
 * 从等待队列按请求时间接入下一位
 * @description 席位释放后调用；只挑该席位自服务策略允许的用户
 * @param {SupportSeat} seat - 释放出来的坐席
 * @returns {Promise<{ userEmail: string; conversationId: number } | null>} 被接入的用户
 */
export const assignNextWaiting = async (
  seat: SupportSeat,
): Promise<{ userEmail: string; conversationId: number } | null> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT user_email, conversation_id FROM hp_support_sessions '
    + 'WHERE status = \'waiting_human\' AND (? = 1 OR user_email <> ?) '
    + 'ORDER BY requested_at ASC, updated_at ASC LIMIT 1',
    [Number(seat.allow_self_service), seat.user_email ?? ''],
  );
  if (rows.length === 0) return null;
  const userEmail = String(rows[0].user_email);
  const conversationId = Number(rows[0].conversation_id);
  const claimed = await claimSupportSession(userEmail, seat, null);
  return claimed ? { userEmail, conversationId } : null;
};

/**
 * 把分配结果推给坐席绑定账号（前端据此自动切换到新会话）
 * @param {SupportSeat} seat - 坐席
 * @param {string} userEmail - 被接入用户
 * @param {number} conversationId - 会话 ID
 * @returns {void}
 */
export const notifyAssigned = (
  seat: SupportSeat, userEmail: string, conversationId: number,
): void => {
  if (!seat.user_email) return;
  pushToUser(seat.user_email, 'support_assigned', {
    userEmail, conversationId, seatNo: seat.seat_no, displayName: seat.display_name,
  });
};

/**
 * 结束一次人工服务（坐席结束 / 用户自助 / 自动回收共用）
 * @description 条件更新保证并发下只写一条结束提示；同时让用户侧状态回落、坐席侧刷新队列，
 *   席位仍在线时按请求时间自动接下一位排队用户。
 * @param {string} userEmail - 提问用户邮箱
 * @param {number} conversationId - 客服会话 ID
 * @param {SupportSeat | null} seat - 接入坐席（席位已注销时为 null）
 * @param {string} [notice] - 落在会话里的结束提示
 * @returns {Promise<boolean>} 是否真的结束了会话（已是 idle 时返回 false）
 */
export const endSupportSession = async (
  userEmail: string,
  conversationId: number,
  seat: SupportSeat | null,
  notice: string = SUPPORT_CLOSE_NOTICE,
): Promise<boolean> => {
  const [result] = await getPool().execute<ResultSetHeader>(
    `UPDATE hp_support_sessions SET status = 'idle', agent_email = NULL
     WHERE user_email = ? AND status <> 'idle'`,
    [userEmail],
  );
  if (result.affectedRows === 0) return false;
  await pushSupportMessage(userEmail, conversationId, SYSTEM_NOTICE_SENDER, notice);
  pushToUser(userEmail, 'support_status', { status: 'idle', seatNo: null, displayName: '' });
  if (seat?.user_email) pushToUser(seat.user_email, 'support_closed', { userEmail });
  // 席位已离线 / 禁用时不再派单，避免把排队用户接给没人值守的坐席
  if (seat && Number(seat.enabled) === 1 && seat.status === 'online') {
    const next = await assignNextWaiting(seat);
    if (next) {
      await announceSeatJoined(next.userEmail, next.conversationId, seat);
      notifyAssigned(seat, next.userEmail, next.conversationId);
    }
  }
  return true;
};

/**
 * 回收无人应答 / 坐席离线的人工会话（惰性执行，无需常驻定时器）
 * @description 以「本次接入后坐席最后一次回复」为基准，超过 SUPPORT_NO_REPLY_TIMEOUT_MINUTES
 *   分钟没有回应即自动结束；
 *   坐席从未回复时从接入时间 taken_at 起算。只统计 taken_at 之后的坐席消息，避免上一轮
 *   会话的历史回复把刚接入的会话误判为超时；旧版以 seat: 身份落库的接入提示不算回应。
 *   用户持续发言也不能让计时重置，坐席不回应就不会把会话和席位永久挂住。
 *   坐席被禁用 / 置为离线 / 席位记录缺失则立即结束。
 *   时间比较全部在 MySQL 内用 NOW() 完成，避免 Node 与数据库时区不一致导致误回收。
 * @returns {Promise<number>} 本次回收的会话数
 */
export const reclaimStaleSupportSessions = async (): Promise<number> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT s.user_email, s.conversation_id, s.agent_email AS seat_no,
            CASE WHEN seat.seat_no IS NULL OR seat.enabled <> 1 OR seat.status <> 'online'
                 THEN 'seat_offline' ELSE 'no_reply' END AS reason
     FROM hp_support_sessions s
     LEFT JOIN hp_support_seats seat ON seat.seat_no = s.agent_email
     WHERE s.status = 'human'
       AND (seat.seat_no IS NULL
            OR seat.enabled <> 1
            OR seat.status <> 'online'
            OR IFNULL(
                 (SELECT MAX(m.created_at) FROM hp_chat_messages m
                  WHERE m.conversation_id = s.conversation_id
                    AND m.sender_email LIKE 'seat:%'
                    AND m.content NOT LIKE '坐席%已接入%'
                    AND m.created_at >= IFNULL(s.taken_at, s.updated_at)),
                 IFNULL(s.taken_at, s.updated_at)
               ) < DATE_SUB(NOW(), INTERVAL ${SUPPORT_NO_REPLY_TIMEOUT_MINUTES} MINUTE))`,
  );
  let reclaimed = 0;
  for (const row of rows) {
    const seat = row.seat_no ? await getSeatByNo(String(row.seat_no)) : null;
    const notice = String(row.reason) === 'seat_offline'
      ? SUPPORT_SEAT_OFFLINE_NOTICE
      : SUPPORT_NO_REPLY_NOTICE;
    const closed = await endSupportSession(
      String(row.user_email), Number(row.conversation_id), seat, notice,
    );
    if (closed) reclaimed += 1;
  }
  return reclaimed;
};
