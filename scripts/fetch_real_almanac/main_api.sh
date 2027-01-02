#!/bin/bash
# ======================================
# fetch_real_almanac - 老黄历子模块（聚合数据老黄历 API）
# ======================================
# 由主脚本 fetch_real_almanac.sh source 加载；也可独立执行 collect
# 不设置 SCRIPT_DIR / LOG_FILE（由主脚本统一管理）
# 依赖：log_utils / external_data/store.sh / JUHE_ALMANAC_API_KEY / python3
#
# 数据源切换：collect 直接抓接口写 hp_external_*（source=almanac, channel=laohuangli），
# show / message 优先读 hp_external_item，读不到才直接 curl -f 回退，不写 api_responses 归档。
# ======================================

EXTERNAL_SOURCE="almanac"

# 外部数据采集通道由 tools/_common.sh 统一提供（子 shell 隔离 store.sh 的 shell 选项）
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../tools/_common.sh"

# -----------------------------------------
# 三个 almanac 子模块共用的读写 helper（只定义一次）
# -----------------------------------------
if ! declare -F _almanac_read_from_db >/dev/null 2>&1; then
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

    # 读新结构化表：把 extra_json 里的接口原生字段还原成响应 JSON 字符串
    # 参数：$1 - channel；空表 / 结构异常返回非 0
    _almanac_read_from_db() {
        local channel="$1" rows
        rows="$(_external_data_call external_data_read almanac "$channel")" || return 1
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
    if isinstance(extra, dict) and str(extra.get("error_code")) == "0":
        # error_code=0 但 result=null 是接口「该日期暂无数据」，不能当有效数据命中
        result = extra.get("result")
        if isinstance(result, dict) and (result.get("yangli") or result.get("yinli")):
            print(json.dumps(extra, ensure_ascii=False))
            sys.exit(0)
sys.exit(1)
'
    }

    # collect 写库：校验接口状态 → 最终结果（接口原生字段全量进 extra_json）→ ingest
    # 参数：$1=channel $2=slot $3=原始响应 JSON $4=条目标题
    _almanac_ingest_raw() {
        local channel="$1" slot="$2" raw="$3" title="$4" tmp_file
        if ! tmp_file="$(mktemp "${TMPDIR:-/tmp}/almanac.XXXXXX.json")"; then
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
title, channel = sys.argv[1], sys.argv[2]
result = doc.get("result")
if isinstance(result, str):
    try:
        result = json.loads(result)
    except Exception:
        result = None
# error_code=0 且 result 为空表示接口该日期暂无数据：不写空条目、不报成功，留给下游直调重试
if not isinstance(result, dict) or not (result.get("yangli") or result.get("yinli")):
    sys.exit(1)
# 默认（精简）：写库结构保持现状；FULL_FIELDS=1 时携带标准列 + raw + __compact。
# extra 始终是接口原生 doc，_almanac_read_from_db 校验 error_code 与 result 后原样返回，输出不变。
compact = {"rank_no": 1, "title": title, "extra": doc}
if os.environ.get("FULL_FIELDS") == "1":
    def pick(*keys):
        for k in keys:
            v = result.get(k)
            if v not in (None, ""):
                return str(v)
        return ""
    item = dict(compact)
    item.update({
        "subtitle": pick("yinli", "lunar", "lunarYear"),
        "trend": None,
        "item_id": pick("id"),
        "item_url": "",
        "image_url": "",
        "item_type": channel,
        "value_text": pick("yangli", "date", "weekday"),
        "value_num": None,
        "raw": doc,
        "__compact": compact,
    })
    compact = item
print(json.dumps([compact], ensure_ascii=False))
' "$title" "$channel" > "$tmp_file"; then
            rm -f "$tmp_file"
            return 1
        fi
        if ! _external_data_call external_data_ingest almanac "$channel" "$slot" "$tmp_file"; then
            rm -f "$tmp_file"
            return 1
        fi
        rm -f "$tmp_file"
        printf 'source=almanac channel=%s slot=%s items=1\n' "$channel" "$slot"
    }
fi

# -----------------------------------------
# 直接抓接口（collect 与 show / message 回退共用）
# -----------------------------------------
_almanac_fetch_direct() {
    local date_str="$1" api_url="http://v.juhe.cn/laohuangli/d"
    curl -fsS -m 10 "${api_url}?key=${JUHE_ALMANAC_API_KEY}&date=${date_str}" 2>/dev/null
}

# -----------------------------------------
# collect 模式入口（由主脚本 fetch_real_almanac.sh collect 或独立执行调用）
# -----------------------------------------
collect_laohuangli() {
    local date_str slot raw
    if [ -z "${JUHE_ALMANAC_API_KEY:-}" ]; then
        log_error "未配置 JUHE_ALMANAC_KEY，跳过 laohuangli collect"
        return 1
    fi
    date_str="$(TZ=Asia/Shanghai date +%Y%m%d)"
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%d')"
    if ! raw="$(_almanac_fetch_direct "$date_str")" || [ -z "$raw" ]; then
        log_error "老黄历 collect 抓取失败（${date_str}）"
        return 1
    fi
    # collect 入口：写库时开启全字段（标准列 + raw + __compact）
    FULL_FIELDS=1 _almanac_ingest_raw laohuangli "$slot" "$raw" "今日黄历 ${date_str}"
}

# 获取真实黄历
# 参数：
#   $1 - 日期字符串（可选，YYYYMMDD 或 YYYY-MM-DD，默认今天）
# 返回：
#   成功：返回0，stdout 输出 Markdown 文本
#   失败：返回1，stdout 输出错误标记
get_real_almanac() {
    local date_str="${1:-$(date +%Y%m%d)}"
    local orig_input="$date_str"

    # 如果传入的是YYYY-MM-DD格式，转换为YYYYMMDD
    if [[ "$date_str" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
        date_str=$(echo "$date_str" | tr -d '-')
        log_info "📆 日期格式转换: ${orig_input} → ${date_str}"
    fi
    log_info "🔍 准备获取黄历数据（目标日期: ${date_str}）"

    # 如果没有配置API Key，返回提示
    if [ -z "$JUHE_ALMANAC_API_KEY" ]; then
        log_warning "未配置聚合数据API Token，请在 .env 中设置 JUHE_ALMANAC_KEY"
        echo "API_TOKEN_NOT_CONFIGURED"
        return 1
    fi
    log_info "🔑 API Key 已加载（长度: ${#JUHE_ALMANAC_API_KEY}）"

    # 只有目标日期 == 今天时才读结构化表（库里只沉淀今日黄历），
    # 否则直接实调 API，避免把历史日期数据当成今日结果展示
    local today_ymd
    today_ymd=$(TZ=Asia/Shanghai date +%Y%m%d)
    local response=""
    if [ "${date_str}" = "${today_ymd}" ] && response="$(_almanac_read_from_db laohuangli)"; then
        log_info "🗂  命中结构化表 hp_external_item（source=almanac, channel=laohuangli），跳过 API 请求"
    else
        local api_url="http://v.juhe.cn/laohuangli/d"
        log_info "🌐 调用聚合数据老黄历API: ${api_url}"
        local start_ts
        start_ts=$(now_ms)
        if ! response="$(_almanac_fetch_direct "$date_str")" || [ -z "$response" ]; then
            local end_ts=$(now_ms)
            local cost=$((end_ts - start_ts))
            log_error "API请求失败（响应为空，耗时: ${cost}ms）"
            echo "API_REQUEST_FAILED"
            return 1
        fi
        log_info "📥 API 响应已接收（bytes=${#response}）"
        log_duration "$start_ts" "聚合数据老黄历API 调用完成"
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

    # 解析JSON数据（根据实际API返回结构）
    log_info "🧩 开始解析黄历字段..."
    local yangli=$(json_get_string "$response" yangli)
    local yinli=$(json_get_string "$response" yinli)
    local wuxing=$(json_get_string "$response" wuxing)
    local chongsha=$(json_get_string "$response" chongsha)
    local baiji=$(json_get_string "$response" baiji)
    local jishen=$(json_get_string "$response" jishen)
    local yi=$(json_get_string "$response" yi)
    local xiongshen=$(json_get_string "$response" xiongshen)
    local ji=$(json_get_string "$response" ji)

    log_info "   阳历: ${yangli:-<空>}"
    log_info "   农历: ${yinli:-<空>}"
    log_info "   五行: ${wuxing:-<空>}"
    log_info "   冲煞: ${chongsha:-<空>}"
    log_info "   宜:   ${yi:-<空>}"
    log_info "   忌:   ${ji:-<空>}"

    # 关键字段缺失：接口 error_code=0 但 result 为空（如跨年数据未更新），
    # 明确返回失败标记，不输出只有标题和空字段的「空壳黄历」
    if [ -z "$yangli" ] && [ -z "$yinli" ]; then
        log_error "黄历接口暂无 ${date_str} 数据（error_code=0 但 result 为空）"
        echo "ALMANAC_DATA_UNAVAILABLE"
        return 1
    fi

    # 生成Markdown格式
    log_info "📝 生成 Markdown 输出..."
    cat << ALMANAC
## 📅 今日黄历

**阳历**：${yangli}
**农历**：${yinli}
**五行**：${wuxing}

✅ **宜**：${yi}
❌ **忌**：${ji}

**冲煞**：${chongsha}
**吉神**：${jishen}
**凶神**：${xiongshen}
**彭祖百忌**：${baiji}

💡 黄历仅供参考，理性对待
ALMANAC

    log_success "真实黄历获取成功（${date_str}）"
    return 0
}

# 独立执行 collect 时的最小自举（被主脚本 source 时不触发）
if [ "${BASH_SOURCE[0]}" = "$0" ] && [ "${1:-}" = "collect" ]; then
    _ALM_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    source "${_ALM_DIR}/../project_config.sh"
    LOG_FILE="external_data.log"
    source "${PROJECT_DIR}/log_utils.sh"
    source "${PROJECT_DIR}/env_config.sh"
    load_db_env_config
    JUHE_ALMANAC_API_KEY="${JUHE_ALMANAC_KEY:-}"
    collect_laohuangli
    exit $?
fi
