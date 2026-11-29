-- ============================================================
-- 45. 技能卡片图片表 (hp_card_images)
-- ============================================================
-- 说明：脚本仍按 CARD_OUTPUT_DIR 写出临时图片，Web 侧读取后立刻写入本表并删除本地文件；
--       对外只暴露 /card-images/<asset_key>?v=<md5>，由 server.ts 动态输出二进制。
--       content_hash 是图片内容 MD5，URL 自带版本，内容变化即换地址。
--       source_url / copyright / source_date 记录上游地址与版权元数据（如必应每日壁纸），
--       只作留档，前端展示仍走同源 /card-images，不依赖外链。
--       本脚本不 DROP 表，避免全库重建把已入库的卡片图冲掉；存量库由
--       web/utils/card-images.ts 的 ensureCardImageSchema() 幂等建表、补列并迁移旧文件。
-- ============================================================
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `hp_card_images` (
  `asset_key`     VARCHAR(191)  NOT NULL COMMENT '卡片文件名（如 daily_wallpaper_card.png）',
  `mime`          VARCHAR(32)   NOT NULL DEFAULT 'image/png' COMMENT '图片 MIME（按文件头探测，必应壁纸实为 JPEG）',
  `image_data`    LONGBLOB      NOT NULL COMMENT '图片二进制本体',
  `content_hash`  CHAR(32)      NOT NULL COMMENT '图片内容 MD5，用作 URL 版本标识',
  `source_url`    VARCHAR(512)  NULL     COMMENT '上游图片地址（如必应 /th?id=...）',
  `copyright`     VARCHAR(512)  NULL     COMMENT '上游版权说明',
  `source_date`   VARCHAR(16)   NULL     COMMENT '上游图片日期（如 20261128）',
  `updated_at`    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`asset_key`),
  KEY `idx_content_hash` (`content_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='技能卡片图片本体（数据库唯一真源）';
