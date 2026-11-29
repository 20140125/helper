#!/bin/bash

# ======================================
# 业务配置 KV 通道（结构化业务表 / hp_kv_state）
# ======================================
#
# 功能说明：
#   1. 复用 web/scripts/cache-table-cli.ts 的业务键访问层
#   2. 提供 cache_db_read / cache_db_write / cache_db_exists / cache_db_list / cache_db_delete
#   3. 全部按缓存键读写数据库，不物化本地文件
#
# 设计约束：
#   - 运行时不再读写 .cache 下的任何文件
#   - 业务配置键（规则 / 模板 / webhook / AI 模型配置 / 节假日 / 月度配置 / 会话 / 记忆等）
#     由 web/utils/database/cache-tables.ts 的 readBusiness / writeBusiness 展开到结构化业务表，
#     函数签名与行为保持不变
#   - 无对应业务表的杂项状态键（daily_data_*.json / oil_price_last.json /
#     watchdog_ensure.stamp / api_responses/.last_prune 等）落 hp_kv_state
#     （列结构同原 hp_cache_res_other，DDL 由 sql/state/47_kv_state.sql 维护）
#   - 11 张 hp_cache_res_* 响应缓存表已下线：抓取结果改走 hp_external_batch /
#     hp_external_item，本脚本不再路由 api_responses/*.json、不再生成分类表 UNION / 补列 DDL
#   - 大 JSON 通过 stdin 交给 ts-node CLI，避免命令行参数长度限制
#   - 所有函数可被 source；除 cache_db_read / cache_db_list 外不产生 stdout
#
# 使用方式：
#   source "${PROJECT_DIR}/cache_db.sh"
#   cache_db_read 'greetings.json' | jq -r '.birthday[0]'
#   jq '.[] | .id' <<< "$(cache_db_read 'custom_rules.json')"
#   cache_db_write 'greetings.json' "$body"
#   cache_db_exists 'custom_rules.json'
#   cache_db_delete 'daily_data_2026-11-27.json'
#   cache_db_list 'daily_data_'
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
# 参数: 操作 + 缓存键/前缀；write 时从 stdin 读取全文
# 支持: read / write / exists / delete / list / mtime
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
