import type { Response } from 'express';

/**
 * SSE 长连接池
 * @description 按用户邮箱索引连接，支持同一用户多端同时在线；连接断开自动清理，
 *   心跳注释帧防止反向代理因空闲断开。项目未引入 ws / socket.io，零新增依赖。
 */

/** 单条长连接 */
interface RealtimeClient {
  /** 登录用户邮箱 */
  email: string;
  /** express 响应对象（保持打开） */
  res: Response;
  /** 心跳定时器 */
  heartbeat: ReturnType<typeof setInterval>;
}

/** 心跳间隔（毫秒） */
const HEARTBEAT_MS = 25000;

/** 按用户邮箱索引的连接集合 */
const clients = new Map<string, Set<RealtimeClient>>();

/**
 * 建立一条 SSE 长连接
 * @param {string} email - 登录用户邮箱
 * @param {Response} res - express 响应对象
 * @returns {void}
 */
export const addRealtimeClient = (email: string, res: Response): void => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const client: RealtimeClient = {
    email,
    res,
    heartbeat: setInterval(() => {
      res.write(': ping\n\n');
    }, HEARTBEAT_MS),
  };
  client.heartbeat.unref();

  const set = clients.get(email) ?? new Set<RealtimeClient>();
  set.add(client);
  clients.set(email, set);
  res.write(`event: connected\ndata: ${JSON.stringify({ email })}\n\n`);
  res.on('close', () => removeRealtimeClient(client));
};

/**
 * 关闭并移除一条长连接
 * @param {RealtimeClient} client - 待移除的连接
 * @returns {void}
 */
export const removeRealtimeClient = (client: RealtimeClient): void => {
  clearInterval(client.heartbeat);
  const set = clients.get(client.email);
  if (!set) return;
  set.delete(client);
  if (set.size === 0) clients.delete(client.email);
};

/**
 * 向指定用户的所有在线连接推送一条事件
 * @param {string} email - 目标用户邮箱
 * @param {string} event - SSE 事件名
 * @param {unknown} data - 事件数据
 * @returns {void}
 */
export const pushToUser = (email: string, event: string, data: unknown): void => {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients.get(email) ?? []) {
    try {
      client.res.write(payload);
    } catch {
      removeRealtimeClient(client);
    }
  }
};

/**
 * 当前在线用户邮箱列表
 * @returns {string[]} 在线用户
 */
export const listOnlineUsers = (): string[] => [...clients.keys()];
