#!/bin/bash
# ======================================
# 每日一言卡片
# ======================================
#
# 功能说明：
#   1. 获取金山词霸每日英语（失效时降级复用历史沉淀句子）
#   2. 获取一言API的随机名言（失效时读 hp_reminder_quotes 励志语录库）
#   3. 生成每日一言卡片
#   4. collect 模式：直接抓接口 → 最终结果写入 hp_external_*（不写 api_responses 归档）
#      card / data 优先读 hp_external_item，读不到才直接 curl -f 回退
#
# 使用方式：
#   bash scripts/tools/daily_word.sh          # 出卡片
#   bash scripts/tools/daily_word.sh collect  # 定时抓取写入新结构化表
#   source scripts/tools/daily_word.sh        # 只复用 fetch_data（凌晨预取）
#
# 注：open.iciba.com/dsapi/ 自 2026-10-28 起不可用。fetch_data 是卡片与凌晨预取
#     共用的唯一取数入口，缺一路数据不再让整个流程失败。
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
# 每日一词历史库（业务 KV，仅用于英文降级 / 留档；与 api_responses 归档无关）
source "${PROJECT_DIR}/dailyword_library.sh"

OUTPUT_FILE="${CARD_OUTPUT_DIR}/daily_word_card.png"
SVG_FILE="/tmp/daily_word_card.svg"
EXTERNAL_SOURCE="daily_word"

# store.sh 自带 set -euo pipefail：统一放进子 shell 调用，避免改变本脚本运行环境
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}

# -----------------------------------------
# 直接抓两路接口（collect 与 card / data 回退共用）
# 不再调用 fetch_url（其内部走缓存辅助）/ 不写 api_responses 归档
# -----------------------------------------
_fetch_direct_data() {
    local iciba hitokoto
    iciba=$(curl -fsS --max-time 8 "https://open.iciba.com/dsapi/" \
        -H "User-Agent: Mozilla/5.0" 2>/dev/null) || iciba=""
    hitokoto=$(curl -fsS --max-time 8 "https://v1.hitokoto.cn/?c=d&c=h&c=i&c=k" \
        -H "User-Agent: Mozilla/5.0" 2>/dev/null) || hitokoto=""

    # jq 的 // 只对 null/false 兜底，空字符串 "" 是 truthy 会被原样带出；
    # 接口返回空 body 时 jq 无输入也直接输出空 —— 用 select(length>0) 统一过滤
    local eng chn quote from
    eng=$(printf '%s' "${iciba}"    | jq -r '((.content // "") | select(length > 0))'    2>/dev/null || true)
    chn=$(printf '%s' "${iciba}"    | jq -r '((.note // "") | select(length > 0))'       2>/dev/null || true)
    quote=$(printf '%s' "${hitokoto}" | jq -r '((.hitokoto // "") | select(length > 0))' 2>/dev/null || true)
    from=$(printf '%s' "${hitokoto}" | jq -r '((.from // "") | select(length > 0))'      2>/dev/null || true)

    local english_source="iciba"
    if [ -z "${eng}" ] || [ -z "${chn}" ]; then
        log_warning "⚠️  金山词霸每日英语不可用（open.iciba.com/dsapi/ 超时或返回空），降级复用历史沉淀"
        local fallback
        fallback=$(dailyword_fallback_english)
        eng=$(printf '%s' "${fallback}" | jq -r '.english // ""' 2>/dev/null || true)
        chn=$(printf '%s' "${fallback}" | jq -r '.chinese // ""' 2>/dev/null || true)
        english_source=$(printf '%s' "${fallback}" | jq -r '.english_source // "static"' 2>/dev/null || true)
    fi

    if [ -z "${quote}" ]; then
        log_warning "⚠️  一言 API 不可用，改读励志语录库（hp_reminder_quotes）"
        if [ -f "${PROJECT_DIR}/inspirational_quotes.sh" ]; then
            quote=$(bash "${PROJECT_DIR}/inspirational_quotes.sh" daily quotes.quotes 2>/dev/null || true)
        fi
        [ -n "${quote}" ] || log_warning "⚠️  励志语录库也无数据，本次正文字段留空"
    fi
    [ -n "${from}" ] || from="佚名"
    # 历史库也不可用时留空，由调用方按「取数失败」处理，不写死替代句子
    if [ -z "${eng}" ] || [ -z "${chn}" ]; then
        eng=""
        chn=""
        english_source="empty"
    fi
    [ -n "${english_source}" ] || english_source="empty"

    jq -n \
        --arg eng "${eng}" --arg chn "${chn}" \
        --arg quote "${quote}" --arg from "${from}" \
        --arg src "${english_source}" \
        '{english:$eng, chinese:$chn, quote:$quote, from:$from, english_source:$src}'
}

# -----------------------------------------
# 读新结构化表：只要今天 slot 的完整结果，读不到返回非 0
# -----------------------------------------
read_from_db() {
    local rows
    rows="$(_external_data_call external_data_read "$EXTERNAL_SOURCE" "")" || return 1
    printf '%s' "$rows" | python3 -c '
import json, sys
from datetime import datetime, timezone, timedelta
try:
    rows = json.load(sys.stdin)
except Exception:
    sys.exit(1)
today = datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d")
for row in rows:
    if str(row.get("slot") or "")[:10] != today:
        continue
    extra = row.get("extra")
    if not isinstance(extra, dict):
        continue
    if not (extra.get("english") and extra.get("chinese") and extra.get("quote")):
        continue
    print(json.dumps(extra, ensure_ascii=False))
    sys.exit(0)
sys.exit(1)
'
}

# -----------------------------------------
# collect 模式：强制直接抓接口 → 完整结果写入 hp_external_*
# source=daily_word，channel 空，slot=YYYY-MM-DD
# -----------------------------------------
collect_to_db() {
    local slot items_json tmp_file
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%d')"
    if ! items_json="$(_fetch_direct_data)" || [ -z "$items_json" ]; then
        log_error "每日一言 collect 抓取失败"
        return 1
    fi
    if ! printf '%s' "$items_json" | jq -e \
        '(((.quote // "") | length) > 0) and (((.english // "") | length) > 0) and (((.chinese // "") | length) > 0)' \
        >/dev/null 2>&1; then
        log_error "每日一言 collect 结果不完整"
        return 1
    fi
    if ! tmp_file="$(mktemp "${TMPDIR:-/tmp}/daily_word.XXXXXX.json")"; then
        log_error "每日一言 collect 创建临时文件失败"
        return 1
    fi
    if ! printf '%s' "$items_json" | FULL_FIELDS="${FULL_FIELDS:-0}" python3 -c '
import json, sys, os
d = json.load(sys.stdin)
# 默认（精简）：写库结构保持现状；FULL_FIELDS=1 时携带标准列 + raw + __compact。
# extra 保持归一化 5 字段，read_from_db 原样 json.dumps(extra)，data 输出不变。
compact = {
    "rank_no": 1,
    "title": d.get("quote"),
    "subtitle": d.get("english"),
    "value_text": d.get("english"),
    "item_type": "daily_word",
    "extra": d,
}
if os.environ.get("FULL_FIELDS") == "1":
    item = dict(compact)
    item.update({
        "subtitle": d.get("english"),
        "trend": None,
        "item_id": str(d.get("english_source") or "daily_word"),
        "item_url": "",
        "image_url": "",
        "item_type": "daily_word",
        "value_text": d.get("english"),
        "value_num": None,
        "raw": d,
        "__compact": compact,
    })
    compact = item
print(json.dumps([compact], ensure_ascii=False))
' > "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "每日一言 collect 生成条目失败"
        return 1
    fi
    if ! _external_data_call external_data_ingest "$EXTERNAL_SOURCE" "" "$slot" "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "每日一言 collect 入库失败"
        return 1
    fi
    rm -f "$tmp_file"
    # 沉淀到业务历史库（只增不删，与 api_responses 归档无关）
    persist_dailyword "$items_json"
    printf 'source=%s slot=%s items=1\n' "$EXTERNAL_SOURCE" "$slot"
}

# -----------------------------------------
# 卡片 / 预取共用取数入口：优先读新表，读不到才直接 curl -f
# -----------------------------------------
fetch_data() {
    local items_json=""
    if items_json="$(read_from_db)"; then
        log_info "🗂  命中结构化表 hp_external_item（source=daily_word）"
        printf '%s' "$items_json"
        return 0
    fi
    log_warning "新表暂无今日数据，回退直接 curl -f 抓取"
    items_json="$(_fetch_direct_data)" || return 1
    # 沉淀到业务历史库（只增不删；失败不影响展示）
    persist_dailyword "${items_json}"
    printf '%s' "$items_json"
}

generate_card() {
    local items_json="$1"
    local date_str="$2"

    # Node 负责：计算行数、输出 body 中所有动态 text 行，并把卡片总高度通过 stdout 最后一行返回给 bash。
    local body card_h
    body=$(node -e "
const data = JSON.parse(process.argv[1]);

function wrapText(text, maxLen) {
  const lines = [];
  let line = '';
  for (let i = 0; i < text.length; i++) {
    line += text[i];
    if (line.length >= maxLen || i === text.length - 1) {
      lines.push(line);
      line = '';
    }
  }
  return lines;
}

const engLines = wrapText(data.english, 50);
const chnLines = wrapText(data.chinese, 40);
const quoteLines = wrapText(data.quote, 40);

// 布局计算：保持与原版完全一致
let y = 200;
engLines.forEach((line, i) => { y += i === 0 ? 0 : 40; y += 45; });
y += 10;
chnLines.forEach(() => { y += 40; });
y += 60;
const divider_y = y;
y += 60;
const quote_y = y;
quoteLines.forEach(() => { y += 42; });
y += 20;
y += 50;
const h = y + 70;

// 输出 body（不含 header / footer / </svg>）
const body = [
  ...engLines.map((l, i) => \`  <text x=\"540\" y=\"\${200 + i * 45}\" font-family=\"Noto Sans CJK SC, sans-serif\" font-size=\"28\" font-style=\"italic\" fill=\"#ffffffdd\" text-anchor=\"middle\">\${l}</text>\`),
  ...chnLines.map((l, i) => \`  <text x=\"540\" y=\"\${200 + engLines.length * 45 + 10 + i * 40}\" font-family=\"Noto Sans CJK SC, sans-serif\" font-size=\"24\" fill=\"#ffffff99\" text-anchor=\"middle\">\${l}</text>\`),
  \`  <line x1=\"400\" y1=\"\${divider_y}\" x2=\"680\" y2=\"\${divider_y}\" stroke=\"#ffffff30\" stroke-width=\"1\"/>\`,
  ...quoteLines.map((l, i) => \`  <text x=\"540\" y=\"\${quote_y + i * 42}\" font-family=\"Noto Sans CJK SC, sans-serif\" font-size=\"26\" fill=\"#ffffffdd\" text-anchor=\"middle\">\${l}</text>\`),
  \`  <text x=\"540\" y=\"\${quote_y + quoteLines.length * 42 + 20}\" font-family=\"Noto Sans CJK SC, sans-serif\" font-size=\"22\" fill=\"#ffffff88\" text-anchor=\"middle\">—— \${data.from}</text>\`,
].join('\n');

// 约定：stdout 前面是 body，最后一行单独输出高度，方便 bash 用 tail -n1 读取
console.log(body);
console.log('__H__' + h);
" "$items_json")

    card_h=$(echo "$body" | awk -F'__H__' '/^__H__/{print $2}')
    body=$(echo "$body" | grep -v '^__H__')

    {
        svg_header "$card_h" "#2E1A0A" "#1A0E05" "每日一言" "${date_str}"
        echo "$body"
        if [ "$(printf '%s' "${items_json}" | jq -r '.english_source // "iciba"')" != "iciba" ]; then
            svg_footer "$card_h" "数据来源：历史沉淀 · 一言"
        else
            svg_footer "$card_h" "数据来源：金山词霸 · 一言"
        fi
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
    log_info "每日一言卡片生成启动"
    log_info "当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    local date_str
    date_str=$(get_date_str)

    local items_json
    items_json=$(fetch_data) || exit 1

    # data / json 模式：新表读取路径不经过 emit_raw，这里显式暂存完整结果
    if [ "${CARD_OUTPUT_MODE:-card}" != "card" ]; then
        printf '%s' "$items_json" > "$CARD_RAW_FILE"
        printf 'json' > "${CARD_RAW_FILE}.fmt"
        flush_raw_output
    fi

    generate_card "$items_json" "$date_str"

    log_success "卡片生成完成: $OUTPUT_FILE"
    log_info "======================================"
    echo "$OUTPUT_FILE"
}

# 被 source 时（凌晨预取复用 fetch_data）不执行 main，避免顺带生成 PNG
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
    main "$@"
fi
