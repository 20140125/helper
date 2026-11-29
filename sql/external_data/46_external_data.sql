-- ============================================================
-- 46. 外部数据最终结构层
-- ------------------------------------------------------------
-- 约定：
--   - 定时抓取器是唯一写入方；卡片 / AI / Web / 提醒只读这里，不再触发网络请求。
--   - 不保存原始响应 JSON 这类中间态；抓取后直接把「最终结果」逐条落库，
--     未被通用列覆盖的原生字段全量放进 extra_json，保证数据完整可回溯。
--   - slot = 时间槽（YYYY-MM-DD 或 YYYY-MM-DDTHH）。同一 (source, channel, slot)
--     重复抓取走 ON DUPLICATE KEY UPDATE，天然去重，不产生重复批次。
--   - 幂等：本文件只建表不清数据，可随 helper_database.sql 重复执行。
-- ============================================================
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `hp_external_batch` (
  `id`           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `source`       VARCHAR(64)  NOT NULL COMMENT '数据源 key：tencent_hot / weibo_hot / weather / almanac / horoscope ...',
  `channel`      VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '榜单 / 子分类：电视剧 / 热搜 / 要闻，无子分类留空',
  `slot`         VARCHAR(32)  NOT NULL COMMENT '抓取时间槽：YYYY-MM-DD 或 YYYY-MM-DDTHH',
  `fetched_at`   DATETIME     NOT NULL COMMENT '实际抓取时间',
  `item_count`   INT          NOT NULL DEFAULT 0 COMMENT '本批次最终落库条目数',
  `meta_json`    JSON         DEFAULT NULL COMMENT '接口级元数据：返回码、声明总数、来源 URL 等',
  `created_at`   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_external_batch` (`source`, `channel`, `slot`),
  KEY `idx_external_batch_time` (`fetched_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='外部数据抓取批次（最终结果，不存原始响应）';

CREATE TABLE IF NOT EXISTS `hp_external_item` (
  `id`           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `source`       VARCHAR(64)  NOT NULL COMMENT '数据源 key，同 hp_external_batch.source',
  `channel`      VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '榜单 / 子分类，同批次表',
  `slot`         VARCHAR(32)  NOT NULL COMMENT '抓取时间槽，同批次表',
  `rank_no`      INT          NOT NULL DEFAULT 0 COMMENT '名次 / 顺序，非榜单类数据填 0',
  `title`        VARCHAR(512)  DEFAULT NULL COMMENT '主标题：热搜词 / 作品名 / 事件名',
  `subtitle`     VARCHAR(1024) DEFAULT NULL COMMENT '副标题 / 描述 / 看点',
  `value_text`   VARCHAR(128)  DEFAULT NULL COMMENT '展示值：热度 / 价格 / 温度等文本',
  `value_num`    DECIMAL(20,4) DEFAULT NULL COMMENT '数值型展示值，便于排序与趋势分析',
  `trend`        TINYINT       DEFAULT NULL COMMENT '趋势：-1 降 / 0 平 / 1 升',
  `item_id`      VARCHAR(128)  DEFAULT NULL COMMENT '内容 ID',
  `item_type`    VARCHAR(64)   DEFAULT NULL COMMENT '内容类型',
  `item_url`     VARCHAR(1024) DEFAULT NULL COMMENT '跳转链接',
  `image_url`    VARCHAR(1024) DEFAULT NULL COMMENT '封面 / 图标',
  `extra_json`   JSON          DEFAULT NULL COMMENT '完整原生字段（未被通用列覆盖的部分全量保留）',
  `created_at`   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_external_item` (`source`, `channel`, `slot`, `rank_no`),
  KEY `idx_external_item_lookup` (`source`, `channel`, `slot`, `rank_no`),
  KEY `idx_external_item_title` (`title`(64))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='外部数据最终条目（一条结果一行，完整字段保留）';
