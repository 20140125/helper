-- ============================================================
-- 57. 规则模板内容效果反馈（运行时数据表）
-- ============================================================
-- 全部为运行时数据表：CREATE TABLE IF NOT EXISTS，且不在 01 号脚本登记 DROP，
-- 避免全库重建时丢失内容效果反馈。由 helper_database.sql / 容器启动补建。
--
-- 用途：规则详情抽屉的预览/推送正文下方提供「有用 / 需调整」反馈，
--       每人每天对同一规则只保留一票（改票走 UPSERT），统计回流到同一抽屉，
--       作为模板内容迭代的效果依据。
-- ============================================================

CREATE TABLE IF NOT EXISTS `hp_rule_feedback` (
  `id`             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `rule_id`        VARCHAR(64)  NOT NULL COMMENT '规则 ID',
  `template_key`   VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '当天预览/推送的模板 key',
  `vote`           VARCHAR(16)  NOT NULL COMMENT 'useful / needs_work',
  `created_by`     VARCHAR(255) NOT NULL DEFAULT '' COMMENT '反馈人邮箱',
  `feedback_date`  DATE         NOT NULL COMMENT '反馈日期（每人每天每规则一票）',
  `created_at`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_rule_user_day` (`rule_id`, `created_by`, `feedback_date`),
  KEY `idx_feedback_date` (`feedback_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='规则模板内容效果反馈';
