#!/bin/bash
# ======================================
# 必应每日壁纸
# ======================================
#
# 功能说明：
#   1. 获取必应每日一图（免费公开接口，无需 API Key）
#   2. 直接把壁纸原图落到 web/public/skill-images/，stdout 输出图片路径
#   3. data / json 模式输出接口原始 JSON（含版权说明）
#   4. collect 模式：直接抓接口 → 结果写入 hp_external_*（不写 api_responses 归档）
#
# 说明：
#   本脚本不渲染 SVG——图片本身就来自上游，直接下载即可。
#   与其它卡片脚本一样支持输出模式开关。
#
# 使用方式：
#   bash scripts/tools/daily_wallpaper.sh
#   bash scripts/tools/daily_wallpaper.sh collect      # 定时抓取写入新结构化表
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

OUTPUT_FILE="${CARD_OUTPUT_DIR}/daily_wallpaper_card.png"
EXTERNAL_SOURCE="wallpaper"

# store.sh 自带 set -euo pipefail：统一放进子 shell 调用，
# 既避免改变本脚本的 shell 选项，也不把旧缓存库的函数带进本脚本
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}

# 直接抓接口（collect 与 card / data 回退共用），不经过 cached_curl / api_responses
fetch_collect() {
    local url="https://cn.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1"
    curl -fsS --max-time 15 "$url" 2>/dev/null
}

# ── collect 模式：直接抓接口 → 结构化 → 写 hp_external_* ──
# 单条结果：extra 里保留接口全部原生字段（images / tooltips 等）
collect_to_db() {
    local slot raw tmp_file
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%d')"
    if ! raw="$(fetch_collect)" || [ -z "$raw" ]; then
        log_error "必应壁纸 collect 抓取失败"
        return 1
    fi
    if ! tmp_file="$(mktemp "${TMPDIR:-/tmp}/wallpaper.XXXXXX.json")"; then
        log_error "必应壁纸 collect 创建临时文件失败"
        return 1
    fi
    if ! printf '%s' "$raw" | FULL_FIELDS="${FULL_FIELDS:-0}" python3 -c '
import json, os, sys
doc = json.load(sys.stdin)
img = (doc.get("images") or [{}])[0]
rel = img.get("url") or ""
full = "https://cn.bing.com" + rel if rel.startswith("/") else rel
# 默认（精简）：写库结构保持现状；FULL_FIELDS=1 时携带标准列 + raw + __compact。
# extra 保持接口原始 doc（read_from_db 原样 json.dumps(extra)），data 输出不变。
compact = {
    "rank_no": 1,
    "title": img.get("title") or img.get("copyright") or "必应每日壁纸",
    "subtitle": img.get("copyright"),
    "value_text": img.get("enddate"),
    "item_url": full,
    "image_url": full,
    "extra": doc,
}
if os.environ.get("FULL_FIELDS") == "1":
    enddate = img.get("enddate")
    try:
        value_num = int(enddate)
    except (TypeError, ValueError):
        value_num = None
    item = dict(compact)
    item.update({
        "subtitle": img.get("copyright"),
        "trend": None,
        "item_id": str(img.get("hsh") or enddate or "wallpaper"),
        "item_url": full,
        "image_url": full,
        "item_type": "wallpaper",
        "value_text": enddate,
        "value_num": value_num,
        "raw": doc,
        "__compact": compact,
    })
    compact = item
print(json.dumps([compact], ensure_ascii=False))
' > "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "必应壁纸 collect 生成条目失败"
        return 1
    fi
    if ! _external_data_call external_data_ingest "$EXTERNAL_SOURCE" "" "$slot" "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "必应壁纸 collect 入库失败"
        return 1
    fi
    rm -f "$tmp_file"
    printf 'source=%s slot=%s items=1\n' "$EXTERNAL_SOURCE" "$slot"
}

# ── card / data 模式：优先读 hp_external_item，读不到返回非 0 触发回退 ──
read_from_db() {
    local rows
    rows="$(_external_data_call external_data_read "$EXTERNAL_SOURCE" "")" || return 1
    printf '%s' "$rows" | python3 -c '
import json, sys
try:
    rows = json.load(sys.stdin)
except Exception:
    sys.exit(1)
if not rows:
    sys.exit(1)
extra = rows[0].get("extra")
if not isinstance(extra, dict) or not extra.get("images"):
    sys.exit(1)
print(json.dumps(extra, ensure_ascii=False))
'
}

main() {
    # collect 模式：定时抓取写入新结构化表，不下载图片、不写 api_responses 归档
    if [ "${1:-}" = "collect" ]; then
        # collect 走全字段写入（标准列 + raw + __compact）；card / data 仍走精简读回
        FULL_FIELDS=1 collect_to_db || exit 1
        exit 0
    fi

    log_info "======================================"
    log_info "必应每日壁纸获取启动"
    log_info "当前时间: $(TZ=Asia/Shanghai date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    # 优先读新结构化表；读不到才直接 curl -f 抓接口（不再调用 cached_curl / 不写归档）
    local meta
    if meta="$(read_from_db)" && [ -n "$meta" ]; then
        log_info "数据读取成功（hp_external_item）"
    else
        log_warning "新表暂无数据，回退直接 curl -f 抓取"
        meta="$(fetch_collect)" || exit 1
    fi

    # 原始数据模式（data / json）：只吐接口返回的原始 JSON（含壁纸地址与版权说明），
    # 不再下载本地图片 —— 预览展示的是上游接口地址，而非本地固定路径的卡片图。
    # card 模式下 flush_raw_output 返回 1，继续走下面的下载与出图流程。
    emit_raw "$meta"
    flush_raw_output

    local img_path copyright
    img_path=$(echo "$meta" | jq -r '.images[0].url // empty')
    copyright=$(echo "$meta" | jq -r '.images[0].copyright // empty')
    if [ -z "$img_path" ]; then
        log_error "壁纸地址解析失败"
        exit 1
    fi
    log_info "壁纸说明: ${copyright}"

    # url 字段是相对路径，需拼接必应域名
    curl -fsS --max-time 25 "https://cn.bing.com${img_path}" -o "$OUTPUT_FILE" 2>/dev/null
    if [ ! -s "$OUTPUT_FILE" ]; then
        log_error "壁纸下载失败"
        exit 1
    fi

    log_success "壁纸保存完成: $OUTPUT_FILE"
    log_info "======================================"

    # 把上游地址 / 版权 / 日期作为元数据交给 Web 侧随图片本体一起入库。
    # 契约：stdout 末行必须保持 PNG 绝对路径（resolveCardImageUrl 依赖），元数据行放在它前面。
    local enddate
    enddate=$(echo "$meta" | jq -r '.images[0].enddate // empty')
    echo "SOURCE_URL=https://cn.bing.com${img_path}"
    echo "COPYRIGHT=${copyright}"
    echo "SOURCE_DATE=${enddate}"
    echo "$OUTPUT_FILE"
}

main "$@"
