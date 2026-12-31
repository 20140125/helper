-- ============================================================
-- 54. 贾维斯会话分享快照
-- ============================================================
-- 点击贾维斯抽屉「分享」→ 生成链接时，把当时导出的 Markdown 正文按随机 token 落库，
-- 供 /share/:token 只读页面展示；正文是快照，不会随原会话继续变化。
-- 本脚本也由 docker/entrypoint.sh 在存量库升级时重复执行，CREATE TABLE IF NOT EXISTS 幂等。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `hp_ai_chat_shares` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `token`      CHAR(32)      NOT NULL COMMENT '分享 token（16 字节随机数的十六进制）',
  `title`      VARCHAR(191)  NOT NULL DEFAULT '' COMMENT '会话标题',
  `content`    LONGTEXT      NOT NULL COMMENT '导出后的 Markdown 全文',
  `creator`    VARCHAR(191)  NOT NULL COMMENT '分享人邮箱',
  `created_at` BIGINT        NOT NULL COMMENT '创建时间戳(ms)',
  `expires_at` BIGINT        NOT NULL COMMENT '过期时间戳(ms)，30 天',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_token` (`token`),
  KEY `idx_creator_time` (`creator`, `created_at`),
  KEY `idx_expires_at` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='贾维斯会话分享快照';
