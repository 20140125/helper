#!/bin/bash
# ======================================
# card_utils 子模块：腾讯行情统一取数
# ======================================
# 被 card_utils.sh 主入口 source，禁止直接执行（collect 除外）
# 提供：fetch_gtimg_quotes / collect_finance / gtimg_slot_is_current
# ======================================
#
# 背景：A股 / 港股 / 美股 / 黄金白银四张卡片原本各自请求
#   https://qt.gtimg.cn/q=<自己的代码>
# 标的完全不同，但接口是同一个、支持一次传多个代码。四个脚本是独立进程，
# 一天内被各调用一次就是 4 趟 HTTP。这里一次请求拉全量代码，最终结果写入
# hp_external_*（source=finance），展示侧只读新表，不再需要分钟级共享缓存。
#
# 数据源切换：
#   - collect_finance：直接 curl -f 抓接口 → 逐条写入 hp_external_*（不写 api_responses 归档）
#   - fetch_gtimg_quotes：优先 external_data_read 读新表；读不到才直接 curl -f 回退
#   - 不再调用 cached_curl / read_cached_api_response / archive_api_response / api_cache_path
# 抓取时点：finance 不进 collect_all.sh 的 01:00 预取，由 A 股大盘推送（09:30 / 15:00）
#   按库优先检查当前小时批次：已有就直接读，缺失才 collect_finance 入库，
#   卡片与 hp_external_* 都是同一批盘中实时价；
#   collect 失败时 GTIMG_FORCE_DIRECT=1 跳过旧批次，直接打接口保证实时性。
#
# 数据格式：腾讯返回 GBK 文本，形如
#   v_sh000001="1~上证指数~000001~3808.05~...";
# 本模块统一 iconv 成 UTF-8 再吐出，调用方按自己的代码 grep 行即可。

# 全量行情代码（A股指数 + 港股指数 + 美股指数 + 黄金白银）
# 新增行情卡片时把代码追加到这里，即可自动共享同一次请求
GTIMG_ALL_CODES="sh000001,sz399001,sz399006,sh000688,sh000698,sh000680,hkHSI,hkHSCEI,hkHSTECH,usNDX,usDJI,usINX,hf_GC,hf_SI"

GTIMG_EXTERNAL_SOURCE="finance"
_GTIMG_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# store.sh 自带 set -euo pipefail：放进子 shell 调用，
# 避免改变「source 了 card_utils.sh 的卡片脚本」的 shell 选项
_gtimg_external_call() {
    local fn="$1"; shift
    local base="${PROJECT_DIR:-${_GTIMG_DIR}/../..}"
    ( source "${base}/external_data/store.sh"; "$fn" "$@" )
}

# 直接抓接口（collect 与 card / data 回退共用），不再经过缓存函数
_gtimg_fetch_direct() {
    curl -fsS --max-time 10 "https://qt.gtimg.cn/q=${GTIMG_ALL_CODES}" 2>/dev/null \
        | iconv -f GBK -t UTF-8 2>/dev/null
}

# 读新结构化表：把逐条 extra.raw_line 还原成腾讯原始响应文本
_gtimg_read_from_db() {
    local rows
    rows="$(_gtimg_external_call external_data_read "$GTIMG_EXTERNAL_SOURCE" "")" || return 1
    printf '%s' "$rows" | python3 -c '
import json, sys
try:
    rows = json.load(sys.stdin)
except Exception:
    sys.exit(1)
lines = []
for row in rows:
    extra = row.get("extra")
    if isinstance(extra, dict) and extra.get("raw_line"):
        lines.append(extra["raw_line"])
if not lines:
    sys.exit(1)
print("\n".join(lines))
'
}

# -----------------------------------------
# collect 模式：直接抓接口 → 逐条结构化 → 写 hp_external_*
# source=finance，channel 空，slot=YYYY-MM-DDTHH
# extra_json 保留每行原生字段（raw_line / fields 数组）
# -----------------------------------------
gtimg_slot_is_current() {
    local slot rows
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    rows="$(_gtimg_external_call external_data_read "$GTIMG_EXTERNAL_SOURCE" "")" || return 1
    printf '%s' "$rows" | SLOT="$slot" python3 -c '
import json, os, sys
try:
    rows = json.load(sys.stdin)
except Exception:
    sys.exit(1)
slot = os.environ.get("SLOT", "")
sys.exit(0 if rows and any(r.get("slot") == slot for r in rows) else 1)
'
}

collect_finance() {
    local slot raw tmp_file count
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    if ! raw="$(_gtimg_fetch_direct)" || [ -z "$raw" ]; then
        log_error "腾讯行情 collect 抓取失败"
        return 1
    fi
    if ! tmp_file="$(mktemp "${TMPDIR:-/tmp}/finance.XXXXXX.json")"; then
        log_error "腾讯行情 collect 创建临时文件失败"
        return 1
    fi
    if ! printf '%s' "$raw" | FULL_FIELDS="${FULL_FIELDS:-0}" python3 -c '
import json, re, sys, os
full = os.environ.get("FULL_FIELDS") == "1"
def fat(parts, idx):
    return parts[idx] if len(parts) > idx else ""
# 默认（精简）：写库结构保持现状；FULL_FIELDS=1 时逐条携带标准列 + raw + __compact。
# extra 仍是 raw_line/code/fields，_gtimg_read_from_db 只取 raw_line 还原原始文本，输出不变。
items = []
for line in sys.stdin.read().splitlines():
    m = re.match(r"^v_([A-Za-z0-9_]+)=\"(.*)\"\s*;?\s*$", line)
    if not m:
        continue
    code, body = m.group(1), m.group(2)
    fields = body.split("~")
    name = fields[1] if len(fields) > 1 else code
    price = fields[3] if len(fields) > 3 else None
    try:
        value_num = float(price) if price not in (None, "") else None
    except (TypeError, ValueError):
        value_num = None
    raw_obj = {"raw_line": line, "code": code, "fields": fields}
    compact = {
        "rank_no": len(items) + 1,
        "title": name,
        "value_text": price,
        "value_num": value_num,
        "item_id": code,
        "item_type": "quote",
        "extra": raw_obj,
    }
    if full:
        change = fat(fields, 31)
        pct = fat(fields, 32)
        stamp = fat(fields, 30)
        try:
            chg = float(change)
            trend = 1 if chg > 0 else (-1 if chg < 0 else 0)
        except (TypeError, ValueError):
            trend = None
        # 黄金 / 白银等品种的 fields 无涨跌/时间字段，避免产出 "涨跌  (%) ·" 这类空壳值
        subtitle = ("涨跌 %s (%s%%) · %s" % (change, pct, stamp)).strip() \
            if (change or pct or stamp) else None
        item = dict(compact)
        item.update({
            "subtitle": subtitle,
            "trend": trend,
            "item_id": code,
            "item_url": "",
            "image_url": "",
            "item_type": "quote",
            "value_text": price,
            "value_num": value_num,
            "raw": raw_obj,
            "__compact": compact,
        })
        compact = item
    items.append(compact)
if not items:
    sys.exit(1)
print(json.dumps(items, ensure_ascii=False))
' > "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "腾讯行情 collect 解析失败"
        return 1
    fi
    count="$(python3 -c 'import json,sys; print(len(json.load(open(sys.argv[1]))))' "$tmp_file")"
    if ! _gtimg_external_call external_data_ingest "$GTIMG_EXTERNAL_SOURCE" "" "$slot" "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "腾讯行情 collect 入库失败"
        return 1
    fi
    rm -f "$tmp_file"
    printf 'source=%s slot=%s items=%s\n' "$GTIMG_EXTERNAL_SOURCE" "$slot" "$count"
}

# 拉取行情原始文本（GBK 已转 UTF-8）
# 参数：$@... 可选，只保留这些代码的行（如 sh000001 hkHSI）；不传则返回全量。
#       传代码能让 data / json 原始输出模式只吐本卡片相关的数据，不夹带其它市场
# 输出：stdout 输出腾讯原始响应（UTF-8）；失败或无匹配行返回 1 且无输出
# 用法：raw=$(fetch_gtimg_quotes hf_GC hf_SI) || exit 1
fetch_gtimg_quotes() {
    local body=""
    # 推送时 collect 失败后置位：跳过库里可能存在的旧批次，直接打接口保证实时性
    if [ "${GTIMG_FORCE_DIRECT:-0}" = "1" ]; then
        body="$(_gtimg_fetch_direct)" || return 1
        [ -n "$body" ] || return 1
    # 优先读新结构化表；读不到才直接 curl -f 抓接口（不写 api_responses 归档）
    elif ! body="$(_gtimg_read_from_db)"; then
        body="$(_gtimg_fetch_direct)" || return 1
        [ -n "$body" ] || return 1
    fi

    # 未指定代码 → 返回全量；否则只保留指定代码的行
    if [ "$#" -eq 0 ]; then
        printf '%s' "${body}"
        return 0
    fi

    local pattern="" code
    for code in "$@"; do
        if [ -n "${pattern}" ]; then
            pattern="${pattern}|"
        fi
        pattern="${pattern}v_${code}="
    done
    printf '%s' "${body}" | grep -E "^(${pattern})" || return 1
}

# 独立执行 collect 时的最小自举（被 card_utils.sh source 时不触发）
if [ "${BASH_SOURCE[0]}" = "$0" ] && [ "${1:-}" = "collect" ]; then
    source "${_GTIMG_DIR}/../../project_config.sh"
    LOG_FILE="external_data.log"
    source "${PROJECT_DIR}/log_utils.sh"
    # 独立 collect 入口：写库时开启全字段（标准列 + raw + __compact）
    FULL_FIELDS=1 collect_finance
    exit $?
fi
