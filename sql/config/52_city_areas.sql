-- ============================================================
-- 52. 五级行政区划表 (hp_city_areas)
-- ============================================================
-- 运行时唯一真源：本表只建表，不播种全量数据（全国五级约 66 万行）。
-- 由 web/scripts/import-city-areas.ts 从公开行政区划数据源导入，
-- 采用 CREATE TABLE IF NOT EXISTS + INSERT IGNORE，可重复执行且不覆盖已有数据。
-- 01 号脚本不 DROP 本表，避免全库重建后还需重新导入全量数据。
-- ============================================================
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `hp_city_areas` (
  `code`        VARCHAR(12)         NOT NULL COMMENT '行政区划代码（2/4/6/9/12 位，对应 1~5 级）',
  `name`        VARCHAR(128)        NOT NULL COMMENT '行政区名称',
  `level`       TINYINT UNSIGNED    NOT NULL COMMENT '层级：1 省 / 2 市 / 3 区县 / 4 乡镇街道 / 5 村居社区',
  `parent_code` VARCHAR(12)         NOT NULL DEFAULT '' COMMENT '上级代码，省级为空字符串',
  PRIMARY KEY (`code`),
  KEY `idx_level_parent` (`level`, `parent_code`),
  KEY `idx_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='五级行政区划数据（省/市/区县/乡镇街道/村居社区）';
