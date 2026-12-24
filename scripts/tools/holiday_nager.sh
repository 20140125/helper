#!/bin/bash
# ======================================
# 公共假期列表卡片
# ======================================
#
# 功能说明：
#   1. 查询指定国家/地区、指定年份的公共假期（免费公开接口，无需 API Key）
#   2. 展示日期、当地名称与英文名
#   3. 支持与其它卡片脚本一致的输出模式（card / data / json）
#   4. collect 模式：直接抓接口 → 结果写入 hp_external_*（不写 api_responses 归档），
#      一年只抓一次：目标年份已有 CN-<year> 批次时直接跳过，不再打接口
#
# 数据源：https://date.nager.at/api/v3/PublicHolidays/{year}/{countryCode}
# 说明：数据源覆盖 100+ 国家；中国法定节假日以项目内 holiday_config.sh 为准，
#       本卡片主要用于查询海外假期。source = holidays，channel = 国家-年份。
#
# 使用方式：
#   bash scripts/tools/holiday_nager.sh            # 今年 · 中国
#   bash scripts/tools/holiday_nager.sh US 2026
#   bash scripts/tools/holiday_nager.sh collect    # 定时抓取写入新结构化表
#
# 作者：智能提醒系统
# 更新：2026-12-24（collect 改为一年一次）
# ======================================

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../project_config.sh"
LOG_FILE="tools.log"
source "${PROJECT_DIR}/log_utils.sh"
source "${SCRIPT_DIR}/card_utils.sh"

OUTPUT_FILE="${CARD_OUTPUT_DIR}/holiday_nager_card.png"
SVG_FILE="/tmp/holiday_nager_card.svg"
EXTERNAL_SOURCE="holidays"

# store.sh 自带 set -euo pipefail：统一放进子 shell 调用，
# 既避免改变本脚本的 shell 选项，也不把外部数据采集模块的函数带进本脚本
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}

# 直接抓接口（collect 与 card / data 回退共用），不经过 cached_curl / api_responses
fetch_collect() {
    local country="$1" year="$2"
    local url="https://date.nager.at/api/v3/PublicHolidays/${year}/${country}"
    curl -fsS --max-time 15 "$url" 2>/dev/null
}

parse_data() {
    local data="$1"
    # FULL_FIELDS=1（collect 用）：精简对象之外补齐接口原生字段（英文名 / 国家码 /
    # 假期类型 / 是否固定 / 适用地区）+ raw（该假期完整原始对象）+ __compact。
    # 默认（0/未设）输出保持现状精简结构，card / data 行为不变。
    echo "$data" | FULL_FIELDS="${FULL_FIELDS:-0}" python3 -c '
import json, os, sys

FULL = os.environ.get("FULL_FIELDS") == "1"

try:
    doc = json.load(sys.stdin)
except Exception:
    print("[]")
    sys.exit(0)

if not isinstance(doc, list):
    print("[]")
    sys.exit(0)

out = []
for h in doc[:12]:
    local_name = h.get("localName", "") or h.get("name", "")
    compact = {
        "title": local_name,
        "subtitle": h.get("date", ""),
        "item_id": h.get("date", ""),
        "item_type": "holiday",
        "date": h.get("date", ""),
        "local": local_name,
        "name": h.get("name", ""),
    }
    if FULL:
        types = h.get("types") or []
        value_text = ", ".join(str(t) for t in types) if isinstance(types, list) else str(types)
        item = dict(compact)
        item.update({
            "subtitle": compact["subtitle"],
            "trend": None,
            "item_id": h.get("date", ""),
            "item_url": "",
            "image_url": "",
            "item_type": "holiday",
            "value_text": value_text,
            "value_num": None,
            "raw": h,
            "__compact": compact,
        })
        out.append(item)
    else:
        out.append(compact)
print(json.dumps(out, ensure_ascii=False))
'
}

# ── 年度闸门：目标年份已有该 channel 批次即认为今年抓过 ──
# external_data_read 返回最新批次的条目，slot 为 YYYY-MM-DD，前 4 位就是年份
_holiday_year_collected() {
    local rows
    rows="$(_external_data_call external_data_read "$EXTERNAL_SOURCE" "${COUNTRY}-${YEAR}")" || return 1
    printf '%s' "$rows" | YEAR="$YEAR" python3 -c '
import json, os, sys
try:
    rows = json.load(sys.stdin)
except Exception:
    sys.exit(1)
year = os.environ.get("YEAR", "")
sys.exit(0 if rows and str(rows[0].get("slot") or "").startswith(year) else 1)
'
}

# ── collect 模式：直接抓接口 → 解析 → 写 hp_external_* ──
collect_to_db() {
    local slot channel raw parsed tmp_dir manifest ch file count
    local channels=0 items=0 fail=0
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%d')"
    channel="${COUNTRY}-${YEAR}"
    # 一年抓一次：当年已有批次就跳过，避免每天重复请求 Nager.Date 与堆积同内容批次
    if _holiday_year_collected; then
        log_info "公共假期 ${YEAR} 年批次已存在，跳过（一年只抓一次）"
        printf 'source=%s channel=%s slot=%s items=0 skipped=year_collected\n' "$EXTERNAL_SOURCE" "$channel" "$slot"
        return 0
    fi
    if ! raw="$(fetch_collect "$COUNTRY" "$YEAR")" || [ -z "$raw" ]; then
        log_error "公共假期 collect 抓取失败（${COUNTRY} ${YEAR}）"
        return 1
    fi
    if ! parsed="$(FULL_FIELDS=1 parse_data "$raw")" || [ -z "$parsed" ] || [ "$parsed" = "[]" ]; then
        log_error "公共假期 collect 解析失败（${COUNTRY} ${YEAR}）"
        return 1
    fi
    if ! tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/holiday_nager.XXXXXX")"; then
        log_error "公共假期 collect 创建临时目录失败"
        return 1
    fi
    if ! manifest="$(_external_data_call external_data_split_parsed items "$parsed" "$tmp_dir")"; then
        rm -rf "$tmp_dir"
        log_error "公共假期 collect 拆分条目失败"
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
        log_error "公共假期 collect 入库失败（${fail} 个批次）"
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

    local count
    count=$(echo "$items_json" | jq 'length')
    if [ "$count" = "0" ]; then
        log_error "无假期数据（国家代码可能有误）"
        return 1
    fi

    local row_h=72
    local row_gap=10
    local start_y=195
    local h=$(( start_y + count * (row_h + row_gap) + 70 ))

    {
        svg_header "$h" "#8E24AA" "#2A0A33" "公共假期 · ${COUNTRY}" "${YEAR} 年 共 ${count} 天"

        local i=0 y=$start_y
        while [ "$i" -lt "$count" ]; do
            local d local_name
            d=$(echo "$items_json"          | jq -r ".[$i].date")
            local_name=$(echo "$items_json" | jq -r ".[$i].local")
            svg_list_row "$d" "$y" "$local_name" "" "#FFB300" "#ffffff08" "#ffffffdd" "$row_h" "#ffffff12"
            y=$((y + row_h + row_gap))
            i=$((i + 1))
        done

        svg_footer "$h" "数据来源：Nager.Date（免费公开接口）"
    } > "$SVG_FILE"

    render_card "$SVG_FILE" "$OUTPUT_FILE"
}

main() {
    # collect 模式：定时抓取写入新结构化表，不渲染卡片、不写 api_responses 归档
    if [ "${1:-}" = "collect" ]; then
        COUNTRY="${COUNTRY:-CN}"
        YEAR="${YEAR:-$(TZ=Asia/Shanghai date '+%Y')}"
        collect_to_db || exit 1
        exit 0
    fi

    # card_utils.sh 已吃掉 data / json 模式位参数，这里 $1 = 国家，$2 = 年份
    COUNTRY="${1:-CN}"
    YEAR="${2:-$(TZ=Asia/Shanghai date '+%Y')}"

    log_info "======================================"
    log_info "公共假期卡片生成启动（${COUNTRY} ${YEAR}）"
    log_info "当前时间: $(TZ=Asia/Shanghai date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    local date_str raw items_json channel
    date_str=$(get_date_str)
    channel="${COUNTRY}-${YEAR}"

    # 优先读新结构化表；读不到才直接 curl -f 抓接口（不再调用 cached_curl / 不写归档）
    if items_json="$(read_from_db "$channel")" && [ -n "$items_json" ] && [ "$items_json" != "[]" ]; then
        log_info "数据读取成功（hp_external_item）"
    else
        log_warning "新表暂无数据，回退直接 curl -f 抓取"
        raw="$(fetch_collect "$COUNTRY" "$YEAR")" || exit 1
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
