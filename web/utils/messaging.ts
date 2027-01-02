import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { getPool } from '@/utils/database/connection';
import { pushToUser } from './realtime';
import type { Rule } from '@/types/rule';

/**
 * 实时消息中心存储层
 * @description 公告、站内消息、规则/企微推送留档、免打扰偏好、单聊消息；长连接分发由轮询器驱动，
 *   shell 侧只负责把推送正文写进 hp_rule_push_logs，避免守护进程反向调用 Web。
 */

/** 消息频道（announcement 仅用于公告投递，不开放用户关闭） */
export type PushChannel = 'announcement' | 'rule' | 'chat' | 'wecom';

/** 用户可调整的推送频道 */
export type MutablePushChannel = Exclude<PushChannel, 'announcement'>;

/** 用户可调整的推送频道清单：接收偏好页与 /preferences 校验共用；chat 固定在「用户沟通」tab */
export const MUTABLE_PUSH_CHANNELS: MutablePushChannel[] = ['rule', 'wecom'];

/** 全局开关配置键 */
const REALTIME_PUSH_KEY = 'REALTIME_PUSH_ENABLED';

/** 规则推送分发轮询间隔（毫秒） */
const DISPATCH_INTERVAL_MS = 2000;

/** 分发定时器 */
let dispatcherTimer: ReturnType<typeof setInterval> | null = null;

/** 站内消息记录 */
export interface UserMessage {
  /** 消息 ID */
  id: number;
  /** 消息类型 */
  type: string;
  /** 标题 */
  title: string;
  /** 正文 */
  content: string;
  /** 关联 ID */
  ref_id: string;
  /** 是否已读 */
  is_read: number;
  /** 创建时间 */
  created_at: string;
}

/**
 * 读取规则提醒实时推送总开关
 * @returns {Promise<boolean>} 未配置时默认开启
 */
export const isRealtimePushEnabled = async (): Promise<boolean> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT env_value FROM hp_env_config WHERE env_key = ?', [REALTIME_PUSH_KEY],
  );
  return rows.length === 0 || String(rows[0].env_value) !== 'false';
};

/**
 * 读取全部用户邮箱
 * @returns {Promise<string[]>} 用户邮箱列表
 */
export const listUserEmails = async (): Promise<string[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>('SELECT email FROM hp_users');
  return rows.map((row) => String(row.email));
};

/**
 * 读取某用户各频道接收偏好（未设置默认接收，公告恒为 true）
 * @description wecom 为企微推送同步到「我的消息」的独立开关，不影响企微群本身
 * @param {string} email - 用户邮箱
 * @returns {Promise<Record<PushChannel, boolean>>} 频道开关
 */
export const listPushPreferences = async (email: string): Promise<Record<PushChannel, boolean>> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT channel, enabled FROM hp_user_push_preferences WHERE user_email = ?', [email],
  );
  const result: Record<PushChannel, boolean> = { announcement: true, rule: true, chat: true, wecom: true };
  rows.forEach((row) => {
    const channel = String(row.channel) as PushChannel;
    if (channel === 'announcement') return;
    if (channel in result) result[channel] = Number(row.enabled) === 1;
  });
  return result;
};

/**
 * 设置某用户的频道免打扰
 * @param {string} email - 用户邮箱
 * @param {MutablePushChannel} channel - 可调整频道
 * @param {boolean} enabled - 是否接收
 * @returns {Promise<void>}
 */
export const setPushPreference = async (email: string, channel: MutablePushChannel, enabled: boolean): Promise<void> => {
  await getPool().execute(
    `INSERT INTO hp_user_push_preferences (user_email, channel, enabled) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE enabled = VALUES(enabled)`,
    [email, channel, enabled ? 1 : 0],
  );
};

/**
 * 过滤出愿意接收该频道的用户
 * @param {string[]} emails - 候选用户
 * @param {PushChannel} channel - 频道
 * @returns {Promise<string[]>} 可投递用户
 */
const filterRecipients = async (emails: string[], channel: PushChannel): Promise<string[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT user_email FROM hp_user_push_preferences WHERE channel = ? AND enabled = 0', [channel],
  );
  const blocked = new Set(rows.map((row) => String(row.user_email)));
  return emails.filter((email) => !blocked.has(email));
};

/**
 * 按用户投递个人站内消息并实时推送
 * @description 公告已改由 /announcements 通过独立 SSE 事件广播，不再走本函数写个人副本；
 *   rule / wecom 频道按用户免打扰开关过滤；chat 频道无开关，只用于未读角标留档
 * @param {string[]} emails - 目标用户
 * @param {PushChannel} channel - 免打扰频道
 * @param {string} type - 消息类型
 * @param {string} title - 标题
 * @param {string} content - 正文
 * @param {string} refId - 关联 ID
 * @returns {Promise<void>}
 */
export const deliverMessage = async (
  emails: string[], channel: PushChannel, type: string,
  title: string, content: string, refId: string,
): Promise<void> => {
  const recipients = channel === 'announcement' ? emails : await filterRecipients(emails, channel);
  for (const email of recipients) {
    const [result] = await getPool().execute<ResultSetHeader>(
      'INSERT INTO hp_user_messages (user_email, type, title, content, ref_id) VALUES (?, ?, ?, ?, ?)',
      [email, type, title, content, refId],
    );
    pushToUser(email, 'message', {
      id: Number(result.insertId),
      type,
      title,
      content,
      ref_id: refId,
      is_read: 0,
      created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
    });
  }
};

/**
 * 读取「我的消息」列表
 * @param {string} email - 用户邮箱
 * @param {number} [limit] - 条数上限
 * @returns {Promise<UserMessage[]>} 消息列表（最新在前）
 * @description 只返回未读的个人通知（规则提醒 + 企微推送镜像）；公告由「系统公告」tab 独立呈现，
 *   用户消息（chat 及历史值 user）归「用户沟通」，避免同一条内容在两个 tab 重复出现
 */
export const listUserMessages = async (email: string, limit: number = 100): Promise<UserMessage[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT id, type, title, content, ref_id, is_read, DATE_FORMAT(created_at, \'%Y-%m-%d %H:%i:%s\') AS created_at '
    + 'FROM hp_user_messages WHERE user_email = ? AND is_read = 0 '
    + 'AND type NOT IN (\'chat\', \'user\', \'announcement\') ORDER BY id DESC LIMIT ?',
    [email, limit],
  );
  return rows as unknown as UserMessage[];
};

/**
 * 标记站内消息已读
 * @param {string} email - 用户邮箱
 * @param {number[]} [ids] - 指定消息；为空表示全部
 * @returns {Promise<void>}
 */
export const markMessagesRead = async (email: string, ids?: number[]): Promise<void> => {
  if (ids && ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',');
    await getPool().execute(
      `UPDATE hp_user_messages SET is_read = 1 WHERE user_email = ? AND id IN (${placeholders})`,
      [email, ...ids],
    );
    return;
  }
  await getPool().execute('UPDATE hp_user_messages SET is_read = 1 WHERE user_email = ?', [email]);
};

/**
 * 统计未读站内消息
 * @param {string} email - 用户邮箱
 * @returns {Promise<number>} 未读条数
 */
export const unreadCount = async (email: string): Promise<number> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT COUNT(*) AS cnt FROM hp_user_messages '
    + 'WHERE user_email = ? AND is_read = 0 AND type <> \'announcement\'', [email],
  );
  return Number(rows[0]?.cnt ?? 0);
};

/**
 * 写入系统公告（固定全体用户，不保存收件人名单）
 * @param {string} title - 标题
 * @param {string} content - 正文
 * @param {string} level - 级别
 * @param {string} createdBy - 发布人
 * @returns {Promise<number>} 公告 ID
 */
export const createAnnouncement = async (
  title: string, content: string, level: string, createdBy: string,
): Promise<number> => {
  const [result] = await getPool().execute<ResultSetHeader>(
    'INSERT INTO hp_announcements (title, content, level, created_by) VALUES (?, ?, ?, ?)',
    [title, content, level, createdBy],
  );
  return Number(result.insertId);
};

/**
 * 读取系统公告
 * @param {number} [limit] - 条数上限
 * @returns {Promise<RowDataPacket[]>} 公告列表
 */
export const listAnnouncements = async (limit: number = 50): Promise<RowDataPacket[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT id, title, content, level, created_by, '
    + 'DATE_FORMAT(created_at, \'%Y-%m-%d %H:%i:%s\') AS created_at '
    + 'FROM hp_announcements ORDER BY id DESC LIMIT ?', [limit],
  );
  return rows;
};

/**
 * 读取待分发的规则 / 企微推送记录
 * @param {number} [limit] - 单轮条数上限
 * @returns {Promise<RowDataPacket[]>} 待分发记录（channel 缺省 rule 兼容旧行）
 */
export const listPendingRulePushes = async (limit: number = 20): Promise<RowDataPacket[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT id, rule_name, content, channel FROM hp_rule_push_logs WHERE broadcasted = 0 ORDER BY id ASC LIMIT ?', [limit],
  );
  return rows;
};

/** 规则当日推送正文 */
export interface RuleTodayPush {
  /** 推送的 Markdown 正文 */
  content: string;
  /** 推送时间（YYYY-MM-DD HH:mm:ss） */
  pushedAt: string;
}

/**
 * 读取指定规则今天最后一次推送的正文
 * @param {Rule} rule - 规则完整信息
 * @returns {Promise<RuleTodayPush | null>} 今天没有归属明确的推送记录时返回 null
 * @description 留档来源有两种（custom_rules/sender.sh 的 rule 频道、推送脚本镜像的 wecom 频道），
 *   早期记录未写 rule_id，且委托脚本推送时 rule_name 取正文首行标题（可能带 emoji 前缀），
 *   故按「规则 ID → 规则名称完全相同 → 名称包含在标题中」优先匹配当天最近一条。
 *   刻意不从 hp_run_logs 兜底还原：留档表是唯一数据源，避免已清理的历史正文重新出现
 */
export const readTodayRulePush = async (rule: Rule): Promise<RuleTodayPush | null> => {
  const name = rule.name.trim() || '__empty_rule_name__';
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT content, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS pushed_at "
    + 'FROM hp_rule_push_logs '
    + 'WHERE created_at >= CURDATE() AND created_at < CURDATE() + INTERVAL 1 DAY '
    + "AND (rule_id = ? OR rule_name = ? OR rule_name LIKE CONCAT('%', ?, '%')) "
    + 'ORDER BY CASE WHEN rule_id = ? THEN 0 WHEN rule_name = ? THEN 1 ELSE 2 END, id DESC '
    + 'LIMIT 1',
    [rule.id, name, name, rule.id, name],
  );
  const row = rows[0];
  if (!row) return null;
  return { content: String(row.content), pushedAt: String(row.pushed_at) };
};

/**
 * 读取今天有推送留档的规则 ID 集合
 * @param {Rule[]} rules - 规则完整列表
 * @returns {Promise<Set<string>>} 今天已实际推送过消息的规则 ID
 * @description 与 readTodayRulePush 保持同一套归属规则：rule_id 精确匹配优先，
 *   旧记录未写 rule_id 时按规则名称精确/包含匹配；一次查询供规则列表批量标注状态
 */
export const readTodayPushedRuleIds = async (rules: Rule[]): Promise<Set<string>> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT rule_id, rule_name FROM hp_rule_push_logs '
    + 'WHERE created_at >= CURDATE() AND created_at < CURDATE() + INTERVAL 1 DAY',
  );
  const ids = new Set(rows.map((row) => String(row.rule_id ?? '')).filter(Boolean));
  const names = rows.map((row) => String(row.rule_name ?? ''));
  return new Set(rules
    .filter((rule) => {
      if (ids.has(rule.id)) return true;
      const name = rule.name.trim();
      if (!name || name === '__empty_rule_name__') return false;
      return names.some((pushedName) => pushedName === name || pushedName.includes(name));
    })
    .map((rule) => rule.id));
};

/**
 * 标记规则推送已分发（或按总开关跳过）
 * @param {number} id - 记录 ID
 * @returns {Promise<void>}
 */
export const markRulePushBroadcasted = async (id: number): Promise<void> => {
  await getPool().execute('UPDATE hp_rule_push_logs SET broadcasted = 1 WHERE id = ?', [id]);
};

/**
 * 把待分发的规则 / 企微推送投递到长连接
 * @returns {Promise<void>}
 * @description 总开关关闭时仍把记录标记为已分发，避免队列堆积；正文已入库留档。
 *   wecom 频道是企微群推送在「我的消息」的镜像，按 wecom 免打扰开关单独过滤；
 *   权限区分的 Web 侧企微通知（巡检简报 / 权限审批）不写入队列表，不进入收件箱
 */
const dispatchPendingRulePushes = async (): Promise<void> => {
  const rows = await listPendingRulePushes();
  if (rows.length === 0) return;
  const enabled = await isRealtimePushEnabled();
  const emails = enabled ? await listUserEmails() : [];
  for (const row of rows) {
    if (enabled) {
      const channel: PushChannel = row.channel === 'wecom' ? 'wecom' : 'rule';
      await deliverMessage(
        emails, channel, channel,
        String(row.rule_name || (channel === 'wecom' ? '企微推送' : '自定义规则提醒')),
        String(row.content), String(row.id),
      );
    }
    await markRulePushBroadcasted(Number(row.id));
  }
};

/**
 * 启动规则推送分发轮询
 * @param {number} [intervalMs] - 轮询间隔，默认 2 秒
 * @returns {void}
 */
export const startRulePushDispatcher = (intervalMs: number = DISPATCH_INTERVAL_MS): void => {
  if (dispatcherTimer) return;
  dispatcherTimer = setInterval(() => {
    void dispatchPendingRulePushes().catch((err: unknown) => {
      console.warn('[messages] 规则提醒分发失败：', (err as Error).message);
    });
  }, intervalMs);
  dispatcherTimer.unref();
};

/**
 * 获取或创建两个人之间的单聊会话
 * @param {string} a - 用户 A
 * @param {string} b - 用户 B
 * @returns {Promise<number>} 会话 ID
 */
export const getOrCreateConversation = async (a: string, b: string): Promise<number> => {
  const [userA, userB] = [a, b].sort();
  await getPool().execute(
    'INSERT IGNORE INTO hp_chat_conversations (user_a, user_b) VALUES (?, ?)', [userA, userB],
  );
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT id FROM hp_chat_conversations WHERE user_a = ? AND user_b = ?', [userA, userB],
  );
  return Number(rows[0].id);
};

/**
 * 读取某用户的会话列表
 * @param {string} email - 用户邮箱
 * @returns {Promise<RowDataPacket[]>} 会话列表
 */
export const listConversations = async (email: string): Promise<RowDataPacket[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT c.id, c.user_a, c.user_b, '
    + 'DATE_FORMAT(c.last_message_at, \'%Y-%m-%d %H:%i:%s\') AS last_message_at, '
    + '(SELECT m.content FROM hp_chat_messages m WHERE m.conversation_id = c.id '
    + 'ORDER BY m.id DESC LIMIT 1) AS last_message, '
    + '(SELECT m.sender_email FROM hp_chat_messages m WHERE m.conversation_id = c.id '
    + 'ORDER BY m.id DESC LIMIT 1) AS last_sender, '
    + '(SELECT COUNT(*) FROM hp_chat_messages m WHERE m.conversation_id = c.id '
    + 'AND m.is_read = 0 AND m.sender_email <> ?) AS unread '
    + 'FROM hp_chat_conversations c WHERE (c.user_a = ? OR c.user_b = ?) AND c.user_a <> c.user_b '
    + 'ORDER BY c.last_message_at DESC LIMIT 50',
    [email, email, email],
  );
  return rows;
};

/**
 * 读取会话消息
 * @param {number} conversationId - 会话 ID
 * @param {number} [limit] - 条数上限
 * @returns {Promise<RowDataPacket[]>} 消息列表
 */
export const listChatMessages = async (conversationId: number, limit: number = 100): Promise<RowDataPacket[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT id, conversation_id, sender_email, content, is_read, '
    + 'DATE_FORMAT(created_at, \'%Y-%m-%d %H:%i:%s\') AS created_at '
    + 'FROM hp_chat_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?', [conversationId, limit],
  );
  return rows.reverse();
};

/**
 * 写入一条单聊消息
 * @param {number} conversationId - 会话 ID
 * @param {string} sender - 发送人
 * @param {string} content - 正文
 * @returns {Promise<number>} 消息 ID
 */
export const insertChatMessage = async (conversationId: number, sender: string, content: string): Promise<number> => {
  const [result] = await getPool().execute<ResultSetHeader>(
    'INSERT INTO hp_chat_messages (conversation_id, sender_email, content) VALUES (?, ?, ?)',
    [conversationId, sender, content],
  );
  await getPool().execute(
    'UPDATE hp_chat_conversations SET last_message_at = NOW() WHERE id = ?', [conversationId],
  );
  return Number(result.insertId);
};

/**
 * 标记会话内对方发来的消息已读
 * @param {number} conversationId - 会话 ID
 * @param {string} reader - 当前用户
 * @returns {Promise<void>}
 */
export const markChatMessagesRead = async (conversationId: number, reader: string): Promise<void> => {
  await getPool().execute(
    'UPDATE hp_chat_messages SET is_read = 1 WHERE conversation_id = ? AND sender_email <> ?',
    [conversationId, reader],
  );
};

/**
 * 按会话标记站内聊天消息已读
 * @param {string} email - 用户邮箱
 * @param {string} refId - 会话 ID（hp_user_messages.ref_id）
 * @returns {Promise<void>}
 */
export const markMessagesReadByRef = async (email: string, refId: string): Promise<void> => {
  await getPool().execute(
    'UPDATE hp_user_messages SET is_read = 1 WHERE user_email = ? AND type = ? AND ref_id = ?',
    [email, 'chat', refId],
  );
};

/**
 * 统计未读的聊天消息（统一收件箱口径，是 unread 的子集）
 * @param {string} email - 用户邮箱
 * @returns {Promise<number>} 未读条数
 * @description 聊天正文已同步写入 hp_user_messages，打开会话或全部标为已读后自动归零；
 *   hp_chat_messages.is_read 仍单独维护，供会话维度使用
 */
export const chatUnreadCount = async (email: string): Promise<number> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT COUNT(*) AS cnt FROM hp_user_messages WHERE user_email = ? AND type = 'chat' AND is_read = 0",
    [email],
  );
  return Number(rows[0]?.cnt ?? 0);
};

/**
 * 校验用户是否有权访问某会话
 * @param {number} conversationId - 会话 ID
 * @param {string} email - 用户邮箱
 * @returns {Promise<boolean>} 是否为会话成员
 */
export const isConversationMember = async (conversationId: number, email: string): Promise<boolean> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT id FROM hp_chat_conversations WHERE id = ? AND (user_a = ? OR user_b = ?)',
    [conversationId, email, email],
  );
  return rows.length > 0;
};
