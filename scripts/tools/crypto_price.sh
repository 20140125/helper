#!/bin/bash
# ======================================
# 加密货币行情卡片
# ======================================
#
# 功能说明：
#   1. 获取主流币种（BTC/ETH/SOL/XRP/BNB/DOGE）的人民币与美元价格
#   2. 展示 24 小时涨跌幅，涨红跌绿
#   3. 支持与其它卡片脚本一致的输出模式（card / data / json）
#   4. collect 模式：直接抓接口 → 结果写入 hp_external_*（不写 api_responses 归档）
#
# 数据源：CoinGecko 公开接口（免费、无需 API Key）
# 说明：价格随时变动，slot 按小时分槽，避免展示一小时前的旧价
#
# 使用方式：
#   bash scripts/tools/crypto_price.sh
#   bash scripts/tools/crypto_price.sh collect      # 定时抓取写入新结构化表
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

OUTPUT_FILE="${CARD_OUTPUT_DIR}/crypto_price_card.png"
SVG_FILE="/tmp/crypto_price_card.svg"
EXTERNAL_SOURCE="crypto_price"

# store.sh 自带 set -euo pipefail：统一放进子 shell 调用，
# 既避免改变本脚本的 shell 选项，也不把旧缓存库的函数带进本脚本
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}

# 直接抓接口（collect 与 card / data 回退共用），不经过 cached_curl / api_responses
fetch_collect() {
    local ids="bitcoin,ethereum,solana,ripple,binancecoin,dogecoin"
    local url="https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=cny,usd&include_24hr_change=true"
    curl -fsS --max-time 15 "$url" -H "Accept: application/json" 2>/dev/null
}

parse_data() {
    local data="$1"
    # FULL_FIELDS=1（collect 用）：精简对象之外补齐接口原生字段（币种 ID / 美元价 /
    # 24h 涨跌方向 / 币种主页）+ raw（该币种完整原始对象）+ __compact（精简快照，
    # store.sh 的 external_data_assemble 据此把 card/data 还原成精简结构）。
    # 默认（0/未设）输出保持现状精简结构，card / data 行为不变。
    echo "$data" | FULL_FIELDS="${FULL_FIELDS:-0}" python3 -c '
import json, os, sys

FULL = os.environ.get("FULL_FIELDS") == "1"

NAMES = [
    ("bitcoin", "比特币 BTC"),
    ("ethereum", "以太坊 ETH"),
    ("solana", "索拉纳 SOL"),
    ("ripple", "瑞波币 XRP"),
    ("binancecoin", "币安币 BNB"),
    ("dogecoin", "狗狗币 DOGE"),
]

def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None

try:
    doc = json.load(sys.stdin)
except Exception:
    print("[]")
    sys.exit(0)

out = []
for key, label in NAMES:
    v = doc.get(key)
    if not isinstance(v, dict):
        continue
    cny = v.get("cny")
    usd = v.get("usd")
    change = v.get("cny_24h_change")
    compact = {
        "title": label,
        "name": label,
        "cny": cny,
        "usd": usd,
        "change": change,
        "value_text": "¥%s" % cny,
        "value_num": cny,
    }
    if FULL:
        item = dict(compact)
        chg = num(change)
        item.update({
            "subtitle": ("≈ $%s USD" % usd) if usd is not None else "",
            "trend": (1 if chg > 0 else (-1 if chg < 0 else 0)) if chg is not None else None,
            "item_id": key,
            "item_url": "https://www.coingecko.com/en/coins/%s" % key,
            "image_url": "",
            "item_type": "crypto",
            "value_text": compact["value_text"],
            "value_num": num(cny),
            "raw": v,
            "__compact": compact,
        })
        out.append(item)
    else:
        out.append(compact)
print(json.dumps(out, ensure_ascii=False))
'
}

# ── collect 模式：直接抓接口 → 解析 → 写 hp_external_* ──
collect_to_db() {
    local slot raw parsed tmp_dir manifest ch file count
    local channels=0 items=0 fail=0
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    if ! raw="$(fetch_collect)" || [ -z "$raw" ]; then
        log_error "加密货币行情 collect 抓取失败"
        return 1
    fi
    if ! parsed="$(FULL_FIELDS=1 parse_data "$raw")" || [ -z "$parsed" ] || [ "$parsed" = "[]" ]; then
        log_error "加密货币行情 collect 解析失败"
        return 1
    fi
    if ! tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/crypto_price.XXXXXX")"; then
        log_error "加密货币行情 collect 创建临时目录失败"
        return 1
    fi
    if ! manifest="$(_external_data_call external_data_split_parsed items "$parsed" "$tmp_dir")"; then
        rm -rf "$tmp_dir"
        log_error "加密货币行情 collect 拆分条目失败"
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
        log_error "加密货币行情 collect 入库失败（${fail} 个批次）"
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

    local rows_json
    rows_json=$(node -e "
const items = JSON.parse(process.argv[1]);
const fmt = (v) => {
  if (v == null) return '-';
  return v >= 1000
    ? Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 })
    : Number(v).toFixed(2);
};
const out = items.map((it) => ({
  name: it.name,
  price: '¥' + fmt(it.cny) + '  /  $' + fmt(it.usd),
  change: it.change == null ? '' : (it.change >= 0 ? '+' : '') + Number(it.change).toFixed(2) + '%',
  up: it.change != null && it.change >= 0,
}));
console.log(JSON.stringify(out));
" "$items_json")

    local count
    count=$(echo "$rows_json" | jq 'length')
    if [ "$count" = "0" ]; then
        log_error "加密货币行情为空"
        return 1
    fi

    local row_h=72
    local row_gap=10
    local start_y=195
    local h=$(( start_y + count * (row_h + row_gap) + 70 ))

    {
        svg_header "$h" "#F7931A" "#3A2200" "加密货币行情" "${date_str}  24小时涨跌幅"

        local i=0 y=$start_y
        while [ "$i" -lt "$count" ]; do
            local name price change up color
            name=$(echo "$rows_json"   | jq -r ".[$i].name")
            price=$(echo "$rows_json"  | jq -r ".[$i].price")
            change=$(echo "$rows_json" | jq -r ".[$i].change")
            up=$(echo "$rows_json"     | jq -r ".[$i].up")
            if [ "$up" = "true" ]; then color="#FF5252"; else color="#4CAF50"; fi

            svg_list_row "$name" "$y" "$price" "$change" "$color" "#ffffff08" "#ffffffdd" "$row_h" "#ffffff12"
            y=$((y + row_h + row_gap))
            i=$((i + 1))
        done

        svg_footer "$h" "数据来源：CoinGecko（免费公开接口）"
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
    log_info "加密货币行情卡片生成启动"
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
