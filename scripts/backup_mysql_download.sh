#!/bin/bash
# ======================================
# MySQL 全库备份（下载流）
# ======================================
#
# 功能说明：
#   1. 正文存于 hp_database_backup_scripts，由数据库管理页「备份数据库」按钮执行
#   2. DB 配置由后端以 HELPER_DB_* 环境变量注入，密码写入 600 权限临时客户端配置
#   3. dump 只写 stdout，后端 gzip 后直接下载；服务器不产生任何备份文件
#   4. 与 scripts/backup_mysql.sh（每日定时落盘备份）互不依赖
#
# 使用方式：由 /api/database/backup 调用；stdout 是数据通道，不要手工重定向到日志
#
# 作者：智能提醒系统
# 更新：2026-11-29
# ======================================

# 数据输出工具：不加载 project_config / log_utils，避免日志污染 stdout（见 scripts 编写规范 01）
set -o pipefail
umask 077

if [ -z "${HELPER_DB_NAME}" ] || [ -z "${HELPER_DB_USER}" ]; then
    printf "缺少数据库连接配置（HELPER_DB_NAME / HELPER_DB_USER）\n" >&2
    exit 1
fi

if ! command -v mysqldump > /dev/null 2>&1; then
    printf "未找到 mysqldump，请先安装 mysql-client\n" >&2
    exit 1
fi

CLIENT_CFG="$(mktemp "${TMPDIR:-/tmp}/.helper_my.cnf.XXXXXX")" || exit 1
trap "rm -f \"${CLIENT_CFG}\"" EXIT INT TERM

{
    printf "[client]\n"
    printf "host=%s\n" "${HELPER_DB_HOST:-127.0.0.1}"
    printf "port=%s\n" "${HELPER_DB_PORT:-3306}"
    printf "user=%s\n" "${HELPER_DB_USER}"
    printf "password=%s\n" "${HELPER_DB_PASSWORD:-}"
} > "${CLIENT_CFG}" || exit 1
chmod 600 "${CLIENT_CFG}" || exit 1

# 与 scripts/backup_mysql.sh 保持一致：当前 DB_USER 无 RELOAD / FLUSH_TABLES 权限，
# 不用 --single-transaction；--databases 带 CREATE DATABASE / USE，恢复时可直接导入
mysqldump --defaults-extra-file="${CLIENT_CFG}" \
    --quick --default-character-set=utf8mb4 --databases "${HELPER_DB_NAME}"
status=$?
rm -f "${CLIENT_CFG}"
exit "${status}"
