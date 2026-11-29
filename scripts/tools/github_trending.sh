#!/bin/bash
# ======================================
# GitHub Trending Top10
# ======================================
#
# 功能说明：
#   1. 获取GitHub近7天最热门的开源项目
#   2. 展示项目名称、星标数和编程语言
#   3. 生成GitHub Trending卡片
#
# 使用方式：
#   bash scripts/tools/github_trending.sh
#   bash scripts/tools/github_trending.sh collect   # 定时抓取写入新结构化表（不归档）
# 说明：card / data 优先读 hp_external_item；新表为空才回退直接 curl -f 抓接口。
#
# 作者：智能提醒系统
# 更新：2026-04-25
# ======================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../project_config.sh"
LOG_FILE="${SCRIPT_DIR}/tools.log"
source "${PROJECT_DIR}/log_utils.sh"
source "${SCRIPT_DIR}/card_utils.sh"

OUTPUT_FILE="${CARD_OUTPUT_DIR}/github_trending_card.png"
SVG_FILE="/tmp/github_trending_card.svg"
EXTERNAL_SOURCE="github_trending"

# store.sh 自带 set -euo pipefail：统一放进子 shell 调用，
# 既避免改变本脚本的 shell 选项，也不把旧缓存库的函数带进本脚本
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}

# 直接抓接口（collect 与 card / data 回退共用），不经过 fetch_url_cached / api_responses
fetch_collect() {
    local week_ago url
    week_ago=$(pc_date_shift -7 '%Y-%m-%d')
    url="https://api.github.com/search/repositories?q=created:>${week_ago}&sort=stars&order=desc&per_page=15"
    local result="" attempt=1 max_attempts=3 retry_sleep=2
    while [ "$attempt" -le "$max_attempts" ]; do
        if result="$(curl -fsS --max-time "${CARD_CURL_TIMEOUT:-10}" "$url" \
            -H "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" \
            -H "Accept: application/vnd.github+json" 2>/dev/null)" && [ -n "$result" ]; then
            break
        fi
        result=""
        attempt=$((attempt + 1))
        if [ "$attempt" -le "$max_attempts" ]; then
            sleep "$retry_sleep"
        fi
    done
    if [ -z "$result" ]; then
        log_error "GitHub数据获取失败"
        return 1
    fi
    printf '%s' "$result"
}

# 原始响应 → 精简后的条目数组
# FULL_FIELDS=1（collect 用）：精简 {repo,stars,lang} 之外补齐接口原生字段（项目主页 /
# 仓库 ID / 描述 / owner 头像 / star 数 / 语言 / 创建时间）+ raw（该仓库完整原始对象）+ __compact，
# store.sh 的 external_data_assemble 据此把 card/data 还原成精简结构。
# 默认（0/未设）输出保持现状精简结构，card / data 行为不变。
parse_data() {
    local result="$1"
    local count
    count=$(echo "$result" | jq '.items | length' 2>/dev/null)
    if [ "$count" = "0" ] || [ -z "$count" ]; then
        log_error "GitHub返回数据为空"
        return 1
    fi
    echo "$result" | jq --arg full "${FULL_FIELDS:-0}" '
        def mk:
            . as $o
            | {repo: .full_name, stars: .stargazers_count, lang: (.language // "N/A")} as $c
            | if $full == "1" then
                $c + {
                    title: ($o.full_name // ""),
                    subtitle: ($o.description // ""),
                    trend: null,
                    item_id: (($o.id // "") | tostring),
                    item_url: ($o.html_url // ""),
                    image_url: ($o.owner.avatar_url // ""),
                    item_type: "repo",
                    value_text: (($o.stargazers_count // 0) | tostring),
                    value_num: ($o.stargazers_count // 0),
                    raw: $o,
                    __compact: $c
                }
              else $c end;
        [.items[:15][] | mk]
    '
}

# ── collect 模式：直接抓接口 → 解析 → 写 hp_external_*，channel 固定空串 ──
collect_to_db() {
    local slot raw parsed tmp_dir manifest ch file count
    local channels=0 items=0 fail=0
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    if ! raw="$(fetch_collect)" || [ -z "$raw" ]; then
        log_error "GitHub Trending collect 抓取失败"
        return 1
    fi
    if ! parsed="$(FULL_FIELDS=1 parse_data "$raw")" || [ -z "$parsed" ] || [ "$parsed" = "[]" ]; then
        log_error "GitHub Trending collect 解析失败"
        return 1
    fi
    if ! tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/github_trending.XXXXXX")"; then
        log_error "GitHub Trending collect 创建临时目录失败"
        return 1
    fi
    if ! manifest="$(_external_data_call external_data_split_parsed items "$parsed" "$tmp_dir")"; then
        rm -rf "$tmp_dir"
        log_error "GitHub Trending collect 拆分条目失败"
        return 1
    fi
    while IFS='|' read -r ch file count; do
        [ -n "$file" ] || continue
        channels=$((channels + 1))
        items=$((items + ${count:-0}))
        if ! _external_data_call external_data_ingest "$EXTERNAL_SOURCE" "" "$slot" "$file"; then
            fail=$((fail + 1))
        fi
    done <<< "$manifest"
    rm -rf "$tmp_dir"
    if [ "$fail" -gt 0 ] || [ "$channels" -eq 0 ]; then
        log_error "GitHub Trending collect 入库失败（${fail} 个批次）"
        return 1
    fi
    printf 'source=%s slot=%s items=%s\n' "$EXTERNAL_SOURCE" "$slot" "$items"
}

# ── card / data 模式：优先读 hp_external_item，空表或失败返回非 0 触发回退 ──
read_from_db() {
    local rows
    rows="$(_external_data_call external_data_read "$EXTERNAL_SOURCE" "")" || return 1
    printf '%s' "$rows" | _external_data_call external_data_assemble items
}

generate_card() {
    local items_json="$1"
    local date_str="$2"

    local rows_json
    rows_json=$(node -e "
const items = JSON.parse(process.argv[1]);
function trunc(s, n) { return s && s.length > n ? s.slice(0, n) + '...' : (s || ''); }
const out = items.map((item, i) => ({
    num: String(i + 1).padStart(2, '0'),
    repo: trunc(item.repo, 26),
    stars: item.stars >= 1000 ? (item.stars / 1000).toFixed(1) + 'k' : String(item.stars),
    lang: trunc(item.lang, 10),
}));
console.log(JSON.stringify(out));
" "$items_json")

    local count; count=$(echo "$rows_json" | jq 'length')
    local row_h=78 row_gap=14 start_y=195
    local h=$(( start_y + count * (row_h + row_gap) + 70 ))

    {
        svg_header "$h" "#0D1117" "#161B22" "GitHub Trending Top15" "${date_str}  近7天最热"

        local i=0 y=$start_y
        while [ "$i" -lt "$count" ]; do
            local num repo stars lang text_y
            num=$(echo "$rows_json"   | jq -r ".[$i].num")
            repo=$(echo "$rows_json"  | jq -r ".[$i].repo")
            stars=$(echo "$rows_json" | jq -r ".[$i].stars")
            lang=$(echo "$rows_json"  | jq -r ".[$i].lang")
            # stars 作为右侧主文字（金色）
            svg_list_row "$num" "$y" "$repo" "$stars" "#FFD700"
            # 额外追加第二个右侧文字（语言，绿色），位于 stars 左侧
            text_y=$((y + 48))
            echo "  <text x=\"750\" y=\"${text_y}\" font-family=\"${CARD_FONT}\" font-size=\"20\" fill=\"#4CAF50\" text-anchor=\"end\">${lang}</text>"
            y=$((y + row_h + row_gap))
            i=$((i + 1))
        done

        svg_footer "$h" "数据来源：GitHub"
    } > "$SVG_FILE"

    render_card "$SVG_FILE" "$OUTPUT_FILE"
}

main() {
    # collect 模式：定时抓取写入新结构化表，不渲染卡片、不写 api_responses 归档
    if [ "${1:-}" = "collect" ]; then
        collect_to_db || exit 1
        exit 0
    fi

    log_info "======================================"
    log_info "GitHub Trending卡片生成启动"
    log_info "当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    local date_str
    date_str=$(get_date_str)

    # 优先读新结构化表；读不到才直接 curl -f 抓接口（不再调用缓存函数 / 不写归档）
    local raw items_json
    if items_json="$(read_from_db)" && [ -n "$items_json" ] && [ "$items_json" != "[]" ]; then
        log_info "数据读取成功（hp_external_item）"
    else
        log_warning "新表暂无数据，回退直接 curl -f 抓取"
        raw="$(fetch_collect)" || exit 1
        items_json="$(parse_data "$raw")" || exit 1
    fi
    log_info "数据解析完成"

    # data / json 模式：新表读取路径不经过缓存函数的 emit_raw，这里显式暂存
    if [ "${CARD_OUTPUT_MODE:-card}" != "card" ]; then
        emit_raw "$items_json"
        flush_raw_output
    fi

    generate_card "$items_json" "$date_str"

    log_success "卡片生成完成: $OUTPUT_FILE"
    log_info "======================================"
    echo "$OUTPUT_FILE"
}

main "$@"
