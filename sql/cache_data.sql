-- ============================================================
-- 业务表数据入口（一个表一个文件，位于 sql/cache_data/）
-- ------------------------------------------------------------
-- 响应缓存表已下线：原 11 张 hp_cache_res_*（按资源类型归档原始响应 JSON）
--   及其种子文件已删除；抓取结果改为写 hp_external_batch / hp_external_item，
--   见 sql/external_data/46_external_data.sql，本文件不再导入任何响应缓存表。
-- 本文件仅保留 2 张仍由业务直接使用的业务表，均非响应缓存：
--   - hp_cache_amap_geocode       高德地理编码管理页在用（静态坐标）
--   - hp_cache_dailyword_library  每日一词沉淀库（按天维护）
-- 幂等：两张表文件先 DROP 再 CREATE，重复执行以文件数据覆盖。
-- 运行：mysql -u <user> -p <db> -e "SOURCE sql/cache_data.sql;"
-- ============================================================
SET NAMES utf8mb4;

-- ── 业务表（保留，非响应缓存） ────────────────
SOURCE sql/cache_data/01_amap_geocode.sql;
SOURCE sql/cache_data/02_dailyword_library.sql;

-- ── 旧版本遗留对象兼容清理（响应缓存表 / 兼容视图） ────────────────
-- 统一的全库清理见 sql/01_drop_tables.sql；以下保证单独执行本文件时也能清掉残留。
-- 旧库残留的 hp_cache_item_* 等已废弃对象可按表名手动清理。
DROP VIEW IF EXISTS `hp_shell_cache_files`;
DROP TABLE IF EXISTS `hp_cache_res_image`;
DROP TABLE IF EXISTS `hp_cache_res_ai_doc`;
DROP TABLE IF EXISTS `hp_shell_cache_files`;
DROP TABLE IF EXISTS `hp_cache_files`;
DROP TABLE IF EXISTS `hp_cache_store`;
DROP TABLE IF EXISTS `hp_cache_meta`;
