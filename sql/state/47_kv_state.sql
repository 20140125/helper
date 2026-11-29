-- ============================================================
-- 47. 业务状态 KV（非响应缓存）
-- ------------------------------------------------------------
-- 用途：存放业务运行态的键值状态（游标 / 迁移标记 / 任务进度等），
--       asset_key 为状态键，body 为状态值（JSON 文本）。
--       这里存的是业务状态，不是外部接口原始响应：外部抓取结果请写
--       hp_external_batch / hp_external_item（见 sql/external_data/46_external_data.sql）。
-- 列结构与原 hp_cache_res_other 保持一致，便于复用既有读写逻辑：
--   asset_key / body / cache_updated_at / period_type / period_key。
-- 幂等：CREATE TABLE IF NOT EXISTS，只建表、不 DROP、不清数据，可随 helper_database.sql 重复执行。
-- ============================================================
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `hp_kv_state` (
  `asset_key`        VARCHAR(191) NOT NULL COMMENT '业务状态键',
  `body`             LONGTEXT COMMENT '状态值（JSON 文本）',
  `cache_updated_at` BIGINT NOT NULL DEFAULT 0 COMMENT '状态更新时间戳（毫秒）',
  `period_type`      VARCHAR(8) NOT NULL DEFAULT 'static' COMMENT '时间粒度：day/month/year/static',
  `period_key`       VARCHAR(10) NOT NULL DEFAULT '' COMMENT '粒度日期：YYYY-MM-DD / YYYY-MM / YYYY，静态为空',
  PRIMARY KEY (`asset_key`),
  KEY `idx_kv_state_period` (`period_type`, `period_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='业务状态 KV（非响应缓存）';
