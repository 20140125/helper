#!/bin/bash
# ======================================
# AI 新闻 Top10
# ======================================
#
# 功能说明：
#   1. 抓取 Hacker News AI 相关热门新闻 Top10
#   2. 生成卡片（与 tencent_hot 等模板保持同款风格）
#   3. collect 模式：结构化写入 hp_external_*（source=ai_news），不渲染卡片
#
# 使用方式：
#   bash scripts/tools/ai_news_card_gen.sh
#   bash scripts/tools/ai_news_card_gen.sh collect
#
# 作者：智能提醒系统
# 更新：2026-12-24（新增 collect 模式）
# ======================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../project_config.sh"
LOG_FILE="tools.log"
source "${PROJECT_DIR}/log_utils.sh"
source "${SCRIPT_DIR}/card_utils.sh"

OUTPUT_FILE="${CARD_OUTPUT_DIR}/ai_news_card.png"
SVG_FILE="/tmp/ai_news_card.svg"

# 1) 抓取数据（HN AI 新闻 Top15）
fetch_data() {
    local raw
    raw=$(fetch_hn_ai_news_top 15)
    if [ -z "$raw" ]; then
        log_error "Hacker News AI 新闻获取失败"
        return 1
    fi
    # 原始输出模式（data / json）：HN 抓取结果为 "score|title|url" 行文本
    emit_raw "$raw" text
    echo "$raw"
}

# 2) 解析数据 → JSON 数组
parse_data() {
    local raw="$1"
    local items_json
    items_json=$(echo "$raw" | node -e "
const fs = require('fs');
const lines = fs.readFileSync(0, 'utf8').split('\n').filter(Boolean);
const items = lines.slice(0, 15).map(l => {
    const [score, title] = l.split('|');
    return { title: (title || '').trim(), score: (score || '0').trim() };
});
console.log(JSON.stringify(items));
")

    if [ -z "$items_json" ] || [ "$items_json" = "[]" ]; then
        log_error "HN 数据解析失败"
        return 1
    fi
    echo "$items_json"
}

# 3) 生成卡片
generate_card() {
    local items_json="$1" date_str="$2"

    local rows_json
    rows_json=$(node -e "
const items = JSON.parse(process.argv[1]);
function trunc(s, n) { return s && s.length > n ? s.slice(0, n) + '...' : (s || ''); }
const out = items.map((item, i) => ({
    num: String(i + 1).padStart(2, '0'),
    title: trunc(item.title, 36),
    score: (item.score || '0') + ' pts',
}));
console.log(JSON.stringify(out));
" "$items_json")

    local count; count=$(echo "$rows_json" | jq 'length')
    local row_h=78 row_gap=14 start_y=195
    local h=$(( start_y + count * (row_h + row_gap) + 70 ))

    {
        svg_header "$h" "#1A1A2E" "#16213E" "AI 早报" "${date_str}  Top15"

        local i=0 y=$start_y
        while [ "$i" -lt "$count" ]; do
            local num title score
            num=$(echo "$rows_json"   | jq -r ".[$i].num")
            title=$(echo "$rows_json" | jq -r ".[$i].title")
            score=$(echo "$rows_json" | jq -r ".[$i].score")
            svg_list_row "$num" "$y" "$title" "$score" "#FF6B6B"
            y=$((y + row_h + row_gap))
            i=$((i + 1))
        done

        svg_footer "$h" "数据来源：Hacker News"
    } > "$SVG_FILE"

    render_card "$SVG_FILE" "$OUTPUT_FILE"
}

EXTERNAL_SOURCE="ai_news"

# store.sh 自带 set -euo pipefail：放进子 shell 调用，避免影响卡片脚本的 shell 选项
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}

# collect 模式：抓 HN AI 新闻 → 结构化写入 hp_external_*（不渲染卡片）
collect_to_db() {
    local slot raw items_json tmp_file count
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    if ! raw="$(fetch_data)" || [ -z "$raw" ]; then
        log_error "HN AI 新闻 collect 抓取失败"
        return 1
    fi
    if ! items_json="$(parse_data "$raw")" || [ -z "$items_json" ] || [ "$items_json" = "[]" ]; then
        log_error "HN AI 新闻 collect 解析失败"
        return 1
    fi
    if ! tmp_file="$(mktemp "${TMPDIR:-/tmp}/ai_news.XXXXXX.json")"; then
        log_error "HN AI 新闻 collect 创建临时文件失败"
        return 1
    fi
    if ! printf '%s' "$items_json" | python3 -c '
import json, sys
try:
    rows = json.load(sys.stdin)
except Exception:
    sys.exit(1)
if not isinstance(rows, list) or not rows:
    sys.exit(1)
items = []
for i, row in enumerate(rows, 1):
    if not isinstance(row, dict):
        continue
    title = str(row.get("title") or "").strip()
    if not title:
        continue
    score = str(row.get("score") or "").strip()
    try:
        num = float(score) if score else None
    except ValueError:
        num = None
    compact = {
        "rank_no": len(items) + 1,
        "title": title,
        "value_text": score or None,
        "value_num": num,
        "item_type": "news",
        "extra": {},
    }
    item = dict(compact)
    item["extra"] = {"__compact": compact, "raw": row}
    items.append(item)
if not items:
    sys.exit(1)
print(json.dumps(items, ensure_ascii=False))
' > "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "HN AI 新闻 collect 结构化失败"
        return 1
    fi
    count="$(python3 -c 'import json,sys; print(len(json.load(open(sys.argv[1]))))' "$tmp_file")"
    if ! _external_data_call external_data_ingest "$EXTERNAL_SOURCE" "" "$slot" "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "HN AI 新闻 collect 入库失败"
        return 1
    fi
    rm -f "$tmp_file"
    printf 'source=%s slot=%s items=%s\n' "$EXTERNAL_SOURCE" "$slot" "$count"
}

main() {
    if [ "${1:-}" = "collect" ]; then
        collect_to_db || exit 1
        exit 0
    fi

    log_info "======================================"
    log_info "AI 新闻 Top15 卡片生成启动"
    log_info "当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    # 1. 日期
    local date_str
    date_str=$(get_date_str)
    log_info "生成日期: $date_str"

    # 2. 抓取
    local raw
    raw=$(fetch_data) || exit 1
    log_info "数据获取成功"

    # 3. 解析
    local items_json
    items_json=$(parse_data "$raw") || exit 1
    log_info "数据解析完成"

    # 4. 生成
    generate_card "$items_json" "$date_str"
    log_success "卡片生成完成: $OUTPUT_FILE"
    log_info "======================================"

    echo "$OUTPUT_FILE"
}

main "$@"
