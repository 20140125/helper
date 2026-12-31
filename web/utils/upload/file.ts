/**
 * 通用文件上传
 * @description 落到 public/uploads（静态可直接访问），因此扩展名与 MIME 必须双重白名单校验，
 *              避免 .html / .svg 变成同源存储型 XSS
 */

import multer from 'multer';
import path from 'path';
import fs from 'fs';
import type { Request, Response } from 'express';
import { returnResponse, ErrorCode } from '@/utils/response';
import {
  UPLOAD_ALLOWED_EXTENSIONS,
  UPLOAD_DANGEROUS_EXTENSIONS,
  UPLOAD_DANGEROUS_MIME_PATTERNS,
} from '@/types/upload';

/** 通用上传目录：public/uploads（静态文件服务可直接访问） */
const UPLOAD_DIR = path.join(__dirname, '../../public/uploads');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const name = `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
    cb(null, name);
  },
});

/** multer 实例，限制文件大小 10MB */
export const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mime = (file.mimetype ?? '').toLowerCase();
    if ((UPLOAD_DANGEROUS_EXTENSIONS as readonly string[]).includes(ext)) {
      cb(new Error('不允许上传脚本、HTML 或 SVG 文件'));
      return;
    }
    if (!(UPLOAD_ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
      cb(new Error(`不支持的文件类型：${ext || '无扩展名'}`));
      return;
    }
    if (UPLOAD_DANGEROUS_MIME_PATTERNS.some((pattern) => mime.includes(pattern))) {
      cb(new Error('文件 MIME 类型不合法'));
      return;
    }
    cb(null, true);
  },
});

/**
 * 处理单文件上传请求
 * @param {Request} req - Express 请求对象
 * @param {Response} res - Express 响应对象
 */
export const handleFileUpload = (req: Request, res: Response): void => {
  upload.single('file')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '文件大小超过限制（最大 10MB）');
      }
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, `上传错误：${err.message}`);
    }
    if (err) {
      // fileFilter 的拒绝属于业务校验，保留具体原因方便用户换文件
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, err instanceof Error ? err.message : '文件上传失败');
    }
    if (!req.file) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '未收到文件，请确认字段名为 file');
    }
    const protocol = req.protocol;
    const host = req.get('host');
    const url = `${protocol}://${host}/uploads/${req.file.filename}`;
    return returnResponse(res, ErrorCode.SUCCESS, { url, name: req.file.originalname }, 'success');
  });
};
