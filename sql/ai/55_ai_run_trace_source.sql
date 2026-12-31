-- ============================================================
-- 55. 贾维斯运行追踪补「入口来源」列（存量库幂等升级）
-- ============================================================
-- 27 号脚本只在全库重建时 DROP + CREATE，存量库由 docker/entrypoint.sh 重复执行本脚本补列。
-- 入口来源用于统计「首次有效提问来自能力卡 / 快捷语 / 手输」，不新增表与接口。
-- ============================================================
SET NAMES utf8mb4;

SET @col_exists = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'hp_ai_run_traces'
    AND COLUMN_NAME = 'source'
);
SET @alter_sql = IF(@col_exists = 0,
  'ALTER TABLE `hp_ai_run_traces` ADD COLUMN `source` VARCHAR(24) NOT NULL DEFAULT '''' COMMENT ''本轮入口来源（input / capability_card / quick_example；巡检与 webhook 为空）'' AFTER `steps`',
  'SELECT 1');
PREPARE stmt FROM @alter_sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
