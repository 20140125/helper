#!/bin/bash

# ======================================
# 状态 KV 通道（hp_kv_state）+ 业务表直连读写
# ======================================
#
# 功能说明：
#   1. 复用 web/scripts/cache-table-cli.ts 的 KV 访问层
#   2. 提供 cache_db_read / cache_db_write / cache_db_exists / cache_db_list / cache_db_delete
#      （只服务 hp_kv_state 里的杂项状态键与 /raw 全文键）
#      以及业务表的只读查询 db_query 与事务写入 db_exec
#   3. 运行时不物化任何本地文件
#
# 设计约束：
#   - 业务配置数据已由 Web 领域模块与 shell 脚本直连对应的 MySQL 业务表，
#     这些键不再受理缓存键通道；明细见 web/utils/database/cache-tables.ts 头注释
#   - db_query 只允许单条 SELECT 且必须查 hp_* 业务表，由 CLI 校验
#   - db_exec 从 stdin 读一组参数化写语句，只允许写 hp_* 业务表，CLI 在单事务内执行
#   - 杂项状态键（oil_price_last.json / watchdog_ensure.stamp / api_responses/.last_prune /
#     ai-approvals.json 等）与 message_templates.json 的 /raw 全文落 hp_kv_state
#   - 大 JSON 通过 stdin 交给 ts-node CLI，避免命令行参数长度限制
#   - 所有函数可被 source；除 cache_db_read / cache_db_list / db_query 外不产生 stdout
#
# 使用方式：
#   source "${PROJECT_DIR}/cache_db.sh"
#   db_query "SELECT template_key, style, content FROM hp_message_templates ORDER BY id" | jq -r '.[0].content'
#   cache_db_read 'ai-approvals.json' | jq 'length'
#   cache_db_write 'oil_price_last.json' "$body"
#   cache_db_exists 'watchdog_ensure.stamp'
#   printf '[{"sql":"DELETE FROM hp_daily_data WHERE date = ?","params":["2026-11-27"]}]' | db_exec
#   db_query "SELECT date FROM hp_daily_data" | jq -r '.[].date'
#   db_query 'SELECT base_url, api_key, models FROM hp_ai_model_configs ORDER BY id' | jq -r '.[0].base_url'
#   printf '%s' "$payload" | db_exec   # payload = [{"sql":"INSERT ... VALUES (?,?)","params":["a","b"]}]
#
# 作者：智能提醒系统
# 更新：2026-11-28
# ======================================

# 优先复用 project_config.sh 提供的 scripts 目录，直接 source 时按脚本自身位置推导
_CACHE_DB_DIR="${PROJECT_DIR:-}"
if [ -z "$_CACHE_DB_DIR" ] || [ ! -f "${_CACHE_DB_DIR}/log_db.sh" ]; then
    _CACHE_DB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
fi
# shellcheck source=log_db.sh
source "${_CACHE_DB_DIR}/log_db.sh"

# -----------------------------------------
# 通道自检：mysql 客户端与 DB_* 配置可用
# 说明: 业务键读写由 ts-node CLI 走 web/.env，这里保留原自检函数供调用方探测环境
# -----------------------------------------
cache_db_available() {
    log_db_available
}

# -----------------------------------------
# 调用业务表 CLI（与 Web 端共用 cache-tables.ts）
# 参数: 操作 + 缓存键/前缀/只读 SQL；write 时从 stdin 读取全文
# 支持: read / write / exists / delete / list / mtime / query / exec
# -----------------------------------------
_CACHE_DB_WEB_DIR="$(cd "${_CACHE_DB_DIR}/.." && pwd)/web"
_cache_db_cli() {
    (
        cd "$_CACHE_DB_WEB_DIR" || return 1
        TS_NODE_PROJECT="${_CACHE_DB_WEB_DIR}/tsconfig.json" \
            ./node_modules/.bin/ts-node scripts/cache-table-cli.ts "$@"
    )
}

# -----------------------------------------
# 读取缓存条目原始全文
# 参数: $1 - 缓存键
# 输出: body 原文；条目不存在时输出为空并返回 0
# -----------------------------------------
cache_db_read() {
    local key="${1:-}"
    [ -n "$key" ] || return 1
    _cache_db_cli read "$key"
}

# -----------------------------------------
# 直连业务表只读查询（不经缓存键 JSON 适配层）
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

# -----------------------------------------
# 写入缓存条目（UPSERT）
# 参数: $1 - 缓存键；$2 - 原始内容（省略时从 stdin 读取）
# 返回: 0 成功；非 0 表示数据库不可用
# -----------------------------------------
cache_db_write() {
    log_db_available || return 1
    local key="${1:-}" body
    [ -n "$key" ] || return 1
    if [ "$#" -ge 2 ]; then
        body="$2"
    else
        body="$(cat)"
    fi
    printf '%s' "$body" | _cache_db_cli write "$key"
}

# -----------------------------------------
# 判断缓存条目是否存在
# 参数: $1 - 缓存键
# -----------------------------------------
cache_db_exists() {
    local key="${1:-}"
    [ -n "$key" ] || return 1
    _cache_db_cli exists "$key"
}

# -----------------------------------------
# 列出指定前缀的缓存键
# 参数: $1 - 键前缀（可省略）
# -----------------------------------------
cache_db_list() {
    local prefix="${1:-}" keys
    keys="$(_cache_db_cli list "$prefix")" || return 1
    printf '%s\n' "$keys" | grep -v '^$' | sort -u
}

# -----------------------------------------
# 删除缓存条目
# 参数: $1 - 缓存键
# -----------------------------------------
cache_db_delete() {
    local key="${1:-}"
    [ -n "$key" ] || return 1
    _cache_db_cli delete "$key" >/dev/null
}
