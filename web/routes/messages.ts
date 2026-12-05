import { Router } from 'express';
import type { Request, Response } from 'express';
import { returnResponse, ErrorCode } from '@/utils/response';
import { addRealtimeClient, listOnlineUsers, pushToUser } from '@/utils/realtime';
import {
  isRealtimePushEnabled,
  setRealtimePushEnabled,
  listUserEmails,
  listPushPreferences,
  setPushPreference,
  deliverMessage,
  listUserMessages,
  markMessagesRead,
  unreadCount,
  chatUnreadCount,
  createAnnouncement,
  listAnnouncements,
  getOrCreateConversation,
  listConversations,
  listChatMessages,
  insertChatMessage,
  markChatMessagesRead,
  markMessagesReadByRef,
  type MutablePushChannel,
} from '@/utils/messaging';
import {
  getOrCreateSupportSession,
  listPendingSupport,
  listSeats,
  listSeatAccounts,
  getSeat,
  getSeatByNo,
  claimSupportSession,
  notifyAssigned,
  forwardToSeat,
  queuePositionOf,
  startSupportRequest,
  type SupportSeat,
  pushSupportMessage,
  announceSeatJoined,
  endSupportSession,
  reclaimStaleSupportSessions,
  SYSTEM_NOTICE_SENDER,
  seatSender,
} from '@/utils/support';

const router = Router();

/** 用户可调整的消息频道：公告固定全体接收，不开放关闭 */
const MUTABLE_CHANNELS: MutablePushChannel[] = ['rule', 'chat'];

/**
 * 取当前登录用户，未登录直接返回 401
 * @param {Request} req - 请求
 * @param {Response} res - 响应
 * @returns {string | null} 用户邮箱或 null
 */
const emailOf = (req: Request, res: Response): string | null => {
  const email = req.userEmail;
  if (!email) {
    returnResponse(res, 401, {}, '未登录');
    return null;
  }
  return email;
};

/**
 * 是否具备公告发布 / 全局开关权限
 * @param {Request} req - 请求
 * @returns {boolean} 是否允许
 */
const canPublish = (req: Request): boolean =>
  req.userIsAdmin === true || (req.userPermissions ?? []).includes('messages:edit');

/**
 * 是否具备人工坐席权限
 * @description 与公告发布 / 全局开关权限解耦：坐席只能接入、查看、回复与结束人工客服会话
 * @param {Request} req - 请求
 * @returns {boolean} 是否允许
 */
const canSupport = (req: Request): boolean =>
  (req.userPermissions ?? []).includes('messages:support');

/**
 * 统一错误处理
 * @param {Response} res - 响应
 * @param {unknown} err - 异常
 * @returns {void}
 */
const handleError = (res: Response, err: unknown): void => {
  returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, (err as Error).message);
};

/**
 * 推送最新未读数到当前用户
 * @param {string} email - 用户邮箱
 * @returns {Promise<void>}
 */
const pushUnread = async (email: string): Promise<void> => {
  pushToUser(email, 'unread', {
    unread: await unreadCount(email),
    chatUnread: await chatUnreadCount(email),
  });
};

// ==============================
// SSE 长连接
// ==============================

/**
 * 建立 SSE 长连接
 * @route GET /api/messages/stream
 * @description EventSource 走 Cookie 中的 JWT，全局中间件已完成鉴权
 */
router.get('/stream', (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  addRealtimeClient(email, res);
});

// ==============================
// 消息中心聚合数据
// ==============================

/**
 * 首屏聚合数据
 * @route GET /api/messages/overview
 */
router.get('/overview', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  try {
    const [announcements, messages, unread, chatUnread, preferences, globalEnabled, users, conversations] =
      await Promise.all([
        listAnnouncements(),
        listUserMessages(email),
        unreadCount(email),
        chatUnreadCount(email),
        listPushPreferences(email),
        isRealtimePushEnabled(),
        listUserEmails(),
        listConversations(email),
      ]);
    returnResponse(res, ErrorCode.SUCCESS, {
      announcements,
      messages,
      unread,
      chatUnread,
      preferences,
      globalEnabled,
      conversations,
      users: users.filter((item) => item !== email),
      online: listOnlineUsers(),
      canPublish: canPublish(req),
      canSupport: canSupport(req),
    }, 'success');
  } catch (err) {
    handleError(res, err);
  }
});

/**
 * 发布系统公告并实时推送给全体用户
 * @route POST /api/messages/announcements
 * @body {{ title: string, content: string, level?: string }}
 * @description 公告不支持指定收件人；历史客户端若传入非空 targetUsers 直接拒绝
 */
router.post('/announcements', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  if (!canPublish(req)) {
    returnResponse(res, 403, {}, '无权限发布公告');
    return;
  }
  const body = req.body as { title?: string; content?: string; level?: string; targetUsers?: string[] | string };
  const title = String(body.title ?? '').trim();
  const content = String(body.content ?? '').trim();
  if (!title || !content) {
    returnResponse(res, ErrorCode.BAD_REQUEST, {}, '公告标题与正文不能为空');
    return;
  }
  const legacyTargets = Array.isArray(body.targetUsers)
    ? body.targetUsers.map(String)
    : String(body.targetUsers ?? '').split(',');
  if (legacyTargets.some((item) => item.trim())) {
    returnResponse(res, ErrorCode.BAD_REQUEST, {}, '公告固定发送给全体用户，不支持指定收件人');
    return;
  }
  const level = ['info', 'warning', 'critical'].includes(String(body.level)) ? String(body.level) : 'info';
  try {
    const id = await createAnnouncement(title, content, level, email);
    // 公告只在「系统公告」tab 留档，不再为每个用户写一份站内消息副本：
    // 否则同一条公告会在两个 tab 各出现一次，还会产生一个清不掉的未读数。
    // 实时性由独立 SSE 事件承担，离线用户进公告 tab 即可看到全量历史。
    for (const target of await listUserEmails()) {
      pushToUser(target, 'announcement', { id, title, content, level });
    }
    returnResponse(res, ErrorCode.SUCCESS, { id }, '公告已发布并实时推送');
  } catch (err) {
    handleError(res, err);
  }
});

/**
 * 标记站内消息已读
 * @route POST /api/messages/messages/read
 * @body {{ ids?: number[] }} 为空表示全部
 */
router.post('/messages/read', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  try {
    const { ids } = req.body as { ids?: number[] };
    await markMessagesRead(email, Array.isArray(ids) ? ids : undefined);
    await pushUnread(email);
    returnResponse(res, ErrorCode.SUCCESS, {}, 'success');
  } catch (err) {
    handleError(res, err);
  }
});

/**
 * 设置本人消息接收偏好（免打扰）
 * @route PUT /api/messages/preferences
 * @body {{ channel: MutablePushChannel, enabled: boolean }}
 * @description 系统公告固定全体接收，不接受 announcement 频道
 */
router.put('/preferences', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  const { channel, enabled } = req.body as { channel?: string; enabled?: boolean };
  if (!channel || !MUTABLE_CHANNELS.includes(channel as MutablePushChannel)) {
    returnResponse(res, ErrorCode.BAD_REQUEST, {}, '未知的推送频道或该频道不可关闭');
    return;
  }
  try {
    await setPushPreference(email, channel as MutablePushChannel, enabled !== false);
    returnResponse(res, ErrorCode.SUCCESS, {}, 'success');
  } catch (err) {
    handleError(res, err);
  }
});

/**
 * 设置规则提醒长链接推送总开关
 * @route PUT /api/messages/config
 * @body {{ enabled: boolean }}
 */
router.put('/config', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  if (!canPublish(req)) {
    returnResponse(res, 403, {}, '无权限修改全局推送开关');
    return;
  }
  try {
    const { enabled } = req.body as { enabled?: boolean };
    await setRealtimePushEnabled(enabled !== false);
    returnResponse(res, ErrorCode.SUCCESS, {}, 'success');
  } catch (err) {
    handleError(res, err);
  }
});

// ==============================
// 用户沟通
// ==============================

/**
 * 联系人与在线状态
 * @route GET /api/messages/chat/users
 */
router.get('/chat/users', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  try {
    const users = (await listUserEmails()).filter((item) => item !== email);
    returnResponse(res, ErrorCode.SUCCESS, { users, online: listOnlineUsers() }, 'success');
  } catch (err) {
    handleError(res, err);
  }
});

/**
 * 读取与某人的会话历史，并把对方消息标记已读
 * @route GET /api/messages/chat/history?peer=<email>
 */
router.get('/chat/history', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  const peer = String(req.query.peer ?? '').trim();
  if (!peer) {
    returnResponse(res, ErrorCode.BAD_REQUEST, {}, '缺少联系人');
    return;
  }
  try {
    const conversationId = await getOrCreateConversation(email, peer);
    const messages = await listChatMessages(conversationId);
    await markChatMessagesRead(conversationId, email);
    await markMessagesReadByRef(email, String(conversationId));
    await pushUnread(email);
    returnResponse(res, ErrorCode.SUCCESS, { conversationId, messages }, 'success');
  } catch (err) {
    handleError(res, err);
  }
});

/**
 * 发送单聊消息（写入历史 + 长连接实时送达，遵守对方免打扰设置）
 * @route POST /api/messages/chat/send
 * @body {{ peer: string, content: string, clientId?: string }}
 */
router.post('/chat/send', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  const { peer, content, clientId } = req.body as {
    peer?: string; content?: string; clientId?: string;
  };
  const target = String(peer ?? '').trim();
  const text = String(content ?? '').trim();
  const clientKey = String(clientId ?? '').trim().slice(0, 64);
  if (!target || !text) {
    returnResponse(res, ErrorCode.BAD_REQUEST, {}, '联系人与消息内容不能为空');
    return;
  }
  if (target === email) {
    returnResponse(res, ErrorCode.BAD_REQUEST, {}, '不能给自己发消息');
    return;
  }
  try {
    const conversationId = await getOrCreateConversation(email, target);
    const id = await insertChatMessage(conversationId, email, text);
    // 聊天正文同步写入统一站内收件箱：与公告、规则提醒一样留档并可标已读，
    // deliverMessage 内部会按对方 chat 频道免打扰设置过滤
    await deliverMessage([target], 'chat', 'chat', `来自 ${email}`, text, String(conversationId));
    const payload = { id, conversationId, sender_email: email, content: text };
    const preferences = await listPushPreferences(target);
    if (preferences.chat) {
      pushToUser(target, 'chat', payload);
      pushToUser(target, 'unread', {
        unread: await unreadCount(target),
        chatUnread: await chatUnreadCount(target),
      });
    }
    // 发言人自己的其它在线标签页同步消息：带上 clientId，发起页据此就地落定乐观气泡
    pushToUser(email, 'chat', { ...payload, clientId: clientKey || undefined });
    returnResponse(res, ErrorCode.SUCCESS, payload, '已发送');
  } catch (err) {
    handleError(res, err);
  }
});


// ==============================
// 人工客服会话 / 坐席队列
// ==============================

/**
 * 人工客服会话状态、排队位次与坐席侧待接入列表
 * @route GET /api/messages/support/overview
 */
router.get('/support/overview', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  try {
    // 惰性回收：打开消息中心时清掉空闲超时 / 坐席离线的陈旧「已接入」会话
    await reclaimStaleSupportSessions();
    const session = await getOrCreateSupportSession(email);
    const seats = canSupport(req) ? await listSeats(email) : [];
    const allowSelf = seats.some((seat) => Number(seat.allow_self_service) === 1);
    // 只有绑定到具体席位的人才能看到待接入队列并接入
    const pending = seats.length > 0 ? await listPendingSupport(allowSelf ? '' : email) : [];
    const queuePosition = session.status === 'waiting_human' ? await queuePositionOf(email) : 0;
    const seatAccounts = await listSeatAccounts();
    returnResponse(res, ErrorCode.SUCCESS, {
      status: session.status,
      seatNo: session.seat_no,
      conversationId: session.conversation_id,
      seats,
      seatAccounts,
      pending,
      queuePosition,
    }, 'success');
  } catch (err) {
    handleError(res, err);
  }
});

/**
 * 坐席读取所服务会话的历史消息
 * @route GET /api/messages/support/history?userEmail=<email>
 */
router.get('/support/history', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  if (!canSupport(req)) {
    returnResponse(res, 403, {}, '无权限查看客服会话');
    return;
  }
  const target = String(req.query.userEmail ?? '').trim();
  if (!target) {
    returnResponse(res, ErrorCode.BAD_REQUEST, {}, '缺少用户邮箱');
    return;
  }
  try {
    const session = await getOrCreateSupportSession(target);
    if (session.status !== 'human' || !session.seat_no) {
      returnResponse(res, ErrorCode.FORBIDDEN, {}, '该会话未由坐席接入');
      return;
    }
    const seat = await getSeat(session.seat_no, email);
    if (!seat) {
      returnResponse(res, ErrorCode.FORBIDDEN, {}, '当前登录人无权查看该坐席会话');
      return;
    }
    const messages = await listChatMessages(session.conversation_id);
    returnResponse(res, ErrorCode.SUCCESS, {
      conversationId: session.conversation_id, messages,
    }, 'success');
  } catch (err) {
    handleError(res, err);
  }
});

/**
 * 申请接入人工客服：点入口即创建服务请求，不必先发消息
 * @route POST /api/messages/support/request
 * @description 已有进行中的请求（排队 / 已接入）时幂等返回当前状态，不重复通知坐席
 */
router.post('/support/request', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  try {
    const session = await getOrCreateSupportSession(email);
    if (session.status !== 'idle') {
      returnResponse(res, ErrorCode.SUCCESS, {
        status: session.status, seatNo: session.seat_no,
        conversationId: session.conversation_id, reply: '',
      }, 'success');
      return;
    }
    const result = await startSupportRequest(email, session.conversation_id, '请求接入人工客服');
    if (result.notice) {
      await pushSupportMessage(email, session.conversation_id, SYSTEM_NOTICE_SENDER, result.notice);
    }
    returnResponse(res, ErrorCode.SUCCESS, {
      status: result.status, seatNo: result.seatNo,
      conversationId: session.conversation_id, reply: result.notice,
    }, 'success');
  } catch (err) {
    handleError(res, err);
  }
});

/**
 * 向人工客服发消息：首次发言即排队并自动分配在线坐席
 * @route POST /api/messages/support/chat
 * @body {{ content: string, clientId?: string }}
 * @description 不设任何关键词暗号，也不调用 AI 模型：
 *   未接入 → 排队（有空闲在线坐席则直接接入）；排队中 → 留言落库等待；已接入 → 转发给坐席。
 *   状态变化以系统通知落在同一会话里，刷新页面后仍能看到完整过程。
 */
router.post('/support/chat', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  const { content, clientId } = req.body as { content?: string; clientId?: string };
  const text = String(content ?? '').trim();
  const clientKey = String(clientId ?? '').trim().slice(0, 64);
  if (!text) {
    returnResponse(res, ErrorCode.BAD_REQUEST, {}, '消息内容不能为空');
    return;
  }
  try {
    const session = await getOrCreateSupportSession(email);
    const conversationId = session.conversation_id;
    await pushSupportMessage(email, conversationId, email, text, clientKey);

    let status = session.status;
    let reply = '';
    let seatNo: string | null = session.seat_no;

    if (session.status === 'human') {
      const seat = seatNo ? await getSeatByNo(seatNo) : null;
      if (seat) await forwardToSeat(seat, email, text, conversationId);
    } else if (session.status === 'idle') {
      // 用户没走入口、直接发第一条消息时，同样完成一次接入申请
      const result = await startSupportRequest(email, conversationId, text);
      status = result.status;
      seatNo = result.seatNo;
      reply = result.notice;
      // 状态事件统一由 startSupportRequest / announceSeatJoined 推送（含坐席显示名）；
      // 此处不再重复推送，避免覆盖 displayName 以及同一状态触发两次提示
    }
    // waiting_human：留言已落库，坐席接入后能看到完整历史，不再重复刷系统提示

    if (reply) {
      await pushSupportMessage(email, conversationId, SYSTEM_NOTICE_SENDER, reply);
    }
    returnResponse(res, ErrorCode.SUCCESS, { status, reply, conversationId, seatNo }, 'success');
  } catch (err) {
    handleError(res, err);
  }
});

/**
 * 人工客服接入某个等待中的会话
 * @route POST /api/messages/support/take
 * @body {{ userEmail: string }}
 */
router.post('/support/take', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  if (!canSupport(req)) {
    returnResponse(res, 403, {}, '无权限接入人工客服会话');
    return;
  }
  const { userEmail, seatNo } = req.body as { userEmail?: string; seatNo?: string };
  const target = String(userEmail ?? '').trim();
  if (!target) {
    returnResponse(res, ErrorCode.BAD_REQUEST, {}, '缺少用户邮箱');
    return;
  }
  try {
    const wanted = String(seatNo ?? '').trim();
    const seat = wanted
      ? await getSeat(wanted, email)
      : (await listSeats(email)).find((item) => item.status === 'online') ?? null;
    if (!seat) {
      returnResponse(res, ErrorCode.FORBIDDEN, {}, '当前登录人没有可用的客服坐席');
      return;
    }
    if (seat.status !== 'online') {
      returnResponse(res, ErrorCode.BAD_REQUEST, {}, '坐席不在线');
      return;
    }
    const session = await getOrCreateSupportSession(target);
    if (session.status === 'human' && session.seat_no === seat.seat_no) {
      returnResponse(res, ErrorCode.SUCCESS, {
        conversationId: session.conversation_id, seatNo: seat.seat_no,
      }, 'success');
      return;
    }
    if (session.status === 'human') {
      returnResponse(res, ErrorCode.FORBIDDEN, {}, '该会话已由其他坐席接入');
      return;
    }
    const claimed = await claimSupportSession(target, seat, email);
    if (!claimed) {
      returnResponse(res, 409, {}, '该会话已被接入、坐席并发已满或不允许自服务');
      return;
    }
    await announceSeatJoined(target, session.conversation_id, seat);
    notifyAssigned(seat, target, session.conversation_id);
    returnResponse(res, ErrorCode.SUCCESS, {
      conversationId: session.conversation_id, seatNo: seat.seat_no,
    }, 'success');
  } catch (err) {
    handleError(res, err);
  }
});

/**
 * 坐席回复用户
 * @route POST /api/messages/support/reply
 * @body {{ userEmail: string, content: string }}
 */
router.post('/support/reply', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  if (!canSupport(req)) {
    returnResponse(res, 403, {}, '无权限回复人工客服会话');
    return;
  }
  const { userEmail, content } = req.body as { userEmail?: string; content?: string };
  const target = String(userEmail ?? '').trim();
  const text = String(content ?? '').trim();
  if (!target || !text) {
    returnResponse(res, ErrorCode.BAD_REQUEST, {}, '用户邮箱与消息内容不能为空');
    return;
  }
  try {
    const session = await getOrCreateSupportSession(target);
    if (session.status !== 'human' || !session.seat_no) {
      returnResponse(res, ErrorCode.FORBIDDEN, {}, '请先接入该会话');
      return;
    }
    const seat = await getSeat(session.seat_no, email);
    if (!seat) {
      returnResponse(res, ErrorCode.FORBIDDEN, {}, '当前登录人无权使用该坐席');
      return;
    }
    await pushSupportMessage(target, session.conversation_id, seatSender(seat.seat_no), text);
    returnResponse(res, ErrorCode.SUCCESS, {}, 'success');
  } catch (err) {
    handleError(res, err);
  }
});

/**
 * 结束人工会话，回到未接入状态并自动接下一位排队用户
 * @route POST /api/messages/support/close
 * @body {{ userEmail?: string }}
 * @description 提问用户可结束自己的会话（缺省 userEmail 即当前登录人），坐席仍可结束
 *   自己接入的会话；状态已是 idle 时幂等返回，避免重复点按刷出多条结束提示。
 */
router.post('/support/close', async (req: Request, res: Response) => {
  const email = emailOf(req, res);
  if (!email) return;
  const target = String((req.body as { userEmail?: string }).userEmail ?? '').trim() || email;
  const isSelf = target === email;
  if (!isSelf && !canSupport(req)) {
    returnResponse(res, 403, {}, '无权限结束人工客服会话');
    return;
  }
  try {
    const session = await getOrCreateSupportSession(target);
    if (session.status === 'idle') {
      returnResponse(res, ErrorCode.SUCCESS, {}, 'success');
      return;
    }
    let seat: SupportSeat | null = null;
    if (session.status === 'human' && session.seat_no) {
      // 用户自助结束不需要席位绑定校验；坐席仍只能结束自己绑定的席位
      seat = await getSeatByNo(session.seat_no);
      if (!isSelf && !(await getSeat(session.seat_no, email))) {
        returnResponse(res, ErrorCode.FORBIDDEN, {}, '当前登录人无权结束该坐席的会话');
        return;
      }
    }
    await endSupportSession(target, session.conversation_id, seat);
    returnResponse(res, ErrorCode.SUCCESS, {}, 'success');
  } catch (err) {
    handleError(res, err);
  }
});

export default router;
