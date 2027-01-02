#!/bin/bash
# ======================================
# 空气质量监测卡片（支持指定城市）
# ======================================
#
# 功能说明：
#   1. 获取指定城市实时空气质量数据（AQI、PM2.5、PM10）
#   2. 根据 AQI 等级生成健康建议（等级阈值/配色/建议读 hp_env_config.AIR_QUALITY_LEVELS）
#   3. 生成空气质量卡片
#   4. collect 模式：直接抓接口 → 结果写入 hp_external_*（不写 api_responses 归档）
#
# 入参：
#   $1  城市名，可选；留空 = 深圳。
#       中文（上海/北京/深圳）/拼音/英文均可，由 WAQI 自动解析。
#       入参会先经 normalize_city_slug 归一化，归一化值作 channel；URL 仍用入参原样。
#
# 数据源：
#   WAQI（World Air Quality Index）。token 读 .env 的 WAQI_TOKEN，为必填项；
#   未配置时退回官方 demo token 并告警 —— demo token 对任何城市都返回同一个（上海）
#   站点的数据，会把上海 AQI 当成当前城市，只有自备 token 才准确。
#
# 使用方式：
#   bash scripts/tools/air_quality.sh                # 默认深圳
#   bash scripts/tools/air_quality.sh 上海           # 指定中文城市
#   bash scripts/tools/air_quality.sh collect        # 定时抓取写入新结构化表
#
# 作者：智能提醒系统
# 更新：2026-11-28
# ======================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../project_config.sh"
LOG_FILE="tools.log"
source "${PROJECT_DIR}/log_utils.sh"
source "${SCRIPT_DIR}/card_utils.sh"

OUTPUT_FILE="${CARD_OUTPUT_DIR}/air_quality_card.png"
SVG_FILE="/tmp/air_quality_card.svg"
EXTERNAL_SOURCE="air_quality"

# 外部数据采集通道由 tools/_common.sh 统一提供（子 shell 隔离 store.sh 的 shell 选项）
source "${SCRIPT_DIR}/_common.sh"

# 直接抓接口（collect 与 card / data 回退共用）：不再经 fetch_url_cached / cached_curl
# 入参: $1=城市（留空=shenzhen）
fetch_collect() {
    local city="${1:-shenzhen}"
    # URL 用入参原样（仅小写 + 空格转 -）
    local city_slug
    city_slug=$(printf '%s' "$city" | tr '[:upper:]' '[:lower:]' | tr ' ' '-')
    # token 优先读 .env 的 WAQI_TOKEN；未配置时退回官方 demo token 并显式告警（数据是上海站点）。
    local token="${WAQI_TOKEN:-demo}"
    if [ "$token" = "demo" ]; then
        log_warning "未配置 WAQI_TOKEN，回退官方 demo token：任何城市都返回上海站点数据，请在配置页填写真实 token"
    fi
    local url="https://api.waqi.info/feed/${city_slug}/?token=${token}"
    local result
    result="$(curl -fsS --max-time 15 "$url" \
        -H "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" \
        2>/dev/null)" || result=""

    if [ -z "$result" ] || [ "$(echo "$result" | jq -r '.status' 2>/dev/null)" != "ok" ]; then
        log_warning "WAQI API 请求失败 (city=${city_slug})，使用模拟数据"
        result='{"status":"ok","data":{"aqi":55,"iaqi":{"pm25":{"v":38},"pm10":{"v":55}}}}'
    fi

    printf '%s' "$result"
}

# 解析数据并计算等级（输出单个 JSON 对象）
parse_data() {
    local data="$1"
    local aqi pm25 pm10

    aqi=$(echo "$data" | jq -r '.data.aqi // 55')
    pm25=$(echo "$data" | jq -r '.data.iaqi.pm25.v // 38')
    pm10=$(echo "$data" | jq -r '.data.iaqi.pm10.v // 55')

    # --argjson 要求合法 JSON 数字；WAQI 偶发返回 "-"/字符串，统一回退默认值避免 jq 报错
    [[ "$aqi" =~ ^[0-9]+([.][0-9]+)?$ ]] || aqi=55

    # 等级阈值、配色与建议由 hp_env_config.AIR_QUALITY_LEVELS 提供
    if ! declare -F db_query >/dev/null 2>&1; then
        source "${PROJECT_DIR}/cache_db.sh"
    fi
    local levels_json row
    levels_json=$(db_query "SELECT env_value FROM hp_env_config WHERE env_key = 'AIR_QUALITY_LEVELS'" 2>/dev/null \
        | jq -r '.[0].env_value // empty' 2>/dev/null) || levels_json=''
    if [ -z "$levels_json" ]; then
        log_error "hp_env_config 未配置 AIR_QUALITY_LEVELS"
        return 1
    fi

    row=$(printf '%s' "$levels_json" | jq -r --argjson aqi "$aqi" \
        '[.levels[] | select(.max == null or ($aqi <= .max))][0] | [.level, .color, .bg1, .bg2, .advice] | @tsv' 2>/dev/null) || row=''
    local level color bg1 bg2 advice
    IFS=$'\t' read -r level color bg1 bg2 advice <<< "$row"
    if [ -z "$level" ]; then
        log_error "AIR_QUALITY_LEVELS 无匹配等级（aqi=${aqi}）"
        return 1
    fi

    cat <<EOF
{
  "aqi": $aqi,
  "level": "$level",
  "pm25": $pm25,
  "pm10": $pm10,
  "color": "$color",
  "bg1": "$bg1",
  "bg2": "$bg2",
  "advice": "$advice"
}
EOF
}

# ── collect 模式：直接抓接口 → 解析 → 写 hp_external_* ──
# 单条结果：extra 保留解析后的全部原生字段
collect_to_db() {
    local slot channel raw parsed tmp_file
    local city="${1:-shenzhen}"
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    channel="$(normalize_city_slug "$city")"
    if ! raw="$(fetch_collect "$city")" || [ -z "$raw" ]; then
        log_error "空气质量 collect 抓取失败（${city}）"
        return 1
    fi
    if ! parsed="$(parse_data "$raw")" || [ -z "$parsed" ]; then
        log_error "空气质量 collect 解析失败（${city}）"
        return 1
    fi
    if ! tmp_file="$(mktemp "${TMPDIR:-/tmp}/air_quality.XXXXXX.json")"; then
        log_error "空气质量 collect 创建临时文件失败"
        return 1
    fi
    if ! printf '%s' "$parsed" | RAW_JSON="$raw" FULL_FIELDS="${FULL_FIELDS:-0}" python3 -c '
import json, os, sys
d = json.load(sys.stdin)
# 默认（精简）：写库结构保持现状；FULL_FIELDS=1 时携带标准列 + raw + __compact。
# extra 保持解析后的精简对象（read_from_db 检查 aqi 并原样 json.dumps），data 输出不变。
compact = {
    "rank_no": 1,
    "title": "AQI %s" % d.get("aqi"),
    "subtitle": d.get("level"),
    "value_text": d.get("level"),
    "value_num": d.get("aqi"),
    "extra": d,
}
if os.environ.get("FULL_FIELDS") == "1":
    try:
        raw = json.loads(os.environ.get("RAW_JSON") or "{}")
    except (TypeError, ValueError):
        raw = {}
    data = raw.get("data") or {}
    city = data.get("city") or {}
    item = dict(compact)
    item.update({
        "subtitle": d.get("level"),
        "trend": None,
        "item_id": str(data.get("idx") or ""),
        "item_type": "air_quality",
        "item_url": city.get("url") or "",
        "image_url": "",
        "value_text": d.get("level"),
        "value_num": d.get("aqi"),
        "raw": raw,
        "__compact": compact,
    })
    compact = item
print(json.dumps([compact], ensure_ascii=False))
' > "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "空气质量 collect 生成条目失败"
        return 1
    fi
    if ! _external_data_call external_data_ingest "$EXTERNAL_SOURCE" "$channel" "$slot" "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "空气质量 collect 入库失败"
        return 1
    fi
    rm -f "$tmp_file"
    printf 'source=%s channel=%s slot=%s items=1\n' "$EXTERNAL_SOURCE" "$channel" "$slot"
}

# ── card / data 模式：优先读 hp_external_item，空表或失败返回非 0 触发回退 ──
read_from_db() {
    local channel="${1:-}" rows
    rows="$(_external_data_call external_data_read "$EXTERNAL_SOURCE" "$channel")" || return 1
    printf '%s' "$rows" | python3 -c '
import json, sys
try:
    rows = json.load(sys.stdin)
except Exception:
    sys.exit(1)
if not rows:
    sys.exit(1)
extra = rows[0].get("extra")
if not isinstance(extra, dict) or "aqi" not in extra:
    sys.exit(1)
print(json.dumps(extra, ensure_ascii=False))
'
}

# 生成卡片 SVG
# 入参: $1=items_json $2=date_str $3=城市展示名
generate_card() {
    local items_json="$1"
    local date_str="$2"
    local city_name="${3:-深圳}"

    # Node 负责 body：输出 2 行 AQI 大数 + 两个小格子 + 健康建议
    local body
    body=$(node -e "
const data = JSON.parse(process.argv[1]);
const body = \`
  <rect x=\"50\" y=\"200\" width=\"980\" height=\"180\" fill=\"#ffffff0a\" stroke=\"#ffffff15\" stroke-width=\"1\"/>
  <text x=\"540\" y=\"260\" font-family=\"Noto Sans CJK SC, sans-serif\" font-size=\"36\" fill=\"#ffffff99\" text-anchor=\"middle\">空气质量指数 (AQI)</text>
  <text x=\"540\" y=\"330\" font-family=\"Noto Sans CJK SC, sans-serif\" font-size=\"72\" font-weight=\"700\" fill=\"\${data.color}\" text-anchor=\"middle\">\${data.aqi}</text>
  <text x=\"540\" y=\"365\" font-family=\"Noto Sans CJK SC, sans-serif\" font-size=\"32\" fill=\"\${data.color}\" text-anchor=\"middle\">\${data.level}</text>

  <rect x=\"50\" y=\"410\" width=\"480\" height=\"100\" fill=\"#ffffff0a\" stroke=\"#ffffff15\" stroke-width=\"1\"/>
  <text x=\"290\" y=\"445\" font-family=\"Noto Sans CJK SC, sans-serif\" font-size=\"24\" fill=\"#ffffff99\" text-anchor=\"middle\">PM2.5</text>
  <text x=\"290\" y=\"485\" font-family=\"Noto Sans CJK SC, sans-serif\" font-size=\"36\" font-weight=\"600\" fill=\"#ffffffdd\" text-anchor=\"middle\">\${data.pm25} μg/m³</text>

  <rect x=\"550\" y=\"410\" width=\"480\" height=\"100\" fill=\"#ffffff0a\" stroke=\"#ffffff15\" stroke-width=\"1\"/>
  <text x=\"790\" y=\"445\" font-family=\"Noto Sans CJK SC, sans-serif\" font-size=\"24\" fill=\"#ffffff99\" text-anchor=\"middle\">PM10</text>
  <text x=\"790\" y=\"485\" font-family=\"Noto Sans CJK SC, sans-serif\" font-size=\"36\" font-weight=\"600\" fill=\"#ffffffdd\" text-anchor=\"middle\">\${data.pm10} μg/m³</text>

  <rect x=\"50\" y=\"530\" width=\"980\" height=\"120\" fill=\"#ffffff08\" stroke=\"#ffffff15\" stroke-width=\"1\"/>
  <text x=\"85\" y=\"565\" font-family=\"Noto Sans CJK SC, sans-serif\" font-size=\"24\" fill=\"#ffffff99\">健康建议</text>
  <text x=\"85\" y=\"605\" font-family=\"Noto Sans CJK SC, sans-serif\" font-size=\"22\" fill=\"#ffffffcc\">\${data.advice}</text>\`;
console.log(body);
" "$items_json")

    # 外框：高度固定 750
    local h=750
    local bg1 bg2
    bg1=$(echo "$items_json" | jq -r '.bg1')
    bg2=$(echo "$items_json" | jq -r '.bg2')

    {
        svg_header "$h" "$bg1" "$bg2" "${city_name}空气质量" "${date_str}  实时监测"
        echo "$body"
        svg_footer "$h" "数据来源：World Air Quality Index"
    } > "$SVG_FILE"

    render_card "$SVG_FILE" "$OUTPUT_FILE" 1080 750
}

main() {
    # collect 模式：定时抓取写入新结构化表，不渲染卡片、不写 api_responses 归档
    if [ "${1:-}" = "collect" ]; then
        # collect 走全字段写入（标准列 + raw + __compact）；card / data 仍走精简读回
        FULL_FIELDS=1 collect_to_db shenzhen || exit 1
        exit 0
    fi

    log_info "======================================"
    log_info "空气质量卡片生成启动"
    log_info "当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    # 0. 解析入参（$1=城市，缺省 = 深圳）
    local city="${1:-}"
    local city_name="${city:-深圳}"
    local channel
    channel="$(normalize_city_slug "${city:-shenzhen}")"
    log_info "目标城市: ${city:-深圳（默认）}"

    # 1. 获取日期字符串
    local date_str
    date_str=$(get_date_str)
    log_info "生成日期: $date_str"

    # 2. 优先读新结构化表；读不到才直接 curl -f 抓接口（不再调用缓存函数 / 不写归档）
    local raw items_json
    if items_json="$(read_from_db "$channel")" && [ -n "$items_json" ]; then
        log_info "数据读取成功（hp_external_item）"
    else
        log_warning "新表暂无数据，回退直接 curl -f 抓取"
        raw="$(fetch_collect "${city:-shenzhen}")" || exit 1
        items_json="$(parse_data "$raw")" || exit 1
    fi
    log_info "数据解析完成"

    # data / json 模式：新表读取路径不经过缓存函数的 emit_raw，这里显式暂存
    if [ "${CARD_OUTPUT_MODE:-card}" != "card" ]; then
        emit_raw "$items_json"
        flush_raw_output
    fi

    # 4. 生成卡片
    generate_card "$items_json" "$date_str" "$city_name"
    log_success "卡片生成完成: $OUTPUT_FILE"
    log_info "======================================"

    # 输出路径给调用方
    echo "$OUTPUT_FILE"
}

main "$@"
