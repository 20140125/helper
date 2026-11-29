-- ============================================================
-- 43. 手动触发脚本配置表 (hp_trigger_scripts)
-- ============================================================
-- 来源：原 web/types/trigger.ts 的 SCRIPT_METAS 常量，数据库为唯一真源。
-- 说明：script_path 同时是可执行脚本白名单，只有本表登记且 enabled=1 的脚本才能被触发；
--       in_list=0 表示不出现在手动触发页列表（如仅供单条规则测试的 custom_rules）。
--       本脚本不 DROP 表，用 INSERT IGNORE 只补缺失项，避免全库重建冲掉管理页维护过的配置。
--       存量库由 web/utils/trigger/scripts.ts 的 ensureTriggerScriptSchema() 幂等建表。
-- ============================================================
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `hp_trigger_scripts` (
  `script_key`            VARCHAR(64)   NOT NULL COMMENT '脚本唯一标识（前端 i18n 索引键）',
  `script_path`           VARCHAR(255)  NOT NULL COMMENT '相对项目根目录的脚本路径（执行白名单）',
  `args_json`             JSON          NULL     COMMENT '默认子命令参数数组',
  `icon`                  VARCHAR(16)   NOT NULL DEFAULT '' COMMENT '卡片图标',
  `script_name`           VARCHAR(128)  NOT NULL COMMENT '脚本文件名（卡片展示）',
  `category`              VARCHAR(24)   NOT NULL COMMENT '分类：daily / festival / system',
  `view_permission_code`  VARCHAR(64)   NOT NULL COMMENT '查看权限码（对应 hp_permissions.code）',
  `edit_permission_code`  VARCHAR(64)   NOT NULL COMMENT '执行权限码（对应 hp_permissions.code）',
  `in_list`               TINYINT(1)    NOT NULL DEFAULT 1 COMMENT '是否出现在手动触发页列表',
  `enabled`               TINYINT(1)    NOT NULL DEFAULT 1 COMMENT '是否允许触发执行',
  `sort_order`            INT           NOT NULL DEFAULT 0 COMMENT '卡片排序',
  `created_at`            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`script_key`),
  KEY `idx_category_sort` (`category`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='手动触发脚本配置（数据库唯一真源）';

INSERT IGNORE INTO `hp_trigger_scripts`
  (`script_key`, `script_path`, `args_json`, `icon`, `script_name`, `category`, `view_permission_code`, `edit_permission_code`, `in_list`, `enabled`, `sort_order`) VALUES
  ('workday', 'scripts/workday_manager.sh', '["auto"]', '💼', 'workday_manager.sh', 'daily', 'trigger:workday:view', 'trigger:workday:edit', 1, 1, 10),
  ('birthday', 'scripts/birthday_reminder.sh', NULL, '🎂', 'birthday_reminder.sh', 'daily', 'trigger:birthday:view', 'trigger:birthday:edit', 1, 1, 20),
  ('weekly', 'scripts/weekly_summary.sh', NULL, '📊', 'weekly_summary.sh', 'daily', 'trigger:weekly:view', 'trigger:weekly:edit', 1, 1, 30),
  ('monthly', 'scripts/monthly_reminder.sh', NULL, '📅', 'monthly_reminder.sh', 'daily', 'trigger:monthly:view', 'trigger:monthly:edit', 1, 1, 40),
  ('prefetch', 'scripts/daily_data_manager.sh', '["prefetch"]', '🔄', 'daily_data_manager.sh', 'daily', 'trigger:prefetch:view', 'trigger:prefetch:edit', 1, 1, 50),
  ('festival', 'scripts/festival_greetings.sh', '["all"]', '🎉', 'festival_greetings.sh', 'festival', 'trigger:festival:view', 'trigger:festival:edit', 1, 1, 60),
  ('holiday_countdown', 'scripts/holiday_countdown.sh', NULL, '⏳', 'holiday_countdown.sh', 'festival', 'trigger:holiday-countdown:view', 'trigger:holiday-countdown:edit', 1, 1, 70),
  ('annual_update', 'scripts/annual_update.sh', NULL, '🛠️', 'annual_update.sh', 'system', 'trigger:annual-update:view', 'trigger:annual-update:edit', 1, 1, 80),
  ('custom_rules', 'scripts/custom_rules.sh', NULL, '🧩', 'custom_rules.sh', 'system', 'trigger:custom-rules:view', 'trigger:custom-rules:edit', 0, 1, 90);
