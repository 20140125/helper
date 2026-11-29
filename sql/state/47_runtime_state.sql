-- ============================================================
-- 47. 运行态状态表（单行结构化）
-- ------------------------------------------------------------
-- 用途：存放看护自举节流时间戳与油价卡片上次价格等少量运行态。
--       每个状态都是明确列，不再用 key/value 形式存放任意状态键；
--       模板配置由三张 hp_template* 表合成，审批单由 hp_ai_approvals 维护。
-- 幂等：CREATE TABLE IF NOT EXISTS + UPSERT 种子行，可随 helper_database.sql 重复执行。
-- ============================================================
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `hp_runtime_state` (
  `id`                   TINYINT UNSIGNED NOT NULL DEFAULT 1 COMMENT '单行状态记录',
  `watchdog_ensure_at`   BIGINT          NOT NULL DEFAULT 0 COMMENT '看护自举最近执行时间（秒）',
  `oil_price_p92`        VARCHAR(16)     NOT NULL DEFAULT '' COMMENT '上次 92 号汽油价格',
  `oil_price_p95`        VARCHAR(16)     NOT NULL DEFAULT '' COMMENT '上次 95 号汽油价格',
  `oil_price_p98`        VARCHAR(16)     NOT NULL DEFAULT '' COMMENT '上次 98 号汽油价格',
  `oil_price_updated_at` BIGINT          NOT NULL DEFAULT 0 COMMENT '上次油价更新时间戳（毫秒）',
  `updated_at`           DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='运行态状态（看护节流 / 油价对比，单行）';

INSERT INTO `hp_runtime_state` (`id`) VALUES (1)
  ON DUPLICATE KEY UPDATE `id` = `id`;
