/**
 * 系统背景图访问层
 * @description 图片本体统一存 hp_card_images；背景短地址作为一项外观偏好存在
 *   hp_user_appearance.background_url，按用户隔离，不再单独建表
 */
import multer from 'multer';
import path from 'path';
import type { Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2';
import { getPool } from '@/utils/database/connection';
import { returnResponse, ErrorCode } from './response';
import { buildAppBackgroundAssetKey, saveCardImageBuffer } from './card-images';
import {
  APP_BACKGROUND_IMAGE_EXTENSIONS,
  APP_BACKGROUND_IMAGE_MIME_TYPES,
  APP_BACKGROUND_MAX_IMAGE_SIZE,
  APP_BACKGROUND_URL_PATTERN,
  type AppBackgroundConfig,
} from '@/types/app-background';

/**
 * 校验系统背景短地址
 * @param {string} url - 待校验的地址
 * @returns {boolean} 合法返回 true
 * @description 只允许本站 /card-images/app-bg-<md5>?v=<md5>，拒绝外链与 CSS 注入字符
 */
export const isSafeAppBackgroundUrl = (url: string): boolean =>
  APP_BACKGROUND_URL_PATTERN.test(url);

/** 背景图上传专用 multer：内存暂存，图片本体直接写入 hp_card_images */
export const appBackgroundUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: APP_BACKGROUND_MAX_IMAGE_SIZE },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).slice(1).toLowerCase();
    const allowed = (APP_BACKGROUND_IMAGE_EXTENSIONS as readonly string[]).includes(ext)
      && (APP_BACKGROUND_IMAGE_MIME_TYPES as readonly string[]).includes(file.mimetype);
    if (!allowed) {
      cb(new Error('仅支持 JPG / PNG / WEBP / GIF 图片'));
      return;
    }
    cb(null, true);
  },
});

/**
 * 处理背景图上传
 * @param {Request} req - Express 请求
 * @param {Response} res - Express 响应
 * @returns {void} 图片写入 hp_card_images，返回 /card-images/<asset>?v=<md5> 短地址
 * @description 与贾维斯皮肤上传一致：上传即入库，前端再把短地址 PUT 写进外观偏好
 */
export const handleAppBackgroundUpload = (req: Request, res: Response): void => {
  appBackgroundUpload.single('file')(req, res, (err) => {
    if (err) {
      const message = err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
        ? '图片大小超过限制（最大 5MB）'
        : (err instanceof Error ? err.message : '图片上传失败');
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, message);
    }
    if (!req.file?.buffer) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '未收到文件，请确认字段名为 file');
    }
    const email = req.userEmail ?? '';
    if (!email) {
      return returnResponse(res, ErrorCode.UNAUTHORIZED, {}, '未识别到用户身份');
    }
    const ext = path.extname(req.file.originalname).slice(1).toLowerCase();
    const assetKey = buildAppBackgroundAssetKey(email, ext);
    const name = req.file.originalname;
    void saveCardImageBuffer(assetKey, req.file.buffer)
      .then((url) => returnResponse(res, ErrorCode.SUCCESS, { url, name }, 'success'))
      .catch((saveErr: unknown) => returnResponse(
        res,
        ErrorCode.INTERNAL_SERVER_ERROR,
        {},
        `背景图入库失败：${saveErr instanceof Error ? saveErr.message : String(saveErr)}`,
      ));
  });
};

/**
 * 读取指定用户的系统背景配置
 * @param {string} email - 用户邮箱；空串表示未登录
 * @returns {Promise<AppBackgroundConfig>} 短地址；未登录、无配置或异常时返回空串
 * @description 从 hp_user_appearance 读取，只返回几十字符的引用
 */
export const readAppBackground = async (email: string): Promise<AppBackgroundConfig> => {
  if (!email) return { url: '' };
  try {
    const [rows] = await getPool().query<RowDataPacket[]>(
      'SELECT background_url FROM hp_user_appearance WHERE user = ? LIMIT 1', [email],
    );
    const url = rows[0] ? String(rows[0].background_url ?? '') : '';
    return { url: isSafeAppBackgroundUrl(url) ? url : '' };
  } catch {
    return { url: '' };
  }
};

/**
 * 保存指定用户的系统背景引用
 * @param {string} email - 用户邮箱
 * @param {string} url - 上传接口返回的 /card-images 短地址
 * @returns {Promise<void>} 无返回值
 * @description 只更新 hp_user_appearance.background_url，不触碰同表的遮挡层不透明度
 */
export const saveAppBackground = async (email: string, url: string): Promise<void> => {
  if (!isSafeAppBackgroundUrl(url)) throw new Error('非法的背景图地址');
  await getPool().execute(
    `INSERT INTO hp_user_appearance (user, background_url) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE background_url = VALUES(background_url)`,
    [email, url],
  );
};

/**
 * 清除指定用户的系统背景，恢复默认主题
 * @param {string} email - 用户邮箱
 * @returns {Promise<void>} 无返回值
 * @description 只清空 background_url，保留该用户的 surface_opacity 等其它外观偏好
 */
export const clearAppBackground = async (email: string): Promise<void> => {
  await getPool().execute(
    "UPDATE hp_user_appearance SET background_url = '' WHERE user = ?", [email],
  );
};

/**
 * 把旧 hp_app_background 引用表合并进 hp_user_appearance 后删除
 * @returns {Promise<void>} 无返回值
 * @description 一次性升级：旧表存在时按 user 复制短地址（只更新 background_url 列），
 *   随后 DROP 掉这张多余的表；调用方需先执行 ensureUserAppearanceSchema 补齐列
 */
export const ensureAppBackgroundSchema = async (): Promise<void> => {
  const pool = getPool();
  const [tables] = await pool.query<RowDataPacket[]>(
    `SELECT TABLE_NAME FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hp_app_background'`,
  );
  if (tables.length === 0) return;

  let rows: RowDataPacket[] = [];
  try {
    const [result] = await pool.query<RowDataPacket[]>(
      'SELECT user, background_url FROM hp_app_background',
    );
    rows = result;
  } catch {
    console.warn('[app-background] 旧表结构无法读取，保留原表待人工处理');
    return;
  }

  for (const row of rows) {
    const url = String(row.background_url ?? '');
    if (!isSafeAppBackgroundUrl(url)) continue;
    await pool.execute(
      `INSERT INTO hp_user_appearance (user, background_url) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE background_url = VALUES(background_url)`,
      [String(row.user), url],
    );
  }
  await pool.execute('DROP TABLE hp_app_background');
  console.log(`[app-background] 已合并 ${rows.length} 条背景引用到 hp_user_appearance 并删除旧表`);
};
