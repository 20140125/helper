#!/bin/bash

# ======================================
# 自定义规则 - 消息发送
# ======================================
#
# 提供企业微信消息发送功能：
#   send_wecom_message  - 发送 Markdown 消息到企微机器人
#
# 参数：
#   $1 - 消息内容（Markdown格式）
#   $2 - webhookIds（逗号分隔，可选；为空则发送到所有机器人）
#   $3 - 规则名（可选，用于推送内容入库）
#   $4 - 规则 ID（可选，用于推送内容入库）
#
# ======================================

# 按需加载缓存数据库通道（主脚本已加载时直接复用）
if ! declare -F db_query >/dev/null 2>&1; then
    _CR_SENDER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
    if [ -z "${PROJECT_DIR:-}" ]; then
        source "${_CR_SENDER_DIR}/project_config.sh"
    fi
    source "${PROJECT_DIR}/cache_db.sh"
fi

send_wecom_message() {
    local message="$1"
    local webhook_ids="${2:-}"
    local rule_name="${3:-}"
    local rule_id="${4:-}"

    # 企微机器人不渲染 Markdown 表格：无模板数据经 LLM 排版后可能带表格，
    # 推送前统一转列表（weather_config.sh 提供，与 Web 侧推送同一口径）
    if declare -F normalize_wecom_markdown >/dev/null 2>&1; then
        message=$(printf '%s' "$message" | normalize_wecom_markdown)
    fi

    # 推送内容入库：作为长链接分发队列，无论企微推送成败都留档
    # 幂等失败重试 3 次：并发触发时 ts-node CLI 偶发启动/连接失败，静默丢记录会让详情页查不到当天正文
    if declare -F db_exec >/dev/null 2>&1; then
        local push_log
        push_log=$(CONTENT="$message" RULE_NAME="$rule_name" RULE_ID="$rule_id" WEBHOOK_IDS="$webhook_ids" python3 -c '
import json, os
print(json.dumps([{
    "sql": "INSERT INTO hp_rule_push_logs (rule_id, rule_name, content, webhook_ids, broadcasted) VALUES (?, ?, ?, ?, 0)",
    "params": [os.environ.get("RULE_ID", ""), os.environ.get("RULE_NAME", ""), os.environ.get("CONTENT", ""), os.environ.get("WEBHOOK_IDS", "")]
}], ensure_ascii=False))
' 2>/dev/null)
        local attempt ok=1 db_err=''
        for attempt in 1 2 3; do
            if db_err=$(printf '%s' "$push_log" | db_exec 2>&1 >/dev/null); then
                ok=0
                break
            fi
            [ "$attempt" -lt 3 ] && sleep 1
        done
        [ "$ok" -eq 0 ] || log_error "[长链接推送] 规则提醒内容入库失败（重试 3 次）[${rule_id:-<unknown>}]: ${db_err}"
    fi

    if [ -z "$WECOM_WEBHOOKS" ]; then
        log_error "企业微信 Webhook 未配置，请在 Web 管理界面添加机器人"
        return 1
    fi

    # 推送前：把完整消息体逐行写入 hp_run_logs（依赖 weather_config.sh 提供的辅助函数）
    if command -v _log_wecom_message_body >/dev/null 2>&1; then
        _log_wecom_message_body "$message" "webhook_ids=${webhook_ids:-<all>}"
    fi

    # 使用 python3 对消息内容进行 JSON 转义，避免多行字符串和特殊字符破坏 JSON
    local json_payload
    json_payload=$(python3 -c "
import json, sys
msg = sys.stdin.read()
payload = {'msgtype': 'markdown', 'markdown': {'content': msg}}
print(json.dumps(payload, ensure_ascii=False))
" <<< "$message")

    # 根据 webhookIds 过滤目标 URL
    local target_urls
    target_urls=$(db_query "SELECT webhook_key AS id, name, url, style, created_at, updated_at FROM hp_webhooks ORDER BY id" | WEBHOOK_IDS="$webhook_ids" python3 -c "
import json, sys, os

ids_str = os.environ.get('WEBHOOK_IDS', '')

try:
    hooks = json.load(sys.stdin)
except Exception:
    sys.exit(1)

if ids_str.strip():
    ids = [i.strip() for i in ids_str.split(',') if i.strip()]
    urls = [h['url'] for h in hooks if h.get('id') in ids and h.get('url')]
else:
    urls = [h['url'] for h in hooks if h.get('url')]

print('\n'.join(urls))
" 2>/dev/null)

    if [ -z "$target_urls" ]; then
        log_error "[企微推送] 未找到可用的 Webhook 地址"
        return 1
    fi

    local success=0
    local fail=0
    while IFS= read -r url; do
        [ -z "$url" ] && continue
        local response
        response=$(curl -s -X POST "$url" \
            -H 'Content-Type: application/json' \
            -d "$json_payload")
        if echo "$response" | grep -q '"errcode":0'; then
            log_success "[企微推送] 消息发送成功 (${url:0:60}...)"
            success=$((success + 1))
        else
            log_error "[企微推送] 消息发送失败 (${url:0:60}...): $response"
            fail=$((fail + 1))
        fi
    done <<< "$target_urls"

    [ "$fail" -eq 0 ] && return 0 || return 1
}
