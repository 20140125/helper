-- ============================================================
-- Helper 智能提醒系统 - 数据库初始化 SQL（主入口 / 聚合器）
-- 生成时间: 2026-04-01（2026-04-30 拆分为模块化 SQL）
-- 基于 MySQL 业务表与 sql/ 初始化种子
-- 数据库: MySQL 8.0+ / MariaDB 10.5+
-- 字符集: utf8mb4
-- ------------------------------------------------------------
-- 使用方式（必须用 mysql 客户端交互模式或 -e，不能用 < 重定向）：
--   mysql -u <user> -p <db> -e "SOURCE helper_database.sql;"
-- 或进入 mysql 交互模式后执行：
--   USE helper; SOURCE helper_database.sql;
-- ============================================================

-- 0. 初始化
SOURCE sql/00_init.sql;

-- 1. 删除所有表（允许重复初始化）
SOURCE sql/01_drop_tables.sql;

-- ──────────────── RBAC 用户权限模块 ────────────────
SOURCE sql/rbac/02_users.sql;
SOURCE sql/rbac/03_permissions.sql;
SOURCE sql/rbac/04_roles.sql;
SOURCE sql/rbac/05_role_permissions.sql;
SOURCE sql/rbac/06_user_roles.sql;
SOURCE sql/rbac/07_api_permissions.sql;

-- ──────────────── 提醒核心模块 ────────────────
SOURCE sql/reminder/07_webhooks.sql;
SOURCE sql/reminder/08_custom_rules.sql;
SOURCE sql/reminder/09_rule_webhooks.sql;

-- ──────────────── 日历数据模块 ────────────────
SOURCE sql/calendar/10_holiday_data.sql;
SOURCE sql/calendar/11_month_config.sql;
SOURCE sql/calendar/12_daemon_sent_state.sql;
SOURCE sql/calendar/13_daily_data.sql;

-- ──────────────── 消息模板模块 ────────────────
SOURCE sql/templates/14_message_templates.sql;
SOURCE sql/templates/15_template_styles.sql;
SOURCE sql/templates/16_template_names.sql;

-- ──────────────── 内容库模块 ────────────────
SOURCE sql/content/17_greetings.sql;
SOURCE sql/content/18_reminder_quotes.sql;

-- ──────────────── 认证模块 ────────────────
SOURCE sql/auth/19_verification_codes.sql;

-- ──────────────── 权限申请（属于 RBAC，但依赖已就绪） ────────────────
SOURCE sql/rbac/20_permission_requests.sql;

-- ──────────────── 接口管理模块 ────────────────
SOURCE sql/api_management/21_api_categories.sql;
SOURCE sql/api_management/22_api_items.sql;
SOURCE sql/api_management/22_api_item_docs.sql;

-- 技能图谱清单已彻底下线：卡片脚本以 scripts/tools/*.sh 文件名为准，由 trigger_script 执行；
-- 旧库遗留表仍由 01 号脚本清理。

-- ──────────────── 贾维斯（AI）运行时数据 ────────────────
SOURCE sql/ai/25_ai_conversations.sql;
SOURCE sql/ai/26_ai_messages.sql;
SOURCE sql/ai/27_ai_run_traces.sql;
SOURCE sql/ai/28_ai_memory_items.sql;
SOURCE sql/ai/29_ai_approvals.sql;
SOURCE sql/ai/30_ai_model_configs.sql;
SOURCE sql/ai/31_ai_inspection_state.sql;

-- ──────────────── 系统环境配置 ────────────────
SOURCE sql/config/32_env_config.sql;

-- ──────────────── 项目运行日志 ────────────────
SOURCE sql/logs/33_run_logs.sql;

-- ──────────────── Playground 表单模板 ────────────────
SOURCE sql/playground/34_playground_templates.sql;

-- ──────────────── 前端 i18n 语言包 ────────────────
SOURCE sql/i18n/35_i18n_messages.sql;

-- ──────────────── 贾维斯 AI 助手皮肤配置 ────────────────
SOURCE sql/ai/36_ai_chat_skins.sql;
SOURCE sql/ai/37_ai_chat_skin_presets.sql;

-- ──────────────── 项目知识库文档（docs/ + knowledge/） ────────────────
SOURCE sql/knowledge/38_knowledge_docs.sql;

-- ──────────────── 按用户外观偏好（背景图遮挡层不透明度） ────────────────
SOURCE sql/config/40_user_appearance.sql;

-- ──────────────── 侧边栏导航与页面注册表 ────────────────
SOURCE sql/navigation/41_navigation.sql;

-- ──────────────── 手动触发脚本配置与执行记录 ────────────────
SOURCE sql/trigger/43_trigger_scripts.sql;
SOURCE sql/trigger/44_trigger_runs.sql;

-- ──────────────── 技能卡片图片（图片本体入库） ────────────────
SOURCE sql/card_images/45_card_images.sql;

-- ──────────────── 外部数据最终结构层（抓取器唯一写入，替代缓存表） ────────────────
SOURCE sql/external_data/46_external_data.sql;

-- ──────────────── 运行态状态（看护节流 / 油价对比，单行结构化表） ────────────────
SOURCE sql/state/47_runtime_state.sql;

-- ──────────────── md 技能说明书（数据库唯一真源，Web 管理页维护） ────────────────
SOURCE sql/ai/48_ai_skill_docs.sql;

-- ──────────────── 技能表单下拉字典（工具清单与参数 Schema 在代码里） ────────────────
SOURCE sql/ai/49_ai_skill_meta.sql;

-- ──────────────── 贾维斯长期记忆召回命中明细（CREATE TABLE IF NOT EXISTS，存量库启动补建） ────────────────
SOURCE sql/ai/50_ai_memory_hits.sql;

-- ──────────────── 数据库备份脚本正文（Web 下载按钮执行，仅超管可见） ────────────────
SOURCE sql/database/50_database_backup_scripts.sql;

-- ──────────────── 数据库管理操作审计日志（累积证据，不随全库初始化删除） ────────────────
SOURCE sql/database/56_database_audit_logs.sql;

-- 技能库不再单独建表：可安装技能是 hp_ai_skill_docs 里 enabled=0 / is_system=0 的说明书行，
-- 模板由 48 号种子播种，安装 / 卸载只是启停该行；旧库遗留的 hp_ai_skill_packages 由 01 号脚本清理。

-- ──────────────── 实时消息中心（SSE 长连接 / 公告 / 规则推送 / 用户沟通） ────────────────
SOURCE sql/messaging/51_realtime.sql;

-- ──────────────── 五级行政区划表（只建表，全量数据由 web/scripts/import-city-areas.ts 导入） ────────────────
SOURCE sql/config/52_city_areas.sql;

-- ──────────────── 运行时配置数据（幂等补种，存量库升级由 docker/entrypoint.sh 执行本文件） ────────────────
SOURCE sql/config/53_runtime_data.sql;

-- ──────────────── 贾维斯会话分享快照（CREATE TABLE IF NOT EXISTS，存量库启动补建） ────────────────
SOURCE sql/ai/54_ai_chat_shares.sql;

-- ──────────────── 贾维斯运行追踪入口来源列（幂等补列） ────────────────
SOURCE sql/ai/55_ai_run_trace_source.sql;

-- ──────────────── 规则模板内容效果反馈（CREATE TABLE IF NOT EXISTS，存量库启动补建） ────────────────
SOURCE sql/messaging/57_rule_feedback.sql;

-- ──────────────── 业务表数据（高德地理编码 / 每日一词沉淀库，非响应缓存） ────────────────
SOURCE sql/cache_data.sql;

-- ──────────────── 视图（必须在所有表之后） ────────────────
SOURCE sql/99_views.sql;

-- ============================================================
-- 完成
-- ============================================================
SELECT '✅ Helper 数据库初始化完成！' AS message;
SELECT CONCAT('📊 共创建 ', COUNT(*), ' 张表') AS summary
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE';
