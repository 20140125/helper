#!/bin/bash

# ======================================
# 业务表直连读写通道（供 shell 脚本 source）
# ======================================
#
# 功能说明：
#   1. 复用 web/scripts/business-table-cli.ts 的 query / exec 两个操作
#   2. 提供 db_query（只读 SELECT）与 db_exec（事务内参数化写入）
#   3. 运行时不物化任何本地文件；通用状态 KV 通道已下线
#
# 设计约束：
#   - 业务配置与运行态数据全部落在对应的 MySQL 结构化业务表，
#     看护节流 / 油价对比落 hp_runtime_state 的明确列
#   - db_query 只允许单条 SELECT 且必须查 hp_* 业务表，由 CLI 校验
#   - db_exec 从 stdin 读一组参数化写语句，只允许写 hp_* 业务表，CLI 在单事务内执行
#   - 大 JSON 通过 stdin 交给 ts-node CLI，避免命令行参数长度限制
#   - 所有函数可被 source；除 db_query 外不产生 stdout
#
# 使用方式：
#   source "${PROJECT_DIR}/cache_db.sh"
#   db_query "SELECT template_key, style, content FROM hp_message_templates ORDER BY id" | jq -r '.[0].content'
#   printf '[{"sql":"DELETE FROM hp_daily_data WHERE date = ?","params":["2026-11-27"]}]' | db_exec
#   db_query "SELECT date FROM hp_daily_data" | jq -r '.[].date'
#   db_query 'SELECT base_url, api_key, models FROM hp_ai_model_configs ORDER BY id' | jq -r '.[0].base_url'
#   printf '%s' "$payload" | db_exec   # payload = [{"sql":"INSERT ... VALUES (?,?)","params":["a","b"]}]
#
# 作者：智能提醒系统
# 更新：2026-11-29
# ======================================

# 优先复用 project_config.sh 提供的 scripts 目录，直接 source 时按脚本自身位置推导
_CACHE_DB_DIR="${PROJECT_DIR:-}"
if [ -z "$_CACHE_DB_DIR" ] || [ ! -f "${_CACHE_DB_DIR}/log_db.sh" ]; then
    _CACHE_DB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
fi
# shellcheck source=log_db.sh
# log_db.sh 一并由本文件透出：annual_scheduler.sh 等脚本经 source cache_db.sh 使用 log_db_env_config
source "${_CACHE_DB_DIR}/log_db.sh"

# -----------------------------------------
# 调用业务表 CLI（与 Web 端共用数据库连接层）
# 参数: 操作 + 只读 SQL；exec 时从 stdin 读取一组写入语句
# 支持: query / exec
# -----------------------------------------
_CACHE_DB_WEB_DIR="$(cd "${_CACHE_DB_DIR}/.." && pwd)/web"
_cache_db_cli() {
    (
        cd "$_CACHE_DB_WEB_DIR" || return 1
        TS_NODE_PROJECT="${_CACHE_DB_WEB_DIR}/tsconfig.json" \
            ./node_modules/.bin/ts-node scripts/business-table-cli.ts "$@"
    )
}

# -----------------------------------------
# 直连业务表只读查询
# 参数: $1 - 单条 SELECT 语句，只允许查询 hp_* 业务表
# 输出: 平表行 JSON 数组，每行一个对象；无结果输出 []
# -----------------------------------------
db_query() {
    local sql="${1:-}"
    [ -n "$sql" ] || return 1
    _cache_db_cli query "$sql"
}

# -----------------------------------------
# 直连业务表写入（事务内执行一组参数化语句）
# 输入: stdin - JSON 数组 [{"sql":"INSERT ... VALUES (?,?)","params":[...]}, ...]
# 说明: CLI 校验只允许写 hp_* 业务表，并校验占位符与参数个数一致
# -----------------------------------------
db_exec() {
    _cache_db_cli exec
}
