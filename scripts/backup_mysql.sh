#!/bin/bash
# ======================================
# MySQL 全库备份
# ======================================
#
# 功能说明：
#   1. 从 web/.env 读取 DB_* 配置，mysqldump 导出整个数据库（结构 + 全部数据）
#   2. 密码走临时客户端配置文件，不出现在命令行 / ps 输出中
#   3. 备份 gzip 压缩、权限 600、按天保留，目录已加入 .gitignore 绝不入库
#   4. 由 hp_env_config.SCHED_BACKUP_TIME 控制：未设置就不执行（默认不设置）；
#      用户设置时间后可由 annual_scheduler.sh 每日触发，也可手动执行
#   5. 保留天数读 hp_env_config.BACKUP_RETENTION_DAYS（系统配置 → 系统任务调度，
#      默认 7 天），与数据库管理页「备份与恢复」展示一致
#
# 使用方式：
#   bash scripts/backup_mysql.sh
#
# 作者：智能提醒系统
# 更新：2026-11-29
# ======================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/project_config.sh"

# 配置加载顺序：weather（TZ/date）→ LOG_FILE（仅推导日志来源标识）→ log_utils
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null
LOG_FILE="backup_mysql.log"
source "${PROJECT_DIR}/log_utils.sh"

set -o pipefail
umask 077

# 备份目录可由环境变量覆盖（web/utils/database/backup-status.ts 同口径）；
# 保留天数由 hp_env_config 经 weather_config.sh → load_db_env_config 注入，缺省 / 非法回退 7
BACKUP_DIR="${BACKUP_DIR:-${ROOT_DIR}/backups/mysql}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"
case "${BACKUP_RETENTION_DAYS}" in
    ''|*[!0-9]*|0) BACKUP_RETENTION_DAYS=7 ;;
esac
[ "${BACKUP_RETENTION_DAYS}" -le 365 ] || BACKUP_RETENTION_DAYS=365

# 临时文件（全局，供 EXIT trap 清理）；DUMP_ERR 暂存 mysqldump 的 stderr，随后入库
CLIENT_CFG=""
DUMP_ERR=""

# 从 ENV_FILE 读取指定键的值（保留值内特殊字符，只去成对引号与行尾 \r）
# 参数：
#   $1 - 键名（仅 DB_* 大写键）
# 返回：成功 0 | 失败 1（键不存在或为空）
read_db_env() {
    local key="$1"
    local value
    value=$(grep -E "^${key}=" "${ENV_FILE}" 2>/dev/null | head -1 | sed -E "s/^${key}=//" | tr -d '\r')
    value="${value#\"}"; value="${value%\"}"
    value="${value#\'}"; value="${value%\'}"
    [ -n "${value}" ] || return 1
    printf '%s' "${value}"
}

# 生成 mysqldump 客户端配置（权限 600，用完即删）
# 参数：
#   $1 - 临时文件路径
#   $2 - 主机 / $3 - 端口 / $4 - 用户 / $5 - 密码
# 返回：成功 0 | 失败 1
write_client_config() {
    local cfg="$1"
    local host="$2"
    local port="$3"
    local user="$4"
    local password="$5"
    {
        printf '[client]\n'
        printf 'host=%s\n' "${host}"
        printf 'port=%s\n' "${port}"
        printf 'user=%s\n' "${user}"
        printf 'password=%s\n' "${password}"
    } > "${cfg}" || return 1
    chmod 600 "${cfg}" || return 1
}

# 清理超过保留天数的旧备份
# 参数：
#   $1 - 备份目录
# 返回：成功 0
clean_old_backups() {
    local dir="$1"
    local days="${BACKUP_RETENTION_DAYS}"
    case "${days}" in ''|*[!0-9]*) days=7 ;; esac
    find "${dir}" -maxdepth 1 -type f -name '*.sql.gz' -mtime "+${days}" -exec rm -f {} + 2>/dev/null
    return 0
}

# 把 mysqldump 的 stderr 逐行写入 hp_run_logs（运行日志页可查），不保留任何日志文件
# 参数：无（读全局 DUMP_ERR）
# 返回：0
flush_dump_stderr() {
    [ -n "${DUMP_ERR}" ] && [ -s "${DUMP_ERR}" ] || return 0
    local line
    while IFS= read -r line || [ -n "${line}" ]; do
        [ -n "${line}" ] && log_warning "mysqldump: ${line}"
    done < "${DUMP_ERR}"
    : > "${DUMP_ERR}"
}

main() {
    log_info "======================================"
    log_info "🚀 MySQL 全库备份启动"
    log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    # 服务器落盘备份的唯一开关是 hp_env_config.SCHED_BACKUP_TIME；
    # 未设置 / 格式不合法一律跳过，避免手工执行绕过系统配置在服务器留下备份文件
    local backup_time=""
    backup_time="$(log_db_env_config SCHED_BACKUP_TIME)" || backup_time=""
    if [[ ! "${backup_time}" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]]; then
        log_info "🛑 系统配置未开启服务器落盘备份（SCHED_BACKUP_TIME 未设置），本次跳过"
        log_info "======================================"
        exit 0
    fi

    if ! command -v mysqldump >/dev/null 2>&1; then
        log_error "未找到 mysqldump，请先安装 mysql-client"
        log_info "======================================"
        exit 1
    fi
    if [ ! -f "${ENV_FILE}" ]; then
        log_error "未找到数据库配置：${ENV_FILE}"
        log_info "======================================"
        exit 1
    fi

    local db_host db_port db_user db_password db_name safe_name
    db_host=$(read_db_env DB_HOST) || db_host="127.0.0.1"
    db_port=$(read_db_env DB_PORT) || db_port="3306"
    db_password=$(read_db_env DB_PASSWORD) || db_password=""
    db_user=$(read_db_env DB_USER) || {
        log_error "web/.env 未配置 DB_USER"
        log_info "======================================"
        exit 1
    }
    db_name=$(read_db_env DB_NAME) || {
        log_error "web/.env 未配置 DB_NAME"
        log_info "======================================"
        exit 1
    }
    safe_name=$(printf '%s' "${db_name}" | tr -c 'A-Za-z0-9_-' '_')

    if ! mkdir -p "${BACKUP_DIR}"; then
        log_error "无法创建备份目录：${BACKUP_DIR}"
        log_info "======================================"
        exit 1
    fi
    chmod 700 "${BACKUP_DIR}"

    local stamp target size
    stamp=$(date '+%Y%m%d_%H%M%S')
    target="${BACKUP_DIR}/${safe_name}_${stamp}.sql.gz"
    CLIENT_CFG=$(mktemp "${BACKUP_DIR}/.my.cnf.XXXXXX") || {
        log_error "无法创建临时客户端配置"
        log_info "======================================"
        exit 1
    }
    trap '[ -n "${CLIENT_CFG}" ] && rm -f "${CLIENT_CFG}"; [ -n "${DUMP_ERR}" ] && rm -f "${DUMP_ERR}"' EXIT INT TERM

    write_client_config "${CLIENT_CFG}" "${db_host}" "${db_port}" "${db_user}" "${db_password}" || {
        log_error "写入临时客户端配置失败"
        log_info "======================================"
        exit 1
    }

    DUMP_ERR=$(mktemp "${BACKUP_DIR}/.dump_stderr.XXXXXX") || {
        log_error "无法创建 mysqldump 错误输出暂存文件"
        log_info "======================================"
        exit 1
    }

    log_info "🗄️  数据库: ${db_name}@${db_host}:${db_port}"
    log_info "💾 目标文件: ${target}"

    # 用 mysqldump 默认锁表模式保证一致性：当前 DB_USER 无 RELOAD / FLUSH_TABLES 权限，
    # --single-transaction 会执行 FLUSH LOCAL TABLES 直接失败；--quick 让大表逐行读取。
    # --databases 带上 CREATE DATABASE / USE，恢复时可直接 mysql < 备份文件
    if ! mysqldump --defaults-extra-file="${CLIENT_CFG}" \
        --quick --default-character-set=utf8mb4 --databases "${db_name}" 2> "${DUMP_ERR}" \
        | gzip -c > "${target}"; then
        rm -f "${target}"
        flush_dump_stderr
        log_error "mysqldump 执行失败，已删除不完整备份"
        log_info "======================================"
        exit 1
    fi
    flush_dump_stderr

    chmod 600 "${target}"
    if ! gzip -t "${target}" 2>/dev/null; then
        rm -f "${target}"
        log_error "备份文件 gzip 校验失败，已删除"
        log_info "======================================"
        exit 1
    fi

    size=$(wc -c < "${target}" | tr -d ' ')
    clean_old_backups "${BACKUP_DIR}"
    log_success "备份完成：${target}（${size} 字节）"
    log_info "🧹 已清理 ${BACKUP_RETENTION_DAYS} 天前的旧备份"
    log_success "脚本执行完成"
    log_info "======================================"
}

main "$@"
