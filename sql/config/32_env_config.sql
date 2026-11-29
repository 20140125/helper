-- ============================================================
-- 32. 系统环境变量配置表
-- ============================================================
-- 本文件只定义表结构：.env 含数据库密码、JWT_SECRET、各类 API Key 等敏感值，
DROP TABLE IF EXISTS `hp_env_config`;
CREATE TABLE `hp_env_config` (
  `env_key`      VARCHAR(64)   NOT NULL COMMENT '配置项键名（对应 web/.env 中的 KEY）',
  `env_value`    TEXT          NULL COMMENT '配置项值（仅存数据库，敏感值不写入 SQL 文件）',
  `group_name`   VARCHAR(64)   NULL COMMENT '配置分组（数据库/接口密钥/邮件/调度等）',
  `description`  VARCHAR(255)  NULL COMMENT '配置项说明',
  `is_secret`    TINYINT(1)    NOT NULL DEFAULT 0 COMMENT '是否为敏感项（接口返回需脱敏）',
  `sort_order`   INT UNSIGNED  NOT NULL DEFAULT 0 COMMENT '展示顺序',
  `updated_at`   VARCHAR(32)   NULL COMMENT '更新时间',
  PRIMARY KEY (`env_key`),
  KEY `idx_group` (`group_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统环境变量配置';

-- 默认验证码种子：值为空表示关闭，运行时由系统配置页写入
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('DEFAULT_AUTH_CODE', '', '邮件/登录', '超级管理员默认验证码，留空即关闭', 0, 90);

-- 服务器落盘备份开关：默认不设置（留空即不执行），用户在系统配置页填写时间点后才运行
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('SCHED_BACKUP_TIME', '', '定时任务', 'MySQL 全库服务器落盘备份时间（HH:mm）；留空即不执行，默认留空', 0, 92);

-- 旧版系统背景图配置键：图片本体已统一存 hp_card_images，按用户配置存
-- hp_user_appearance.background_url（40 号表），此行仅为空值占位以兼容老配置页，运行时不再读取。
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('APP_BACKGROUND_URL', '', '界面', '旧版背景图地址（已废弃，图片现存 hp_card_images）', 0, 91);

-- 贾维斯完整 system prompt：多行正文由 hp_env_config 管理，不写进 .env（.env 按行解析会截断）。
-- 留空表示使用代码内置默认提示词；Web「贾维斯人设」页保存后写库并刷新内存快照，下一次对话即时生效。
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('AI_PERSONA', '', 'AI/贾维斯', '贾维斯完整 system prompt；留空使用内置默认提示词，保存后下一次对话即时生效', 0, 93);
