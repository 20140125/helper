#!/bin/bash
# ======================================
# 运行时配置加载（数据库唯一真源）
# ======================================
#
# 功能说明：
#   1. 从 hp_env_config 读取运行时配置并导出为环境变量
#   2. 提供调度参数热更新：schedule_config.sh 每轮循环重读 SCHED_* 键
#   3. web/.env 只保留 DB_* 引导连接，由 log_db.sh / weather_config.sh 读取
#
# 使用方式（被 source，不直接执行）：
#   source "${PROJECT_DIR}/env_config.sh"
#   load_db_env_config          # 进程内幂等，只加载一次
#   reload_sched_env_from_db    # 每轮调度循环调用，支持改库即生效
#
# 作者：智能提醒系统
# 更新：2026-12-23
# ======================================

_ENV_CONFIG_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# 独立 source 时按需补齐业务表查询通道（提供 db_query）
if ! declare -F db_query >/dev/null 2>&1 && [ -f "${_ENV_CONFIG_DIR}/cache_db.sh" ]; then
    # shellcheck source=cache_db.sh
    source "${_ENV_CONFIG_DIR}/cache_db.sh"
fi

# 从数据库行导出环境变量（stdin 为 db_query 的 JSON 数组）
# 参数：
#   $1 - SQL 条件片段（由调用方固定传入，不拼接外部输入）
# 返回：始终 0；数据库不可用时静默跳过，由调用方沿用已有环境变量
_export_db_env_rows() {
    local where_clause="$1"
    local payload key value
    declare -F db_query >/dev/null 2>&1 || return 0
    payload="$(db_query "SELECT env_key, env_value FROM hp_env_config WHERE ${where_clause}" 2>/dev/null)" || return 0
    [ -n "${payload}" ] && [ "${payload}" != "[]" ] || return 0
    while IFS=$'\t' read -r key value; do
        case "${key}" in
            ''|DB_*|*[!A-Z0-9_]*) continue ;;
        esac
        # 旧 .env 同步入库时可能带成对引号（如 SCHED_PREFETCH_TIME="01:00"）；
        # 直接导出会让 $((10#"01 * 60 ...)) 成为致命语法错误，导出的必须是裸值
        value="${value%$'\r'}"
        value="${value#\"}"; value="${value%\"}"
        value="${value#\'}"; value="${value%\'}"
        export "${key}=${value}"
    done < <(printf '%s' "${payload}" | jq -r '.[] | select(.env_value != null) | [.env_key, (.env_value|tostring)] | @tsv' 2>/dev/null)
    return 0
}

# 加载全部运行时配置到环境变量
# 参数：无
# 返回：始终 0；进程内幂等，多行正文与 DB_* 引导键不进环境变量
load_db_env_config() {
    [ -n "${_DB_ENV_CONFIG_LOADED:-}" ] && return 0
    _export_db_env_rows "env_value NOT LIKE '%\n%' AND env_value NOT LIKE '%\r%'"
    _DB_ENV_CONFIG_LOADED=1
    export _DB_ENV_CONFIG_LOADED
    return 0
}

# 重读调度配置（保持 schedule_config.sh 原有的改配置即生效语义）
# 参数：无
# 返回：始终 0；只覆盖 hp_env_config 中的 SCHED_* 键
reload_sched_env_from_db() {
    _export_db_env_rows "env_key REGEXP '^SCHED_' AND env_value NOT LIKE '%\n%'"
    return 0
}
