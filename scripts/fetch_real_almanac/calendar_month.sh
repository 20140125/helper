#!/bin/bash
# ======================================
# fetch_real_almanac - 万年历·当月子模块（聚合数据 calendar/month API）
# ======================================
# 由主脚本 fetch_real_almanac.sh source 加载；也可独立执行 collect
# 不设置 SCRIPT_DIR / LOG_FILE（由主脚本统一管理）
# 依赖：log_utils / external_data/store.sh / JUHE_CALENDAR_API_KEY / python3
#
# 数据源切换：collect 直接抓接口写 hp_external_*（source=almanac, channel=calendar_month），
# show 优先读 hp_external_item，读不到才直接 curl -f 回退，不写 api_responses 归档。
# ======================================

# 共享读写 helper 由同目录 main_api.sh 提供；独立执行 collect 时补加载
if ! declare -F _almanac_read_from_db >/dev/null 2>&1; then
    source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/main_api.sh"
fi

# -----------------------------------------
# 直接抓接口（collect 与 show 回退共用）
# -----------------------------------------
_calendar_month_fetch_direct() {
    local year_month="$1" api_url="http://v.juhe.cn/calendar/month"
    curl -fsS -m 15 --data-urlencode "year-month=${year_month}" \
        --data-urlencode "key=${JUHE_CALENDAR_API_KEY}" -G "${api_url}" 2>/dev/null
}

# -----------------------------------------
# collect 模式入口（由主脚本 fetch_real_almanac.sh collect 或独立执行调用）
# -----------------------------------------
collect_calendar_month() {
    local year_month slot raw
    if [ -z "${JUHE_CALENDAR_API_KEY:-}" ]; then
        log_error "未配置 JUHE_CALENDAR_KEY / JUHE_ALMANAC_KEY，跳过 calendar_month collect"
        return 1
    fi
    year_month="$(TZ=Asia/Shanghai date +%Y-%-m)"
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%d')"
    if ! raw="$(_calendar_month_fetch_direct "$year_month")" || [ -z "$raw" ]; then
        log_error "万年历·当月 collect 抓取失败（${year_month}）"
        return 1
    fi
    # collect 入口：写库时开启全字段（标准列 + raw + __compact）
    FULL_FIELDS=1 _almanac_ingest_raw calendar_month "$slot" "$raw" "当月万年历 ${year_month}"
}

# -----------------------------------------
# 获取【万年历·当月】（整月阳农对照）
# 聚合数据 API： http://v.juhe.cn/calendar/month
# 参数：
#   $1 - 月份（可选，YYYY-M 或 YYYY-MM，默认本月）
# 返回：
#   成功：返回0，stdout 输出 Markdown（含按日展开表）
#   失败：返回1
# -----------------------------------------
get_calendar_month() {
    local month_input="${1:-$(date +%Y-%-m)}"
    # 统一为 YYYY-M
    local year_month
    if [[ "$month_input" =~ ^[0-9]{4}-[0-9]{1,2}$ ]]; then
        local y="${month_input%-*}"
        local m="${month_input#*-}"
        year_month="${y}-$((10#${m}))"
    else
        year_month="$month_input"
    fi
    log_info "🔍 准备获取万年历·当月数据（目标月份: ${year_month}）"

    if [ -z "$JUHE_CALENDAR_API_KEY" ]; then
        log_warning "未配置聚合数据API Token，请在 .env 中设置 JUHE_ALMANAC_KEY"
        echo "API_TOKEN_NOT_CONFIGURED"
        return 1
    fi

    # 只有目标月 == 当月时读结构化表，跨月查询直接实调 API
    local cur_year_month
    cur_year_month=$(TZ=Asia/Shanghai date +%Y-%-m)
    local response=""
    if [ "${year_month}" = "${cur_year_month}" ] && response="$(_almanac_read_from_db calendar_month)"; then
        log_info "🗂  命中结构化表 hp_external_item（source=almanac, channel=calendar_month），跳过 API 请求"
    else
        local api_url="http://v.juhe.cn/calendar/month"
        log_info "🌐 调用万年历·当月API: ${api_url}"
        local start_ts
        start_ts=$(now_ms)
        if ! response="$(_calendar_month_fetch_direct "$year_month")" || [ -z "$response" ]; then
            log_error "API请求失败（响应为空）"
            echo "API_REQUEST_FAILED"
            return 1
        fi
        log_info "📥 API 响应已接收（bytes=${#response}）"
        log_duration "$start_ts" "万年历·当月API 调用完成"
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

    # 月接口数据量较大，交给 Python 做结构化抽取
    log_info "🧩 解析当月阳农对照（Python 结构化提取）..."
    local md
    md=$(python3 - "$response" "$year_month" << 'PYEOF'
import json, sys
body       = sys.argv[1]
year_month = sys.argv[2]
try:
    doc = json.loads(body)
except Exception as e:
    print(f"JSON_PARSE_FAIL: {e}")
    sys.exit(0)

result = doc.get('result') or {}
data   = result.get('data') or {}
holiday_arr = data.get('holidayArray') or []

# 节假日分组输出
lines = []
lines.append(f"## 📅 {year_month} 当月万年历")
lines.append("")
lines.append(f"- 节假日及调休安排（共 {len(holiday_arr)} 组）：")
for h in holiday_arr:
    name = h.get('name', '')
    tip  = h.get('tip', '')
    rest = h.get('rest', '')
    lines.append(f"  - **{name}**：{tip}  (放假/调休：{rest})")

# 每日概要（只展示日期+农历+节气/节日，避免信息爆炸）
day_arr = data.get('almanac') or data.get('dayList') or []
if day_arr:
    lines.append("")
    lines.append("- 全月每日速览：")
    for d in day_arr:
        date_v  = d.get('date') or d.get('gregoriandate') or ''
        lunar_v = d.get('lunar') or d.get('lunardate') or ''
        fest    = d.get('festivalList') or d.get('festival') or ''
        terms   = d.get('solarTerms') or d.get('jieqi') or ''
        tags = []
        if terms: tags.append(f"🌿{terms}")
        if fest:  tags.append(f"🎉{fest}")
        tag_str = ("  " + " ".join(tags)) if tags else ""
        lines.append(f"  - {date_v}  农历 {lunar_v}{tag_str}")

print("\n".join(lines))
PYEOF
    )
    printf '%s\n' "$md"

    log_success "万年历·当月获取成功（${year_month}）"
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
    collect_calendar_month
    exit $?
fi
