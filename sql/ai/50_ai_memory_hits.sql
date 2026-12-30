-- ============================================================
-- 50. 贾维斯长期记忆召回命中明细
-- ============================================================
-- 与 hp_ai_memory_items.hits（累计次数）配套：每轮注入 system prompt 时逐条落库，
-- 供 Web「AI 记忆管理」页点命中次数查看会话、提问、得分、词元与入选原因。
-- 本脚本也由 docker/entrypoint.sh 在存量库升级时重复执行，CREATE TABLE IF NOT EXISTS 幂等。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `hp_ai_memory_hits` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `memory_id`       VARCHAR(64)   NOT NULL COMMENT '记忆 ID',
  `user`            VARCHAR(191)  NOT NULL COMMENT '所属用户邮箱',
  `conversation_id` VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '命中会话 ID',
  `run_id`          VARCHAR(64)   NULL COMMENT '运行追踪 ID（主会话提前生成，与 hp_ai_run_traces.run_id 一致）',
  `query`           VARCHAR(1024) NOT NULL DEFAULT '' COMMENT '本轮用户提问',
  `score`           DECIMAL(10,4) NOT NULL DEFAULT 0 COMMENT '相关度得分（0 表示非相关命中）',
  `matched`         JSON          NULL COMMENT '命中的查询词元',
  `reason`          VARCHAR(16)   NOT NULL DEFAULT 'relevance' COMMENT '入选原因：relevance / fallback / heat',
  `hit_at`          BIGINT        NOT NULL COMMENT '命中时间戳(ms)',
  PRIMARY KEY (`id`),
  KEY `idx_user_memory_time` (`user`, `memory_id`, `hit_at`),
  KEY `idx_user_time` (`user`, `hit_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='贾维斯长期记忆召回命中明细';
