-- ============================================================
-- 36. 贾维斯 AI 助手皮肤配置表 (hp_ai_chat_skins)
-- ============================================================
-- 一个登录用户一行，按 JWT req.userEmail 隔离；数据库为唯一真源。
-- skin_id 指向 hp_ai_chat_skin_presets.skin_key（预设定义在 37 号表）。
-- background_url 只存站内短地址 /card-images/<asset_key>?v=<md5>，
-- 图片本体存 hp_card_images.image_data（LONGBLOB），不再保存 base64 data URL，也不落磁盘；
-- 空串表示未设置自定义背景。
-- 本脚本不 DROP 表：存量库由 web/utils/ai-chat/skin-store.ts 的 ensureAiChatSkinSchema()
-- 幂等补列，并把历史 data URL 一次性转存 hp_card_images 后改成短地址。
-- ============================================================
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `hp_ai_chat_skins` (
  `id`             INT UNSIGNED  NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `user`           VARCHAR(191)  NOT NULL COMMENT '所属用户邮箱（JWT req.userEmail）',
  `skin_id`        VARCHAR(32)   NOT NULL DEFAULT 'default' COMMENT '皮肤预设 ID（hp_ai_chat_skin_presets.skin_key）',
  `background_url` VARCHAR(512)  NOT NULL DEFAULT '' COMMENT '自定义背景图短地址 /card-images/<asset>?v=<md5>，空串表示未设置',
  `created_at`     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user` (`user`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='贾维斯 AI 助手按用户皮肤配置';
