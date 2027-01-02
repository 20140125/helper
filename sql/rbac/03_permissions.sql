-- ============================================================
-- 3. 权限码表 (hp_permissions)
-- ============================================================
-- 来源：hp_permissions 快照（初始化种子；权限由权限管理页维护，运行时直接查库）
-- 01 号初始化脚本会先 DROP 本表，再由本脚本重建并灌入全量快照。
-- ============================================================
SET NAMES utf8mb4;

CREATE TABLE `hp_permissions` (
  `id`          INT UNSIGNED    NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `enum_key`    VARCHAR(64)     NOT NULL COMMENT '枚举标识（对应 Permission 常量成员名）',
  `code`        VARCHAR(64)     NOT NULL COMMENT '权限码',
  `group_id`    VARCHAR(64)     NOT NULL COMMENT '分组标识（稳定 ID，用于分组聚合）',
  `group_name`  VARCHAR(64)     NOT NULL COMMENT '分组显示名称（中文，用于前端展示）',
  `label`       VARCHAR(100)    NOT NULL COMMENT '权限显示名称',
  `description` VARCHAR(500)    NULL     COMMENT '权限描述',
  `type`        VARCHAR(10)     NOT NULL DEFAULT 'view' COMMENT '权限类型 view/edit',
  `route`       VARCHAR(255)    NULL     COMMENT '页面路由（仅 view）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_enum_key` (`enum_key`),
  UNIQUE KEY `uk_code` (`code`),
  KEY `idx_group_id` (`group_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统权限码表';

INSERT INTO `hp_permissions` (`enum_key`, `code`, `group_id`, `group_name`, `label`, `description`, `type`, `route`) VALUES
  ('DASHBOARD_VIEW', 'dashboard:view', 'dashboard', '仪表盘', '查看仪表盘', '查看系统仪表盘和服务状态', 'view', '/dashboard'),
  ('DAEMON_VIEW', 'daemon:view', 'service-control', '服务控制', '查看守护进程状态', '查看守护进程运行状态', 'edit', NULL),
  ('DAEMON_EDIT', 'daemon:edit', 'service-control', '服务控制', '启停守护进程', '启动/停止/重启守护进程', 'edit', NULL),
  ('WEB_SERVICE_VIEW', 'web-service:view', 'service-control', '服务控制', '查看 Web 服务状态', '查看 Web 服务运行状态', 'edit', NULL),
  ('WEB_SERVICE_EDIT', 'web-service:edit', 'service-control', '服务控制', '启停 Web 服务', '启动/停止/重启 Web 服务', 'edit', NULL),
  ('CONFIG_VIEW', 'config:view', 'config', '系统配置', '查看配置', '查看系统配置项', 'view', '/config'),
  ('CONFIG_EDIT', 'config:edit', 'config', '系统配置', '编辑配置', '修改系统配置项', 'edit', NULL),
  ('AI_MODELS_VIEW', 'ai-models:view', 'ai-models', 'AI 模型配置', '查看 AI 模型配置', '进入 AI 模型配置页，查看模型接口与默认模型（仅超级管理员）', 'view', '/ai-models'),
  ('AI_MODELS_EDIT', 'ai-models:edit', 'ai-models', 'AI 模型配置', '管理 AI 模型配置', '新增、编辑、删除模型配置并测试连通性（仅超级管理员）', 'edit', NULL),
  ('WEBHOOK_VIEW', 'webhook:view', 'webhook', 'Webhook', '查看 Webhook', '查看企业微信 Webhook 列表', 'edit', NULL),
  ('WEBHOOK_EDIT', 'webhook:edit', 'webhook', 'Webhook', '编辑 Webhook', '增删改企业微信 Webhook', 'edit', NULL),
  ('RULES_VIEW', 'rules:view', 'rules', '定时提醒', '查看规则', '查看规则列表', 'view', '/rules'),
  ('RULES_EDIT', 'rules:edit', 'rules', '定时提醒', '编辑规则', '增删改、启用/禁用、测试规则', 'edit', NULL),
  ('TRIGGER_VIEW', 'trigger:view', 'trigger', '手动触发', '查看手动触发页面', '进入手动触发页面（页面级入口权限）', 'view', NULL),
  ('TRIGGER_WORKDAY_VIEW', 'trigger:workday:view', 'trigger-daily', '手动触发·日常提醒', '查看工作日管理', '查看工作日管理脚本卡片', 'view', NULL),
  ('TRIGGER_WORKDAY_EDIT', 'trigger:workday:edit', 'trigger-daily', '手动触发·日常提醒', '执行工作日管理', '手动触发工作日管理脚本', 'edit', NULL),
  ('TRIGGER_BIRTHDAY_VIEW', 'trigger:birthday:view', 'trigger-daily', '手动触发·日常提醒', '查看生日提醒', '查看生日提醒脚本卡片', 'view', NULL),
  ('TRIGGER_BIRTHDAY_EDIT', 'trigger:birthday:edit', 'trigger-daily', '手动触发·日常提醒', '执行生日提醒', '手动触发生日提醒脚本', 'edit', NULL),
  ('TRIGGER_WEEKLY_VIEW', 'trigger:weekly:view', 'trigger-daily', '手动触发·日常提醒', '查看每周总结', '查看每周总结脚本卡片', 'view', NULL),
  ('TRIGGER_WEEKLY_EDIT', 'trigger:weekly:edit', 'trigger-daily', '手动触发·日常提醒', '执行每周总结', '手动触发每周总结脚本', 'edit', NULL),
  ('TRIGGER_MONTHLY_VIEW', 'trigger:monthly:view', 'trigger-daily', '手动触发·日常提醒', '查看每月提醒', '查看每月提醒脚本卡片', 'view', NULL),
  ('TRIGGER_MONTHLY_EDIT', 'trigger:monthly:edit', 'trigger-daily', '手动触发·日常提醒', '执行每月提醒', '手动触发每月提醒脚本', 'edit', NULL),
  ('TRIGGER_PREFETCH_VIEW', 'trigger:prefetch:view', 'trigger-daily', '手动触发·日常提醒', '查看数据预取', '查看数据预取脚本卡片', 'view', NULL),
  ('TRIGGER_PREFETCH_EDIT', 'trigger:prefetch:edit', 'trigger-daily', '手动触发·日常提醒', '执行数据预取', '手动触发数据预取脚本', 'edit', NULL),
  ('TRIGGER_FESTIVAL_VIEW', 'trigger:festival:view', 'trigger-festival', '手动触发·节日节气', '查看节日与节气提醒', '查看节日与节气提醒脚本卡片', 'view', NULL),
  ('TRIGGER_FESTIVAL_EDIT', 'trigger:festival:edit', 'trigger-festival', '手动触发·节日节气', '执行节日与节气提醒', '手动触发节日与节气提醒脚本', 'edit', NULL),
  ('TRIGGER_HOLIDAY_COUNTDOWN_VIEW', 'trigger:holiday-countdown:view', 'trigger-festival', '手动触发·节日节气', '查看假期倒计时', '查看假期倒计时脚本卡片', 'view', NULL),
  ('TRIGGER_HOLIDAY_COUNTDOWN_EDIT', 'trigger:holiday-countdown:edit', 'trigger-festival', '手动触发·节日节气', '执行假期倒计时', '手动触发假期倒计时脚本', 'edit', NULL),
  ('TRIGGER_ANNUAL_UPDATE_VIEW', 'trigger:annual-update:view', 'trigger-system', '手动触发·系统工具', '查看年度数据更新', '查看年度数据更新工具卡片', 'view', NULL),
  ('TRIGGER_ANNUAL_UPDATE_EDIT', 'trigger:annual-update:edit', 'trigger-system', '手动触发·系统工具', '执行年度数据更新', '手动触发公司年度数据更新工具', 'edit', NULL),
  ('TRIGGER_ANNUAL_REMINDER_VIEW', 'trigger:annual-reminder:view', 'trigger-system', '手动触发·系统工具', '查看年度提醒', '查看年度提醒脚本卡片', 'view', NULL),
  ('TRIGGER_ANNUAL_REMINDER_EDIT', 'trigger:annual-reminder:edit', 'trigger-system', '手动触发·系统工具', '执行年度提醒', '手动触发年度提醒脚本', 'edit', NULL),
  ('LOGS_VIEW', 'logs:view', 'logs', '运行日志', '查看运行日志', '查看各脚本运行日志', 'view', '/logs'),
  ('LOGS_EDIT', 'logs:edit', 'logs', '运行日志', '编辑日志文件', '清空运行日志文件', 'edit', NULL),
  ('CACHE_VIEW', 'cache:view', 'cache', '缓存数据', '查看缓存数据', '查看外部抓取批次、地理编码等缓存类业务表', 'view', '/external-data'),
  ('CACHE_EDIT', 'cache:edit', 'cache', '缓存数据', '编辑缓存数据', '编辑或删除外部抓取批次、地理编码等缓存类业务表', 'edit', NULL),
  ('PLAYGROUND_VIEW', 'playground:view', 'playground', '表单调试', '查看 Playground', '查看 Playground 模板列表', 'view', '/auto-form-playground'),
  ('PLAYGROUND_EDIT', 'playground:edit', 'playground', '表单调试', '编辑 Playground', '管理 Playground 模板', 'edit', NULL),
  ('TEMPLATES_VIEW', 'templates:view', 'templates', '消息模板', '查看消息模板', '查看消息模板内容', 'view', '/message-templates'),
  ('TEMPLATES_EDIT', 'templates:edit', 'templates', '消息模板', '编辑消息模板', '编辑消息模板内容', 'edit', NULL),
  ('UPLOAD_EDIT', 'upload:edit', 'upload', '文件上传', '上传文件', '上传文件到服务器', 'edit', NULL),
  ('RBAC_ROLES_VIEW', 'rbac:roles:view', 'rbac', '权限管理', '查看角色列表', '查看系统角色列表', 'view', '/rbac/roles'),
  ('RBAC_ROLES_EDIT', 'rbac:roles:edit', 'rbac', '权限管理', '编辑角色', '增删改角色及其权限配置', 'edit', NULL),
  ('RBAC_USERS_VIEW', 'rbac:users:view', 'rbac', '权限管理', '查看用户列表', '查看用户列表及角色分配', 'view', '/rbac/users'),
  ('RBAC_USERS_EDIT', 'rbac:users:edit', 'rbac', '权限管理', '编辑用户角色', '修改用户的角色分配', 'edit', NULL),
  ('RBAC_PERMISSIONS_VIEW', 'rbac:permissions:view', 'rbac', '权限管理', '查看权限列表', '查看系统全量权限码列表', 'view', '/rbac/permissions'),
  ('RBAC_PERMISSIONS_EDIT', 'rbac:permissions:edit', 'rbac', '权限管理', '编辑权限', '增删改权限码元信息', 'edit', NULL),
  ('RBAC_REQUESTS_VIEW', 'rbac:requests:view', 'rbac', '权限管理', '查看权限申请', '查看权限申请列表', 'view', '/rbac/requests'),
  ('RBAC_REQUESTS_EDIT', 'rbac:requests:edit', 'rbac', '权限管理', '处理权限申请', '批准或拒绝权限申请', 'edit', NULL),
  ('API_MANAGEMENT_VIEW', 'api-management:view', 'api-management', 'API 管理', '查看 API 管理', '查看 API 条目列表', 'view', '/interface-management'),
  ('API_MANAGEMENT_EDIT', 'api-management:edit', 'api-management', 'API 管理', '编辑 API', '增删改 API 条目及启用状态', 'edit', NULL),
  ('API_CATEGORY_VIEW', 'api-category:view', 'api-categories', '接口分类', '查看接口分类', '查看接口分类列表', 'view', '/interface-categories'),
  ('API_CATEGORY_EDIT', 'api-category:edit', 'api-categories', '接口分类', '编辑接口分类', '增删改接口分类', 'edit', NULL),
  ('GREETINGS_VIEW', 'greetings:view', 'greetings', '节日祝福语', '查看节日祝福语', '查看节日祝福语列表', 'view', '/greetings'),
  ('GREETINGS_EDIT', 'greetings:edit', 'greetings', '节日祝福语', '编辑节日祝福语', '增删改节日祝福语条目', 'edit', NULL),
  ('REMINDER_QUOTES_VIEW', 'reminder-quotes:view', 'reminder-quotes', '提醒寄语', '查看提醒寄语', '查看提醒寄语列表', 'view', '/reminder-quotes'),
  ('REMINDER_QUOTES_EDIT', 'reminder-quotes:edit', 'reminder-quotes', '提醒寄语', '编辑提醒寄语', '增删改提醒寄语条目', 'edit', NULL),
  ('SKILL_MAP_VIEW', 'skill-map:view', 'skill-map', '地图选点配置', '查看地图选点配置', '读取高德 JS API 配置（/api/skill-map/amap-config）供地图选点组件使用', 'view', NULL),
  ('SKILL_MAP_EDIT', 'skill-map:edit', 'skill-map', '脚本执行', '执行工具脚本', '允许 trigger_script 执行 scripts/ 与 scripts/tools/ 下的脚本并生成卡片图片', 'edit', NULL),
  ('AI_CHAT_VIEW', 'ai-chat:view', 'ai-chat', 'AI 智能助手', '使用 AI 智能助手', '进入 AI 智能助手页面，与大模型对话；工具调用能力按用户其他权限自动启用', 'view', '/ai-cost'),
  ('AI_WEB_SEARCH_VIEW', 'ai-web-search:view', 'ai-chat', 'AI 智能助手', '使用 AI 智能助手 进行网页搜索', '进入 AI 智能助手页面，与大模型对话；工具调用能力按用户其他权限自动启用', 'view', NULL),
  ('AI_APPROVALS_VIEW', 'ai-approvals:view', 'ai-approvals', 'AI 审批', '查看 AI 审批单', '进入 AI 审批页面，查看贾维斯创建的副作用操作审批单及其执行结果', 'view', '/approvals'),
  ('AI_APPROVALS_EDIT', 'ai-approvals:edit', 'ai-approvals', 'AI 审批', '审批 AI 操作', '通过或驳回审批单，以及删除执行失败的审批单；通过会以审批人身份立即执行该操作，最终仍需超级管理员身份', 'edit', NULL),
  ('PROJECT_VIEW', 'project:view', 'project', '项目结构', '查看项目结构', '查看项目目录结构与源码文件内容（只读）', 'view', NULL),
  ('KNOWLEDGE_BASE_VIEW', 'knowledge-base:view', 'knowledge-base', '知识库管理', '查看知识库管理', '查看知识库管理页面与检索测试', 'view', '/knowledge'),
  ('KNOWLEDGE_BASE_EDIT', 'knowledge-base:edit', 'knowledge-base', '知识库管理', '维护知识库管理', '新增/编辑/删除知识文档，重建索引', 'edit', NULL),
  ('DATABASE_VIEW', 'database:view', 'database', '数据库管理', '查看数据库管理', '查看连接状态、库表结构与数据预览，执行只读 SQL（仅超级管理员）', 'view', '/database'),
  ('DATABASE_EDIT', 'database:edit', 'database', '数据库管理', '管理数据库管理', '执行写 SQL 并用建表脚本重建数据库（仅超级管理员）', 'edit', NULL);

-- ── AI 记忆管理页权限（幂等补充）──────────────────────────
INSERT IGNORE INTO `hp_permissions` (`enum_key`, `code`, `group_id`, `group_name`, `label`, `description`, `type`, `route`) VALUES
  ('AI_MEMORY_VIEW', 'ai-memory:view', 'ai-memory', 'AI 记忆管理', '查看 AI 记忆', '进入 AI 记忆管理页，查看贾维斯自动沉淀的长期记忆与召回验证结果', 'view', '/ai-memory'),
  ('AI_MEMORY_EDIT', 'ai-memory:edit', 'ai-memory', 'AI 记忆管理', '管理 AI 记忆', '删除与清空长期记忆，并可切换查看其他用户', 'edit', NULL);

-- ── md 技能说明书（幂等补充，见 sql/ai/48_ai_skill_docs.sql）──────────
INSERT IGNORE INTO `hp_permissions` (`enum_key`, `code`, `group_id`, `group_name`, `label`, `description`, `type`, `route`) VALUES
  ('AI_SKILL_DOCS_VIEW', 'ai-skill-docs:view', 'ai-skill-docs', '技能说明书', '查看技能说明书', '进入技能库页，查看贾维斯按需加载的技能卡片、说明书正文与安装状态', 'view', '/skill-store'),
  ('AI_SKILL_DOCS_EDIT', 'ai-skill-docs:edit', 'ai-skill-docs', '技能说明书', '维护技能说明书', '新增、编辑、删除、停用 md 技能与重载快照', 'edit', NULL);

-- ── 节日祝福语 AI 编写独立权限（幂等补充）──────────────────
INSERT IGNORE INTO `hp_permissions` (`enum_key`, `code`, `group_id`, `group_name`, `label`, `description`, `type`, `route`) VALUES
  ('GREETINGS_AI_WRITE', 'greetings:ai-write', 'greetings', '节日祝福语', 'AI 编写祝福语', '使用 AI 生成或润色节日祝福语草稿；保存仍受 greetings:edit 控制，viewer 默认不授予', 'edit', NULL);

-- ── 消息中心权限码（幂等补充，本脚本为唯一真源）──────────────
INSERT IGNORE INTO `hp_permissions` (`enum_key`, `code`, `group_id`, `group_name`, `label`, `description`, `type`, `route`) VALUES
  ('MESSAGES_VIEW', 'messages:view', 'messages', '消息中心', '查看消息中心', '查看系统公告、规则提醒与用户沟通', 'view', '/messages'),
  ('MESSAGES_EDIT', 'messages:edit', 'messages', '消息中心', '发布公告与发送消息', '发布系统公告、发送聊天消息、调整推送开关', 'edit', NULL),
  ('MESSAGES_SUPPORT', 'messages:support', 'messages', '消息中心', '人工坐席', '接入并回复消息中心的人工客服会话，仅聊天相关能力', 'edit', NULL);
