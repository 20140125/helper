-- ============================================================
-- 7. 接口地址与所需权限码映射 (hp_api_permissions)
-- ============================================================
-- 运行时唯一真源：withPermission 按路由挂载前缀查本表得到所需权限码，
-- 再与查库得到的用户权限列表比对。新增接口在此登记映射即可，无需改代码。
-- 本脚本是建表与初始播种的唯一入口：全库初始化由 helper_database.sql SOURCE，存量库升级手工 SOURCE 一次；
-- 运行时代码只查表、不建表、不写种子。
-- 本表是维护真源，01 号脚本不 DROP；INSERT IGNORE 只补缺失项，管理页改过的配置不会被冲掉。
-- ============================================================
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `hp_api_permissions` (
  `id`                    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  `path_prefix`           VARCHAR(255)  NOT NULL COMMENT '路由挂载前缀（含 /api，如 /api/config）',
  `read_permission_code`  VARCHAR(64)   NULL COMMENT 'GET/HEAD/OPTIONS 所需权限码，NULL 表示不校验',
  `write_permission_code` VARCHAR(64)   NULL COMMENT 'POST/PUT/DELETE/PATCH 所需权限码，NULL 表示不校验',
  `read_paths`            JSON          NULL COMMENT '写方法但按读权限放行的相对路径列表，如 ["/preview"]',
  `enabled`               TINYINT(1)    NOT NULL DEFAULT 1 COMMENT '是否启用',
  `created_at`            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_path_prefix` (`path_prefix`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='接口地址与所需权限码映射（数据库唯一真源）';

INSERT IGNORE INTO `hp_api_permissions`
  (`path_prefix`, `read_permission_code`, `write_permission_code`, `read_paths`, `enabled`) VALUES
  ('/api/system', 'dashboard:view', NULL, NULL, 1),
  ('/api/config', 'config:view', 'config:edit', NULL, 1),
  ('/api/navigation', NULL, 'config:edit', NULL, 1),
  ('/api/ai-model-configs', 'ai-models:view', 'ai-models:edit', '["/test-model"]', 1),
  ('/api/logs', 'logs:view', 'logs:edit', NULL, 1),
  ('/api/daemon', NULL, 'daemon:edit', NULL, 1),
  ('/api/external-data', 'cache:view', 'cache:edit', NULL, 1),
  ('/api/amap-geocode', 'cache:view', 'cache:edit', NULL, 1),
  ('/api/rules', 'rules:view', 'rules:edit', NULL, 1),
  ('/api/webhooks', 'config:view', 'webhook:edit', NULL, 1),
  ('/api/web-service', 'web-service:view', 'web-service:edit', NULL, 1),
  ('/api/launcher', 'web-service:view', 'web-service:edit', NULL, 1),
  ('/api/upload', NULL, 'upload:edit', NULL, 1),
  ('/api/playground', 'playground:view', 'playground:edit', NULL, 1),
  ('/api/templates', 'templates:view', 'templates:edit', '["/preview"]', 1),
  ('/api/rbac/roles', 'rbac:roles:view', 'rbac:roles:edit', NULL, 1),
  ('/api/rbac/users', 'rbac:users:view', 'rbac:users:edit', NULL, 1),
  ('/api/rbac/permissions', 'rbac:permissions:view', 'rbac:permissions:edit', NULL, 1),
  ('/api/api-management/categories', 'api-category:view', 'api-category:edit', NULL, 1),
  ('/api/api-management/items', 'api-management:view', 'api-management:edit', '["/execute"]', 1),
  ('/api/greetings', 'greetings:view', 'greetings:edit', NULL, 1),
  ('/api/reminder-quotes', 'reminder-quotes:view', 'reminder-quotes:edit', NULL, 1),
  ('/api/skill-map', 'skill-map:view', 'skill-map:view', NULL, 1),
  ('/api/ai-chat', 'ai-chat:view', 'ai-chat:view', '["/send", "/conversations"]', 1),
  ('/api/ai-chat-admin', 'ai-chat:view', 'ai-chat:view', NULL, 1),
  ('/api/ai-memory', 'ai-memory:view', 'ai-memory:edit', '["/recall"]', 1),
  ('/api/knowledge', 'knowledge-base:view', 'knowledge-base:edit', '["/search"]', 1),
  ('/api/database', 'database:view', 'database:edit', '["/query", "/cancel"]', 1),
  ('/api/amap-static-map', 'ai-chat:view', 'ai-chat:view', NULL, 1);

-- ── md 技能说明书（幂等补充，见 sql/ai/48_ai_skill_docs.sql）──────────
INSERT IGNORE INTO `hp_api_permissions` (`path_prefix`, `read_permission_code`, `write_permission_code`, `read_paths`, `enabled`) VALUES
  ('/api/ai-skill-docs', 'ai-skill-docs:view', 'ai-skill-docs:edit', NULL, 1);

-- ── 技能库管理接口权限映射（幂等补充，复用技能说明书权限码）──────
INSERT IGNORE INTO `hp_api_permissions` (`path_prefix`, `read_permission_code`, `write_permission_code`, `read_paths`, `enabled`) VALUES
  ('/api/skill-store', 'ai-skill-docs:view', 'ai-skill-docs:edit', NULL, 1);

-- ── 节日祝福语 AI 编写接口（独立权限，最长前缀优先于 /api/greetings）──
INSERT IGNORE INTO `hp_api_permissions` (`path_prefix`, `read_permission_code`, `write_permission_code`, `read_paths`, `enabled`) VALUES
  ('/api/greetings/ai-draft', 'greetings:ai-write', 'greetings:ai-write', NULL, 1);

-- ── 五级行政区划只读接口（配置页天气城市联动，复用 config:view）──
INSERT IGNORE INTO `hp_api_permissions` (`path_prefix`, `read_permission_code`, `write_permission_code`, `read_paths`, `enabled`) VALUES
  ('/api/city-areas', 'config:view', NULL, NULL, 1);

-- ── 取消控制台 SQL 执行按 view 权限放行（存量库幂等补齐，不覆盖管理页其它配置）──
UPDATE `hp_api_permissions`
SET `read_paths` = JSON_ARRAY_APPEND(`read_paths`, '$', '/cancel')
WHERE `path_prefix` = '/api/database'
  AND `read_paths` IS NOT NULL
  AND NOT JSON_CONTAINS(`read_paths`, '"/cancel"', '$');

-- ── 贾维斯会话分享快照（最长前缀优先于 /api/ai-chat；读快照只需登录态，生成快照要 ai-chat:view）──
INSERT IGNORE INTO `hp_api_permissions` (`path_prefix`, `read_permission_code`, `write_permission_code`, `read_paths`, `enabled`) VALUES
  ('/api/ai-chat/shares', NULL, 'ai-chat:view', NULL, 1);
