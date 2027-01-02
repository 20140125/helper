import { Router } from 'express';
import type { Request, Response } from 'express';
import type { RecallMemoryBody } from '@/types/ai-memory';
import {
  returnResponse,
  ErrorCode,
  asyncHandler,
  readMemory,
  clearMemory,
  removeMemoryItem,
  previewMemoryRecall,
  listMemoryUsers,
  listMemoryHits,
} from './utils';

/**
 * AI 长期记忆管理路由
 * @description 记忆由贾维斯在对话结束后自动抽取沉淀，本路由只做审计与清除：
 *   查看列表 / 召回验证 / 单条删除 / 清空，不提供新增或改写记忆正文的接口。
 *   删除由 memory-store 直接写 hp_ai_memory_items，不再经由缓存键适配层。
 *   默认只操作当前登录用户自己的记忆，只有超级管理员可指定他人。
 */
const router = Router();

/**
 * 读取当前登录用户身份
 * @param {Request} req - 请求对象
 * @returns {{ email: string; isAdmin: boolean }} 邮箱与超管标记
 */
const getUser = (req: Request): { email: string; isAdmin: boolean } => ({
  email: req.userEmail ?? '',
  isAdmin: req.userIsAdmin === true,
});

/**
 * 解析本次操作的目标用户
 * @param {Request} req - 请求对象
 * @param {Response} res - 响应对象（校验失败时直接写回）
 * @returns {string | null} 目标用户邮箱；已响应错误时返回 null
 * @description 未指定或指定为自己时直接放行；操作他人记忆只认超管身份（hp_users.is_admin），
 *   避免其它角色借 ai-memory:edit 权限读到或删掉别人的长期事实。
 */
const resolveTarget = (req: Request, res: Response): string | null => {
  const { email, isAdmin } = getUser(req);
  if (!email) {
    returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
    return null;
  }
  const bodyUser = (req.body as { user?: unknown } | undefined)?.user;
  const raw = typeof req.query.user === 'string'
    ? req.query.user.trim()
    : typeof bodyUser === 'string' ? bodyUser.trim() : '';
  if (!raw || raw === email) return email;
  if (!isAdmin) {
    returnResponse(res, ErrorCode.FORBIDDEN, {}, '无权查看其他用户的记忆');
    return null;
  }
  return raw;
};

/** @route GET /users 列出已有长期记忆的用户（仅超管可用） */
router.get('/users', asyncHandler(async (req: Request, res: Response) => {
  const { email, isAdmin } = getUser(req);
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  if (!isAdmin) {
    return returnResponse(res, ErrorCode.FORBIDDEN, {}, '无权查看用户列表');
  }
  return returnResponse(res, ErrorCode.SUCCESS, { users: await listMemoryUsers() }, '');
}));

/** @route GET / 读取目标用户的全部长期记忆 */
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const target = resolveTarget(req, res);
  if (!target) return;
  const memory = await readMemory(target);
  return returnResponse(res, ErrorCode.SUCCESS, { memory } as Record<string, unknown>, '');
}));

/** @route DELETE /:id 删除单条记忆（不改变 AI 自动沉淀的其它条目） */
router.delete('/:id', asyncHandler(async (req: Request, res: Response) => {
  const target = resolveTarget(req, res);
  if (!target) return;
  const ok = await removeMemoryItem(target, req.params.id);
  if (!ok) {
    return returnResponse(res, ErrorCode.NOT_FOUND, {}, '记忆不存在');
  }
  return returnResponse(res, ErrorCode.SUCCESS, {}, '已删除');
}));

/** @route DELETE / 清空目标用户的全部记忆 */
router.delete('/', asyncHandler(async (req: Request, res: Response) => {
  const target = resolveTarget(req, res);
  if (!target) return;
  await clearMemory(target);
  return returnResponse(res, ErrorCode.SUCCESS, {}, '已清空');
}));

/** @route POST /recall 预演本轮提问会召回哪些记忆（只读，不递增命中次数） */
router.post('/recall', asyncHandler(async (req: Request, res: Response) => {
  const target = resolveTarget(req, res);
  if (!target) return;
  const { query, limit } = (req.body ?? {}) as RecallMemoryBody;
  if (typeof query !== 'string' || !query.trim()) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '提问不能为空');
  }
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 20);
  const hits = await previewMemoryRecall(target, query, safeLimit);
  return returnResponse(res, ErrorCode.SUCCESS, { hits } as Record<string, unknown>, '');
}));

/** @route GET /hits 读取某条记忆逐轮的召回命中明细（只读，不递增命中次数） */
router.get('/hits', asyncHandler(async (req: Request, res: Response) => {
  const target = resolveTarget(req, res);
  if (!target) return;
  const memoryId = typeof req.query.memory_id === 'string' ? req.query.memory_id.trim() : '';
  if (!memoryId) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, 'memory_id 不能为空');
  }
  const safeLimit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  const hits = await listMemoryHits(target, memoryId, safeLimit);
  return returnResponse(res, ErrorCode.SUCCESS, { hits } as Record<string, unknown>, '');
}));

export default router;
