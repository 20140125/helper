-- ============================================================
-- 49. 技能表单下拉字典表（hp_ai_skill_dict）
-- ============================================================
-- 数据来源：技能表单的副作用等级下拉选项，可在库里改文案、调顺序、停用。
-- 真源：本表由数据库维护；工具说明、权限码与参数 Schema 统一存 hp_ai_skill_docs
--       （见 48 号种子），不再单独建工具表。
-- 幂等：CREATE TABLE IF NOT EXISTS + INSERT IGNORE，不删表、不覆盖库里已维护过的数据。
-- ============================================================
SET NAMES utf8mb4;
SET @old_sql_mode = @@SESSION.sql_mode;
SET SESSION sql_mode = '';

CREATE TABLE IF NOT EXISTS `hp_ai_skill_dict` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `dict_type`   VARCHAR(64)  NOT NULL COMMENT '字典类型：skill_effect',
  `item_key`    VARCHAR(64)  NOT NULL COMMENT '选项值',
  `label_zh`    VARCHAR(100) NOT NULL COMMENT '中文标签',
  `label_en`    VARCHAR(100) NOT NULL COMMENT '英文标签',
  `sort_order`  INT          NOT NULL DEFAULT 0 COMMENT '展示顺序',
  `enabled`     TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '0=停用，不出现在下拉且校验拒绝',
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_dict_item` (`dict_type`, `item_key`),
  KEY `idx_dict_type` (`dict_type`, `enabled`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='技能表单下拉选项字典（数据库真源）';


INSERT IGNORE INTO `hp_ai_skill_dict` (`dict_type`, `item_key`, `label_zh`, `label_en`, `sort_order`, `enabled`) VALUES
  ('skill_effect', 'read', '只读（查询类说明）', 'read (query only)', 10, 1),
  ('skill_effect', 'action', '动作（推送 / 跑脚本 / 出图）', 'action (push / run / render)', 20, 1),
  ('skill_effect', 'mutation', '写入（改系统数据）', 'mutation (write system data)', 30, 1);

SET SESSION sql_mode = @old_sql_mode;
