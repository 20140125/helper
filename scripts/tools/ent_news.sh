#!/bin/bash
# ======================================
# 娱乐新闻 Top10
# ======================================
#
# 功能说明：
#   1. 抓取今日头条娱乐热点 Top10
#   2. 生成娱乐新闻卡片
#   3. collect 模式：直接抓接口 → 结果写入 hp_external_*（不写 api_responses 归档）
#
# 使用方式：
#   bash scripts/tools/ent_news.sh
#   bash scripts/tools/ent_news.sh collect      # 定时抓取写入新结构化表
#
# 作者：智能提醒系统
# 更新：2026-11-28
# ======================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../project_config.sh"
LOG_FILE="${SCRIPT_DIR}/tools.log"
source "${PROJECT_DIR}/log_utils.sh"
source "${SCRIPT_DIR}/card_utils.sh"

OUTPUT_FILE="${CARD_OUTPUT_DIR}/ent_news_card.png"
SVG_FILE="/tmp/ent_news_card.svg"
EXTERNAL_SOURCE="ent_news"

# store.sh 自带 set -euo pipefail：统一放进子 shell 调用，
# 既避免改变本脚本的 shell 选项，也不把旧缓存库的函数带进本脚本
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}

# 直接抓接口（collect 与 card / data 回退共用）：不再经 fetch_url_cached / cached_curl
fetch_collect() {
    local url="https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc"
    curl -fsS --max-time 20 "$url" \
        -H "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" \
        2>/dev/null
}

# 解析娱乐新闻数据
#   策略：娱乐分类条目优先，不足 15 条时从剩余条目按原顺序（即热度顺序）补齐，
#         保证卡片稳定输出 Top15。
#   FULL_FIELDS=1（collect 用）：精简 {title,hot} 之外补齐接口原生字段（封面图 /
#   ClusterId / 详情链接 / 查询词 / 分类 / 热度）+ raw（该条完整原始对象）+ __compact，
#   store.sh 的 external_data_assemble 据此把 card/data 还原成精简结构。
#   默认（0/未设）输出保持现状精简结构，card / data 行为不变。
parse_data() {
    local data="$1"
    local items_json

    # jq 片段：完整 item = 精简对象 + 标准列 + raw + __compact；$full != "1" 时只回精简对象
    local mk_def='
        def mk:
            . as $o
            | {title: .Title, hot: (.HotValue // "0")} as $c
            | if $full == "1" then
                $c + {
                    subtitle: ($o.QueryWord // ""),
                    trend: null,
                    item_id: (($o.ClusterIdStr // "") | tostring),
                    item_url: ($o.Url // ""),
                    image_url: ($o.Image.url // ""),
                    item_type: "news",
                    value_text: (($o.HotValue // "0") | tostring),
                    value_num: (($o.HotValue // 0) | tonumber? // null),
                    raw: $o,
                    __compact: $c
                }
              else $c end;
    '

    items_json=$(echo "$data" | jq --arg full "${FULL_FIELDS:-0}" "
        def is_ent:
            (.InterestCategory // [] | any(. == \"entertainment\" or . == \"star\" or . == \"movie\" or . == \"music\" or . == \"variety\" or . == \"tv_show\"))
            or (.Title | test(\"明星|演员|导演|电影|综艺|歌手|选秀|恋情|离婚|结婚|出轨|官宣|热搜|粉丝|偶像|影帝|影后|歌曲|MV|演唱会|红毯|颁奖\"));
        ${mk_def}
        ([.data[] | select(is_ent)] + [.data[] | select(is_ent | not)])
        | unique_by(.Title)
        | .[:15]
        | map(mk)
    ")

    local count
    count=$(echo "$items_json" | jq 'length')
    if [ "$count" = "0" ] || [ -z "$count" ]; then
        log_warning "未找到娱乐分类数据，使用通用Top15"
        items_json=$(echo "$data" | jq --arg full "${FULL_FIELDS:-0}" "
            ${mk_def}
            [.data[:15][] | mk]
        ")
    fi

    echo "$items_json"
}

# ── collect 模式：直接抓接口 → 解析 → 写 hp_external_* ──
collect_to_db() {
    local slot raw parsed tmp_dir manifest ch file count
    local channels=0 items=0 fail=0
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    if ! raw="$(fetch_collect)" || [ -z "$raw" ]; then
        log_error "娱乐新闻 collect 抓取失败"
        return 1
    fi
    if ! parsed="$(FULL_FIELDS=1 parse_data "$raw")" || [ -z "$parsed" ] || [ "$parsed" = "[]" ]; then
        log_error "娱乐新闻 collect 解析失败"
        return 1
    fi
    if ! tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/ent_news.XXXXXX")"; then
        log_error "娱乐新闻 collect 创建临时目录失败"
        return 1
    fi
    if ! manifest="$(_external_data_call external_data_split_parsed items "$parsed" "$tmp_dir")"; then
        rm -rf "$tmp_dir"
        log_error "娱乐新闻 collect 拆分条目失败"
        return 1
    fi
    while IFS='|' read -r ch file count; do
        [ -n "$file" ] || continue
        channels=$((channels + 1))
        items=$((items + ${count:-0}))
        if ! _external_data_call external_data_ingest "$EXTERNAL_SOURCE" "$ch" "$slot" "$file"; then
            fail=$((fail + 1))
        fi
    done <<< "$manifest"
    rm -rf "$tmp_dir"
    if [ "$fail" -gt 0 ] || [ "$channels" -eq 0 ]; then
        log_error "娱乐新闻 collect 入库失败（${fail} 个批次）"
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

# 生成卡片 SVG
generate_card() {
    local items_json="$1"
    local date_str="$2"

    local rows_json
    rows_json=$(node -e "
const items = JSON.parse(process.argv[1]);
function trunc(s, n) { return s && s.length > n ? s.slice(0, n) + '...' : (s || ''); }
function fmtHot(v) { const n = parseInt(v, 10); if (isNaN(n) || n === 0) return ''; return n >= 10000 ? (n / 10000).toFixed(1) + '万' : String(n); }
const out = items.map((item, i) => ({
    num: String(i + 1).padStart(2, '0'),
    title: trunc(item.title, 26),
    hot: fmtHot(item.hot) ? fmtHot(item.hot) + ' 热度' : '',
}));
console.log(JSON.stringify(out));
" "$items_json")

    local count; count=$(echo "$rows_json" | jq 'length')
    local row_h=78 row_gap=14 start_y=195
    local h=$(( start_y + count * (row_h + row_gap) + 70 ))

    {
        svg_header "$h" "#2E1A3E" "#1A0E2E" "娱乐新闻 Top15" "${date_str}  头条热榜"

        local i=0 y=$start_y
        while [ "$i" -lt "$count" ]; do
            local num title hot
            num=$(echo "$rows_json"   | jq -r ".[$i].num")
            title=$(echo "$rows_json" | jq -r ".[$i].title")
            hot=$(echo "$rows_json"   | jq -r ".[$i].hot")
            svg_list_row "$num" "$y" "$title" "$hot" "#FF6B99"
            y=$((y + row_h + row_gap))
            i=$((i + 1))
        done

        svg_footer "$h" "数据来源：今日头条"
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
    log_info "娱乐新闻 Top15 卡片生成启动"
    log_info "当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    # 1. 获取日期字符串
    local date_str
    date_str=$(get_date_str)
    log_info "生成日期: $date_str"

    # 2. 优先读新结构化表；读不到才直接 curl -f 抓接口（不再调用缓存函数 / 不写归档）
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

    # 4. 生成卡片
    generate_card "$items_json" "$date_str"
    log_success "卡片生成完成: $OUTPUT_FILE"
    log_info "======================================"

    # 输出路径给调用方
    echo "$OUTPUT_FILE"
}

main "$@"
