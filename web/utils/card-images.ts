/**
 * 技能卡片与皮肤背景图片访问层
 * @description 图片本体只存 hp_card_images；脚本按 CARD_OUTPUT_DIR 写出的临时文件
 *              在写库成功后立即删除，磁盘不再保留图片本体。
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2';
import { getPool } from '@/utils/database/connection';
import { CARD_IMAGES_URL_PREFIX, TOOLS_IMAGES_DIR } from '@/types/skill-map';
import type { CardImageMeta } from '@/types/card-image';

/** 建表语句（与 sql/card_images/45_card_images.sql 一致，存量库幂等升级） */
const CREATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS hp_card_images (
  asset_key VARCHAR(191) NOT NULL,
  mime VARCHAR(32) NOT NULL DEFAULT 'image/png',
  image_data LONGBLOB NOT NULL,
  content_hash CHAR(32) NOT NULL,
  source_url VARCHAR(512) NULL,
  copyright VARCHAR(512) NULL,
  source_date VARCHAR(16) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (asset_key),
  KEY idx_content_hash (content_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='技能卡片图片本体（数据库唯一真源）'`;

/** 存量库需要补齐的元数据列（列名 → 列定义） */
const META_COLUMNS: Array<[string, string]> = [
  ['source_url', 'VARCHAR(512) NULL'],
  ['copyright', 'VARCHAR(512) NULL'],
  ['source_date', 'VARCHAR(16) NULL'],
];

/** PNG 文件头（8 字节） */
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * 按用途与用户邮箱生成图片 asset_key
 * @param {string} prefix - 用途前缀，区分皮肤背景与系统背景
 * @param {string} email - 用户邮箱
 * @param {string} ext - 图片扩展名
 * @returns {string} 不含邮箱明文的资源名，避免 URL 泄露账号
 */
const buildUserImageAssetKey = (prefix: string, email: string, ext: string): string =>
  `${prefix}-${crypto.createHash('md5').update(email).digest('hex')}.${ext}`;

/** 按用户邮箱生成贾维斯皮肤背景图 asset_key */
export const buildSkinBackgroundAssetKey = (email: string, ext: string): string =>
  buildUserImageAssetKey('ai-chat-skin', email, ext);

/** 按用户邮箱生成系统背景图 asset_key（不同前缀，避免与皮肤背景互相覆盖） */
export const buildAppBackgroundAssetKey = (email: string, ext: string): string =>
  buildUserImageAssetKey('app-bg', email, ext);

/**
 * 按文件头探测真实图片 MIME
 * @param {Buffer} buffer - 图片二进制
 * @returns {string} MIME；未知时按 PNG 兜底
 * @description 必应壁纸等脚本把 JPEG 内容写成 .png 文件名，不能按扩展名判断
 */
const detectImageMime = (buffer: Buffer): string => {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return 'image/png';
  }
  if (buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  if (buffer.length >= 6
    && (buffer.toString('ascii', 0, 6) === 'GIF87a' || buffer.toString('ascii', 0, 6) === 'GIF89a')) {
    return 'image/gif';
  }
  return 'image/png';
};

/**
 * 从脚本 stdout 解析上游元数据行
 * @param {string} stdout - 脚本完整 stdout
 * @returns {CardImageMeta} 上游地址 / 版权 / 日期；没有对应行时为空对象
 * @description 约定脚本输出 `SOURCE_URL=` / `COPYRIGHT=` / `SOURCE_DATE=` 三行；
 *              本地渲染类卡片不输出这些行，元数据留空
 */
export const parseCardImageMeta = (stdout: string): CardImageMeta => {
  const meta: CardImageMeta = {};
  for (const line of stdout.split(/\r?\n/)) {
    const match = /^(SOURCE_URL|COPYRIGHT|SOURCE_DATE)=(.+)$/.exec(line.trim());
    if (!match) continue;
    const [, key, value] = match;
    if (key === 'SOURCE_URL') meta.sourceUrl = value;
    if (key === 'COPYRIGHT') meta.copyright = value;
    if (key === 'SOURCE_DATE') meta.sourceDate = value;
  }
  return meta;
};

/**
 * 生成对外图片地址
 * @param {string} assetKey - 图片文件名
 * @param {string} hash - 图片内容 MD5
 * @returns {string} 带内容版本的站内地址
 */
const buildImageUrl = (assetKey: string, hash: string): string =>
  `${CARD_IMAGES_URL_PREFIX}/${assetKey}?v=${hash}`;

/**
 * 把图片二进制写入数据库
 * @param {string} assetKey - 图片文件名（库内主键）
 * @param {Buffer} buffer - 图片二进制
 * @param {CardImageMeta} meta - 上游地址 / 版权 / 日期（可选）
 * @returns {Promise<string>} 对外图片地址
 * @description 按内容探测 MIME；元数据为空时保留库里已有值，避免迁移把历史地址清空
 */
export const saveCardImageBuffer = async (
  assetKey: string,
  buffer: Buffer,
  meta: CardImageMeta = {},
): Promise<string> => {
  if (buffer.length === 0) throw new Error(`图片为空：${assetKey}`);
  const mime = detectImageMime(buffer);
  const hash = crypto.createHash('md5').update(buffer).digest('hex');
  await getPool().execute(
    `INSERT INTO hp_card_images
       (asset_key, mime, image_data, content_hash, source_url, copyright, source_date)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE mime = VALUES(mime), image_data = VALUES(image_data),
       content_hash = VALUES(content_hash),
       source_url = COALESCE(VALUES(source_url), source_url),
       copyright = COALESCE(VALUES(copyright), copyright),
       source_date = COALESCE(VALUES(source_date), source_date)`,
    [
      assetKey,
      mime,
      buffer,
      hash,
      meta.sourceUrl ?? null,
      meta.copyright ?? null,
      meta.sourceDate ?? null,
    ],
  );
  return buildImageUrl(assetKey, hash);
};

/**
 * 把脚本产出的临时图片转存数据库
 * @param {string} assetKey - 图片文件名（库内主键）
 * @param {string} filePath - 脚本写出的临时文件绝对路径
 * @param {CardImageMeta} meta - 上游地址 / 版权 / 日期（可选）
 * @returns {Promise<string>} 对外图片地址
 * @description 先写库、成功后才删本地文件，数据库失败时保留文件避免丢图
 */
export const saveCardImage = async (
  assetKey: string,
  filePath: string,
  meta: CardImageMeta = {},
): Promise<string> => {
  const buffer = await fs.promises.readFile(filePath);
  const url = await saveCardImageBuffer(assetKey, buffer, meta);
  await fs.promises.unlink(filePath).catch(() => undefined);
  return url;
};

/**
 * 按文件名读取库内图片
 * @param {string} assetKey - 图片文件名
 * @returns {Promise<{ mime: string; imageData: Buffer; contentHash: string } | null>} 图片本体，未入库返回 null
 */
export const getCardImage = async (
  assetKey: string,
): Promise<{ mime: string; imageData: Buffer; contentHash: string } | null> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT mime, image_data, content_hash FROM hp_card_images WHERE asset_key = ?',
    [assetKey],
  );
  if (rows.length === 0) return null;
  const row = rows[0];
  return {
    mime: String(row.mime),
    imageData: Buffer.isBuffer(row.image_data) ? row.image_data : Buffer.from(row.image_data),
    contentHash: String(row.content_hash),
  };
};

/**
 * 按候选文件名查找第一张已入库的卡片图
 * @param {string[]} assetKeys - 候选文件名（按优先级排列）
 * @returns {Promise<string>} 图片地址，都没有则返回空串
 */
export const findCardImageUrl = async (assetKeys: string[]): Promise<string> => {
  if (assetKeys.length === 0) return '';
  const placeholders = assetKeys.map(() => '?').join(', ');
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT asset_key, content_hash FROM hp_card_images WHERE asset_key IN (${placeholders})`,
    assetKeys,
  );
  for (const key of assetKeys) {
    const found = rows.find((row) => String(row.asset_key) === key);
    if (found) return buildImageUrl(key, String(found.content_hash));
  }
  return '';
};

/**
 * 动态输出库内图片
 * @param {Request} req - Express 请求（:assetKey 为图片文件名）
 * @param {Response} res - Express 响应
 * @param {NextFunction} next - 未命中时交给后续静态兜底
 * @returns {Promise<void>}
 * @description /card-images 与旧 /skill-images 共用；卡片图与皮肤背景图都走这里，无需登录态
 */
export const handleCardImage = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const assetKey = String(req.params.assetKey ?? '');
  if (!/^[A-Za-z0-9_.-]+\.(png|jpe?g|webp|gif)$/i.test(assetKey)) {
    next();
    return;
  }
  try {
    const image = await getCardImage(assetKey);
    if (!image) {
      next();
      return;
    }
    res.setHeader('Content-Type', image.mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(image.imageData);
  } catch {
    next();
  }
};

/**
 * 启动时幂等建表、补列并迁移旧本地图片
 * @returns {Promise<number>} 本次迁移入库的文件数
 * @description 兼容命令行 / crontab 直接执行脚本留下的本地文件：转存后删除；
 *              旧库缺 source_url 等元数据列时自动 ALTER 补齐
 */
export const ensureCardImageSchema = async (): Promise<number> => {
  const pool = getPool();
  await pool.query(CREATE_TABLE_SQL);
  const [cols] = await pool.query<RowDataPacket[]>(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hp_card_images'`,
  );
  const existing = new Set(cols.map((col) => String(col.COLUMN_NAME)));
  for (const [name, ddl] of META_COLUMNS) {
    if (!existing.has(name)) {
      await pool.query(`ALTER TABLE hp_card_images ADD COLUMN ${name} ${ddl}`);
    }
  }
  if (!fs.existsSync(TOOLS_IMAGES_DIR)) return 0;
  let migrated = 0;
  for (const name of fs.readdirSync(TOOLS_IMAGES_DIR)) {
    if (!/\.(png|jpe?g|webp|gif)$/i.test(name)) continue;
    const abs = path.join(TOOLS_IMAGES_DIR, name);
    if (!fs.statSync(abs).isFile()) continue;
    await saveCardImage(name, abs);
    migrated += 1;
  }
  return migrated;
};
