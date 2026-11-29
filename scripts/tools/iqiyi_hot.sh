#!/bin/bash
# ======================================
# 爱奇艺 热搜榜 Top15
# ======================================
#
# 数据源：爱奇艺推荐 API (mode=11)
#
# 使用方式：
#   bash scripts/tools/iqiyi_hot.sh
#   bash scripts/tools/iqiyi_hot.sh collect             # 定时抓取：直接抓接口写入新结构化表（不归档）
# 说明：卡片 / data 优先读 hp_external_item；新表为空才回退直接 curl -f 抓接口。
#
# 作者：智能提醒系统
# 更新：2026-04-30
# ======================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../project_config.sh"
LOG_FILE="${SCRIPT_DIR}/tools.log"
source "${PROJECT_DIR}/log_utils.sh"
source "${SCRIPT_DIR}/card_utils.sh"
# 新结构化表读写通道：collect 写入；card / data 优先读，读不到回退旧缓存链路
source "${PROJECT_DIR}/external_data/store.sh"

OUTPUT_FILE="${CARD_OUTPUT_DIR}/iqiyi_hot_card.png"
SVG_FILE="/tmp/iqiyi_hot_card.svg"
EXTERNAL_SOURCE="iqiyi_hot"

fetch_data() {
    local url="https://pcw-api.iqiyi.com/search/recommend/list?channel_id=0&data_type=1&mode=11&page_id=1&ret_num=15"
    # 直接 curl -f 抓接口（card / data 回退用）：保留原有重试 / 超时 / Headers，
    # 不再调用 cached_curl / 不写 api_responses 归档
    local result="" attempt=1 max_attempts=3 retry_sleep=2
    while [ "$attempt" -le "$max_attempts" ]; do
        if result="$(curl -fsS --max-time 10 "$url" \
            -H "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36" 2>/dev/null)" && [ -n "$result" ]; then
            break
        fi
        result=""
        attempt=$((attempt + 1))
        if [ "$attempt" -le "$max_attempts" ]; then
            sleep "$retry_sleep"
        fi
    done

    if [ -z "$result" ]; then
        log_error "爱奇艺热搜数据获取失败"
        return 1
    fi

    local count
    count=$(echo "$result" | jq '.data.list | length' 2>/dev/null)
    if [ "$count" = "0" ] || [ -z "$count" ]; then
        log_error "爱奇艺热搜数据为空"
        return 1
    fi

    echo "$result"
}

parse_data() {
    local data="$1"
    # 输出形态固定为扁平数组 [{title, desc}]（external_data_split_parsed items 模式依赖）。
    # FULL_FIELDS=1（collect 用）：补齐 imageUrl / albumId / playUrl / description 等原生字段 + raw + __compact；
    # 默认 0：保持原 {title, desc: "热搜"} 精简输出，card/data 行为不变。
    echo "$data" | FULL_FIELDS="${FULL_FIELDS:-0}" node -e "
const raw = require('fs').readFileSync(0, 'utf8');
let json;
try { json = JSON.parse(raw); } catch { process.stderr.write('响应不是合法 JSON'); process.exit(1); }
const FULL = process.env.FULL_FIELDS === '1';
const S = (v) => (v == null ? '' : String(v).trim());
const N = (v) => (v == null || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));
const pick = (list) => (list ?? []).slice(0, 15).map((it) => {
    const base = { title: S(it.title ?? it.name), desc: '热搜' };
    if (!FULL) return base;
    return {
        ...base,
        subtitle: S(it.description ?? it.focus),
        trend: null,   // 接口无趋势字段
        item_id: S(it.albumId ?? it.tvId ?? it.sourceId),
        item_url: S(it.playUrl),
        image_url: S(it.imageUrl ?? it.albumImageUrl ?? it.payMarkUrl),
        item_type: S(it.channelId),
        value_text: S(it.focus ?? it.period),
        value_num: N(it.score ?? it.videoCount),
        raw: it,
        __compact: base,
    };
});
console.log(JSON.stringify(pick(json?.data?.list)));
"
}

# ── collect 模式：直接 curl 抓接口，不经过 cached_curl / api_responses 归档 ──
fetch_collect() {
    curl -fsS --max-time 10 \
        "https://pcw-api.iqiyi.com/search/recommend/list?channel_id=0&data_type=1&mode=11&page_id=1&ret_num=15" \
        -H "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36" 2>/dev/null
}

# ── collect 模式：解析全部条目 → 单 channel 写新表 → stdout 仅一行简短结果 ──
# 爱奇艺 parse_data 产出的不是分组 JSON，而是扁平 [{title, desc}]，故用 items 模式
collect_to_db() {
    local slot raw parsed tmp_dir manifest ch file count
    local channels=0 items=0 fail=0
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    if ! raw="$(fetch_collect)" || [ -z "$raw" ]; then
        log_error "爱奇艺热搜 collect 抓取失败"
        return 1
    fi
    if ! parsed="$(FULL_FIELDS=1 parse_data "$raw")"; then
        log_error "爱奇艺热搜 collect 解析失败"
        return 1
    fi
    if ! tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/iqiyi_hot.XXXXXX")"; then
        log_error "爱奇艺热搜 collect 创建临时目录失败"
        return 1
    fi
    if ! manifest="$(external_data_split_parsed items "$parsed" "$tmp_dir")"; then
        rm -rf "$tmp_dir"
        log_error "爱奇艺热搜 collect 拆分条目失败"
        return 1
    fi
    while IFS='|' read -r ch file count; do
        [ -n "$file" ] || continue
        channels=$((channels + 1))
        items=$((items + ${count:-0}))
        if ! external_data_ingest "$EXTERNAL_SOURCE" "$ch" "$slot" "$file"; then
            fail=$((fail + 1))
        fi
    done <<< "$manifest"
    rm -rf "$tmp_dir"
    if [ "$fail" -gt 0 ] || [ "$channels" -eq 0 ]; then
        log_error "爱奇艺热搜 collect 入库失败（${fail} 个榜单）"
        return 1
    fi
    printf 'source=%s slot=%s channels=%s items=%s\n' "$EXTERNAL_SOURCE" "$slot" "$channels" "$items"
}

# ── card / data 模式：优先读 hp_external_item，空表或失败返回非 0 触发回退 ──
read_from_db() {
    local rows
    rows="$(external_data_read "$EXTERNAL_SOURCE" "")" || return 1
    printf '%s' "$rows" | external_data_assemble items
}

generate_card() {
    local items_json="$1"
    local date_str="$2"

    local rows_json
    rows_json=$(node -e "
const items = JSON.parse(process.argv[1]);
function trunc(s, n) { return s && s.length > n ? s.slice(0, n) + '...' : (s || ''); }
const out = items.slice(0, 15).map((item, i) => ({
    num: String(i + 1).padStart(2, '0'),
    title: trunc(item.title, 28),
    top3: i < 3,
}));
console.log(JSON.stringify(out));
" "$items_json")

    local count; count=$(echo "$rows_json" | jq 'length')
    local row_h=72 row_gap=10 start_y=195
    local h=$(( start_y + count * (row_h + row_gap) + 70 ))

    {
        svg_header "$h" "#1B5E20" "#0D2E10" "爱奇艺 热搜榜" "${date_str}  实时热搜 Top15"

        local i=0 y=$start_y
        while [ "$i" -lt "$count" ]; do
            local num title top3 title_color bg
            num=$(echo "$rows_json"   | jq -r ".[$i].num")
            title=$(echo "$rows_json" | jq -r ".[$i].title")
            top3=$(echo "$rows_json"  | jq -r ".[$i].top3")
            if [ "$top3" = "true" ]; then
                title_color="#ffffff"; bg="highlight"
            else
                title_color="#ffffff99"; bg="#ffffff08"
            fi
            svg_list_row "$num" "$y" "$title" "" "#ffffff99" "$bg" "$title_color" "$row_h" "#ffffff12"
            y=$((y + row_h + row_gap))
            i=$((i + 1))
        done

        svg_footer "$h" "数据来源：爱奇艺"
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
    log_info "爱奇艺 热搜榜 Top15 卡片生成启动"
    log_info "当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    local date_str
    date_str=$(get_date_str)
    log_info "生成日期: $date_str"

    # 优先读新结构化表；新表为空（或库不可用）才直接 curl -f 抓接口（不写归档）
    local data items_json=""
    if items_json="$(read_from_db)" && [ -n "$items_json" ] && [ "$items_json" != "[]" ]; then
        log_info "数据读取成功（hp_external_item）"
    else
        log_warning "新表暂无数据，回退直接 curl -f 抓取"
        data=$(fetch_data) || exit 1
        items_json=$(parse_data "$data") || exit 1
    fi
    log_info "数据解析完成"

    # data / json 模式：与其它热搜脚本一致，输出精简后的条目数据（供 AI / 调度器）。
    # 新表读取路径不经过 cached_curl，emit_raw 不会填 CARD_RAW_FILE，故这里显式暂存。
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

main "$@"
