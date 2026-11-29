/**
 * 系统背景图路由
 * @description 按登录用户隔离：GET 未登录（登录页首屏）返回默认主题；
 *   上传 / 保存 / 清除只需登录态，由 server.ts 的全局 JWT 中间件保证
 */
import { Router } from 'express';
import type { Response } from 'express';
import {
  ErrorCode,
  returnResponse,
  handleAppBackgroundUpload,
  readAppBackground,
  saveAppBackground,
  clearAppBackground,
} from './utils';
import { APP_BACKGROUND_URL_PATTERN } from '@/types/app-background';

const router = Router();

/** 把异常转换成统一响应 */
const handleError = (res: Response, err: unknown) =>
  returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, (err as Error).message);

/** @route GET / 读取当前用户系统背景的短地址（未登录时返回空串） */
router.get('/', async (req, res) => {
  try {
    return returnResponse(
      res,
      ErrorCode.SUCCESS,
      { result: await readAppBackground(req.userEmail ?? '') },
      'success',
    );
  } catch (err) {
    return handleError(res, err);
  }
});

/** @route POST /upload 上传背景图：本体写 hp_card_images，返回短地址 */
router.post('/upload', handleAppBackgroundUpload);

/** @route PUT / 把短地址写入当前用户自己的引用记录 */
router.put('/', async (req, res) => {
  const email = req.userEmail ?? '';
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  const { url } = req.body as { url?: unknown };
  if (typeof url !== 'string' || !APP_BACKGROUND_URL_PATTERN.test(url)) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '非法的背景图地址');
  }
  try {
    await saveAppBackground(email, url);
    return returnResponse(res, ErrorCode.SUCCESS, { url }, '保存成功');
  } catch (err) {
    return handleError(res, err);
  }
});

/** @route DELETE / 清除当前用户自己的背景，恢复默认主题 */
router.delete('/', async (req, res) => {
  const email = req.userEmail ?? '';
  if (!email) {
    return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
  }
  try {
    await clearAppBackground(email);
    return returnResponse(res, ErrorCode.SUCCESS, {}, '已恢复默认背景');
  } catch (err) {
    return handleError(res, err);
  }
});

export default router;
