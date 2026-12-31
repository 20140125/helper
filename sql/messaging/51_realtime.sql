-- ============================================================
-- 51. 实时消息中心（SSE 长连接 / 系统公告 / 规则推送 / 用户沟通）
-- ============================================================
-- 全部为运行时数据表：CREATE TABLE IF NOT EXISTS，且不在 01 号脚本登记 DROP，
-- 避免全库重建时丢消息、聊天记录与用户免打扰偏好。
-- 权限 / 接口 / 导航 / 语言包用 INSERT IGNORE 幂等补充（本脚本在 03/07/35/41/50 号之后执行）。

-- 全局开关：规则 / 企微推送是否走长链接实时分发（系统公告为管理员主动发布，不受此开关影响）
INSERT IGNORE INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('REALTIME_PUSH_ENABLED', 'true', '消息中心', '是否启用规则与企微推送的长链接分发；关闭后仍入库但不推送', 0, 94);
UPDATE `hp_env_config` SET `description` = '是否启用规则与企微推送的长链接分发；关闭后仍入库但不推送'
WHERE `env_key` = 'REALTIME_PUSH_ENABLED';

-- 系统公告：固定面向全体用户，不保存收件人名单
CREATE TABLE IF NOT EXISTS `hp_announcements` (
  `id`           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `title`        VARCHAR(255) NOT NULL,
  `content`      TEXT NOT NULL,
  `level`        VARCHAR(16)  NOT NULL DEFAULT 'info' COMMENT 'info / warning / critical',
  `created_by`   VARCHAR(255) NOT NULL DEFAULT '',
  `created_at`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统公告';

-- 兼容旧库：删除历史收件人名单列，公告固定全体用户（可重复执行）
SET @migrate_announcement_targets = (SELECT IF(COUNT(*) > 0, 'ALTER TABLE `hp_announcements` DROP COLUMN `target_users`', 'DO 0') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hp_announcements' AND COLUMN_NAME = 'target_users');
PREPARE stmt_migrate_announcement_targets FROM @migrate_announcement_targets;
EXECUTE stmt_migrate_announcement_targets;
DEALLOCATE PREPARE stmt_migrate_announcement_targets;

-- 站内消息：按用户投递，便于按用户免打扰过滤与独立未读状态
CREATE TABLE IF NOT EXISTS `hp_user_messages` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_email` VARCHAR(255) NOT NULL,
  `type`       VARCHAR(16)  NOT NULL COMMENT 'announcement / rule / chat / wecom',
  `title`      VARCHAR(255) NOT NULL DEFAULT '',
  `content`    TEXT NOT NULL,
  `ref_id`     VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '公告 ID / 规则推送 ID / 会话 ID',
  `is_read`    TINYINT(1)   NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_read` (`user_email`, `is_read`, `id`),
  KEY `idx_user_created` (`user_email`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='按用户投递的站内消息与未读状态';

-- 自定义规则提醒推送内容入库：shell 侧写入，后端轮询分发到长连接
CREATE TABLE IF NOT EXISTS `hp_rule_push_logs` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `rule_id`     VARCHAR(64)   NOT NULL DEFAULT '',
  `rule_name`   VARCHAR(255)  NOT NULL DEFAULT '',
  `content`     MEDIUMTEXT NOT NULL,
  `webhook_ids` VARCHAR(512)  NOT NULL DEFAULT '',
  `channel`     VARCHAR(16)   NOT NULL DEFAULT 'rule' COMMENT 'rule=自定义规则提醒 / wecom=企微推送镜像',
  `broadcasted` TINYINT(1)    NOT NULL DEFAULT 0 COMMENT '0=待分发 1=已分发或已按开关跳过',
  `created_at`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_broadcasted` (`broadcasted`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='规则与企微推送正文（长链接分发队列）';

-- 兼容旧库：补上频道列，历史行仍按 rule 频道分发（可重复执行）
SET @migrate_push_channel = (SELECT IF(COUNT(*) > 0, 'DO 0', 'ALTER TABLE `hp_rule_push_logs` ADD COLUMN `channel` VARCHAR(16) NOT NULL DEFAULT ''rule'' COMMENT ''rule=自定义规则提醒 / wecom=企微推送镜像''') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hp_rule_push_logs' AND COLUMN_NAME = 'channel');
PREPARE stmt_migrate_push_channel FROM @migrate_push_channel;
EXECUTE stmt_migrate_push_channel;
DEALLOCATE PREPARE stmt_migrate_push_channel;

-- 用户免打扰：规则提醒与企微推送可关闭；公告固定全体接收，一对一聊天固定在「用户沟通」tab
CREATE TABLE IF NOT EXISTS `hp_user_push_preferences` (
  `user_email` VARCHAR(255) NOT NULL,
  `channel`    VARCHAR(24)  NOT NULL COMMENT 'rule / wecom',
  `enabled`    TINYINT(1)   NOT NULL DEFAULT 1,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_email`, `channel`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户消息接收偏好';

-- 清理历史免打扰行：公告不再允许按用户关闭，聊天固定在「用户沟通」tab 不再有开关
DELETE FROM `hp_user_push_preferences` WHERE `channel` IN ('announcement', 'chat');

-- 单聊会话：user_a / user_b 按邮箱字典序存放，保证唯一
CREATE TABLE IF NOT EXISTS `hp_chat_conversations` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_a`          VARCHAR(255) NOT NULL,
  `user_b`          VARCHAR(255) NOT NULL,
  `last_message_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_at`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_pair` (`user_a`, `user_b`),
  KEY `idx_user_a` (`user_a`, `last_message_at`),
  KEY `idx_user_b` (`user_b`, `last_message_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户单聊会话';

CREATE TABLE IF NOT EXISTS `hp_chat_messages` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `conversation_id` BIGINT UNSIGNED NOT NULL,
  `sender_email`    VARCHAR(255) NOT NULL,
  `content`         TEXT NOT NULL,
  `is_read`         TINYINT(1)   NOT NULL DEFAULT 0,
  `created_at`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_conversation` (`conversation_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户单聊消息';

-- 内置「客服」角色（全量初始化真源在 04 号脚本；此处为已运行库的幂等补种）
INSERT IGNORE INTO `hp_roles` (`role_key`, `name`, `description`, `builtin`, `created_at`, `updated_at`) VALUES
  ('support_agent', '客服', '仅可接入并回复消息中心的人工客服会话，不承担系统管理', 1, NOW(), NOW());

-- 已运行库里旧描述含「贾维斯 / 转人工」，INSERT IGNORE 不会覆盖，必须显式校正
UPDATE `hp_roles` SET `description` = '仅可接入并回复消息中心的人工客服会话，不承担系统管理'
WHERE `role_key` = 'support_agent';

-- ── 权限码 ──────────────────────────────────────────────────
INSERT IGNORE INTO `hp_permissions` (`enum_key`, `code`, `group_id`, `group_name`, `label`, `description`, `type`, `route`) VALUES
  ('MESSAGES_VIEW', 'messages:view', 'messages', '消息中心', '查看消息中心', '查看系统公告、规则提醒与用户沟通', 'view', '/messages'),
  ('MESSAGES_EDIT', 'messages:edit', 'messages', '消息中心', '发布公告与发送消息', '发布系统公告、发送聊天消息、调整推送开关', 'edit', NULL),
  ('MESSAGES_SUPPORT', 'messages:support', 'messages', '消息中心', '人工坐席', '接入并回复消息中心的人工客服会话，仅聊天相关能力', 'edit', NULL);

UPDATE `hp_permissions` SET `description` = '接入并回复消息中心的人工客服会话，仅聊天相关能力'
WHERE `code` = 'messages:support';

INSERT IGNORE INTO `hp_role_permissions` (`role_id`, `permission_id`)
SELECT r.`id`, p.`id` FROM `hp_roles` r CROSS JOIN `hp_permissions` p
WHERE p.`code` = 'messages:view';
INSERT IGNORE INTO `hp_role_permissions` (`role_id`, `permission_id`)
SELECT r.`id`, p.`id` FROM `hp_roles` r CROSS JOIN `hp_permissions` p
WHERE p.`code` = 'messages:edit' AND r.`role_key` = 'super_admin';
-- 内置客服角色只拿两个权限：messages:view（进消息中心 / 长连接）与 messages:support（坐席聊天能力）；
-- 不给 messages:edit（公告 / 全局开关），也不给任何系统管理权限；super_admin 按系统设定仍拥有全权限
INSERT IGNORE INTO `hp_role_permissions` (`role_id`, `permission_id`)
SELECT r.`id`, p.`id` FROM `hp_roles` r CROSS JOIN `hp_permissions` p
WHERE p.`code` = 'messages:support' AND r.`role_key` IN ('super_admin', 'support_agent');

-- 写操作放行到 messages:view（所有登录用户都能聊天）；公告 / 总开关在路由内校验 messages:edit，
-- 客服坐席接口（overview 的待接入列表、history / take / reply / close）在路由内单独校验 messages:support
INSERT IGNORE INTO `hp_api_permissions` (`path_prefix`, `read_permission_code`, `write_permission_code`, `read_paths`, `enabled`) VALUES
  ('/api/messages', 'messages:view', 'messages:view', NULL, 1);

INSERT IGNORE INTO `hp_nav_items` (`route_name`, `path`, `label_key`, `label_zh`, `icon`, `group_key`, `in_menu`, `sort_order`, `permission_code`, `super_admin_only`, `description`, `covered_by_tools`, `enabled`) VALUES
  ('messages', '/messages', 'menu.messages', '消息中心', 'chat', 'features', 1, 158, 'messages:view', 0, '系统公告实时推送、自定义规则提醒入库与按用户免打扰、用户之间沟通', '[]', 1);

-- ── 语言包（zh / en 成对）──────────────────────────────────
INSERT IGNORE INTO `hp_i18n_messages` (`lang`, `key_path`, `namespace`, `path_json`, `value`, `value_type`, `sort_order`) VALUES
  ('zh', 'menu.messages', 'menu', '["menu","messages"]', '消息中心', 'text', 6270),
  ('en', 'menu.messages', 'menu', '["menu","messages"]', 'Messages', 'text', 6270),
  ('zh', 'messages.pageTitle', 'messages', '["messages","pageTitle"]', '消息中心', 'text', 6271),
  ('en', 'messages.pageTitle', 'messages', '["messages","pageTitle"]', 'Messages', 'text', 6271),
  ('zh', 'messages.subtitle', 'messages', '["messages","subtitle"]', '系统公告、规则提醒与用户沟通通过长连接实时送达', 'text', 6272),
  ('en', 'messages.subtitle', 'messages', '["messages","subtitle"]', 'Announcements, rule reminders and chats delivered over a live connection', 'text', 6272),
  ('zh', 'messages.tabAnnouncement', 'messages', '["messages","tabAnnouncement"]', '系统公告', 'text', 6273),
  ('en', 'messages.tabAnnouncement', 'messages', '["messages","tabAnnouncement"]', 'Announcements', 'text', 6273),
  ('zh', 'messages.tabInbox', 'messages', '["messages","tabInbox"]', '我的消息', 'text', 6274),
  ('en', 'messages.tabInbox', 'messages', '["messages","tabInbox"]', 'Inbox', 'text', 6274),
  ('zh', 'messages.tabChat', 'messages', '["messages","tabChat"]', '用户沟通', 'text', 6275),
  ('en', 'messages.tabChat', 'messages', '["messages","tabChat"]', 'Chat', 'text', 6275),
  ('zh', 'messages.announcementTitle', 'messages', '["messages","announcementTitle"]', '公告标题', 'text', 6276),
  ('en', 'messages.announcementTitle', 'messages', '["messages","announcementTitle"]', 'Title', 'text', 6276),
  ('zh', 'messages.announcementContent', 'messages', '["messages","announcementContent"]', '公告正文（Markdown）', 'text', 6277),
  ('en', 'messages.announcementContent', 'messages', '["messages","announcementContent"]', 'Content (Markdown)', 'text', 6277),
  ('zh', 'messages.publish', 'messages', '["messages","publish"]', '发布公告', 'text', 6279),
  ('en', 'messages.publish', 'messages', '["messages","publish"]', 'Publish', 'text', 6279),
  ('zh', 'messages.publishSuccess', 'messages', '["messages","publishSuccess"]', '公告已发布并实时推送', 'text', 6280),
  ('en', 'messages.publishSuccess', 'messages', '["messages","publishSuccess"]', 'Announcement published and pushed', 'text', 6280),
  ('zh', 'messages.inboxEmpty', 'messages', '["messages","inboxEmpty"]', '暂无消息', 'text', 6281),
  ('en', 'messages.inboxEmpty', 'messages', '["messages","inboxEmpty"]', 'No messages', 'text', 6281),
  ('zh', 'messages.markAllRead', 'messages', '["messages","markAllRead"]', '全部标为已读', 'text', 6282),
  ('en', 'messages.markAllRead', 'messages', '["messages","markAllRead"]', 'Mark all read', 'text', 6282),
  ('zh', 'messages.unread', 'messages', '["messages","unread"]', '未读', 'text', 6283),
  ('en', 'messages.unread', 'messages', '["messages","unread"]', 'Unread', 'text', 6283),
  ('zh', 'messages.preferences', 'messages', '["messages","preferences"]', '接收偏好（系统公告与用户沟通固定接收，规则提醒与企微推送可分别关闭）', 'text', 6284),
  ('en', 'messages.preferences', 'messages', '["messages","preferences"]', 'Notification preferences (announcements and chat are always on; rule reminders and WeCom pushes can be turned off separately)', 'text', 6284),
  ('zh', 'messages.prefRule', 'messages', '["messages","prefRule"]', '规则提醒', 'text', 6286),
  ('en', 'messages.prefRule', 'messages', '["messages","prefRule"]', 'Rule reminders', 'text', 6286),
  ('zh', 'messages.prefChat', 'messages', '["messages","prefChat"]', '用户消息', 'text', 6287),
  ('en', 'messages.prefChat', 'messages', '["messages","prefChat"]', 'Chat messages', 'text', 6287),
  ('zh', 'messages.globalSwitch', 'messages', '["messages","globalSwitch"]', '规则提醒实时推送总开关', 'text', 6288),
  ('en', 'messages.globalSwitch', 'messages', '["messages","globalSwitch"]', 'Global realtime push switch for rule reminders', 'text', 6288),
  ('zh', 'messages.globalSwitchHint', 'messages', '["messages","globalSwitchHint"]', '关闭后规则提醒仍会入库留档，但不再推送到长连接', 'text', 6289),
  ('en', 'messages.globalSwitchHint', 'messages', '["messages","globalSwitchHint"]', 'When off, rule reminders are still stored but not pushed', 'text', 6289),
  ('zh', 'messages.chatUsers', 'messages', '["messages","chatUsers"]', '选择联系人', 'text', 6290),
  ('en', 'messages.chatUsers', 'messages', '["messages","chatUsers"]', 'Contacts', 'text', 6290),
  ('zh', 'messages.chatInput', 'messages', '["messages","chatInput"]', '输入消息', 'text', 6291),
  ('en', 'messages.chatInput', 'messages', '["messages","chatInput"]', 'Type a message', 'text', 6291),
  ('zh', 'messages.chatSend', 'messages', '["messages","chatSend"]', '发送', 'text', 6292),
  ('en', 'messages.chatSend', 'messages', '["messages","chatSend"]', 'Send', 'text', 6292),
  ('zh', 'messages.chatEmpty', 'messages', '["messages","chatEmpty"]', '选择一个联系人开始沟通', 'text', 6293),
  ('en', 'messages.chatEmpty', 'messages', '["messages","chatEmpty"]', 'Pick a contact to start chatting', 'text', 6293),
  ('zh', 'messages.online', 'messages', '["messages","online"]', '在线', 'text', 6294),
  ('en', 'messages.online', 'messages', '["messages","online"]', 'Online', 'text', 6294),
  ('zh', 'messages.announcementMarkdownHint', 'messages', '["messages","announcementMarkdownHint"]', '支持 Markdown，可切换「编辑 / 预览」查看渲染效果', 'text', 6295),
  ('en', 'messages.announcementMarkdownHint', 'messages', '["messages","announcementMarkdownHint"]', 'Markdown supported; switch between Edit and Preview to see the rendered result', 'text', 6295);

-- 公告固定全体接收 + Markdown 正文：收紧文案并清理已下线的指定收件人/公告免打扰文案
UPDATE `hp_i18n_messages` SET `value` = '接收偏好（系统公告与用户沟通固定接收，规则提醒与企微推送可分别关闭）'
WHERE `lang` = 'zh' AND `key_path` = 'messages.preferences';
UPDATE `hp_i18n_messages` SET `value` = 'Notification preferences (announcements and chat are always on; rule reminders and WeCom pushes can be turned off separately)'
WHERE `lang` = 'en' AND `key_path` = 'messages.preferences';
UPDATE `hp_i18n_messages` SET `value` = '公告正文（Markdown）'
WHERE `lang` = 'zh' AND `key_path` = 'messages.announcementContent';
UPDATE `hp_i18n_messages` SET `value` = 'Content (Markdown)'
WHERE `lang` = 'en' AND `key_path` = 'messages.announcementContent';
UPDATE `hp_i18n_messages` SET `value` = '支持 Markdown，可切换「编辑 / 预览」查看渲染效果'
WHERE `lang` = 'zh' AND `key_path` = 'messages.announcementMarkdownHint';
UPDATE `hp_i18n_messages` SET `value` = 'Markdown supported; switch between Edit and Preview to see the rendered result'
WHERE `lang` = 'en' AND `key_path` = 'messages.announcementMarkdownHint';
DELETE FROM `hp_i18n_messages` WHERE `key_path` IN ('messages.announcementTarget', 'messages.prefAnnouncement');


-- ── 人工客服会话 / 坐席 ────────────────────────────────────
-- user_email 唯一：每个用户保留一个当前客服会话，排队 / 接入 / 结束都原地更新状态。
-- agent_email 为历史列名，现存放「接入坐席号」（hp_support_seats.seat_no），避免对已建库做 DDL 迁移；
-- 坐席对应的真人账号由 hp_support_seats.user_email 单独维护，用户侧只展示坐席号。
CREATE TABLE IF NOT EXISTS `hp_support_sessions` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_email`      VARCHAR(255) NOT NULL,
  `conversation_id` BIGINT UNSIGNED NOT NULL COMMENT '复用 hp_chat_conversations（用户 ↔ 人工客服号）',
  `status`          VARCHAR(16)  NOT NULL DEFAULT 'idle' COMMENT 'idle / waiting_human / human',
  `agent_email`     VARCHAR(255) NULL COMMENT '接入坐席号（hp_support_seats.seat_no，历史列名保留）',
  `requested_at`    DATETIME NULL,
  `taken_at`        DATETIME NULL,
  `created_at`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user` (`user_email`),
  KEY `idx_status` (`status`, `updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='人工客服会话状态（未接入 / 排队中 / 坐席已接入）';

-- 人工坐席：坐席号是对外服务身份；席位必须绑定到具体账号，只有绑定账号能以此坐席身份服务。
CREATE TABLE IF NOT EXISTS `hp_support_seats` (
  `seat_no`            VARCHAR(32)  NOT NULL COMMENT '坐席工号（对外唯一标识，如 K001）',
  `display_name`       VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '用户侧显示名，如「人工客服 K001」',
  `user_email`         VARCHAR(255) NULL COMMENT '绑定的真人账号（必填；NULL 视为未分配，不允许接入）',
  `enabled`            TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '是否启用',
  `status`             VARCHAR(16)  NOT NULL DEFAULT 'online' COMMENT 'online / offline，由 SQL 种子或管理端维护',
  `max_concurrent`     INT UNSIGNED NOT NULL DEFAULT 1 COMMENT '最大同时服务会话数（单席位默认 1，其余排队）',
  `allow_self_service` TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否允许坐席服务自己发起的会话',
  `last_assigned_at`   DATETIME NULL COMMENT '上次分配时间，用于最少负载轮询',
  `created_at`         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`seat_no`),
  KEY `idx_available` (`enabled`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='人工客服坐席（工号 / 显示名 / 在线状态 / 并发上限）';

-- 坐席不手工指定账号：席位由 RBAC 配置写入时按 support_agent 角色用户同事务对账
--   （web/utils/rbac/db.ts → syncSupportSeatsByRole）：分配客服角色即复用空席位或新建 K### 席位，
--   角色改走 / 收回则解绑停用，释放的席位号可复用。全库初始化时 06 号脚本没有客服角色用户，
--   因此不预置任何席位，管理员在角色管理页把用户设为「客服」后自动出现坐席。
-- allow_self_service 只决定自动分配 / 手动接单时是否排除坐席自己；
-- 坐席账号的提问侧入口与接口一律不开放，不能给自己发起人工客服请求。

-- 旧版把真人邮箱写进 agent_email，坐席模型上线后统一按坐席号解释，清掉无法匹配的历史值
UPDATE `hp_support_sessions` SET `agent_email` = NULL
WHERE `agent_email` IS NOT NULL
  AND `agent_email` NOT IN (SELECT `seat_no` FROM `hp_support_seats`);

-- ── 下线 AI 客服：状态值、虚拟账号、自动回复与文案残留一并收敛（可重复执行）──
UPDATE `hp_support_sessions` SET `status` = 'idle' WHERE `status` = 'ai';
-- AI 自动回复不属于人工客服消息，避免旧回答被展示成坐席回复；用户留言与坐席回复都保留
DELETE FROM `hp_chat_messages` WHERE `sender_email` = 'jarvis@helper.local';
-- 会话双方的虚拟账号改名；UPDATE IGNORE 避免与已有的人工客服会话唯一键冲突
UPDATE IGNORE `hp_chat_conversations` SET `user_a` = 'support@helper.local' WHERE `user_a` = 'jarvis@helper.local';
UPDATE IGNORE `hp_chat_conversations` SET `user_b` = 'support@helper.local' WHERE `user_b` = 'jarvis@helper.local';
DELETE FROM `hp_i18n_messages` WHERE `key_path` IN (
  'messages.jarvisSupport', 'messages.supportAi', 'messages.supportHint', 'messages.supportFallback'
);

-- 公告不再重复写进个人收件箱：清掉历史上「每个用户一份」的公告副本；
-- 公告正文仍完整保留在 hp_announcements，不会丢内容，未读数也不再被它污染
DELETE FROM `hp_user_messages` WHERE `type` = 'announcement';

-- 人工客服文案：用 ON DUPLICATE UPDATE 覆盖已运行库里的旧措辞；
-- 末尾两条是 AI 助手抽屉里「联系人工客服」的单向跳转入口
INSERT INTO `hp_i18n_messages` (`lang`, `key_path`, `namespace`, `path_json`, `value`, `value_type`, `sort_order`) VALUES
  ('zh', 'messages.humanSupport', 'messages', '["messages","humanSupport"]', '人工客服', 'text', 6300),
  ('en', 'messages.humanSupport', 'messages', '["messages","humanSupport"]', 'Human support', 'text', 6300),
  ('zh', 'messages.supportIdle', 'messages', '["messages","supportIdle"]', '未接入', 'text', 6301),
  ('en', 'messages.supportIdle', 'messages', '["messages","supportIdle"]', 'Not connected', 'text', 6301),
  ('zh', 'messages.supportWaiting', 'messages', '["messages","supportWaiting"]', '等待接入', 'text', 6302),
  ('en', 'messages.supportWaiting', 'messages', '["messages","supportWaiting"]', 'Waiting for an agent', 'text', 6302),
  ('zh', 'messages.supportHuman', 'messages', '["messages","supportHuman"]', '已接入', 'text', 6303),
  ('en', 'messages.supportHuman', 'messages', '["messages","supportHuman"]', 'Connected', 'text', 6303),
  ('zh', 'messages.supportQueued', 'messages', '["messages","supportQueued"]', '前面还有 {n} 位', 'text', 6304),
  ('en', 'messages.supportQueued', 'messages', '["messages","supportQueued"]', '{n} ahead of you', 'text', 6304),
  ('zh', 'messages.supportInput', 'messages', '["messages","supportInput"]', '描述你的问题，发言即为你接入人工客服', 'text', 6309),
  ('en', 'messages.supportInput', 'messages', '["messages","supportInput"]', 'Describe your issue; sending starts a human support request', 'text', 6309),
  ('zh', 'messages.supportPending', 'messages', '["messages","supportPending"]', '待接入会话', 'text', 6305),
  ('en', 'messages.supportPending', 'messages', '["messages","supportPending"]', 'Pending requests', 'text', 6305),
  ('zh', 'messages.supportTake', 'messages', '["messages","supportTake"]', '接入', 'text', 6306),
  ('en', 'messages.supportTake', 'messages', '["messages","supportTake"]', 'Take over', 'text', 6306),
  ('zh', 'messages.supportClose', 'messages', '["messages","supportClose"]', '结束会话', 'text', 6307),
  ('en', 'messages.supportClose', 'messages', '["messages","supportClose"]', 'Close session', 'text', 6307),
  ('zh', 'aiChat.humanSupport', 'aiChat', '["aiChat","humanSupport"]', '联系人工客服', 'text', 6310),
  ('en', 'aiChat.humanSupport', 'aiChat', '["aiChat","humanSupport"]', 'Contact human support', 'text', 6310),
  ('zh', 'aiChat.fullscreen', 'aiChat', '["aiChat","fullscreen"]', '全屏显示', 'text', 6311),
  ('en', 'aiChat.fullscreen', 'aiChat', '["aiChat","fullscreen"]', 'Full screen', 'text', 6311),
  ('zh', 'aiChat.exitFullscreen', 'aiChat', '["aiChat","exitFullscreen"]', '退出全屏', 'text', 6312),
  ('en', 'aiChat.exitFullscreen', 'aiChat', '["aiChat","exitFullscreen"]', 'Exit full screen', 'text', 6312),
  ('zh', 'messages.announcementEmpty', 'messages', '["messages","announcementEmpty"]', '暂无公告', 'text', 6313),
  ('en', 'messages.announcementEmpty', 'messages', '["messages","announcementEmpty"]', 'No announcements', 'text', 6313),
  ('zh', 'messages.announcementEmptyHint', 'messages', '["messages","announcementEmptyHint"]', '发布后会实时推送给全体用户，并保留在这里供回溯', 'text', 6314),
  ('en', 'messages.announcementEmptyHint', 'messages', '["messages","announcementEmptyHint"]', 'Published announcements are pushed to everyone and kept here', 'text', 6314),
  ('zh', 'messages.inboxEmptyHint', 'messages', '["messages","inboxEmptyHint"]', '规则提醒会实时出现在这里', 'text', 6315),
  ('en', 'messages.inboxEmptyHint', 'messages', '["messages","inboxEmptyHint"]', 'Rule reminders will appear here in real time', 'text', 6315),
  ('zh', 'messages.supportResume', 'messages', '["messages","supportResume"]', '继续回复', 'text', 6316),
  ('en', 'messages.supportResume', 'messages', '["messages","supportResume"]', 'Resume chat', 'text', 6316),
  ('zh', 'messages.supportResumed', 'messages', '["messages","supportResumed"]', '已进入客服会话，可直接回复', 'text', 6317),
  ('en', 'messages.supportResumed', 'messages', '["messages","supportResumed"]', 'Entered the support chat, you can reply now', 'text', 6317),
  ('zh', 'messages.expand', 'messages', '["messages","expand"]', '展开', 'text', 6318),
  ('en', 'messages.expand', 'messages', '["messages","expand"]', 'Expand', 'text', 6318),
  ('zh', 'messages.collapse', 'messages', '["messages","collapse"]', '收起', 'text', 6319),
  ('en', 'messages.collapse', 'messages', '["messages","collapse"]', 'Collapse', 'text', 6319),
  ('zh', 'messages.prefWecom', 'messages', '["messages","prefWecom"]', '企微推送', 'text', 6320),
  ('en', 'messages.prefWecom', 'messages', '["messages","prefWecom"]', 'WeCom push', 'text', 6320)
  ON DUPLICATE KEY UPDATE `namespace` = VALUES(`namespace`), `path_json` = VALUES(`path_json`),
    `value` = VALUES(`value`), `value_type` = VALUES(`value_type`), `sort_order` = VALUES(`sort_order`);

-- ── 接口登记：坐席查看会话历史 ────────────────────────────
INSERT IGNORE INTO `hp_api_categories` (`category_key`, `name`, `description`, `created_at`, `updated_at`) VALUES
  ('cat_messages', '消息中心', '公告、规则推送、用户沟通与人工客服坐席接口', NOW(), NOW());

INSERT IGNORE INTO `hp_api_items` (`item_key`, `category_id`, `name`, `method`, `path`, `description`)
SELECT v.item_key, c.id, v.name, v.method, v.path, v.description
FROM (
  SELECT 'api_support_history' AS item_key,
         '坐席查看客服会话历史' AS name,
         'GET' AS method,
         '/api/messages/support/history' AS path,
         '校验坐席接入身份后返回提问用户与人工客服会话的消息列表' AS description
) v
JOIN `hp_api_categories` c ON c.`category_key` = 'cat_messages';

-- 已运行库里的接口描述含旧客服名，INSERT IGNORE 不覆盖，显式校正
UPDATE `hp_api_items` SET `description` = '校验坐席接入身份后返回提问用户与人工客服会话的消息列表'
WHERE `item_key` = 'api_support_history';

-- ── 接口说明补种：该条目在本文件才 INSERT，22 号文档种子 SOURCE 在前，故随条目一起补 ──
UPDATE `hp_api_items` SET `doc_markdown` = '# 坐席查看客服会话历史

`GET /api/messages/support/history`

- 接口标识：`api_support_history`
- 分类：`cat_messages`

## 用途

校验坐席接入身份后，返回提问用户与人工客服会话的消息列表，供坐席工作台回看上下文。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/messages` → `messages:view`（GET 取 read_permission_code）；路由内另要求 `messages:support` 权限码（`canSupport`），不满足返回 403「无权限查看客服会话」。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `userEmail` | `string` | 是 | 提问用户邮箱，缺失返回 400「缺少用户邮箱」 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ conversationId, messages }`：`messages` 为该会话的全部聊天消息，`message` 为「success」。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/messages/support/history?userEmail=user@example.com\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 会话状态必须为 `human` 且已分配坐席，否则返回 403「该会话未由坐席接入」；`getSeat(session.seat_no, email)` 还会校验当前登录人绑定了该席位，否则 403「当前登录人无权查看该坐席会话」。
- 权限映射种子在 `sql/messaging/51_realtime.sql`；坐席与席位由 `support_agent` 角色对账，`hp_support_seats` 解绑后不能再看历史。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理，可在「接口管理」页的编辑抽屉中直接修改。
'
WHERE `item_key` = 'api_support_history' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');
