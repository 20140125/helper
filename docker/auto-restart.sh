#!/bin/bash
# ======================================
# 本地变更触发项目重启（面板 Webhook）
# ======================================
#
# 功能说明：
#   1. 由 .git/hooks/post-commit 与前端 postbuild 钩子调用，POST 面板入站 Webhook
#   2. 10 秒节流，避免提交与构建连续触发造成重复重启
#   3. 面板未运行 / CI 环境 / 未配置 token 时静默跳过，绝不阻塞提交与构建
#
# 说明：本脚本运行在 git 钩子与 npm 生命周期中，可能与数据库尚未就绪同时发生，
#       日志只走 stdout（钩子输出可见），不加载写库型 log_utils.sh。
#
# 使用方式：
#   bash docker/auto-restart.sh <触发来源>
#
# 作者：智能提醒系统
# 更新：2026-12-25
# ======================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../scripts/project_config.sh"

TRIGGER_URL="http://127.0.0.1:3552/api/webhooks/trigger"
TOKEN_FILE="${ROOT_DIR}/docker/webhook.env"
STAMP_FILE="${TMPDIR:-/tmp}/helper-auto-restart.stamp"
THROTTLE_SECONDS=10

# 钩子日志（stdout）
# 参数：
#   $1 - 日志内容
# 返回：无
log() {
    printf '[auto-restart] %s\n' "$1"
}

# 节流判断：距离上次触发不足 THROTTLE_SECONDS 则跳过
# 参数：无
# 返回：可触发 0 | 应跳过 1
should_skip_by_throttle() {
    local now last
    now=$(date +%s)
    last=$(cat "$STAMP_FILE" 2>/dev/null || printf '0')
    case "$last" in
        ''|*[!0-9]*) last=0 ;;
    esac
    if [ "$((now - last))" -lt "$THROTTLE_SECONDS" ]; then
        log "⏭️ ${THROTTLE_SECONDS}s 内已触发，跳过本次"
        return 1
    fi
    printf '%s' "$now" > "$STAMP_FILE" 2>/dev/null || true
    return 0
}

# 发送 Webhook 触发请求
# 参数：
#   $1 - Webhook token
# 返回：已接受 0 | 失败 1
trigger_webhook() {
    local token="$1"
    local response
    response=$(curl -sS -X POST --max-time 10 "${TRIGGER_URL}/${token}" 2>&1) || {
        log "⚠️ 面板未响应，已跳过自动重启（不影响提交 / 构建）"
        return 1
    }
    case "$response" in
        *'"success":true'*|*'"status":"accepted"'*)
            log "✅ 已提交重启请求；202 表示已接受，结果在面板「活动中心」查看"
            return 0
            ;;
        *)
            log "⚠️ Webhook 未接受请求：${response:0:200}"
            return 1
            ;;
    esac
}

main() {
    local source="${1:-manual}"
    local token=""
    log "======================================"
    log "🚀 触发来源: ${source}"

    if [ -n "${CI:-}" ]; then
        log "⏭️ CI 环境跳过"
        log "======================================"
        return 0
    fi

    if [ -f "$TOKEN_FILE" ]; then
        # shellcheck disable=SC1090
        source "$TOKEN_FILE"
        token="${ARCANE_WEBHOOK_TOKEN:-}"
    fi
    if [ -z "$token" ]; then
        log "⚠️ 未配置 ${TOKEN_FILE}，跳过自动重启"
        log "======================================"
        return 0
    fi

    should_skip_by_throttle || { log "======================================"; return 0; }
    trigger_webhook "$token" || true
    log "======================================"
    return 0
}

main "$@"
