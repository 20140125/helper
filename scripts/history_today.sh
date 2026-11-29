#!/bin/bash

# ======================================
# 历史上的今天脚本
# ======================================
#
# 功能说明：
#   1. 获取历史上今天发生的重要事件
#   2. 使用维基百科API获取100%真实数据
#   3. 支持生成企业微信消息格式（供 daily_data_manager.sh 调用缓存）
#   4. collect 模式：直接抓接口 → 最终结果写入 hp_external_*（不写 api_responses 归档）
#      show / message 优先读 hp_external_item，读不到才直接 curl -f 回退
#
# 使用方式：
#   ./history_today.sh show               # 显示今天的历史事件
#   ./history_today.sh show 10 1          # 显示10月1日的历史事件
#   ./history_today.sh message            # 生成企业微信消息格式（输出到 stdout）
#   ./history_today.sh collect            # 定时抓取写入新结构化表
#
# 数据来源：
#   - 维基百科API（100%真实数据）
#   - API地址：https://zh.wikipedia.org/api/rest_v1/feed/onthisday/events/{MM}/{DD}
#
# 作者：智能提醒系统
# 更新：2026-11-28
# ======================================

# 获取脚本所在目录，加载项目路径配置
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/project_config.sh"

# 加载配置
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null || true

# 日志文件配置
LOG_FILE="${PROJECT_DIR}/history_today.log"

# 引入统一日志工具
source "${PROJECT_DIR}/log_utils.sh"

EXTERNAL_SOURCE="history_today"

# store.sh 自带 set -euo pipefail：统一放进子 shell 调用，避免改变本脚本运行环境
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}

# -----------------------------------------
# 优先读新结构化表：把逐条事件还原成 {"events":[...]}（与上游 JSON 同形）
# 参数：$1 - channel（MM-DD）；空表返回非 0
# -----------------------------------------
_history_read_from_db() {
    local channel="$1" rows
    rows="$(_external_data_call external_data_read "$EXTERNAL_SOURCE" "$channel")" || return 1
    printf '%s' "$rows" | python3 -c '
import json, sys
try:
    rows = json.load(sys.stdin)
except Exception:
    sys.exit(1)
if not rows:
    sys.exit(1)
events = []
for row in rows:
    extra = row.get("extra")
    if not isinstance(extra, dict):
        continue
    year = str(extra.get("year") or "").strip()
    text = str(extra.get("text") or "").strip()
    if year and text:
        events.append({"year": year, "text": text})
if not events:
    sys.exit(1)
print(json.dumps({"events": events}, ensure_ascii=False))
'
}

# -----------------------------------------
# 内部：直接拉取维基百科原始 JSON（无归档、无缓存）
# 维基百科不可达时回退 Byabbe，统一归一化为 {"events":[{"year","text"}]}
# 参数：$1=月份（两位补零） $2=日期（两位补零）
# -----------------------------------------
_fetch_wikipedia_direct() {
    local month_padded="$1"
    local day_padded="$2"

    local api_url="https://zh.wikipedia.org/api/rest_v1/feed/onthisday/events/${month_padded}/${day_padded}"
    log_info "🌐 调用维基百科历史事件 API: ${api_url}"
    local start_ts
    start_ts=$(now_ms)
    local body="" curl_exit=0
    body=$(curl -fsS --max-time 10 -H "User-Agent: MorningReminder/1.0" "${api_url}") || curl_exit=$?

    local primary_ok=false
    if [ "$curl_exit" -eq 0 ] && [ -n "$body" ] \
        && printf '%s' "$body" | python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if isinstance(d.get("events"), list) and len(d["events"]) > 0 else 1)' 2>/dev/null; then
        primary_ok=true
    fi

    if [ "$primary_ok" = true ]; then
        log_info "📥 API 响应已接收（bytes=${#body}）"
        log_duration "$start_ts" "维基百科历史事件 API 调用完成"
    else
        local end_ts
        end_ts=$(now_ms)
        local cost=$((end_ts - start_ts))
        log_warning "维基百科历史事件 API 调用失败（curl_exit=${curl_exit}, 耗时: ${cost}ms），尝试 Byabbe 备用源"

        # 维基百科 REST 在部分网络下不可达；Byabbe 同样基于 Wikipedia，免 Key 且响应较小。
        # 统一归一化为 {"events":[{"year":..., "text":...}]}，下游解析无需区分来源。
        local fallback_url="https://byabbe.se/on-this-day/${month_padded}/${day_padded}/events.json"
        local fallback_body
        fallback_body=$(curl -fsS --max-time 10 -H "User-Agent: MorningReminder/1.0" "${fallback_url}")
        curl_exit=$?
        if [ "$curl_exit" -ne 0 ] || [ -z "$fallback_body" ]; then
            log_error "Byabbe 备用源也失败（curl_exit=${curl_exit}）"
            echo "API_FAILED"
            return 1
        fi

        body=$(python3 - "$fallback_body" << 'PYEOF'
import json, sys
try:
    doc = json.loads(sys.argv[1])
except Exception:
    print('')
    sys.exit(1)

events = []
for item in doc.get('events', [])[:10]:
    year = str(item.get('year', '')).strip()
    text = str(item.get('description') or item.get('text') or '').strip()
    if year and text:
        events.append({'year': year, 'text': text})

if not events:
    print('')
    sys.exit(1)

print(json.dumps({'events': events}, ensure_ascii=False))
PYEOF
)
        if [ -z "$body" ]; then
            log_error "Byabbe 备用源解析失败"
            echo "API_FAILED"
            return 1
        fi
        log_info "📥 Byabbe 备用源响应已归一化（bytes=${#body}）"
        log_duration "$start_ts" "历史数据获取完成（Byabbe 备用源）"
    fi

    printf '%s' "$body"
    return 0
}

# -----------------------------------------
# 内部：取数入口（show / message 用）
#   优先读 hp_external_item，读不到才直接 curl -f 抓接口，不写 api_responses 归档
# -----------------------------------------
_fetch_wikipedia_events() {
    local month_padded="$1"
    local day_padded="$2"
    local channel="${month_padded}-${day_padded}"
    local body=""
    if body="$(_history_read_from_db "$channel")"; then
        log_info "🗂  命中结构化表 hp_external_item（source=history_today, channel=${channel}），跳过 API 请求"
        printf '%s' "$body"
        return 0
    fi
    _fetch_wikipedia_direct "$month_padded" "$day_padded"
}

# -----------------------------------------
# collect 模式：直接抓接口 → 解析 → 逐条写入 hp_external_*
# source=history_today，channel=MM-DD，slot=YYYY-MM-DD
# -----------------------------------------
collect_to_db() {
    local slot channel raw tmp_file
    local month_padded day_padded
    month_padded="$(TZ=Asia/Shanghai date '+%m')"
    day_padded="$(TZ=Asia/Shanghai date '+%d')"
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%d')"
    channel="${month_padded}-${day_padded}"
    if ! raw="$(_fetch_wikipedia_direct "$month_padded" "$day_padded")" || [ -z "$raw" ] || [ "$raw" = "API_FAILED" ]; then
        log_error "历史上的今天 collect 抓取失败"
        return 1
    fi
    if ! tmp_file="$(mktemp "${TMPDIR:-/tmp}/history_today.XXXXXX.json")"; then
        log_error "历史上的今天 collect 创建临时文件失败"
        return 1
    fi
    if ! printf '%s' "$raw" | FULL_FIELDS="${FULL_FIELDS:-0}" python3 -c '
import json, sys, os
try:
    doc = json.load(sys.stdin)
except Exception:
    sys.exit(1)
events = doc.get("events") if isinstance(doc, dict) else None
if not isinstance(events, list):
    sys.exit(1)
full = os.environ.get("FULL_FIELDS") == "1"
# 默认（精简）：写库结构保持现状；FULL_FIELDS=1 时逐条携带标准列 + raw + __compact。
# extra 仍保留 year/text，读回投影（_history_read_from_db 只取这两个字段）输出不变。
items = []
for ev in events[:10]:
    year = str(ev.get("year") or "").strip()
    text = str(ev.get("text") or ev.get("description") or "").strip()
    if not year or not text:
        continue
    extra = dict(ev)
    extra.update({"year": year, "text": text, "title": text,
                  "subtitle": year + "年", "item_type": "event"})
    compact = {
        "rank_no": len(items) + 1,
        "title": text,
        "subtitle": year + "年",
        "item_type": "event",
        "extra": extra,
    }
    if full:
        # 维基百科主源带 pages（pageid / 跳转链接 / 缩略图），Byabbe 备用源无这些字段
        pages = ev.get("pages") if isinstance(ev.get("pages"), list) else []
        page = pages[0] if pages and isinstance(pages[0], dict) else {}
        urls = page.get("content_urls")
        urls = urls if isinstance(urls, dict) else {}
        desktop = urls.get("desktop")
        desktop = desktop if isinstance(desktop, dict) else {}
        thumb = page.get("thumbnail")
        thumb = thumb if isinstance(thumb, dict) else {}
        try:
            value_num = int(year)
        except (TypeError, ValueError):
            value_num = None
        item = dict(compact)
        item.update({
            "subtitle": year + "年",
            "trend": None,
            "item_id": str(page.get("pageid") or year),
            "item_url": str(desktop.get("page") or ""),
            "image_url": str(thumb.get("source") or ""),
            "item_type": "event",
            "value_text": year,
            "value_num": value_num,
            "raw": ev,
            "__compact": compact,
        })
        compact = item
    items.append(compact)
if not items:
    sys.exit(1)
print(json.dumps(items, ensure_ascii=False))
' > "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "历史上的今天 collect 解析失败"
        return 1
    fi
    local count
    count="$(python3 -c 'import json,sys; print(len(json.load(open(sys.argv[1]))))' "$tmp_file")"
    if ! _external_data_call external_data_ingest "$EXTERNAL_SOURCE" "$channel" "$slot" "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "历史上的今天 collect 入库失败"
        return 1
    fi
    rm -f "$tmp_file"
    printf 'source=%s channel=%s slot=%s items=%s\n' "$EXTERNAL_SOURCE" "$channel" "$slot" "$count"
}


# 获取历史上的今天
# 参数：
#   $1 - 月份（可选，默认当前月份，不含前导零）
#   $2 - 日期（可选，默认当前日期，不含前导零）
# 返回：成功 0 | 失败 1
get_history_today() {
    local month="${1:-$(date '+%-m')}"
    local day="${2:-$(date '+%-d')}"
    local month_padded=$(printf "%02d" "$month")
    local day_padded=$(printf "%02d" "$day")

    log_info "🔍 准备获取历史事件（目标日期: ${month}月${day}日，API 路径: /${month_padded}/${day_padded}）"

    local history_data
    history_data=$(_fetch_wikipedia_events "$month_padded" "$day_padded")
    if [ $? -ne 0 ] || [ "$history_data" = "API_FAILED" ]; then
        echo "API_FAILED"
        return 1
    fi

    log_info "🧩 解析 JSON 并提取前 5 条历史事件..."
    local temp_file="/tmp/history_$$.json"
    echo "$history_data" > "$temp_file"

    local events
    events=$(python3 << EOF
import json
import re

with open('$temp_file', 'r', encoding='utf-8') as f:
    data = json.load(f)

events = data.get('events', [])

if not events:
    print('API_NO_DATA')
else:
    for i, event in enumerate(events[:5]):
        year = event.get('year', '未知年份')
        text = event.get('text', '无描述')
        text = re.sub(r'<[^>]+>', '', text)
        print(f'{year}年 - {text}')
        if i < len(events) - 1 and i < 4:
            print('')
EOF
)

    rm -f "$temp_file"

    if [ -z "$events" ] || [[ "$events" == API_* ]]; then
        log_error "历史数据解析失败: ${events:-<空>}"
        echo "数据获取失败，请稍后重试"
        return 1
    fi

    log_info "✅ JSON 解析完成，事件概览："
    while IFS= read -r line; do
        [ -n "$line" ] && log_info "   • ${line}"
    done <<< "$events"

    log_info "📝 生成终端格式化输出..."
    cat << HISTORY_OUTPUT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    📜 历史上的今天（${month}月${day}日）
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

$events

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
💡 数据来源：维基百科 / Byabbe（100%真实数据）
HISTORY_OUTPUT

    log_success "历史数据获取成功（${month}月${day}日，来自结构化表 / Wikipedia API）"
    return 0
}

# 生成企业微信消息格式（100%真实API数据）
# 参数：
#   $1 - 月份（可选，默认当前月份）
#   $2 - 日期（可选，默认当前日期）
# 返回：成功 0 | 失败 1（stdout 始终输出 Markdown，失败时输出兜底文案）
generate_history_message() {
    local month="${1:-$(date '+%-m')}"
    local day="${2:-$(date '+%-d')}"
    local month_padded=$(printf "%02d" "$month")
    local day_padded=$(printf "%02d" "$day")

    log_info "🔍 准备生成企微历史事件消息（目标日期: ${month}月${day}日）"

    local history_data
    history_data=$(_fetch_wikipedia_events "$month_padded" "$day_padded")
    if [ $? -ne 0 ] || [ "$history_data" = "API_FAILED" ]; then
        printf '## 📜 历史上的今天\n\n**%s月%s日**\n\n• 数据获取失败，请稍后重试\n\n💡 **温馨提示**：以史为鉴，可以知兴替\n' "${month}" "${day}"
        return 1
    fi

    log_info "🧩 解析 JSON 并生成 Markdown 列表..."
    local temp_file="/tmp/history_msg_$$.json"
    echo "$history_data" > "$temp_file"

    local events
    events=$(python3 << EOF
import json
import re

with open('$temp_file', 'r', encoding='utf-8') as f:
    data = json.load(f)

events = data.get('events', [])

if not events:
    print('• 暂无该日期的历史事件记录')
else:
    for i, event in enumerate(events[:5]):
        year = event.get('year', '未知')
        text = event.get('text', '无描述')
        text = re.sub(r'<[^>]+>', '', text)
        if len(text) > 80:
            text = text[:77] + '...'
        print(f'• **{year}年** - {text}')
EOF
)

    rm -f "$temp_file"

    if [ -z "$events" ]; then
        log_warning "⚠️  JSON 解析得到空结果，API 结构可能已变更"
    else
        log_info "✅ Markdown 列表生成完成，条目概览："
        while IFS= read -r line; do
            [ -n "$line" ] && log_info "   ${line}"
        done <<< "$events"
    fi

    log_info "📝 输出企微消息 Markdown..."
    printf '## 📜 历史上的今天\n\n**%s月%s日**\n\n%s\n\n💡 **数据来源**：维基百科 / Byabbe（100%%真实数据）\n' "${month}" "${day}" "${events}"

    log_success "历史事件消息生成成功（${month}月${day}日）"
    return 0
}

# 主入口
main() {
    local action="${1:-show}"
    local month_arg="${2:-}"
    local day_arg="${3:-}"

    log_info "======================================"
    log_info "🚀 历史上的今天脚本启动 (${action})"
    log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"
    if [ -n "$month_arg" ] && [ -n "$day_arg" ]; then
        log_info "🎯 动作: ${action}, 指定日期: ${month_arg}月${day_arg}日"
    else
        log_info "🎯 动作: ${action}, 日期: 今天 ($(date '+%-m月%-d日'))"
    fi

    case "$action" in
        collect)
            # collect 走全字段写入（标准列 + raw + __compact）；show/message 仍走精简读回
            if FULL_FIELDS=1 collect_to_db; then
                log_success "脚本执行完成（历史事件已写入结构化表）"
                log_info "======================================"
                exit 0
            fi
            log_error "历史上的今天 collect 失败"
            log_info "======================================"
            exit 1
            ;;
        show)
            if get_history_today "$month_arg" "$day_arg"; then
                log_success "脚本执行完成"
                log_info "======================================"
                exit 0
            else
                log_error "脚本执行失败"
                log_info "======================================"
                exit 1
            fi
            ;;
        message)
            if generate_history_message "$month_arg" "$day_arg"; then
                log_success "脚本执行完成"
                log_info "======================================"
                exit 0
            else
                log_error "脚本执行失败"
                log_info "======================================"
                exit 1
            fi
            ;;
        *)
            log_error "用法: $0 {show|message|collect} [月份] [日期]"
            log_info "命令："
            log_info "  show    - 显示历史上的今天（终端输出）"
            log_info "  message - 生成企业微信消息格式（供 daily_data_manager.sh 调用）"
            log_info "  collect - 定时抓取写入 hp_external_* 结构化表"
            log_info "示例："
            log_info "  $0 show          # 显示今天"
            log_info "  $0 show 10 1     # 显示10月1日"
            log_info "  $0 message       # 输出消息内容"
            log_info "======================================"
            exit 1
            ;;
    esac
}

main "$@"
