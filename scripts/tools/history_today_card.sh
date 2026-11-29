#!/bin/bash
# ======================================
# 历史上的今天 卡片
# ======================================
#
# 功能说明：
#   1. 抓取维基百科「历史上的今天」事件（指定月日，默认今天）
#   2. 展示年份 + 事件摘要（去 HTML 标签），生成列表卡片
#   3. 支持与其它卡片脚本一致的输出模式（card / data / json）
#   4. collect 模式：直接抓接口 → 结果写入 hp_external_*（不写 api_responses 归档）
#
# 说明：source = history_today，channel = MM-DD（按月日区分），
#       与 scripts/history_today.sh 共用同一份结构化数据。
#
# 使用方式：
#   bash scripts/tools/history_today_card.sh            # 今天
#   bash scripts/tools/history_today_card.sh 10 1       # 10月1日
#   bash scripts/tools/history_today_card.sh collect    # 定时抓取写入新结构化表
#
# 作者：智能提醒系统
# 更新：2026-11-28
# ======================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../project_config.sh"
LOG_FILE="${SCRIPT_DIR}/tools.log"
source "${PROJECT_DIR}/log_utils.sh"
source "${SCRIPT_DIR}/card_utils.sh"

OUTPUT_FILE="${CARD_OUTPUT_DIR}/history_today_card.png"
SVG_FILE="/tmp/history_today_card.svg"
EXTERNAL_SOURCE="history_today"

# store.sh 自带 set -euo pipefail：统一放进子 shell 调用，
# 既避免改变本脚本的 shell 选项，也不把旧缓存库的函数带进本脚本
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}

# 月日 → channel，与 collect / show 保持一致
history_channel() {
    local month="${1:-$(TZ=Asia/Shanghai date '+%-m')}"
    local day="${2:-$(TZ=Asia/Shanghai date '+%-d')}"
    printf '%02d-%02d' "$month" "$day"
}

# 直接抓接口（collect 与 card / data 回退共用），不经过 cached_curl / api_responses
fetch_collect() {
    local month="$1" day="$2" mm dd url
    mm=$(printf "%02d" "$month")
    dd=$(printf "%02d" "$day")
    url="https://zh.wikipedia.org/api/rest_v1/feed/onthisday/events/${mm}/${dd}"
    curl -fsS --max-time 15 "$url" -H "User-Agent: MorningReminder/1.0" 2>/dev/null
}

parse_data() {
    local data="$1"
    # FULL_FIELDS=1（collect 用）：精简对象之外补齐接口原生字段（维基条目链接 /
    # 缩略图 / pageid / 条目摘要）+ raw（该事件完整原始对象）+ __compact。
    # 默认（0/未设）输出保持现状精简结构，card / data 行为不变。
    echo "$data" | FULL_FIELDS="${FULL_FIELDS:-0}" python3 -c '
import json, os, re, sys

FULL = os.environ.get("FULL_FIELDS") == "1"

try:
    doc = json.load(sys.stdin)
except Exception:
    print("[]")
    sys.exit(0)
events = doc.get("events", []) if isinstance(doc, dict) else []
out = []
for ev in events:
    year = str(ev.get("year", "")).strip()
    text = re.sub(r"<[^>]+>", "", str(ev.get("text", "")).strip())
    if not year or not text:
        continue
    compact = {
        "title": text,
        "subtitle": year + "年",
        "item_type": "event",
        "year": year,
        "text": text,
    }
    if FULL:
        pages = ev.get("pages") or []
        p = pages[0] if pages and isinstance(pages[0], dict) else {}
        thumb = p.get("thumbnail") or {}
        orig = p.get("originalimage") or {}
        urls = p.get("content_urls") or {}
        desktop = urls.get("desktop") or {}
        try:
            value_num = int(year)
        except (TypeError, ValueError):
            value_num = None
        item = dict(compact)
        item.update({
            "subtitle": compact["subtitle"],
            "trend": None,
            "item_id": str(p.get("pageid") or year),
            "item_url": desktop.get("page") or p.get("content_urls", {}).get("mobile", {}).get("page") or "",
            "image_url": thumb.get("source") or orig.get("source") or "",
            "item_type": "event",
            "value_text": year + "年",
            "value_num": value_num,
            "raw": ev,
            "__compact": compact,
        })
        out.append(item)
    else:
        out.append(compact)
    if len(out) >= 10:
        break
print(json.dumps(out, ensure_ascii=False))
'
}

# ── collect 模式：直接抓接口 → 解析 → 写 hp_external_* ──
collect_to_db() {
    local slot channel raw parsed tmp_dir manifest ch file count
    local channels=0 items=0 fail=0
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%d')"
    channel="$(history_channel)"
    if ! raw="$(fetch_collect "$(TZ=Asia/Shanghai date '+%-m')" "$(TZ=Asia/Shanghai date '+%-d')")" || [ -z "$raw" ]; then
        log_error "历史上的今天 collect 抓取失败"
        return 1
    fi
    if ! parsed="$(FULL_FIELDS=1 parse_data "$raw")" || [ -z "$parsed" ] || [ "$parsed" = "[]" ]; then
        log_error "历史上的今天 collect 解析失败"
        return 1
    fi
    if ! tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/history_today_card.XXXXXX")"; then
        log_error "历史上的今天 collect 创建临时目录失败"
        return 1
    fi
    if ! manifest="$(_external_data_call external_data_split_parsed items "$parsed" "$tmp_dir")"; then
        rm -rf "$tmp_dir"
        log_error "历史上的今天 collect 拆分条目失败"
        return 1
    fi
    while IFS='|' read -r ch file count; do
        [ -n "$file" ] || continue
        channels=$((channels + 1))
        items=$((items + ${count:-0}))
        if ! _external_data_call external_data_ingest "$EXTERNAL_SOURCE" "$channel" "$slot" "$file"; then
            fail=$((fail + 1))
        fi
    done <<< "$manifest"
    rm -rf "$tmp_dir"
    if [ "$fail" -gt 0 ] || [ "$channels" -eq 0 ]; then
        log_error "历史上的今天 collect 入库失败（${fail} 个批次）"
        return 1
    fi
    printf 'source=%s channel=%s slot=%s items=%s\n' "$EXTERNAL_SOURCE" "$channel" "$slot" "$items"
}

# ── card / data 模式：优先读 hp_external_item，空表或失败返回非 0 触发回退 ──
read_from_db() {
    local channel="${1:-}" rows
    rows="$(_external_data_call external_data_read "$EXTERNAL_SOURCE" "$channel")" || return 1
    printf '%s' "$rows" | _external_data_call external_data_assemble items
}

generate_card() {
    local items_json="$1"
    local date_str="$2"

    local rows_json
    rows_json=$(node -e "
const items = JSON.parse(process.argv[1]);
function trunc(s, n) { return s && s.length > n ? s.slice(0, n) + '...' : (s || ''); }
const out = items.map((it) => ({ year: it.year, title: trunc(it.text, 30) }));
console.log(JSON.stringify(out));
" "$items_json")

    local count
    count=$(echo "$rows_json" | jq 'length')
    if [ "$count" = "0" ]; then
        log_error "历史上的今天没有可展示的事件"
        return 1
    fi

    local row_h=72
    local row_gap=10
    local start_y=195
    local h=$(( start_y + count * (row_h + row_gap) + 70 ))

    {
        svg_header "$h" "#37474F" "#101820" "历史上的今天" "${date_str}  维基百科"

        local i=0 y=$start_y
        while [ "$i" -lt "$count" ]; do
            local year title
            year=$(echo "$rows_json"  | jq -r ".[$i].year")
            title=$(echo "$rows_json" | jq -r ".[$i].title")
            svg_list_row "$year" "$y" "$title" "" "#FFB300" "#ffffff08" "#ffffffdd" "$row_h" "#ffffff12"
            y=$((y + row_h + row_gap))
            i=$((i + 1))
        done

        svg_footer "$h" "数据来源：维基百科"
    } > "$SVG_FILE"

    render_card "$SVG_FILE" "$OUTPUT_FILE"
}

main() {
    # collect 模式：定时抓取写入新结构化表，不渲染卡片、不写 api_responses 归档
    if [ "${1:-}" = "collect" ]; then
        collect_to_db || exit 1
        exit 0
    fi

    # $1 = 月，$2 = 日（可空）；card_utils.sh 已吃掉 data / json 模式位参数
    [ "${1:-}" = "card" ] && shift
    local month="${1:-$(TZ=Asia/Shanghai date '+%-m')}"
    local day="${2:-$(TZ=Asia/Shanghai date '+%-d')}"
    local channel
    channel="$(history_channel "$month" "$day")"

    log_info "======================================"
    log_info "历史上的今天 卡片生成启动（${month}月${day}日）"
    log_info "当前时间: $(TZ=Asia/Shanghai date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    local date_str raw items_json
    date_str=$(get_date_str)

    # 优先读新结构化表；读不到才直接 curl -f 抓接口（不再调用 cached_curl / 不写归档）
    if items_json="$(read_from_db "$channel")" && [ -n "$items_json" ] && [ "$items_json" != "[]" ]; then
        log_info "数据读取成功（hp_external_item）"
    else
        log_warning "新表暂无数据，回退直接 curl -f 抓取"
        raw="$(fetch_collect "$month" "$day")" || exit 1
        items_json="$(parse_data "$raw")" || exit 1
    fi
    log_info "数据解析完成"

    # data / json 模式：新表读取路径不经过 cached_curl 的 emit_raw，这里显式暂存
    if [ "${CARD_OUTPUT_MODE:-card}" != "card" ]; then
        emit_raw "$items_json"
        flush_raw_output
    fi

    generate_card "$items_json" "$date_str"
    log_success "卡片生成完成: $OUTPUT_FILE"
    log_info "======================================"

    echo "$OUTPUT_FILE"
}

main "$@"
