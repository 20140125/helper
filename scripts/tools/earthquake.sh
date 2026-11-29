#!/bin/bash
# ======================================
# 全球地震速报卡片
# ======================================
#
# 功能说明：
#   1. 获取 USGS 近 24 小时地震事件（免费公开接口，无需 API Key）
#   2. 展示震级、地点、发震时刻（北京时间）
#   3. 支持与其它卡片脚本一致的输出模式（card / data / json）
#   4. collect 模式：直接抓接口 → 结果写入 hp_external_*（不写 api_responses 归档）
#
# 数据源：https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson
#
# 使用方式：
#   bash scripts/tools/earthquake.sh
#   bash scripts/tools/earthquake.sh collect      # 定时抓取写入新结构化表
#
# 作者：智能提醒系统
# 更新：2026-11-28
# ======================================

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../project_config.sh"
LOG_FILE="${SCRIPT_DIR}/tools.log"
source "${PROJECT_DIR}/log_utils.sh"
source "${SCRIPT_DIR}/card_utils.sh"

OUTPUT_FILE="${CARD_OUTPUT_DIR}/earthquake_card.png"
SVG_FILE="/tmp/earthquake_card.svg"
EXTERNAL_SOURCE="earthquake"

# store.sh 自带 set -euo pipefail：统一放进子 shell 调用，
# 既避免改变本脚本的 shell 选项，也不把旧缓存库的函数带进本脚本
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}

# 直接抓接口（collect 与 card / data 回退共用），不经过 cached_curl / api_responses
fetch_collect() {
    local url="https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson"
    curl -fsS --max-time 15 "$url" 2>/dev/null
}

parse_data() {
    local data="$1"
    # FULL_FIELDS=1（collect 用）：精简对象之外补齐接口原生字段（事件 ID / USGS 详情页 /
    # 震源坐标所在的完整 feature / 类型 / 官方标题）+ raw + __compact。
    # 默认（0/未设）输出保持现状精简结构，card / data 行为不变。
    echo "$data" | FULL_FIELDS="${FULL_FIELDS:-0}" python3 -c '
import json, os, sys
from datetime import datetime, timezone, timedelta

FULL = os.environ.get("FULL_FIELDS") == "1"

try:
    doc = json.load(sys.stdin)
except Exception:
    print("[]")
    sys.exit(0)

features = doc.get("features", []) if isinstance(doc, dict) else []
tz = timezone(timedelta(hours=8))

rows = []
for f in features:
    p = f.get("properties") or {}
    mag = p.get("mag")
    place = p.get("place") or "-"
    ts = p.get("time")
    if ts is None:
        continue
    t = datetime.fromtimestamp(ts / 1000, tz).strftime("%m-%d %H:%M")
    mag_val = mag if mag is not None else 0.0
    compact = {
        "title": place,
        "value_text": "M%s" % mag_val,
        "value_num": mag_val,
        "mag": mag_val,
        "place": place,
        "time": t,
    }
    if FULL:
        item = dict(compact)
        item.update({
            "subtitle": p.get("title") or "",
            "trend": None,
            "item_id": str(f.get("id") or p.get("code") or ""),
            "item_url": p.get("url") or "",
            "image_url": "",
            "item_type": p.get("type") or "earthquake",
            "value_text": compact["value_text"],
            "value_num": mag_val,
            "raw": f,
            "__compact": compact,
        })
        rows.append(item)
    else:
        rows.append(compact)

# 按震级降序，取前 10 条
rows.sort(key=lambda r: r["mag"], reverse=True)
print(json.dumps(rows[:10], ensure_ascii=False))
'
}

# ── collect 模式：直接抓接口 → 解析 → 写 hp_external_* ──
collect_to_db() {
    local slot raw parsed tmp_dir manifest ch file count
    local channels=0 items=0 fail=0
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    if ! raw="$(fetch_collect)" || [ -z "$raw" ]; then
        log_error "地震数据 collect 抓取失败"
        return 1
    fi
    if ! parsed="$(FULL_FIELDS=1 parse_data "$raw")" || [ -z "$parsed" ]; then
        log_error "地震数据 collect 解析失败"
        return 1
    fi
    # 无地震也是有效结果：空数组同样写一条空批次（item_count=0）
    if ! tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/earthquake.XXXXXX")"; then
        log_error "地震数据 collect 创建临时目录失败"
        return 1
    fi
    if [ "$parsed" = "[]" ]; then
        printf '[]' > "${tmp_dir}/items.json"
        manifest="|${tmp_dir}/items.json|0"
    elif ! manifest="$(_external_data_call external_data_split_parsed items "$parsed" "$tmp_dir")"; then
        rm -rf "$tmp_dir"
        log_error "地震数据 collect 拆分条目失败"
        return 1
    fi
    while IFS='|' read -r ch file count; do
        [ -n "$file" ] || continue
        channels=$((channels + 1))
        items=$((items + ${count:-0}))
        if ! _external_data_call external_data_ingest "$EXTERNAL_SOURCE" "$ch" "$slot" "$file"; then
            fail=$((fail + 1))
        fi
    done <<< "$manifest"
    rm -rf "$tmp_dir"
    if [ "$fail" -gt 0 ] || [ "$channels" -eq 0 ]; then
        log_error "地震数据 collect 入库失败（${fail} 个批次）"
        return 1
    fi
    printf 'source=%s slot=%s items=%s\n' "$EXTERNAL_SOURCE" "$slot" "$items"
}

# ── card / data 模式：优先读 hp_external_item，空表或失败返回非 0 触发回退 ──
read_from_db() {
    local rows
    rows="$(_external_data_call external_data_read "$EXTERNAL_SOURCE" "")" || return 1
    printf '%s' "$rows" | _external_data_call external_data_assemble items
}

generate_card() {
    local items_json="$1"
    local date_str="$2"

    local count
    count=$(echo "$items_json" | jq 'length')
    if [ "$count" = "0" ]; then
        # 无地震也是有效结果：出一张"暂无记录"的卡片，而不是失败
        count=1
        local empty=1
    fi

    local row_h=72
    local row_gap=10
    local start_y=195
    local h=$(( start_y + count * (row_h + row_gap) + 70 ))

    {
        svg_header "$h" "#455A64" "#101820" "全球地震速报" "${date_str}  近 24 小时"

        if [ -n "${empty:-}" ]; then
            svg_list_row "--" "$start_y" "近 24 小时无显著地震记录" "" "#ffffff99" "#ffffff08" "#ffffff99" "$row_h" "#ffffff12"
        else
            local i=0 y=$start_y
            while [ "$i" -lt "$count" ]; do
                local mag place time color
                mag=$(echo "$items_json"   | jq -r ".[$i].mag")
                place=$(echo "$items_json" | jq -r ".[$i].place")
                time=$(echo "$items_json"  | jq -r ".[$i].time")

                # 震级配色：>=6 红、>=4.5 橙、其余绿
                local is_big
                is_big=$(python3 -c "print('1' if $mag >= 6 else ('2' if $mag >= 4.5 else '3'))")
                case "$is_big" in
                    1) color="#FF5252" ;;
                    2) color="#FF9800" ;;
                    *) color="#4CAF50" ;;
                esac

                svg_list_row "M${mag}" "$y" "$place" "$time" "$color" "#ffffff08" "#ffffffdd" "$row_h" "#ffffff12"
                y=$((y + row_h + row_gap))
                i=$((i + 1))
            done
        fi

        svg_footer "$h" "数据来源：USGS（美国地质调查局）"
    } > "$SVG_FILE"

    render_card "$SVG_FILE" "$OUTPUT_FILE"
}

main() {
    # collect 模式：定时抓取写入新结构化表，不渲染卡片、不写 api_responses 归档
    if [ "${1:-}" = "collect" ]; then
        collect_to_db || exit 1
        exit 0
    fi

    log_info "======================================"
    log_info "全球地震速报卡片生成启动"
    log_info "当前时间: $(TZ=Asia/Shanghai date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    local date_str raw items_json
    date_str=$(get_date_str)

    # 优先读新结构化表；读不到才直接 curl -f 抓接口（不再调用 cached_curl / 不写归档）
    if items_json="$(read_from_db)" && [ -n "$items_json" ] && [ "$items_json" != "[]" ]; then
        log_info "数据读取成功（hp_external_item）"
    else
        log_warning "新表暂无数据，回退直接 curl -f 抓取"
        raw="$(fetch_collect)" || exit 1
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
