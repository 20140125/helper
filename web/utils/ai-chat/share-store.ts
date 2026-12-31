import { randomBytes } from 'crypto';
import type { RowDataPacket } from 'mysql2';
import { getPool } from '@/utils/database/connection';

/** 分享 token 长度：16 字节随机数的十六进制（32 位小写） */
export const AI_CHAT_SHARE_TOKEN_BYTES = 16;

/** 分享正文上限（字符）：与后端 2mb JSON body 上限、知识库正文上限同量级 */
export const AI_CHAT_SHARE_MAX_CONTENT_CHARS = 200_000;

/** 分享快照有效期：30 天 */
export const AI_CHAT_SHARE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** 分享标题上限（字符） */
export const AI_CHAT_SHARE_MAX_TITLE_CHARS = 120;

/** 分享快照（对外只读） */
export interface AiChatShare {
  token: string;
  title: string;
  content: string;
  creator: string;
  created_at: number;
  expires_at: number;
}

/** token 只允许 32 位小写十六进制，避免把任意路径当查询条件 */
export const isSafeAiChatShareToken = (token: string): boolean => /^[a-f0-9]{32}$/.test(token);

/**
 * 生成一条会话分享快照
 * @param {string} creator - 分享人邮箱
 * @param {string} title - 会话标题
 * @param {string} content - 导出后的 Markdown 全文
 * @returns {Promise<AiChatShare>} 新快照
 * @description token 由 crypto 随机生成，碰撞时最多重试 3 次；正文是快照，不随原会话变化
 */
export const createAiChatShare = async (
  creator: string,
  title: string,
  content: string,
): Promise<AiChatShare> => {
  const pool = getPool();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const token = randomBytes(AI_CHAT_SHARE_TOKEN_BYTES).toString('hex');
    const now = Date.now();
    const share: AiChatShare = {
      token,
      title,
      content,
      creator,
      created_at: now,
      expires_at: now + AI_CHAT_SHARE_TTL_MS,
    };
    try {
      await pool.query(
        `INSERT INTO hp_ai_chat_shares
         (token, title, content, creator, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)`,
        [token, title, content, creator, now, share.expires_at],
      );
      return share;
    } catch (err) {
      // 唯一键冲突换个 token 重试，其余异常直接抛出由路由统一处理
      const code = (err as { code?: string }).code;
      if (code !== 'ER_DUP_ENTRY') throw err;
    }
  }
  throw new Error('生成分享 token 失败，请重试');
};

/**
 * 读取未过期的分享快照
 * @param {string} token - 分享 token
 * @returns {Promise<AiChatShare | null>} 快照，不存在或已过期返回 null
 * @description 顺带清理该 token 之外的过期行，避免快照无限堆积
 */
export const readAiChatShare = async (token: string): Promise<AiChatShare | null> => {
  if (!isSafeAiChatShareToken(token)) return null;
  const pool = getPool();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT token, title, content, creator, created_at, expires_at
     FROM hp_ai_chat_shares WHERE token = ? AND expires_at > ?`,
    [token, Date.now()],
  );
  // 过期清理失败不影响读请求，下次访问还会再试
  void pool.query('DELETE FROM hp_ai_chat_shares WHERE expires_at <= ?', [Date.now()]).catch(() => undefined);
  const row = rows[0];
  if (!row) return null;
  return {
    token: String(row.token),
    title: String(row.title ?? ''),
    content: String(row.content ?? ''),
    creator: String(row.creator ?? ''),
    created_at: Number(row.created_at ?? 0),
    expires_at: Number(row.expires_at ?? 0),
  };
};
