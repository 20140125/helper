-- ============================================================
-- 50. 数据库备份脚本正文表 (hp_database_backup_scripts)
-- ============================================================
-- 真源说明：
--   1. 本表存 Web「数据库管理」页「备份数据库」按钮实际执行的 Shell 脚本正文，
--      运行时只查库、不读文件；正文快照来自 scripts/backup_mysql_download.sh
--   2. 脚本把 mysqldump 结果写 stdout，后端 gzip 后直接下载，服务器不落任何备份文件
--   3. 服务启动时 ensureBackupScriptSchema() 会 INSERT IGNORE 从 .sh 文件补齐缺失记录，
--      存量库无需手工执行本脚本；本脚本的 ON DUPLICATE KEY UPDATE 不覆盖库内已有正文
--   4. 权限：接口挂在 /api/database 下（database:view + super_admin_only 兜底），
--      路由内再校验 req.userIsAdmin，只有超管能查看正文与触发下载
--   5. 本表与 hp_ai_skill_docs 一样不 DROP，全库重建时保留库内维护过的正文
-- ============================================================
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `hp_database_backup_scripts` (
  `script_key`  VARCHAR(64)  NOT NULL COMMENT '脚本标识（db://<script_key>）',
  `script_name` VARCHAR(255) NOT NULL COMMENT '脚本展示名（仓库参考副本路径）',
  `description` VARCHAR(512) NOT NULL DEFAULT '' COMMENT '脚本用途说明',
  `content`     LONGTEXT     NOT NULL COMMENT 'Shell 脚本正文（运行时唯一真源）',
  `is_system`   TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '系统内置脚本，页面只读',
  `enabled`     TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '是否允许执行',
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`script_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='数据库备份脚本正文（仅超管可见，Web 下载按钮执行）';

INSERT INTO `hp_database_backup_scripts`
  (`script_key`, `script_name`, `description`, `content`, `is_system`, `enabled`) VALUES
  ('backup_mysql', 'scripts/backup_mysql_download.sh',
   '按需导出全库备份：mysqldump 只写 stdout，后端 gzip 后直接下载，不在服务器生成备份文件',
   CONCAT_WS('\n',
    '#!/bin/bash',
    '# ======================================',
    '# MySQL 全库备份（下载流）',
    '# ======================================',
    '#',
    '# 功能说明：',
    '#   1. 正文存于 hp_database_backup_scripts，由数据库管理页「备份数据库」按钮执行',
    '#   2. DB 配置由后端以 HELPER_DB_* 环境变量注入，密码写入 600 权限临时客户端配置',
    '#   3. dump 只写 stdout，后端 gzip 后直接下载；服务器不产生任何备份文件',
    '#   4. 与 scripts/backup_mysql.sh（每日定时落盘备份）互不依赖',
    '#',
    '# 使用方式：由 /api/database/backup 调用；stdout 是数据通道，不要手工重定向到日志',
    '#',
    '# 作者：智能提醒系统',
    '# 更新：2026-11-29',
    '# ======================================',
    '',
    '# 数据输出工具：不加载 project_config / log_utils，避免日志污染 stdout（见 scripts 编写规范 01）',
    'set -o pipefail',
    'umask 077',
    '',
    'if [ -z "${HELPER_DB_NAME}" ] || [ -z "${HELPER_DB_USER}" ]; then',
    '    printf "缺少数据库连接配置（HELPER_DB_NAME / HELPER_DB_USER）\\n" >&2',
    '    exit 1',
    'fi',
    '',
    'if ! command -v mysqldump > /dev/null 2>&1; then',
    '    printf "未找到 mysqldump，请先安装 mysql-client\\n" >&2',
    '    exit 1',
    'fi',
    '',
    'CLIENT_CFG="$(mktemp "${TMPDIR:-/tmp}/.helper_my.cnf.XXXXXX")" || exit 1',
    'trap "rm -f \\"${CLIENT_CFG}\\"" EXIT INT TERM',
    '',
    '{',
    '    printf "[client]\\n"',
    '    printf "host=%s\\n" "${HELPER_DB_HOST:-127.0.0.1}"',
    '    printf "port=%s\\n" "${HELPER_DB_PORT:-3306}"',
    '    printf "user=%s\\n" "${HELPER_DB_USER}"',
    '    printf "password=%s\\n" "${HELPER_DB_PASSWORD:-}"',
    '} > "${CLIENT_CFG}" || exit 1',
    'chmod 600 "${CLIENT_CFG}" || exit 1',
    '',
    '# 与 scripts/backup_mysql.sh 保持一致：当前 DB_USER 无 RELOAD / FLUSH_TABLES 权限，',
    '# 不用 --single-transaction；--databases 带 CREATE DATABASE / USE，恢复时可直接导入',
    'mysqldump --defaults-extra-file="${CLIENT_CFG}" \\',
    '    --quick --default-character-set=utf8mb4 --databases "${HELPER_DB_NAME}"',
    'status=$?',
    'rm -f "${CLIENT_CFG}"',
    'exit "${status}"',
    ''
   ), 1, 1)
ON DUPLICATE KEY UPDATE `script_name` = VALUES(`script_name`), `description` = VALUES(`description`);
