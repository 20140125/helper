-- ============================================================
-- 44. 手动触发执行记录表 (hp_trigger_runs)
-- ============================================================
-- 说明：记录每次脚本触发的入参、stdout / stderr、耗时与触发人；
--       原先只有访问日志中间件把响应体截断后写进 hp_run_logs，无法按脚本检索完整结果。
--       写入采用 fire-and-forget，失败只告警，不影响脚本执行结果返回。
--       全库重建时清空历史记录，与 hp_run_logs 保持一致。
-- ============================================================
SET NAMES utf8mb4;

DROP TABLE IF EXISTS `hp_trigger_runs`;
CREATE TABLE `hp_trigger_runs` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `script_key`      VARCHAR(64)     NOT NULL COMMENT '脚本标识（hp_trigger_scripts.script_key；AI 直跑时为脚本文件名）',
  `script_path`     VARCHAR(255)    NOT NULL COMMENT '实际执行的脚本相对路径',
  `trigger_source`  VARCHAR(16)     NOT NULL DEFAULT 'system' COMMENT '触发来源：manual（页面/接口）/ ai（贾维斯工具）/ system（其它内部调用）',
  `status`          VARCHAR(16)     NOT NULL DEFAULT 'success' COMMENT '执行结果：success / failed',
  `args_json`       JSON            NULL     COMMENT '本次执行的参数数组',
  `stdout`          MEDIUMTEXT      NULL     COMMENT '标准输出（完整保留，不截断）',
  `stderr`          MEDIUMTEXT      NULL     COMMENT '标准错误输出（完整保留，不截断）',
  `error_message`   TEXT            NULL     COMMENT '执行异常信息（runScript 抛错时）',
  `duration_ms`     INT UNSIGNED    NULL     COMMENT '执行耗时（毫秒）',
  `triggered_by`    VARCHAR(191)    NULL     COMMENT '触发人邮箱或标识',
  `started_at`      DATETIME(3)     NOT NULL COMMENT '开始时间',
  `finished_at`     DATETIME(3)     NULL     COMMENT '结束时间',
  `created_at`      DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '入库时间',
  PRIMARY KEY (`id`),
  KEY `idx_key_time` (`script_key`, `started_at`),
  KEY `idx_started_at` (`started_at`),
  KEY `idx_source_time` (`trigger_source`, `started_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='手动触发脚本执行记录（含 AI 工具触发）';
