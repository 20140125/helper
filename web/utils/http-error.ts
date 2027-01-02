/**
 * 统一异步路由包装与 Express 全局错误中间件
 * @description Express 4 不会自动捕获 async handler 的 rejection；路由用 asyncHandler 包裹后
 *              交给全局错误中间件，按 returnResponse / ErrorCode 约定输出统一响应。
 */

import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ErrorCode, resolveHttpErrorCode, returnResponse } from './response';

/**
 * 包装异步 handler，把未捕获的 rejection 转交全局错误中间件
 * @param handler - 原有异步路由处理函数
 * @returns {RequestHandler} 可直接注册到 Router 的中间件
 * @description 已有 try/catch 的 handler 不受影响：内部消化异常后仍走原有响应与审计逻辑
 */
export const asyncHandler = (
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler => (req, res, next) => {
  void Promise.resolve(handler(req, res, next)).catch(next);
};

/**
 * Express 全局错误中间件：把异常转换成统一 API 响应
 * @param err - 上游 handler 抛出或 next(err) 传入的异常
 * @description 沿用各路由 handleError 的风格：业务 httpStatus 与 MySQL ER_* 错误按语义细分状态码，
 *   响应格式与 returnResponse 一致；已写出响应头时交回 Express 默认处理，避免重复发送
 */
export const errorHandler = (err: unknown, _req: Request, res: Response, next: NextFunction): void => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const message = err instanceof Error ? err.message : String(err);
  if (resolveHttpErrorCode(err) === ErrorCode.INTERNAL_SERVER_ERROR) {
    console.error('[API] 未处理异常：', err);
  }
  returnResponse(res, resolveHttpErrorCode(err), {}, message);
};
