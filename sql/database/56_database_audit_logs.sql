-- ============================================================
-- 56. 数据库管理操作审计日志 (hp_database_audit_logs)
-- ============================================================
-- 由 helper_database.sql 统一加载（新库），并由 docker/entrypoint.sh 在存量库启动时补建。
-- 运维要求：审计数据是累积证据，全库初始化（01 号脚本）不得删除本表，
--           因此只用 CREATE TABLE IF NOT EXISTS，不在 01_drop_tables.sql 里 DROP。
-- ============================================================
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `hp_database_audit_logs` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `action`        VARCHAR(24)   NOT NULL COMMENT '操作类型：query / execute / init / backup / cancel / script',
  `actor`         VARCHAR(191)  NOT NULL DEFAULT '' COMMENT '操作人邮箱',
  `statement`     TEXT          NULL COMMENT 'SQL 原文或操作说明（最长 64KB）',
  `status`        VARCHAR(16)   NOT NULL DEFAULT 'success' COMMENT 'success / failed',
  `error`         TEXT          NULL COMMENT '失败原因（脱敏后）',
  `affected_rows` BIGINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '影响行数',
  `elapsed_ms`    INT UNSIGNED  NOT NULL DEFAULT 0 COMMENT '耗时（毫秒）',
  `created_at`    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '操作时间（服务器本地时区）',
  PRIMARY KEY (`id`),
  KEY `idx_created_at` (`created_at`),
  KEY `idx_action_time` (`action`, `created_at`),
  KEY `idx_actor_time` (`actor`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='数据库管理页 SQL 与高危操作审计';
