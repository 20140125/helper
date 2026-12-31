-- ============================================================
-- 01. 删除所有表（按依赖倒序，允许重复执行脚本）
-- ============================================================

-- 外部数据最终结构层：旧版 hp_v_external_latest 视图已下线，初始化时清理残留
DROP VIEW IF EXISTS `hp_v_external_latest`;
DROP TABLE IF EXISTS `hp_external_item`;
DROP TABLE IF EXISTS `hp_external_batch`;

-- 旧库遗留：上一版模板元数据表已下线，初始化时清理，不再重建；
-- 运行态与审批单分别由 hp_runtime_state / hp_ai_approvals 维护
DROP TABLE IF EXISTS `hp_runtime_state`;
DROP TABLE IF EXISTS `hp_template_meta`;

-- 子表 / 中间表（在父表之前删除，避免外键约束报错）
DROP TABLE IF EXISTS `hp_user_roles`;
DROP TABLE IF EXISTS `hp_role_permissions`;
DROP TABLE IF EXISTS `hp_rule_webhooks`;
DROP TABLE IF EXISTS `hp_api_items`;

-- 主表
DROP TABLE IF EXISTS `hp_custom_rules`;
DROP TABLE IF EXISTS `hp_webhooks`;
DROP TABLE IF EXISTS `hp_roles`;
DROP TABLE IF EXISTS `hp_permissions`;
DROP TABLE IF EXISTS `hp_users`;
DROP TABLE IF EXISTS `hp_env_config`;
DROP TABLE IF EXISTS `hp_holiday_data`;
DROP TABLE IF EXISTS `hp_month_config`;
DROP TABLE IF EXISTS `hp_daemon_sent_state`;
DROP TABLE IF EXISTS `hp_daily_data`;
-- 旧库遗留：hp_shell_cache_files 兼容视图 / 镜像表已移除，先删依赖视图再删基表，初始化只清理、不再重建
DROP VIEW IF EXISTS `hp_shell_cache_files`;
DROP TABLE IF EXISTS `hp_shell_cache_files`;
-- 旧库遗留：hp_cache_files / hp_cache_store 汇总表与 hp_cache_meta 元信息表均已下线，初始化时一并清理
DROP TABLE IF EXISTS `hp_cache_files`;
DROP TABLE IF EXISTS `hp_cache_store`;
DROP TABLE IF EXISTS `hp_cache_meta`;
DROP TABLE IF EXISTS `hp_message_templates`;
DROP TABLE IF EXISTS `hp_template_styles`;
DROP TABLE IF EXISTS `hp_template_names`;
DROP TABLE IF EXISTS `hp_greetings`;
DROP TABLE IF EXISTS `hp_reminder_quotes`;
DROP TABLE IF EXISTS `hp_verification_codes`;
DROP TABLE IF EXISTS `hp_permission_requests`;
DROP TABLE IF EXISTS `hp_api_categories`;

-- ──────────────── 旧版本遗留表 / 视图清理（初始化时一并清理，不再重建） ────────────────
-- 已下线的便捷视图，仅 hp_v_user_info 仍由 query_current_user 工具使用
DROP VIEW IF EXISTS `hp_v_role_permissions`;
DROP VIEW IF EXISTS `hp_v_rule_details`;
DROP VIEW IF EXISTS `hp_v_holidays_2026`;
-- 技能图谱清单已下线，运行时以 scripts/tools/*.sh 为准
DROP TABLE IF EXISTS `hp_skills`;
DROP TABLE IF EXISTS `hp_skill_categories`;
-- 技能库已合并进 hp_ai_skill_docs：未安装技能是 enabled=0 / is_system=0 的说明书行，
-- 安装 / 卸载只是启停该行，51 号「技能包表」种子已删除
DROP TABLE IF EXISTS `hp_ai_skill_packages`;
-- 工具注册表已并入 hp_ai_skill_docs（参数 Schema 与权限码两列），初始化时清理存量库遗留
DROP TABLE IF EXISTS `hp_ai_tools`;

-- 以下均为旧版本遗留对象，表定义 / 种子文件已删除，仅对存量旧库做兼容清理：
--   - 11 张 hp_cache_res_* 响应缓存表已下线，抓取结果改走 hp_external_batch / hp_external_item
--     （见 sql/external_data/46_external_data.sql）；附带两个已移除的空桶 res_image / res_ai_doc
--   - 热搜结构化表 hp_hot_search_snapshot / hp_hot_search_item 已被新表取代
--   - 视图 hp_v_hot_search_latest 依赖上述基表，必须先删视图再删基表
DROP VIEW IF EXISTS `hp_v_hot_search_latest`;
DROP TABLE IF EXISTS `hp_hot_search_item`;
DROP TABLE IF EXISTS `hp_hot_search_snapshot`;
DROP TABLE IF EXISTS `hp_cache_res_calendar`;
DROP TABLE IF EXISTS `hp_cache_res_holiday`;
DROP TABLE IF EXISTS `hp_cache_res_weather`;
DROP TABLE IF EXISTS `hp_cache_res_horoscope`;
DROP TABLE IF EXISTS `hp_cache_res_history`;
DROP TABLE IF EXISTS `hp_cache_res_finance`;
DROP TABLE IF EXISTS `hp_cache_res_hot_list`;
DROP TABLE IF EXISTS `hp_cache_res_quote`;
DROP TABLE IF EXISTS `hp_cache_res_video`;
DROP TABLE IF EXISTS `hp_cache_res_news`;
DROP TABLE IF EXISTS `hp_cache_res_other`;
DROP TABLE IF EXISTS `hp_cache_res_image`;
DROP TABLE IF EXISTS `hp_cache_res_ai_doc`;

-- 触发执行记录属于运行数据，与 hp_run_logs 一样在全库重建时清空
DROP TABLE IF EXISTS `hp_trigger_runs`;

-- 例外：hp_i18n_messages 是文案维护真源（管理页可编辑），初始化只补缺失 key、不删除表，
--       避免全库重建把数据库里维护过的文案冲掉；见 sql/i18n/35_i18n_messages.sql
-- 例外：hp_knowledge_docs 是知识库维护真源（用户文档可在管理页编辑），同样不删除表；
--       初始化由 38 号种子 SQL 导入：系统文档按种子覆盖、用户文档只补缺失；见 sql/knowledge/38_knowledge_docs.sql
-- 例外：hp_ai_skill_docs 是技能说明书维护真源（贾维斯工具经审批改正文、Web「技能库」页装卸），同样不删除表；
--       48 号脚本用 CREATE TABLE IF NOT EXISTS + INSERT IGNORE 只补缺失技能，见 sql/ai/48_ai_skill_docs.sql
-- 例外：hp_ai_skill_dict 是技能表单副作用等级的维护真源（字典文案可在库里改），同样不删除表；
--       49 号脚本用 CREATE TABLE IF NOT EXISTS + INSERT IGNORE 只补缺失项，见 sql/ai/49_ai_skill_meta.sql
-- 例外：hp_nav_groups / hp_nav_items 是导航维护真源（管理页可编辑），同样不删除表；
--       41 号脚本用 CREATE TABLE IF NOT EXISTS + INSERT IGNORE 只补缺失项；见 sql/navigation/41_navigation.sql
-- 例外：hp_trigger_scripts 是手动触发脚本配置真源（管理页可编辑），同样不删除表；
--       43 号脚本用 CREATE TABLE IF NOT EXISTS + INSERT IGNORE 只补缺失项；见 sql/trigger/43_trigger_scripts.sql
-- 例外：hp_card_images 是卡片图片本体真源，同样不删除表，避免全库重建丢图；
--       45 号脚本用 CREATE TABLE IF NOT EXISTS，旧文件迁移已完成，运行时不再处理
-- 例外：hp_ai_chat_skins 是用户皮肤配置真源（背景图本体已存 hp_card_images），同样不删除表；
--       36 号脚本用 CREATE TABLE IF NOT EXISTS，历史 data URL 迁移已完成，运行时不再处理；
--       hp_card_images 也不删，避免全库重建丢图
DROP TABLE IF EXISTS `hp_ai_chat_skin_presets`;
DROP TABLE IF EXISTS `hp_user_appearance`;
-- 旧版系统背景引用表：已合并进 hp_user_appearance，初始化时清理遗留
DROP TABLE IF EXISTS `hp_app_background`;

-- 例外：hp_api_permissions 是接口地址与所需权限码的维护真源（管理页可改），同样不删除表；
--       07 号脚本用 CREATE TABLE IF NOT EXISTS + INSERT IGNORE 只补缺失项，见 sql/rbac/07_api_permissions.sql
-- 例外：hp_city_areas 是五级行政区划数据真源（约 66 万行，由导入脚本播种），同样不删除表；
--       52 号脚本用 CREATE TABLE IF NOT EXISTS，见 sql/config/52_city_areas.sql
-- 例外：hp_database_backup_scripts 是备份脚本正文真源（库内正文可由超管维护），同样不删除表；
--       50 号脚本用 CREATE TABLE IF NOT EXISTS + ON DUPLICATE KEY UPDATE 只补缺失项，见 sql/database/50_database_backup_scripts.sql
-- 例外：hp_database_audit_logs 是数据库管理页的操作审计证据，同样不删除表；
--       56 号脚本用 CREATE TABLE IF NOT EXISTS，存量库由 docker/entrypoint.sh 启动时补建
-- 例外：hp_ai_memory_hits 是记忆命中明细（逐轮累积的审计数据），同样不删除表；
--       50 号脚本用 CREATE TABLE IF NOT EXISTS 建表，由 helper_database.sql / 容器启动补建，见 sql/ai/50_ai_memory_hits.sql
-- 例外：hp_ai_chat_shares 是会话分享快照（只读链接的数据真源），同样不删除表；
--       54 号脚本用 CREATE TABLE IF NOT EXISTS 建表，由 helper_database.sql / 容器启动补建，见 sql/ai/54_ai_chat_shares.sql
-- 说明：hp_env_config 会在初始化时 DROP 重建；新库由 32 号 + 53 号种子写入，
--       存量库升级由 53 号幂等种子在容器启动时补种，不覆盖配置页已保存的值
