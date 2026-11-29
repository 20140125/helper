#!/bin/bash
# ======================================
# fetch_real_almanac - 万年历·当日子模块（聚合数据 calendar/day API）
# ======================================
# 由主脚本 fetch_real_almanac.sh source 加载；也可独立执行 collect
# 不设置 SCRIPT_DIR / LOG_FILE（由主脚本统一管理）
# 依赖：log_utils / external_data/store.sh / JUHE_CALENDAR_API_KEY
#
# 数据源切换：collect 直接抓接口写 hp_external_*（source=almanac, channel=calendar_day），
# show 优先读 hp_external_item，读不到才直接 curl -f 回退，不写 api_responses 归档。
# ======================================

# 共享读写 helper 由同目录 main_api.sh 提供；独立执行 collect 时补加载
if ! declare -F _almanac_read_from_db >/dev/null 2>&1; then
    source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/main_api.sh"
fi

# -----------------------------------------
# 直接抓接口（collect 与 show 回退共用）
# -----------------------------------------
_calendar_day_fetch_direct() {
    local date_str="$1" api_url="http://v.juhe.cn/calendar/day"
    curl -fsS -m 10 --data-urlencode "date=${date_str}" \
        --data-urlencode "key=${JUHE_CALENDAR_API_KEY}" -G "${api_url}" 2>/dev/null
}

# -----------------------------------------
# collect 模式入口（由主脚本 fetch_real_almanac.sh collect 或独立执行调用）
# -----------------------------------------
collect_calendar_day() {
    local date_str slot raw
    if [ -z "${JUHE_CALENDAR_API_KEY:-}" ]; then
        log_error "未配置 JUHE_CALENDAR_KEY / JUHE_ALMANAC_KEY，跳过 calendar_day collect"
        return 1
    fi
    date_str="$(TZ=Asia/Shanghai date +%Y-%-m-%-d)"
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%d')"
    if ! raw="$(_calendar_day_fetch_direct "$date_str")" || [ -z "$raw" ]; then
        log_error "万年历·当日 collect 抓取失败（${date_str}）"
        return 1
    fi
    # collect 入口：写库时开启全字段（标准列 + raw + __compact）
    FULL_FIELDS=1 _almanac_ingest_raw calendar_day "$slot" "$raw" "万年历 ${date_str}"
}

# -----------------------------------------
# 获取【万年历·当日】（阳历+农历+节日+周信息）
# 聚合数据 API： http://v.juhe.cn/calendar/day
# 参数：
#   $1 - 日期（可选，YYYY-M-D 或 YYYY-MM-DD 或 YYYYMMDD，默认今天）
# 返回：
#   成功：返回0，stdout 输出 Markdown
#   失败：返回1
# -----------------------------------------
get_calendar_day() {
    local date_input="${1:-$(date +%Y-%-m-%-d)}"
    # 统一为 YYYY-M-D（聚合数据接口要求）
    local date_str
    if [[ "$date_input" =~ ^[0-9]{8}$ ]]; then
        date_str="${date_input:0:4}-$((10#${date_input:4:2}))-$((10#${date_input:6:2}))"
    elif [[ "$date_input" =~ ^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$ ]]; then
        # 把 03 → 3 去前导零
        local y="${date_input%%-*}"
        local rest="${date_input#*-}"
        local m="${rest%%-*}"
        local d="${rest#*-}"
        date_str="${y}-$((10#${m}))-$((10#${d}))"
    else
        date_str="$date_input"
    fi
    log_info "🔍 准备获取万年历·当日数据（目标日期: ${date_str}）"

    if [ -z "$JUHE_CALENDAR_API_KEY" ]; then
        log_warning "未配置聚合数据API Token，请在 .env 中设置 JUHE_ALMANAC_KEY"
        echo "API_TOKEN_NOT_CONFIGURED"
        return 1
    fi

    # 只有 date_str == 今天 时读结构化表（库里只沉淀当日万年历）
    local today_ymd
    today_ymd=$(TZ=Asia/Shanghai date +%Y-%-m-%-d)
    local response=""
    if [ "${date_str}" = "${today_ymd}" ] && response="$(_almanac_read_from_db calendar_day)"; then
        log_info "🗂  命中结构化表 hp_external_item（source=almanac, channel=calendar_day），跳过 API 请求"
    else
        local api_url="http://v.juhe.cn/calendar/day"
        log_info "🌐 调用万年历·当日API: ${api_url}"
        local start_ts
        start_ts=$(now_ms)
        if ! response="$(_calendar_day_fetch_direct "$date_str")" || [ -z "$response" ]; then
            log_error "API请求失败（响应为空）"
            echo "API_REQUEST_FAILED"
            return 1
        fi
        log_info "📥 API 响应已接收（bytes=${#response}）"
        log_duration "$start_ts" "万年历·当日API 调用完成"
    fi

    local error_code
    error_code=$(json_get_number "$response" error_code)
    if [ "$error_code" != "0" ]; then
        local reason
        reason=$(json_get_string "$response" reason)
        log_error "API返回错误（error_code=${error_code}, reason=${reason}）"
        echo "API_ERROR: $reason"
        return 1
    fi

    log_info "🧩 解析万年历字段..."
    local date_val=$(json_get_string "$response" date)
    local weekday=$(json_get_string "$response" weekday)
    local lunar=$(json_get_string "$response" lunar)
    local lunar_year=$(json_get_string "$response" lunarYear)
    local solar_terms=$(json_get_string "$response" solarTerms)
    local festival_list=$(json_get_string "$response" festivalList)
    local suit=$(json_get_string "$response" suit)
    local avoid=$(json_get_string "$response" avoid)

    cat << CALENDAR
## 📅 万年历（${date_val}）

- 🗓  阳历：${date_val}（${weekday}）
- 🌙 农历：${lunar_year} ${lunar}
- 🌿 节气：${solar_terms:-无}
- 🎉 节日：${festival_list:-无}

✅ **宜**：${suit:-—}
❌ **忌**：${avoid:-—}
CALENDAR

    log_success "万年历·当日获取成功（${date_str}）"
    return 0
}

# 独立执行 collect 时的最小自举（被主脚本 source 时不触发）
if [ "${BASH_SOURCE[0]}" = "$0" ] && [ "${1:-}" = "collect" ]; then
    _ALM_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    source "${_ALM_DIR}/../project_config.sh"
    LOG_FILE="${PROJECT_DIR}/external_data.log"
    source "${PROJECT_DIR}/log_utils.sh"
    if [ -f "${ENV_FILE:-}" ]; then
        set -a
        # shellcheck disable=SC1090
        source "${ENV_FILE}"
        set +a
    fi
    JUHE_CALENDAR_API_KEY="${JUHE_CALENDAR_KEY:-${JUHE_ALMANAC_KEY:-}}"
    collect_calendar_day
    exit $?
fi
