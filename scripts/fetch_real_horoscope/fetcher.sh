#!/bin/bash
# ======================================
# fetch_real_horoscope - 抓取器子模块（聚合数据星座运势 API）
# ======================================
# 由主脚本 fetch_real_horoscope.sh source 加载；也可独立执行 collect
# 不设置 SCRIPT_DIR / LOG_FILE（由主脚本统一管理）
# 依赖：log_utils / external_data/store.sh / JUHE_API_KEY / python3
#       同目录的 renderer.sh / period.sh 由主脚本统一 source（独立 collect 时自行加载）
#
# 数据源切换（替代原来的「每星座一条 KV + 5 周期数组」归档）：
#   - collect_horoscope：直接 curl -f 抓接口 → 最终结果写 hp_external_*
#     source=horoscope，channel=<星座>_<周期>，slot=实际抓取日 YYYY-MM-DD
#     星座按当天日期判定，采集频率由 period.sh 的周期闸门控制：
#     today/tomorrow 每天、week 每周、month 每月、year 每年
#   - get_real_horoscope：优先 external_data_read 读本周期批次，读不到才直接 curl -f 回退
#   - 不再走缓存键通道，也不写 api_responses 归档
# ======================================

EXTERNAL_SOURCE="horoscope"

# 12 星座枚举：年运每年需覆盖全部星座，日 / 周 / 月运仍按当天日期判定单个星座
HOROSCOPE_ZODIACS=(
    "白羊座" "金牛座" "双子座" "巨蟹座" "狮子座" "处女座"
    "天秤座" "天蝎座" "射手座" "摩羯座" "水瓶座" "双鱼座"
)

# store.sh 自带 set -euo pipefail：放进子 shell 调用，避免改变主脚本运行环境
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}

# 轻量 JSON 字段提取（自包含，不再依赖 api_archive.sh）
json_get_string() {
    local json="$1" key="$2" nth="${3:-1}"
    printf '%s' "$json" | grep -Eo "\"${key}\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" 2>/dev/null \
        | sed -E "s/^\"${key}\"[[:space:]]*:[[:space:]]*\"(.*)\"\$/\1/" \
        | sed -n "${nth}p"
}
json_get_number() {
    local json="$1" key="$2" nth="${3:-1}"
    printf '%s' "$json" | grep -Eo "\"${key}\"[[:space:]]*:[[:space:]]*-?[0-9]+" 2>/dev/null \
        | sed -E "s/^\"${key}\"[[:space:]]*:[[:space:]]*//" \
        | sed -n "${nth}p"
}

_horoscope_channel() {
    printf '%s_%s' "$1" "$2"
}

# -----------------------------------------
# 读新结构化表：把本周期批次的 extra_json 还原成响应 JSON 字符串
# 参数：$1=星座 $2=周期；空表 / 本周期尚无批次 / 结构异常返回非 0
# -----------------------------------------
_horoscope_read_from_db() {
    local zodiac="$1" type="$2" channel rows
    channel="$(_horoscope_channel "$zodiac" "$type")"
    rows="$(_external_data_call external_data_read "$EXTERNAL_SOURCE" "$channel")" || return 1
    printf '%s' "$rows" | _horoscope_period_response "$type"
}

# -----------------------------------------
# 直接抓接口（collect 与 show / message 回退共用）
# 参数：$1=星座中文名 $2=周期
# -----------------------------------------
_horoscope_fetch_direct() {
    local zodiac_cn="$1" type="$2"
    local encoded_zodiac api_url
    encoded_zodiac=$(printf '%s' "$zodiac_cn" | xxd -plain | tr -d '\n' | sed 's/\(..\)/%\1/g')
    # 聚合数据已停用 http 端口（返回 403），统一走 https
    api_url="https://web.juhe.cn/constellation/getAll"
    curl -fsS -m 10 "${api_url}?consName=${encoded_zodiac}&type=${type}&key=${JUHE_API_KEY}" 2>/dev/null
}

# -----------------------------------------
# collect 模式入口：直接抓接口 → 校验 → 最终结果写 hp_external_*
# 参数：$1=星座中文名（默认按当天日期判定） $2=周期（默认 today）
# -----------------------------------------
collect_horoscope() {
    local zodiac_cn="${1:-${ZODIAC_SIGN:-$(bash "${PROJECT_DIR}/get_zodiac_sign.sh" 2>/dev/null || printf '摩羯座')}}"
    local type="${2:-today}" channel slot raw tmp_file
    if [ -z "${JUHE_API_KEY:-}" ]; then
        log_error "未配置 JUHE_HOROSCOPE_KEY，跳过 horoscope collect"
        return 1
    fi
    case "$type" in
        today|tomorrow|week|month|year) ;;
        *) type="today" ;;
    esac
    channel="$(_horoscope_channel "$zodiac_cn" "$type")"
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%d')"
    if ! raw="$(_horoscope_fetch_direct "$zodiac_cn" "$type")" || [ -z "$raw" ]; then
        log_error "星座运势 collect 抓取失败（${zodiac_cn}/${type}）"
        return 1
    fi
    if ! tmp_file="$(mktemp "${TMPDIR:-/tmp}/horoscope.XXXXXX.json")"; then
        log_error "星座运势 collect 创建临时文件失败"
        return 1
    fi
    if ! printf '%s' "$raw" | FULL_FIELDS="${FULL_FIELDS:-0}" python3 -c '
import json, sys, os
try:
    doc = json.load(sys.stdin)
except Exception:
    sys.exit(1)
if not isinstance(doc, dict) or str(doc.get("error_code")) != "0":
    sys.exit(1)
channel = sys.argv[1]
zodiac, type_ = sys.argv[2], sys.argv[3]
extra = dict(doc)
extra["zodiac"] = zodiac
extra["type"] = type_
def pick(*keys):
    for k in keys:
        v = doc.get(k)
        if v not in (None, ""):
            return str(v)
    return ""
# 默认（精简）：写库结构保持现状；FULL_FIELDS=1 时携带标准列 + raw + __compact。
# extra 仍是接口原生字段，_horoscope_read_from_db 校验 error_code 后原样返回，输出不变。
compact = {
    "rank_no": 1,
    "title": "%s %s运势" % (zodiac, type_),
    "item_id": channel,
    "item_type": "horoscope",
    "extra": extra,
}
if os.environ.get("FULL_FIELDS") == "1":
    score = doc.get("all")
    try:
        value_num = float(score) if score not in (None, "") else None
    except (TypeError, ValueError):
        value_num = None
    item = dict(compact)
    item.update({
        "subtitle": pick("summary", "datetime", "date"),
        "trend": None,
        "item_id": channel,
        "item_url": "",
        "image_url": "",
        "item_type": "horoscope",
        "value_text": pick("all", "number", "weekth"),
        "value_num": value_num,
        "raw": doc,
        "__compact": compact,
    })
    compact = item
print(json.dumps([compact], ensure_ascii=False))
' "$channel" "$zodiac_cn" "$type" > "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "星座运势 collect 解析失败（接口返回错误或结构异常）"
        return 1
    fi
    if ! _external_data_call external_data_ingest "$EXTERNAL_SOURCE" "$channel" "$slot" "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "星座运势 collect 入库失败"
        return 1
    fi
    rm -f "$tmp_file"
    printf 'source=%s channel=%s slot=%s items=1\n' "$EXTERNAL_SOURCE" "$channel" "$slot"
}

# 星座中文名转英文
get_zodiac_en() {
    case "$1" in
        白羊座) echo "aries" ;;
        金牛座) echo "taurus" ;;
        双子座) echo "gemini" ;;
        巨蟹座) echo "cancer" ;;
        狮子座) echo "leo" ;;
        处女座) echo "virgo" ;;
        天秤座) echo "libra" ;;
        天蝎座) echo "scorpio" ;;
        射手座) echo "sagittarius" ;;
        摩羯座) echo "capricorn" ;;
        水瓶座) echo "aquarius" ;;
        双鱼座) echo "pisces" ;;
        *) echo "capricorn" ;;
    esac
}

# type 中文化标签（用于日志 / 标题）
get_horoscope_type_label() {
    case "$1" in
        today)    echo "今日" ;;
        tomorrow) echo "明日" ;;
        week)     echo "本周" ;;
        month)    echo "本月" ;;
        year)     echo "今年" ;;
        *)        echo "今日" ;;
    esac
}

# 获取真实星座运势
# 参数：
#   $1 - 星座中文名（可选，默认 ZODIAC_SIGN 覆盖值，未设置则按当天日期判定）
#   $2 - 运势周期 today|tomorrow|week|month|year（可选，默认 today）
# 返回：
#   成功：返回0，stdout 输出 Markdown 文本
#   失败：返回1，stdout 输出错误标记
get_real_horoscope() {
    local zodiac_cn="${1:-${ZODIAC_SIGN:-$(bash "${PROJECT_DIR}/get_zodiac_sign.sh" 2>/dev/null || printf '摩羯座')}}"
    local type="${2:-today}"
    # 参数合法性校验
    case "$type" in
        today|tomorrow|week|month|year) ;;
        *)
            log_warning "未识别的 type=${type}，已回退为 today"
            type="today"
            ;;
    esac
    local type_label
    type_label=$(get_horoscope_type_label "$type")
    local zodiac_en=$(get_zodiac_en "$zodiac_cn")
    log_info "🔍 准备获取星座运势（中文: ${zodiac_cn}, 英文: ${zodiac_en}, 周期: ${type}/${type_label}）"

    # 如果没有配置API Key，返回提示
    if [ -z "$JUHE_API_KEY" ]; then
        log_warning "未配置聚合数据API Key，请在 .env 中设置 JUHE_HOROSCOPE_KEY"
        echo "API_KEY_NOT_CONFIGURED"
        return 1
    fi
    log_info "🔑 API Key 已加载（长度: ${#JUHE_API_KEY}）"

    # 优先读新结构化表；读不到才直接 curl -f 抓接口（不写 api_responses 归档）
    local response=""
    if response="$(_horoscope_read_from_db "$zodiac_cn" "$type")"; then
        log_info "🗂  命中结构化表 hp_external_item（source=horoscope, channel=$(_horoscope_channel "$zodiac_cn" "$type")），跳过 API 请求"
    else
        log_info "🌐 调用聚合数据星座API（type=${type}）"
        local start_ts
        start_ts=$(now_ms)
        if ! response="$(_horoscope_fetch_direct "$zodiac_cn" "$type")" || [ -z "$response" ]; then
            local end_ts=$(now_ms)
            local cost=$((end_ts - start_ts))
            log_error "API请求失败（响应为空，耗时: ${cost}ms）"
            echo "API_REQUEST_FAILED"
            return 1
        fi
        log_info "📥 API 响应已接收（bytes=${#response}）"
        log_duration "$start_ts" "聚合数据星座API 调用完成"
    fi

    # 检查API返回状态
    local error_code
    error_code=$(json_get_number "$response" error_code)
    if [ "$error_code" != "0" ]; then
        local reason
        reason=$(json_get_string "$response" reason)
        log_error "API返回错误（error_code=${error_code}, reason=${reason}）"
        echo "API_ERROR: $reason"
        return 1
    fi
    log_success "✅ API 返回状态正常（error_code=0）"

    # 根据 type 分发到不同的渲染器（由 renderer.sh 提供）
    case "$type" in
        today|tomorrow)
            _render_horoscope_day "$zodiac_cn" "$type_label" "$response"
            ;;
        week)
            _render_horoscope_week "$zodiac_cn" "$type_label" "$response"
            ;;
        month)
            _render_horoscope_month "$zodiac_cn" "$type_label" "$response"
            ;;
        year)
            _render_horoscope_year "$zodiac_cn" "$type_label" "$response"
            ;;
    esac

    log_success "真实星座运势获取成功（${zodiac_cn} / ${type}）"
    return 0
}

# 独立执行 collect 时的最小自举（被主脚本 source 时不触发）
# 用法：bash fetcher.sh collect [星座] [today|tomorrow|week|month|year]
if [ "${BASH_SOURCE[0]}" = "$0" ] && [ "${1:-}" = "collect" ]; then
    _HORO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    source "${_HORO_DIR}/../project_config.sh"
    LOG_FILE="external_data.log"
    source "${PROJECT_DIR}/log_utils.sh"
    source "${PROJECT_DIR}/env_config.sh"
    load_db_env_config
    JUHE_API_KEY="${JUHE_HOROSCOPE_KEY:-}"
    source "${_HORO_DIR}/period.sh"
    ZODIAC_SIGN="${ZODIAC_SIGN:-$(bash "${PROJECT_DIR}/get_zodiac_sign.sh" 2>/dev/null || printf '摩羯座')}"
    # 与主脚本 collect 一致的周期闸门：本周期已采集则跳过，不重复请求接口
    if _horoscope_collected_in_period "${2:-$ZODIAC_SIGN}" "${3:-today}"; then
        printf 'source=%s channel=%s skip=本周期已采集\n' \
            "$EXTERNAL_SOURCE" "$(_horoscope_channel "${2:-$ZODIAC_SIGN}" "${3:-today}")"
        exit 0
    fi
    # 独立 collect 入口：写库时开启全字段（标准列 + raw + __compact）
    FULL_FIELDS=1 collect_horoscope "${2:-$ZODIAC_SIGN}" "${3:-today}"
    exit $?
fi
