#!/bin/bash
# ======================================
# 今日汇率卡片（支持指定基准货币）
# ======================================
#
# 功能说明：
#   1. 获取实时汇率数据（基于指定基准货币，默认 USD）
#   2. 计算主要货币对人民币（或指定货币）的汇率
#   3. 生成今日汇率卡片
#
# 数据源：https://open.er-api.com/v6/latest/<BASE>（ExchangeRate-API v6 免费端点）
#   - 旧端点 api.exchangerate-api.com/v4 已返回 WARNING_UPGRADE_TO_V6，且只给 2 位有效小数
#   - v6 给 6 位小数，交叉汇率（EUR/GBP 兑 CNY）算出来更准
#
# 入参：
#   $1  基准货币代码（ISO 4217），可选；留空 = USD。
#       例如：USD/EUR/GBP/JPY/HKD/CNY 等。会自动转大写。
#
# 使用方式：
#   bash scripts/tools/exchange_rate.sh         # 默认 USD
#   bash scripts/tools/exchange_rate.sh EUR     # 以欧元为基准
#   bash scripts/tools/exchange_rate.sh cny     # 以人民币为基准（小写也兼容）
#   bash scripts/tools/exchange_rate.sh collect # 定时抓取写入新结构化表（不归档）
# 说明：card / data 优先读 hp_external_item；新表为空才回退直接 curl -f 抓接口。
#
# 作者：智能提醒系统
# 更新：2026-10-14
# ======================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../project_config.sh"
LOG_FILE="${SCRIPT_DIR}/tools.log"
source "${PROJECT_DIR}/log_utils.sh"
source "${SCRIPT_DIR}/card_utils.sh"

OUTPUT_FILE="${CARD_OUTPUT_DIR}/exchange_rate_card.png"
SVG_FILE="/tmp/exchange_rate_card.svg"
EXTERNAL_SOURCE="exchange_rate"

# store.sh 自带 set -euo pipefail：统一放进子 shell 调用，
# 既避免改变本脚本的 shell 选项，也不把旧缓存库的函数带进本脚本
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}

# 直接抓接口（collect 与 card / data 回退共用），不经过 fetch_url_cached / api_responses
# 入参: $1=基准货币（留空 = USD）
fetch_collect() {
    local base="${1:-USD}"
    base=$(printf '%s' "$base" | tr '[:lower:]' '[:upper:]')
    local url="https://open.er-api.com/v6/latest/${base}"
    local result="" attempt=1 max_attempts=3 retry_sleep=2
    while [ "$attempt" -le "$max_attempts" ]; do
        if result="$(curl -fsS --max-time "${CARD_CURL_TIMEOUT:-10}" "$url" \
            -H "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" \
            -H "Accept: application/json" 2>/dev/null)" && [ -n "$result" ]; then
            break
        fi
        result=""
        attempt=$((attempt + 1))
        if [ "$attempt" -le "$max_attempts" ]; then
            sleep "$retry_sleep"
        fi
    done
    if [ -z "$result" ]; then
        log_error "汇率数据获取失败 (base=${base})"
        return 1
    fi
    printf '%s' "$result"
}

# 原始响应 → 卡片展示用的结构化对象
parse_data() {
    local result="$1" base="$2"

    # v6 契约校验：result 必须为 success 且 rates 为对象
    # 否则限流/错误页会被当正常数据刷出空汇率
    local api_result
    api_result=$(echo "$result" | jq -r '.result // empty')
    if [ "$api_result" != "success" ] || [ -z "$(echo "$result" | jq -r '.rates // empty')" ]; then
        log_error "汇率数据异常 (base=${base}, result=${api_result:-<空>})"
        return 1
    fi

    # 根据基准货币动态选择展示对：
    #   - 基准非 CNY → 展示 base→主流货币（CNY/HKD/JPY 等）+ 两个交叉对（EUR/GBP 兑 CNY）
    #   - 基准为 CNY → 展示 CNY→主流外币（USD/EUR/GBP/JPY/HKD）
    local items_json
    if [ "$base" = "CNY" ]; then
        items_json=$(echo "$result" | jq --arg base "$base" '{
            base: $base,
            rates: .rates,
            pairs: [
                {name: "CNY/USD", rate: .rates.USD},
                {name: "CNY/EUR", rate: .rates.EUR},
                {name: "CNY/GBP", rate: .rates.GBP},
                {name: "CNY/JPY", rate: .rates.JPY},
                {name: "CNY/HKD", rate: .rates.HKD}
            ]
        }')
    else
        items_json=$(echo "$result" | jq --arg base "$base" '{
            base: $base,
            rates: .rates,
            pairs: [
                {name: ($base + "/CNY"), rate: .rates.CNY},
                {name: ($base + "/HKD"), rate: .rates.HKD},
                {name: ($base + "/JPY"), rate: .rates.JPY},
                {name: "EUR/CNY", rate: (if .rates.EUR and .rates.EUR > 0 then (.rates.CNY / .rates.EUR) else null end)},
                {name: "GBP/CNY", rate: (if .rates.GBP and .rates.GBP > 0 then (.rates.CNY / .rates.GBP) else null end)}
            ]
        }')
    fi

    echo "$items_json"
}

# ── collect 模式：直接抓接口 → 解析 → 写 hp_external_* ──
# 单条结果：把解析后的完整对象放进 extra，channel 固定空串
collect_to_db() {
    local slot raw parsed tmp_file base="USD"
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    if ! raw="$(fetch_collect "$base")" || [ -z "$raw" ]; then
        log_error "汇率 collect 抓取失败"
        return 1
    fi
    if ! parsed="$(parse_data "$raw" "$base")" || [ -z "$parsed" ]; then
        log_error "汇率 collect 解析失败"
        return 1
    fi
    if ! tmp_file="$(mktemp "${TMPDIR:-/tmp}/exchange_rate.XXXXXX.json")"; then
        log_error "汇率 collect 创建临时文件失败"
        return 1
    fi
    if ! printf '%s' "$parsed" | RAW_JSON="$raw" FULL_FIELDS="${FULL_FIELDS:-0}" python3 -c '
import json, os, sys
d = json.load(sys.stdin)
# 默认（精简）：写库结构保持现状；FULL_FIELDS=1 时携带标准列 + raw + __compact。
# extra 保持解析后的精简对象（read_from_db 检查 pairs / base 并原样 json.dumps），data 输出不变。
compact = {
    "rank_no": 1,
    "title": "汇率 %s" % d.get("base"),
    "value_text": d.get("base"),
    "extra": d,
}
if os.environ.get("FULL_FIELDS") == "1":
    try:
        raw = json.loads(os.environ.get("RAW_JSON") or "{}")
    except (TypeError, ValueError):
        raw = {}
    rates = d.get("rates") or {}
    # 主展示汇率：基准非 CNY 取 CNY，基准 CNY 取 USD
    main_rate = rates.get("CNY") if d.get("base") != "CNY" else rates.get("USD")
    try:
        value_num = float(main_rate) if main_rate is not None else None
    except (TypeError, ValueError):
        value_num = None
    item = dict(compact)
    item.update({
        "subtitle": raw.get("time_last_update_utc") or "",
        "trend": None,
        "item_id": str(raw.get("base_code") or d.get("base") or ""),
        "item_type": "exchange_rate",
        "item_url": raw.get("documentation") or raw.get("provider") or "",
        "image_url": "",
        "value_text": d.get("base"),
        "value_num": value_num,
        "raw": raw,
        "__compact": compact,
    })
    compact = item
print(json.dumps([compact], ensure_ascii=False))
' > "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "汇率 collect 生成条目失败"
        return 1
    fi
    if ! _external_data_call external_data_ingest "$EXTERNAL_SOURCE" "" "$slot" "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "汇率 collect 入库失败"
        return 1
    fi
    rm -f "$tmp_file"
    printf 'source=%s slot=%s items=1\n' "$EXTERNAL_SOURCE" "$slot"
}

# ── card / data 模式：优先读 hp_external_item，空表 / 基准货币不符返回非 0 触发回退 ──
read_from_db() {
    local base="${1:-USD}" rows
    rows="$(_external_data_call external_data_read "$EXTERNAL_SOURCE" "")" || return 1
    printf '%s' "$rows" | BASE="$base" python3 -c '
import json, os, sys
try:
    rows = json.load(sys.stdin)
except Exception:
    sys.exit(1)
if not rows:
    sys.exit(1)
extra = rows[0].get("extra")
if not isinstance(extra, dict) or "pairs" not in extra:
    sys.exit(1)
# collect 只入库默认基准（USD）；用户指定其它基准时回退直接 curl -f
if str(extra.get("base") or "USD").upper() != os.environ.get("BASE", "USD").upper():
    sys.exit(1)
print(json.dumps(extra, ensure_ascii=False))
'
}

generate_card() {
    local items_json="$1"
    local date_str="$2"
    local base="${3:-USD}"

    local rows_json
    rows_json=$(node -e "
const data = JSON.parse(process.argv[1]);
const items = data.pairs;
const out = items.map((item) => ({
    name: item.name,
    // rate 为 null（基准货币缺对应汇率）时展示 '—'，避免 NaN 刷屏
    rate: (item.rate == null) ? '—' : Number(item.rate).toFixed(4),
}));
console.log(JSON.stringify(out));
" "$items_json")

    local count; count=$(echo "$rows_json" | jq 'length')
    local row_h=78 row_gap=14 start_y=195
    local h=$(( start_y + count * (row_h + row_gap) + 70 ))

    {
        svg_header "$h" "#1A2840" "#0D1628" "今日汇率（基准 ${base}）" "${date_str}  实时汇率"

        local i=0 y=$start_y
        while [ "$i" -lt "$count" ]; do
            local name rate
            name=$(echo "$rows_json" | jq -r ".[$i].name")
            rate=$(echo "$rows_json" | jq -r ".[$i].rate")
            # 汇率卡：name 当标题（无序号）、rate 当右侧文字、绿色、字号在默认基础上无需调整
            svg_list_row "" "$y" "$name" "$rate" "#4CAF50"
            y=$((y + row_h + row_gap))
            i=$((i + 1))
        done

        svg_footer "$h" "数据来源：ExchangeRate-API v6"
    } > "$SVG_FILE"

    render_card "$SVG_FILE" "$OUTPUT_FILE"
}

main() {
    # collect 模式：定时抓取写入新结构化表，不渲染卡片、不写 api_responses 归档
    if [ "${1:-}" = "collect" ]; then
        # collect 走全字段写入（标准列 + raw + __compact）；card / data 仍走精简读回
        FULL_FIELDS=1 collect_to_db || exit 1
        exit 0
    fi

    log_info "======================================"
    log_info "今日汇率卡片生成启动"
    log_info "当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    # 0. 解析入参（$1=基准货币，缺省 = USD）
    local base="${1:-}"
    base=$(echo "${base:-USD}" | tr '[:lower:]' '[:upper:]')
    log_info "基准货币: ${base}"

    local date_str
    date_str=$(get_date_str)

    # 优先读新结构化表；读不到才直接 curl -f 抓接口（不再调用缓存函数 / 不写归档）
    local raw items_json
    if items_json="$(read_from_db "$base")" && [ -n "$items_json" ]; then
        log_info "数据读取成功（hp_external_item）"
    else
        log_warning "新表暂无数据，回退直接 curl -f 抓取"
        raw="$(fetch_collect "$base")" || exit 1
        items_json="$(parse_data "$raw" "$base")" || exit 1
    fi
    log_info "数据解析完成"

    # data / json 模式：新表读取路径不经过缓存函数的 emit_raw，这里显式暂存
    if [ "${CARD_OUTPUT_MODE:-card}" != "card" ]; then
        emit_raw "$items_json"
        flush_raw_output
    fi

    generate_card "$items_json" "$date_str" "$base"

    log_success "卡片生成完成: $OUTPUT_FILE"
    log_info "======================================"
    echo "$OUTPUT_FILE"
}

main "$@"
