-- ============================================================
-- 41. 侧边栏导航与页面注册表 (hp_nav_groups / hp_nav_items)
-- ============================================================
-- 数据库为唯一真源：前端侧边栏菜单、分组顺序与贾维斯 query_pages 都读这两张表。
-- 种子用 INSERT IGNORE，只补缺失项，不覆盖管理页编辑过的显隐 / 图标 / 排序。
-- 表结构由本脚本一次性初始化；初始种子需执行本脚本（或 helper_database.sql 全库重建）。
-- ============================================================
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `hp_nav_groups` (
  `group_key`   VARCHAR(32)  NOT NULL COMMENT '分组标识（稳定 ID）',
  `label_key`   VARCHAR(64)  NOT NULL COMMENT '分组标题 i18n key',
  `icon`        VARCHAR(32)  NOT NULL DEFAULT '' COMMENT '分组图标',
  `sort_order`  INT          NOT NULL DEFAULT 0 COMMENT '展示顺序',
  `enabled`     TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '是否启用',
  PRIMARY KEY (`group_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='侧边栏菜单分组';

CREATE TABLE IF NOT EXISTS `hp_nav_items` (
  `id`                INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `route_name`        VARCHAR(64)  NOT NULL COMMENT 'vue-router 路由名',
  `path`              VARCHAR(128) NOT NULL COMMENT '浏览器直连路径',
  `label_key`         VARCHAR(64)  NOT NULL COMMENT '菜单标题 i18n key',
  `label_zh`          VARCHAR(128) NOT NULL DEFAULT '' COMMENT '中文名（贾维斯入口导航）',
  `icon`              VARCHAR(32)  NOT NULL DEFAULT '' COMMENT '菜单图标',
  `group_key`         VARCHAR(32)  NOT NULL DEFAULT '' COMMENT '所属分组标识',
  `in_menu`           TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否在侧边栏显示',
  `sort_order`        INT          NOT NULL DEFAULT 0 COMMENT '展示顺序',
  `permission_code`   VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '访问所需权限码',
  `super_admin_only`  TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否仅超级管理员可见',
  `description`       VARCHAR(255) NOT NULL DEFAULT '' COMMENT '页面用途说明',
  `covered_by_tools`  JSON         NULL COMMENT '已覆盖该页能力的贾维斯工具',
  `enabled`           TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '是否启用',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_route_name` (`route_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='侧边栏菜单与页面入口注册表';

INSERT IGNORE INTO `hp_nav_groups` (group_key, label_key, icon, sort_order, enabled) VALUES
  ('overview', 'home.groupOverview', 'dashboard', 10, 1),
  ('features', 'home.groupFeatures', 'application', 20, 1),
  ('operations', 'home.groupOps', 'server', 30, 1),
  ('devtools', 'home.groupDev', 'code', 40, 1),
  ('rbac', 'home.groupRbac', 'lock-on', 50, 1);

INSERT IGNORE INTO `hp_nav_items` (route_name, path, label_key, label_zh, icon, group_key, in_menu, sort_order, permission_code, super_admin_only, description, covered_by_tools, enabled) VALUES
  ('dashboard', '/dashboard', 'menu.dashboard', '仪表盘', 'dashboard', 'overview', 1, 10, 'dashboard:view', 0, '守护进程 / Web 服务状态、服务器时间、规则与缓存概览，可启停守护进程', '[\"query_system_status\",\"query_service_status\",\"manage_service\"]', 1),
  ('rules', '/rules', 'menu.rules', '定时提醒', 'filter', 'features', 0, 20, 'rules:view', 0, '只读查看定时提醒规则与当日推送正文，支持启停/测试/删除/拖拽排序；规则新增与修改统一由贾维斯工具维护', '[\"query_cache\",\"create_rule\",\"manage_rule\"]', 1),
  ('logs', '/logs', 'menu.logs', '运行日志', 'file-paste', 'operations', 0, 30, 'logs:view', 0, '运行日志记录表格：分页、筛选，点击单条查看日志详情', '[\"query_logs\",\"manage_logs\"]', 1),
  ('config', '/config', 'menu.config', '系统配置', 'setting', 'features', 0, 40, 'config:view', 0, '维护 hp_env_config 运行时配置、管理企业微信机器人与 AI 模型配置', '[\"query_cache\",\"update_config\",\"manage_webhook\"]', 1),
  ('message-templates', '/message-templates', 'menu.messageTemplates', '消息模板', 'chat', 'features', 0, 50, 'templates:view', 0, '推送消息模板的增删改与预览', '[\"query_cache\"]', 1),
  ('api-management', '/interface-management', 'menu.apiManagement', 'API 管理', 'api', 'features', 0, 60, 'api-management:view', 0, '内部接口条目登记与调试执行', '[\"list_apis\"]', 1),
  ('api-categories', '/interface-categories', 'menu.apiCategories', '接口分类', 'folder', 'features', 0, 70, 'api-category:view', 0, '接口分类管理', '[\"query_cache\"]', 1),
  ('greetings', '/greetings', 'menu.greetings', '节日祝福语', 'gift', 'features', 0, 80, 'greetings:view', 0, '节日祝福语文案库维护', '[\"query_cache\"]', 1),
  ('reminder-quotes', '/reminder-quotes', 'menu.reminderQuotes', '提醒寄语', 'chat', 'features', 0, 90, 'reminder-quotes:view', 0, '早安 / 午餐 / 下班等寄语库维护', '[\"query_cache\"]', 1),
  ('approvals', '/approvals', 'menu.approvals', 'AI 审批', 'check-circle', 'features', 1, 110, 'ai-approvals:view', 0, '贾维斯增删改审批单：通过并执行 / 驳回 / 删除失败单，仅超级管理员可决策', '[\"request_approval\"]', 1),
  ('ai-cost', '/ai-cost', 'menu.aiCost', 'AI 成本看板', 'chart-bubble', 'operations', 1, 120, 'ai-chat:view', 0, '按天 / 模型 / 工具三个维度聚合 LLM 调用成本与耗时', '[]', 1),
  ('ai-chat-admin', '/ai-chat-admin', 'menu.aiChatAdmin', 'AI 回话分析', 'chat-message', 'operations', 1, 130, 'ai-chat:view', 0, '', '[]', 1),
  ('ai-models', '/ai-models', 'menu.aiModels', 'AI 模型配置', 'robot', 'features', 1, 140, 'ai-models:view', 1, '', '[]', 1),
  ('knowledge', '/knowledge', 'menu.knowledgeBase', '知识库管理', 'book', 'features', 0, 150, 'knowledge-base:view', 0, '只读查看知识文档、检索测试与重建索引；文档新建/编辑/删除/导入统一由贾维斯工具维护', '["query_knowledge","query_knowledge_docs","manage_knowledge"]', 1),
  ('database', '/database', 'menu.database', '数据库管理', 'server', 'operations', 1, 160, 'database:view', 1, '查看 MySQL 连接状态、库表结构与数据预览，执行 SQL，并用 helper_database.sql 重建全库（仅超级管理员）', '[]', 1),
  ('i18n-messages', '/i18n-messages', 'menu.i18nMessages', '语言包管理', 'file-code', 'operations', 1, 170, '', 0, '浏览 hp_i18n_messages 中的中英文案（所有登录用户可查看），超管可编辑并让前端语言包立即生效', '[]', 1),
  ('external-data', '/external-data', 'menu.externalData', '外部数据', 'server', 'operations', 1, 180, 'cache:view', 0, '浏览定时抓取写入的最终结果：按数据源 / 榜单 / 时间槽查看批次与条目，可删除整批', '[]', 1),
  ('amap-geocode', '/amap-geocode', 'menu.amapGeocode', '高德地理编码', 'location', 'operations', 1, 190, 'cache:view', 0, '独立管理 hp_cache_amap_geocode 表中的地址与经纬度映射，支持新增、编辑与删除', '[]', 1),
  ('auto-form-playground', '/auto-form-playground', 'menu.playground', '表单配置器', 'form', 'devtools', 0, 200, 'playground:view', 0, 'auto-form 表单配置调试（开发用）', '[]', 1),
  ('rbac-roles', '/rbac/roles', 'menu.rbacRoles', '角色管理', 'user-setting', 'rbac', 0, 210, 'rbac:roles:view', 0, '新建角色、勾选权限码', '[\"query_cache\",\"manage_rbac\"]', 1),
  ('rbac-users', '/rbac/users', 'menu.rbacUsers', '用户管理', 'user', 'rbac', 0, 220, 'rbac:users:view', 0, '给邮箱绑定角色', '[\"query_cache\",\"manage_rbac\"]', 1),
  ('rbac-permissions', '/rbac/permissions', 'menu.rbacPermissions', '权限列表', 'lock-on', 'rbac', 0, 230, 'rbac:permissions:view', 0, '查看权限码元数据', '[\"query_cache\"]', 1),
  ('permission-requests', '/rbac/requests', 'menu.permissionRequests', '权限申请', 'user-add', 'rbac', 0, 240, 'rbac:requests:view', 0, '审批用户提交的权限申请单', '[\"query_cache\"]', 1),
  ('navigation-admin', '/navigation-admin', 'menu.navigationAdmin', '导航数据管理', 'menu', 'operations', 1, 250, 'config:view', 0, '只读查看侧边栏分组、页面入口与贾维斯页面注册表的完整详情；新增 / 修改 / 删除统一由贾维斯 manage_navigation 工具经审批完成', '["query_pages","manage_navigation"]', 1);

-- ── AI 记忆管理页入口（幂等补充）──────────────────────────
INSERT IGNORE INTO `hp_nav_items` (`route_name`, `path`, `label_key`, `label_zh`, `icon`, `group_key`, `in_menu`, `sort_order`, `permission_code`, `super_admin_only`, `description`, `covered_by_tools`, `enabled`) VALUES
  ('ai-memory', '/ai-memory', 'menu.aiMemory', 'AI 记忆管理', 'history', 'features', 1, 155, 'ai-memory:view', 0, '查看贾维斯在对话中自动沉淀的长期记忆，支持删除与清空、验证按提问的相关性召回', '[]', 1);

-- ── 消息中心入口（幂等补充，本脚本为 hp_nav_items 唯一真源）──
INSERT IGNORE INTO `hp_nav_items` (`route_name`, `path`, `label_key`, `label_zh`, `icon`, `group_key`, `in_menu`, `sort_order`, `permission_code`, `super_admin_only`, `description`, `covered_by_tools`, `enabled`) VALUES
  ('messages', '/messages', 'menu.messages', '消息中心', 'chat', 'features', 1, 158, 'messages:view', 0, '系统公告实时推送、自定义规则提醒入库与按用户免打扰、用户之间沟通', '[]', 1);

-- 「技能说明书」页已并入技能库：清理存量库里的旧菜单入口（幂等，不删其它导航配置）
DELETE FROM `hp_nav_items` WHERE `route_name` = 'ai-skill-docs';

-- ── 技能库管理页（唯一技能入口，幂等补充）──────────────────────
INSERT IGNORE INTO `hp_nav_items` (`route_name`, `path`, `label_key`, `label_zh`, `icon`, `group_key`, `in_menu`, `sort_order`, `permission_code`, `super_admin_only`, `description`, `covered_by_tools`, `enabled`) VALUES
  ('skill-store', '/skill-store', 'menu.skillStore', '技能库', 'app', 'features', 1, 159, 'ai-skill-docs:view', 0, '卡片式展示每个技能，安装 / 卸载只切换启用状态：安装后贾维斯立即可以使用，卸载后不再加载且数据保留；可编辑说明书正文', '["skill_store"]', 1);

-- ── 贾维斯人设修改页（幂等补充）──────────────────────────
INSERT IGNORE INTO `hp_nav_items` (`route_name`, `path`, `label_key`, `label_zh`, `icon`, `group_key`, `in_menu`, `sort_order`, `permission_code`, `super_admin_only`, `description`, `covered_by_tools`, `enabled`) VALUES
  ('ai-persona', '/ai-persona', 'menu.aiPersona', '贾维斯人设', 'user-talk', 'features', 1, 156, 'config:view', 0, '编辑贾维斯完整 system prompt（人设 / 职责 / 风格 / 安全边界 / 工具规则），正文存 hp_env_config.AI_PERSONA，保存后下一次对话即时生效', '[]', 1);

-- 「AI 回话分析」原图标与「AI 成本看板」重复，修正存量库（幂等，不覆盖管理页自定义图标）
UPDATE `hp_nav_items` SET `icon` = 'chat-message'
  WHERE `route_name` = 'ai-chat-admin' AND `icon` = 'chart-bubble';

-- 导航写能力下沉到贾维斯：同步存量库里 navigation-admin 的旧说明（只命中旧措辞，重复执行安全）
UPDATE `hp_nav_items`
SET `description` = '只读查看侧边栏分组、页面入口与贾维斯页面注册表的完整详情；新增 / 修改 / 删除统一由贾维斯 manage_navigation 工具经审批完成',
    `covered_by_tools` = '["query_pages","manage_navigation"]'
WHERE `route_name` = 'navigation-admin'
  AND `description` = '维护侧边栏分组、页面入口与贾维斯页面注册表';

-- 站内数据查询收敛到 query_cache：同步存量导航的 covered_by_tools（幂等）
UPDATE `hp_nav_items` SET `covered_by_tools` = '[\"query_cache\",\"create_rule\",\"manage_rule\"]'
WHERE `route_name` = 'rules';
UPDATE `hp_nav_items` SET `covered_by_tools` = '[\"query_cache\",\"update_config\",\"manage_webhook\"]'
WHERE `route_name` = 'config';
UPDATE `hp_nav_items` SET `covered_by_tools` = '[\"query_cache\"]'
WHERE `route_name` = 'message-templates';
UPDATE `hp_nav_items` SET `covered_by_tools` = '[\"query_cache\"]'
WHERE `route_name` = 'api-categories';
UPDATE `hp_nav_items` SET `covered_by_tools` = '[\"query_cache\"]'
WHERE `route_name` = 'greetings';
UPDATE `hp_nav_items` SET `covered_by_tools` = '[\"query_cache\"]'
WHERE `route_name` = 'reminder-quotes';
UPDATE `hp_nav_items` SET `covered_by_tools` = '[\"query_cache\",\"manage_rbac\"]'
WHERE `route_name` = 'rbac-roles';
UPDATE `hp_nav_items` SET `covered_by_tools` = '[\"query_cache\",\"manage_rbac\"]'
WHERE `route_name` = 'rbac-users';
UPDATE `hp_nav_items` SET `covered_by_tools` = '[\"query_cache\"]'
WHERE `route_name` = 'rbac-permissions';
UPDATE `hp_nav_items` SET `covered_by_tools` = '[\"query_cache\"]'
WHERE `route_name` = 'permission-requests';
