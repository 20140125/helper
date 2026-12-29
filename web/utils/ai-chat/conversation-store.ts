/**
 * 贾维斯会话读写（直连业务表）
 * @description 真源为 hp_ai_conversations + hp_ai_messages，不再经由缓存键 JSON 适配层；
 *   读侧字段映射与 conversation-page.ts / admin-queries.ts 保持一致。
 */
import type { RowDataPacket } from 'mysql2';
import {
  type ChatContentPart,
  type ChatConversation,
  type ChatConversationSummary,
  type ChatMessage,
  type ChatRole,
  type ChatToolCall,
} from '@/types/ai-chat';
import { getPool } from '@/utils/database/connection';
import { extractMessageText } from './content';

/** 单批写入的消息条数，避免单条 INSERT 过长 */
const MESSAGE_BATCH = 40;

/** 消息查询列（与分页读取保持一致） */
const MESSAGE_COLUMNS = `seq, role, content, reasoning, tool_calls, tool_call_id, name,
  prompt_tokens, completion_tokens, total_tokens, created_at`;

/**
 * 会话 ID 是否可作为查询参数
 * @param {string} conversationId - 会话 ID
 * @returns {boolean} 合法返回 true
 * @description 会话 ID 可能来自请求参数，拒绝路径穿越字符
 */
export const isSafeConversationId = (conversationId: string): boolean =>
  Boolean(conversationId)
  && !conversationId.includes('..')
  && !conversationId.includes('/')
  && !conversationId.includes('\\');

/**
 * 把数据库行还原成聊天消息
 * @param {RowDataPacket} row - hp_ai_messages 查询结果行
 * @returns {ChatMessage} 聊天消息
 * @description 多模态内容为 JSON 数组文本，tool_calls 为 JSON 文本，只有记录过 token 时才补 usage
 */
const rowToMessage = (row: RowDataPacket): ChatMessage => {
  const raw = String(row.content ?? '');
  let content: string | ChatContentPart[] = raw;
  if (raw.startsWith('[')) {
    try {
      content = JSON.parse(raw) as ChatContentPart[];
    } catch {
      content = raw;
    }
  }
  const message: ChatMessage = { role: String(row.role ?? 'user') as ChatRole, content };
  if (row.tool_calls) {
    try {
      message.tool_calls = JSON.parse(String(row.tool_calls)) as ChatToolCall[];
    } catch {
      // 脏数据按「没有工具调用」处理
    }
  }
  if (row.tool_call_id) message.tool_call_id = String(row.tool_call_id);
  if (row.name) message.name = String(row.name);
  if (row.reasoning) message.reasoning = String(row.reasoning);
  const createdAt = Number(row.created_at ?? 0);
  if (createdAt > 0) message.created_at = createdAt;
  const total = Number(row.total_tokens ?? 0);
  if (total > 0) {
    message.usage = {
      prompt_tokens: Number(row.prompt_tokens ?? 0),
      completion_tokens: Number(row.completion_tokens ?? 0),
      total_tokens: total,
    };
  }
  return message;
};

/**
 * 列出指定用户的全部会话摘要
 * @param {string} userEmail - 用户邮箱
 * @returns {Promise<ChatConversationSummary[]>} 按更新时间倒序的摘要列表
 */
export const listConversations = async (userEmail: string): Promise<ChatConversationSummary[]> => {
  const rows = (await getPool().query<RowDataPacket[]>(
    'SELECT id, title, message_count, created_at, updated_at FROM hp_ai_conversations WHERE `user` = ? ORDER BY updated_at DESC',
    [userEmail],
  ))[0];
  return rows.map((row) => ({
    id: String(row.id),
    title: String(row.title ?? ''),
    message_count: Number(row.message_count ?? 0),
    created_at: Number(row.created_at ?? 0),
    updated_at: Number(row.updated_at ?? 0),
  }));
};

/**
 * 读取指定会话
 * @param {string} userEmail - 用户邮箱
 * @param {string} conversationId - 会话 ID
 * @returns {Promise<ChatConversation | null>} 会话对象（不存在返回 null）
 * @description 按 id + user 隔离，避免凭会话 ID 读到他人会话
 */
export const readConversation = async (
  userEmail: string,
  conversationId: string,
): Promise<ChatConversation | null> => {
  if (!isSafeConversationId(conversationId)) return null;
  const pool = getPool();
  const convRows = (await pool.query<RowDataPacket[]>(
    'SELECT id, title, `user`, created_at, updated_at FROM hp_ai_conversations WHERE id = ? AND `user` = ?',
    [conversationId, userEmail],
  ))[0];
  if (convRows.length === 0) return null;
  const conv = convRows[0];
  const messages = (await pool.query<RowDataPacket[]>(
    `SELECT ${MESSAGE_COLUMNS} FROM hp_ai_messages WHERE conversation_id = ? ORDER BY seq`,
    [conversationId],
  ))[0];
  return {
    id: String(conv.id),
    title: String(conv.title ?? ''),
    user: String(conv.user ?? ''),
    messages: messages.map(rowToMessage),
    created_at: Number(conv.created_at ?? 0),
    updated_at: Number(conv.updated_at ?? 0),
  };
};

/**
 * 写入（覆盖）会话
 * @param {ChatConversation} conv - 会话对象
 * @returns {Promise<void>}
 * @description 事务内整会话覆盖：先清空消息，再 UPSERT 会话头，最后分批重建消息
 */
export const writeConversation = async (conv: ChatConversation): Promise<void> => {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('DELETE FROM hp_ai_messages WHERE conversation_id = ?', [conv.id]);
    await conn.execute(
      `INSERT INTO hp_ai_conversations (id, \`user\`, title, message_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE title = VALUES(title), message_count = VALUES(message_count),
         updated_at = VALUES(updated_at)`,
      [conv.id, conv.user, conv.title, conv.messages.length, conv.created_at, conv.updated_at],
    );
    for (let index = 0; index < conv.messages.length; index += MESSAGE_BATCH) {
      const chunk = conv.messages.slice(index, index + MESSAGE_BATCH);
      const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
      const values = chunk.flatMap((msg, i) => [
        conv.id,
        index + i,
        msg.role,
        typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content ?? ''),
        msg.reasoning ?? null,
        msg.tool_calls ? JSON.stringify(msg.tool_calls) : null,
        msg.tool_call_id ?? null,
        msg.name ?? null,
        Number(msg.usage?.prompt_tokens ?? 0),
        Number(msg.usage?.completion_tokens ?? 0),
        Number(msg.usage?.total_tokens ?? 0),
        Number(msg.created_at ?? 0),
      ]);
      await conn.execute(
        `INSERT INTO hp_ai_messages
         (conversation_id, seq, role, content, reasoning, tool_calls, tool_call_id, name,
          prompt_tokens, completion_tokens, total_tokens, created_at)
         VALUES ${placeholders}`,
        values,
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
 * 删除会话
 * @param {string} userEmail - 用户邮箱
 * @param {string} conversationId - 会话 ID
 * @returns {Promise<boolean>} 是否成功删除
 * @description 表无外键级联，事务内先删消息再删会话头，并按 user 隔离
 */
export const deleteConversation = async (
  userEmail: string,
  conversationId: string,
): Promise<boolean> => {
  if (!isSafeConversationId(conversationId)) return false;
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const exists = (await conn.query<RowDataPacket[]>(
      'SELECT id FROM hp_ai_conversations WHERE id = ? AND `user` = ?',
      [conversationId, userEmail],
    ))[0];
    if (exists.length === 0) {
      await conn.rollback();
      return false;
    }
    await conn.execute('DELETE FROM hp_ai_messages WHERE conversation_id = ?', [conversationId]);
    await conn.execute('DELETE FROM hp_ai_conversations WHERE id = ? AND `user` = ?', [conversationId, userEmail]);
    await conn.commit();
    return true;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

/**
 * 创建新会话
 * @param {string} userEmail - 用户邮箱
 * @param {string} [title] - 标题（可选，默认「新对话」）
 * @returns {Promise<ChatConversation>} 新创建的会话
 */
export const createConversation = async (
  userEmail: string,
  title?: string,
): Promise<ChatConversation> => {
  const now = Date.now();
  const conv: ChatConversation = {
    id: `conv_${now}_${Math.random().toString(36).slice(2, 8)}`,
    title: title?.trim() || '新对话',
    user: userEmail,
    messages: [],
    created_at: now,
    updated_at: now,
  };
  await writeConversation(conv);
  return conv;
};

/**
 * 向指定会话追加消息（自动持久化）
 * @param {string} userEmail - 用户邮箱
 * @param {string} conversationId - 会话 ID
 * @param {ChatMessage} message - 要追加的消息
 * @returns {Promise<ChatConversation | null>} 更新后的会话；找不到时返回 null
 */
export const appendMessage = async (
  userEmail: string,
  conversationId: string,
  message: ChatMessage,
): Promise<ChatConversation | null> => {
  const conv = await readConversation(userEmail, conversationId);
  if (!conv) return null;
  const msg: ChatMessage = { ...message, created_at: message.created_at ?? Date.now() };
  conv.messages.push(msg);
  conv.updated_at = Date.now();
  // 第一条用户消息时，将标题设置为内容前 20 字（多模态消息只取文本片段）
  const msgText = extractMessageText(msg.content).trim();
  if (conv.title === '新对话' && msg.role === 'user' && msgText) {
    conv.title = msgText.slice(0, 20);
  }
  await writeConversation(conv);
  return conv;
};

/**
 * 替换会话的全部消息（Agent Loop 完成后整体落库）
 * @param {string} userEmail - 用户邮箱
 * @param {string} conversationId - 会话 ID
 * @param {ChatMessage[]} messages - 完整消息列表
 * @returns {Promise<ChatConversation | null>} 更新后的会话；找不到时返回 null
 */
export const replaceMessages = async (
  userEmail: string,
  conversationId: string,
  messages: ChatMessage[],
): Promise<ChatConversation | null> => {
  const conv = await readConversation(userEmail, conversationId);
  if (!conv) return null;
  conv.messages = messages;
  conv.updated_at = Date.now();
  // 自动设置标题
  if (conv.title === '新对话') {
    const firstUser = messages.find((m) => m.role === 'user' && extractMessageText(m.content).trim());
    if (firstUser) {
      conv.title = extractMessageText(firstUser.content).trim().slice(0, 20);
    }
  }
  await writeConversation(conv);
  return conv;
};
