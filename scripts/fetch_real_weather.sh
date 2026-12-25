#!/bin/bash

# ======================================
# 真实天气获取脚本
# ======================================
#
# 功能说明：
#   1. 调用聚合数据天气API获取实时天气信息
#   2. 返回温度、湿度、风力、天气状况等数据
#   3. 支持指定城市查询（默认深圳）
#   4. collect 模式：直接抓接口 → 最终结果写入 hp_external_*（不写 api_responses 归档）
#      show / message 优先读 hp_external_item，读不到才直接 curl -f 回退
#
# 数据来源：
#   - 聚合数据天气API
#   - API文档：https://www.juhe.cn/docs/api/id/73
#   - API密钥：.env 中的 JUHE_WEATHER_KEY
#
# 使用方式：
#   bash fetch_real_weather.sh              # 获取默认城市天气
#   bash fetch_real_weather.sh 北京          # 获取指定城市天气
#   bash fetch_real_weather.sh collect 深圳  # 定时抓取写入新结构化表
#
# 作者：智能提醒系统
# 更新：2026-11-28
# ======================================

# 获取脚本所在目录，加载项目路径配置
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/project_config.sh"

# 加载统一配置（包含 TZ 和 API Keys）
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null || true

# 日志来源标识配置（不创建文件）
LOG_FILE="fetch_real_weather.log"

# 引入统一日志工具
source "${PROJECT_DIR}/log_utils.sh"

# 引入城市名归一化（用于 channel，API 请求仍用中文原名）
source "${SCRIPT_DIR}/tools/card_utils/city_map.sh"

# 聚合数据API配置
JUHE_API_KEY="${JUHE_WEATHER_KEY:-}"
EXTERNAL_SOURCE="weather"

# -----------------------------------------
# 轻量 JSON 字段提取（自包含，不再依赖 api_archive.sh 的函数）
# 语义与旧实现一致：取第 nth 个同名字段
# -----------------------------------------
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

# store.sh 自带 set -euo pipefail：统一放进子 shell 调用，避免改变本脚本运行环境
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}

# 城市 → channel（归一化 slug）
_weather_channel() {
    normalize_city_slug "$1"
}

# 从五级定位代码提取 6 位区县 adcode（高德天气 city 参数支持）
# 参数：无（读运行时配置 WEATHER_CITY_AREA_CODE）
# 返回：成功 0 且 stdout 输出 adcode；未定位到区县时返回 1
_weather_adcode() {
    local area_code="${WEATHER_CITY_AREA_CODE:-}"
    if [ "${#area_code}" -ge 6 ]; then
        printf '%s' "${area_code:0:6}"
        return 0
    fi
    return 1
}

# -----------------------------------------
# 直接抓接口（collect 与 show / message 回退共用）
# 不再调用 cached_curl / read_cached_api_response / archive_api_response
# -----------------------------------------
fetch_collect() {
    local city="$1"
    if [ -z "$JUHE_API_KEY" ]; then
        return 1
    fi
    local api_url="http://apis.juhe.cn/simpleWeather/query"
    curl -fsS -m 10 "${api_url}?key=${JUHE_API_KEY}&city=${city}" 2>/dev/null
}

# -----------------------------------------
# collect 模式：直接抓接口 → 校验 → 最终结构化结果写入 hp_external_*
# source=weather，channel=城市 slug，slot=YYYY-MM-DDTHH
# extra_json 保留接口全部原生字段（result.realtime / result.future / error_code 等）
# -----------------------------------------
collect_to_db() {
    local city="${1:-${WEATHER_CITY_NAME:-深圳}}"
    local slot channel raw tmp_file
    if [ -z "$JUHE_API_KEY" ]; then
        log_warning "未配置聚合数据天气API Key，请在 .env 中设置 JUHE_WEATHER_KEY"
        return 1
    fi
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    channel="$(_weather_channel "$city")"
    if ! raw="$(fetch_collect "$city")" || [ -z "$raw" ]; then
        log_error "天气 collect 抓取失败（${city}）"
        return 1
    fi
    if ! tmp_file="$(mktemp "${TMPDIR:-/tmp}/weather.XXXXXX.json")"; then
        log_error "天气 collect 创建临时文件失败"
        return 1
    fi
    if ! printf '%s' "$raw" | FULL_FIELDS="${FULL_FIELDS:-0}" python3 -c '
import json, sys, os
try:
    doc = json.load(sys.stdin)
except Exception:
    sys.exit(1)
if not isinstance(doc, dict) or str(doc.get("error_code")) != "0" or not isinstance(doc.get("result"), dict):
    sys.exit(1)
city = sys.argv[1]
doc["city"] = city
realtime = doc["result"].get("realtime") or {}
temp = realtime.get("temperature")
value_text = str(temp) if temp is not None else None
# 默认（精简）：写库结构保持现状；FULL_FIELDS=1 时额外携带标准列 + raw + __compact。
# extra 始终是接口原生 doc，读回投影（read_from_db 只取 extra.result）不受影响。
compact = {
    "rank_no": 1,
    "title": "%s天气" % city,
    "subtitle": realtime.get("info"),
    "value_text": value_text,
    "value_num": temp,
    "extra": doc,
}
if os.environ.get("FULL_FIELDS") == "1":
    item = dict(compact)
    item.update({
        "subtitle": realtime.get("info"),
        "trend": None,
        "item_id": city,
        "item_url": "",
        "image_url": "",
        "item_type": "weather",
        "value_text": value_text,
        "value_num": temp,
        "raw": doc,
        "__compact": compact,
    })
    compact = item
print(json.dumps([compact], ensure_ascii=False))
' "$city" > "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "天气 collect 解析失败（接口返回错误或结构异常）"
        return 1
    fi
    if ! _external_data_call external_data_ingest "$EXTERNAL_SOURCE" "$channel" "$slot" "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "天气 collect 入库失败"
        return 1
    fi
    rm -f "$tmp_file"
    printf 'source=%s channel=%s slot=%s items=1\n' "$EXTERNAL_SOURCE" "$channel" "$slot"
}

# -----------------------------------------
# 优先读新结构化表：返回接口原生字段拼成的响应 JSON，空表返回非 0
# 注意：MySQL 的 JSON 列会重排对象 key 顺序，而下游用「第 N 个同名字段」
#       （realtime.temperature / future[n].temperature）解析，所以这里按
#       固定顺序重建响应，保证实况字段始终排在未来天气之前。
# -----------------------------------------
read_from_db() {
    local channel="${1:-}" rows
    rows="$(_external_data_call external_data_read "$EXTERNAL_SOURCE" "$channel")" || return 1
    printf '%s' "$rows" | python3 -c '
import json, sys
from datetime import datetime, timezone, timedelta
try:
    rows = json.load(sys.stdin)
except Exception:
    sys.exit(1)
# 只认当天时间槽：collect 尚未跑 / 库里还是昨天批次时直接回退 curl -f
today = datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d")
for row in rows:
    if str(row.get("slot") or "")[:10] != today:
        continue
    extra = row.get("extra")
    if not isinstance(extra, dict):
        continue
    result = extra.get("result")
    if not isinstance(result, dict):
        continue
    rt = result.get("realtime") or {}
    future = result.get("future") or []
    realtime = {
        "temperature": rt.get("temperature"),
        "info": rt.get("info"),
        "humidity": rt.get("humidity"),
        "direct": rt.get("direct"),
        "power": rt.get("power"),
        "aqi": rt.get("aqi"),
    }
    days = []
    for d in future[:3]:
        if not isinstance(d, dict):
            continue
        days.append({
            "date": d.get("date"),
            "temperature": d.get("temperature"),
            "weather": d.get("weather"),
            "direct": d.get("direct"),
        })
    doc = {"error_code": 0, "reason": extra.get("reason"),
           "result": {"realtime": realtime, "future": days}}
    print(json.dumps(doc, ensure_ascii=False))
    sys.exit(0)
sys.exit(1)
'
}

# 获取真实天气
# 参数：
#   $1 - 城市名（可选，默认 WEATHER_CITY_NAME 或 深圳）
# 返回：
#   成功：返回0，stdout 输出 Markdown 文本
#   失败：返回1，stdout 输出错误标记
get_real_weather() {
    local city="${1:-${WEATHER_CITY_NAME:-深圳}}"
    log_info "🔍 准备获取天气数据（目标城市: ${city}）"

    # 如果没有配置API Key，返回提示
    if [ -z "$JUHE_API_KEY" ]; then
        log_warning "未配置聚合数据天气API Key，请在 .env 中设置 JUHE_WEATHER_KEY"
        echo "API_KEY_NOT_CONFIGURED"
        return 1
    fi
    log_info "🔑 API Key 已加载（长度: ${#JUHE_API_KEY}）"

    # 优先读新结构化表；读不到才直接 curl -f 抓接口（不写 api_responses 归档）
    local channel response=""
    channel="$(_weather_channel "$city")"
    if response="$(read_from_db "$channel")"; then
        log_info "🗂  命中结构化表 hp_external_item（source=weather, channel=${channel}），跳过 API 请求"
    else
        local api_url="http://apis.juhe.cn/simpleWeather/query"
        log_info "🌐 调用聚合数据天气API: ${api_url}"
        local start_ts
        start_ts=$(now_ms)
        if ! response="$(fetch_collect "$city")" || [ -z "$response" ]; then
            local end_ts=$(now_ms)
            local cost=$((end_ts - start_ts))
            log_error "API请求失败（响应为空，耗时: ${cost}ms）"
            echo "API_REQUEST_FAILED"
            return 1
        fi
        log_info "📥 API 响应已接收（bytes=${#response}）"
        log_duration "$start_ts" "聚合数据天气API 调用完成"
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
    log_info "✅ API 返回状态正常（error_code=0）"

    # 解析JSON数据 - 实况天气（realtime字段）
    log_info "🧩 解析实况天气字段..."
    local temperature=$(json_get_string "$response" temperature 1)
    local info=$(json_get_string "$response" info 1)
    local humidity=$(json_get_string "$response" humidity 1)
    local wind_direction=$(json_get_string "$response" direct 1)
    local wind_power=$(json_get_string "$response" power 1)
    local aqi=$(json_get_string "$response" aqi 1)

    log_info "   温度:     ${temperature:-<空>}℃"
    log_info "   天气:     ${info:-<空>}"
    log_info "   湿度:     ${humidity:-<空>}%"
    log_info "   风向风力: ${wind_direction:-<空>} ${wind_power:-<空>}"
    log_info "   空气质量: AQI ${aqi:-<空>}"

    if [ -z "$temperature" ] && [ -z "$info" ]; then
        log_warning "⚠️  关键字段（temperature/info）均为空，API 结构可能已变更"
    fi

    # 解析未来天气（future数组，聚合 simpleWeather 通常返回 5 天，本处仅取前 3 天，避免推送内容过长）
    log_info "🧩 解析未来 3 天天气..."
    local future_data=$(echo "$response" | grep -A 300 '"future"')

    # 提取未来 3 天（future 与 realtime 都有 temperature/direct，故按出现顺序取第 2/3/4 个）
    local day1_date=$(json_get_string "$future_data" date 1)
    local day1_temp=$(json_get_string "$future_data" temperature 2)
    local day1_weather=$(json_get_string "$future_data" weather 1)
    local day1_direct=$(json_get_string "$future_data" direct 2)

    local day2_date=$(json_get_string "$future_data" date 2)
    local day2_temp=$(json_get_string "$future_data" temperature 3)
    local day2_weather=$(json_get_string "$future_data" weather 2)
    local day2_direct=$(json_get_string "$future_data" direct 3)

    local day3_date=$(json_get_string "$future_data" date 3)
    local day3_temp=$(json_get_string "$future_data" temperature 4)
    local day3_weather=$(json_get_string "$future_data" weather 3)
    local day3_direct=$(json_get_string "$future_data" direct 4)

    log_info "   D+1: ${day1_date:-?} ${day1_weather:-?} ${day1_temp:-?} ${day1_direct:-?}"
    log_info "   D+2: ${day2_date:-?} ${day2_weather:-?} ${day2_temp:-?} ${day2_direct:-?}"
    log_info "   D+3: ${day3_date:-?} ${day3_weather:-?} ${day3_temp:-?} ${day3_direct:-?}"

    # 生成Markdown格式
    log_info "📝 生成 Markdown 输出..."
    cat << WEATHER
## 🌤️ ${city}天气

**当前温度**：${temperature}℃
**天气状况**：${info}
**湿度**：${humidity}%
**风向风力**：${wind_direction} ${wind_power}
**空气质量**：AQI ${aqi}

### 未来天气

📅 **${day1_date}**：${day1_weather}，${day1_temp}${day1_direct:+，${day1_direct}}
📅 **${day2_date}**：${day2_weather}，${day2_temp}${day2_direct:+，${day2_direct}}
📅 **${day3_date}**：${day3_weather}，${day3_temp}${day3_direct:+，${day3_direct}}

💡 天气数据来自聚合数据
WEATHER

    log_success "真实天气获取成功（${city}）"
    return 0
}

# 高德天气备份源
# 参数：
#   $1 - 城市名（可选，默认 WEATHER_CITY_NAME 或 深圳）
# 返回：
#   成功：返回0，stdout 输出与聚合数据同格式的 Markdown
#   失败：返回1
# 说明：
#   聚合数据限流/额度用尽时顶上，保证早安提醒不断档。
#   高德返回的是实况 + 未来 3~4 天预报，没有 AQI（这一项留空）。
get_amap_weather() {
    local city="${1:-${WEATHER_CITY_NAME:-深圳}}"

    if [ -z "${AMAP_KEY:-}" ]; then
        log_warning "未配置 AMAP_KEY，无法使用高德天气备份源"
        return 1
    fi

    # 已按五级地区定位时优先用区县 adcode（数据源最细到区县）；否则去掉「市」后缀提高命中率
    local adcode amap_city
    if adcode="$(_weather_adcode)"; then
        amap_city="$adcode"
    else
        amap_city="${city%市}"
    fi
    local source_hint="天气数据来自高德地图（聚合数据不可用时的备份源）"
    if [ -n "$adcode" ]; then
        source_hint="天气数据来自高德地图（按区县 adcode ${adcode} 定位）"
    fi
    log_info "🌐 调用高德天气备份源（city=${amap_city}）"

    # 注意：高德的两个 extensions 互斥——
    #   base → 只返回实况 lives[]；all → 只返回预报 forecasts[]
    # 所以要各请求一次，再拼成同一份 Markdown
    local live_response forecast_response
    live_response=$(curl -fsS -m 10 -G "https://restapi.amap.com/v3/weather/weatherInfo" \
        --data-urlencode "key=${AMAP_KEY}" \
        --data-urlencode "city=${amap_city}" \
        --data-urlencode "extensions=base" 2>/dev/null)
    forecast_response=$(curl -fsS -m 10 -G "https://restapi.amap.com/v3/weather/weatherInfo" \
        --data-urlencode "key=${AMAP_KEY}" \
        --data-urlencode "city=${amap_city}" \
        --data-urlencode "extensions=all" 2>/dev/null)

    if [ -z "$live_response" ] && [ -z "$forecast_response" ]; then
        log_error "高德天气请求失败（实况与预报均无响应）"
        return 1
    fi

    local status
    status=$(echo "$live_response" | jq -r '.status // "0"' 2>/dev/null)
    if [ "$status" != "1" ]; then
        log_error "高德天气返回错误（info=$(echo "$live_response" | jq -r '.info // "未知"' 2>/dev/null)）"
        return 1
    fi

    # 实况（lives[0]）
    local temperature info humidity wind_direction wind_power
    temperature=$(echo "$live_response" | jq -r '.lives[0].temperature // ""')
    info=$(echo "$live_response" | jq -r '.lives[0].weather // ""')
    humidity=$(echo "$live_response" | jq -r '.lives[0].humidity // ""')
    wind_direction=$(echo "$live_response" | jq -r '.lives[0].winddirection // ""')
    wind_power=$(echo "$live_response" | jq -r '.lives[0].windpower // ""')

    # 未来 3 天（forecasts[0].casts）
    local day1_date day1_weather day1_temp day1_direct
    local day2_date day2_weather day2_temp day2_direct
    local day3_date day3_weather day3_temp day3_direct
    day1_date=$(echo "$forecast_response" | jq -r '.forecasts[0].casts[0].date // ""')
    day1_weather=$(echo "$forecast_response" | jq -r '.forecasts[0].casts[0].dayweather // ""')
    day1_temp=$(echo "$forecast_response" | jq -r 'if .forecasts[0].casts[0] then ((.forecasts[0].casts[0].nighttemp // "") + "~" + (.forecasts[0].casts[0].daytemp // "") + "℃") else "" end')
    day1_direct=$(echo "$forecast_response" | jq -r '.forecasts[0].casts[0].daywind // ""')

    day2_date=$(echo "$forecast_response" | jq -r '.forecasts[0].casts[1].date // ""')
    day2_weather=$(echo "$forecast_response" | jq -r '.forecasts[0].casts[1].dayweather // ""')
    day2_temp=$(echo "$forecast_response" | jq -r 'if .forecasts[0].casts[1] then ((.forecasts[0].casts[1].nighttemp // "") + "~" + (.forecasts[0].casts[1].daytemp // "") + "℃") else "" end')
    day2_direct=$(echo "$forecast_response" | jq -r '.forecasts[0].casts[1].daywind // ""')

    day3_date=$(echo "$forecast_response" | jq -r '.forecasts[0].casts[2].date // ""')
    day3_weather=$(echo "$forecast_response" | jq -r '.forecasts[0].casts[2].dayweather // ""')
    day3_temp=$(echo "$forecast_response" | jq -r 'if .forecasts[0].casts[2] then ((.forecasts[0].casts[2].nighttemp // "") + "~" + (.forecasts[0].casts[2].daytemp // "") + "℃") else "" end')
    day3_direct=$(echo "$forecast_response" | jq -r '.forecasts[0].casts[2].daywind // ""')

    cat << WEATHER
## 🌤️ ${city}天气

**当前温度**：${temperature}℃
**天气状况**：${info}
**湿度**：${humidity}%
**风向风力**：${wind_direction} ${wind_power}

### 未来天气

📅 **${day1_date}**：${day1_weather}，${day1_temp}${day1_direct:+，${day1_direct}}
📅 **${day2_date}**：${day2_weather}，${day2_temp}${day2_direct:+，${day2_direct}}
📅 **${day3_date}**：${day3_weather}，${day3_temp}${day3_direct:+，${day3_direct}}

💡 ${source_hint}
WEATHER

    log_success "高德天气备份源获取成功（${city}）"
    return 0
}

# 主入口
main() {
    log_info "======================================"
    log_info "🚀 真实天气获取脚本启动"
    log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    local action="${1:-show}"
    local city_arg="${2:-${WEATHER_CITY_NAME:-深圳}}"
    log_info "🎯 动作: ${action}, 城市参数: ${city_arg}"

    case "$action" in
        collect)
            # 定时抓取：直接抓接口 → 写 hp_external_*，不渲染 Markdown、不写归档
            # collect 走全字段写入（标准列 + raw + __compact），show/message 保持精简读回
            if FULL_FIELDS=1 collect_to_db "$city_arg"; then
                log_success "脚本执行完成（天气数据已写入结构化表）"
                log_info "======================================"
                exit 0
            fi
            log_error "天气 collect 失败"
            log_info "======================================"
            exit 1
            ;;
        show|message)
            # 已按区县 adcode 定位且配置了 AMAP_KEY 时，优先用高德天气按区县抓取
            if [ -z "${2:-}" ] && [ -n "${AMAP_KEY:-}" ] && _weather_adcode >/dev/null; then
                log_info "🎯 已启用区县 adcode 天气定位"
                if get_amap_weather "$city_arg"; then
                    log_success "脚本执行完成（高德区县天气）"
                    log_info "======================================"
                    exit 0
                fi
                log_warning "高德区县天气获取失败，回退聚合数据城市天气"
            fi
            if get_real_weather "$city_arg"; then
                log_success "脚本执行完成"
                log_info "======================================"
                exit 0
            else
                # 聚合数据不可用（未配置 Key / 请求失败 / 额度用尽）→ 顶上高德备份源
                log_warning "聚合数据天气获取失败，回退高德天气备份源"
                if get_amap_weather "$city_arg"; then
                    log_success "脚本执行完成（高德备份源）"
                    log_info "======================================"
                    exit 0
                fi
                log_error "脚本执行失败"
                log_info "======================================"
                exit 1
            fi
            ;;
        *)
            log_error "用法: $0 {show|message|collect} [城市名]"
            log_info "======================================"
            exit 1
            ;;
    esac
}

main "$@"
