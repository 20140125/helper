#!/bin/bash
# ======================================
# B站 热搜榜 Top15
# ======================================
#
# 数据源：B站热搜排行 API
#
# 使用方式：
#   bash scripts/tools/bilibili_hot.sh                  # 全部榜单（置顶 + 热搜）
#   bash scripts/tools/bilibili_hot.sh card 置顶         # 只出「置顶」榜单的卡片
#   bash scripts/tools/bilibili_hot.sh data [置顶]       # 出精简后的榜单数据（供 AI / 调度器）
#   bash scripts/tools/bilibili_hot.sh collect           # 定时抓取：直接抓接口写入新结构化表（不归档）
# 说明：card / data 优先读 hp_external_item；新表为空才回退直接 curl -f 抓接口。
# 说明：接口一次返回两组内容 —— top_list（置顶，通常 1 条）与 list（热搜，20 条），
#       以前只取 list，置顶整条丢弃。不传榜单名时两组全出；传了就只保留该组。
#
# 作者：智能提醒系统
# 更新：2026-10-26
# ======================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../project_config.sh"
LOG_FILE="${SCRIPT_DIR}/tools.log"
source "${PROJECT_DIR}/log_utils.sh"
source "${SCRIPT_DIR}/card_utils.sh"
# 新结构化表读写通道：collect 写入；card / data 优先读，读不到回退旧缓存链路
source "${PROJECT_DIR}/external_data/store.sh"

OUTPUT_FILE="${CARD_OUTPUT_DIR}/bilibili_hot_card.png"
SVG_FILE="/tmp/bilibili_hot_card.svg"
EXTERNAL_SOURCE="bilibili_hot"

fetch_data() {
    local url="https://app.bilibili.com/x/v2/search/trending/ranking"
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
        log_error "B站热搜数据获取失败"
        return 1
    fi

    # 两组内容任一有数据就算成功（只判 list 会在热搜为空、只有置顶时误判失败）
    local count
    count=$(echo "$result" | jq '((.data.list | length) + (.data.top_list | length))' 2>/dev/null)
    if [ "$count" = "0" ] || [ -z "$count" ]; then
        log_error "B站热搜数据为空"
        return 1
    fi

    echo "$result"
}

parse_data() {
    local data="$1"
    # $2 = 榜单名（可空）：「置顶」= top_list、「热搜」= list；空表示全量
    local channel="${2:-}"
    local per_group="${BILIBILI_HOT_PER_GROUP:-15}"
    echo "$data" | CHANNEL="$channel" PER_GROUP="$per_group" FULL_FIELDS="${FULL_FIELDS:-0}" node -e "
const raw = require('fs').readFileSync(0, 'utf8');
let json;
try { json = JSON.parse(raw); } catch { process.stderr.write('响应不是合法 JSON'); process.exit(1); }
const perGroup = Number(process.env.PER_GROUP || 15);
const wanted = String(process.env.CHANNEL || '').trim();
// FULL_FIELDS=1（collect 用）：补齐 icon / hot_id / position / word_type 等原生字段 + raw + __compact；
// 默认 0：保持原 {title} 精简输出，card/data 行为不变。
const FULL = process.env.FULL_FIELDS === '1';
const S = (v) => (v == null ? '' : String(v).trim());
const N = (v) => (v == null || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));
const decorate = (base, it) => {
    if (!FULL) return base;
    const kw = S(it.keyword ?? it.show_name ?? base.title);
    return {
        ...base,
        subtitle: S(it.show_name),
        trend: null,   // 接口无趋势字段
        item_id: S(it.hot_id ?? it.resource_id),
        // 接口不含 url：用热搜词拼装 B站官方搜索链接
        item_url: S(it.url) || (kw ? 'https://search.bilibili.com/all?keyword=' + encodeURIComponent(kw) : ''),
        image_url: S(it.icon),
        item_type: S(it.word_type),
        value_text: S(it.score ?? it.hot_score),
        value_num: N(it.score ?? it.hot_score),
        raw: it,
        __compact: base,
    };
};
const pick = (list) => (list ?? []).map((it) => decorate({
    title: S(it.keyword ?? it.show_name),
}, it)).filter((it) => it.title).slice(0, perGroup);
let groups = [
    { name: '置顶', items: pick(json?.data?.top_list) },
    { name: '热搜', items: pick(json?.data?.list) },
].filter((g) => g.items.length > 0);
if (wanted) {
    groups = groups.filter((g) => g.name === wanted);
    if (groups.length === 0) { process.stderr.write('未找到榜单：' + wanted); process.exit(1); }
}
if (groups.length === 0) { process.stderr.write('解析失败：没有可用的榜单'); process.exit(1); }
console.log(JSON.stringify(groups));
"
}

# ── collect 模式：直接 curl 抓接口，不经过 cached_curl / api_responses 归档 ──
fetch_collect() {
    curl -fsS --max-time 10 \
        "https://app.bilibili.com/x/v2/search/trending/ranking" \
        -H "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36" 2>/dev/null
}

# ── collect 模式：解析全部榜单 → 逐 channel 写新表 → stdout 仅一行简短结果 ──
collect_to_db() {
    local slot raw parsed tmp_dir manifest ch file count
    local channels=0 items=0 fail=0
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    if ! raw="$(fetch_collect)" || [ -z "$raw" ]; then
        log_error "B站热搜 collect 抓取失败"
        return 1
    fi
    if ! parsed="$(FULL_FIELDS=1 parse_data "$raw" "")"; then
        log_error "B站热搜 collect 解析失败"
        return 1
    fi
    if ! tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/bilibili_hot.XXXXXX")"; then
        log_error "B站热搜 collect 创建临时目录失败"
        return 1
    fi
    if ! manifest="$(external_data_split_parsed groups "$parsed" "$tmp_dir")"; then
        rm -rf "$tmp_dir"
        log_error "B站热搜 collect 拆分榜单失败"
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
        log_error "B站热搜 collect 入库失败（${fail} 个榜单）"
        return 1
    fi
    printf 'source=%s slot=%s channels=%s items=%s\n' "$EXTERNAL_SOURCE" "$slot" "$channels" "$items"
}

# ── card / data 模式：优先读 hp_external_item，空表或失败返回非 0 触发回退 ──
read_from_db() {
    local wanted="${1:-}" rows
    rows="$(external_data_read "$EXTERNAL_SOURCE" "$wanted")" || return 1
    printf '%s' "$rows" | external_data_assemble groups
}

generate_card() {
    local groups_json="$1"
    local date_str="$2"
    # $3 = 榜单名（可空）：指定时标题带上榜单名，避免「只要置顶」却出个总榜标题
    local channel="${3:-}"

    # 渲染行：每个分组一个标题行 + 组内条目行；num 在组内重新编号
    local rows_json
    rows_json=$(node -e "
const groups = JSON.parse(process.argv[1]);
function trunc(s, n) { return s && s.length > n ? s.slice(0, n) + '...' : (s || ''); }
const out = [];
for (const g of groups) {
    out.push({ kind: 'group', name: g.name, count: g.items.length + ' 条' });
    g.items.forEach((item, i) => {
        out.push({
            kind: 'item',
            num: String(i + 1).padStart(2, '0'),
            title: trunc(item.title, 28),
            top3: i < 3,
        });
    });
}
console.log(JSON.stringify(out));
" "$groups_json")

    local count; count=$(echo "$rows_json" | jq 'length')
    local group_h=52 item_h=72 row_gap=10 start_y=195
    # 高度按行类型累加（分组标题行与条目行高度不同）
    local h=$start_y
    local i=0 kind
    while [ "$i" -lt "$count" ]; do
        kind=$(echo "$rows_json" | jq -r ".[$i].kind")
        if [ "$kind" = "group" ]; then
            h=$((h + group_h + row_gap))
        else
            h=$((h + item_h + row_gap))
        fi
        i=$((i + 1))
    done
    h=$((h + 70))

    {
        local total_items
        total_items=$(echo "$rows_json" | jq '[.[] | select(.kind == "item")] | length')
        local card_title="B站 热搜榜"
        local card_sub="${date_str}  ${total_items} 条 · 多榜单"
        if [ -n "$channel" ]; then
            card_title="B站 ${channel}榜"
            card_sub="${date_str}  ${total_items} 条"
        fi
        svg_header "$h" "#1A0A3E" "#0D0520" "$card_title" "$card_sub"

        local y=$start_y
        i=0
        while [ "$i" -lt "$count" ]; do
            local row name title num top3 title_color bg
            row=$(echo "$rows_json" | jq -c ".[$i]")
            kind=$(echo "$row" | jq -r '.kind')
            if [ "$kind" = "group" ]; then
                name=$(echo "$row" | jq -r '.name')
                svg_group_title "$y" "$name" "$(echo "$row" | jq -r '.count')" "$group_h"
                y=$((y + group_h + row_gap))
            else
                num=$(echo "$row"   | jq -r '.num')
                title=$(echo "$row" | jq -r '.title')
                top3=$(echo "$row"  | jq -r '.top3')
                if [ "$top3" = "true" ]; then
                    title_color="#ffffff"; bg="highlight"
                else
                    title_color="#ffffff99"; bg="#ffffff08"
                fi
                # 右侧文字为空 → 仍保留占位输出（svg_list_row 会输出空 text 节点，不影响视觉）
                svg_list_row "$num" "$y" "$title" "" "#ffffff99" "$bg" "$title_color" "$item_h" "#ffffff12"
                y=$((y + item_h + row_gap))
            fi
            i=$((i + 1))
        done

        svg_footer "$h" "数据来源：哔哩哔哩"
    } > "$SVG_FILE"

    render_card "$SVG_FILE" "$OUTPUT_FILE"
}

main() {
    # collect 模式：定时抓取写入新结构化表，不渲染卡片、不写 api_responses 归档
    if [ "${1:-}" = "collect" ]; then
        collect_to_db || exit 1
        exit 0
    fi

    # $1 = 榜单名（可空）：「置顶」或「热搜」
    # 位置参数顺序：card_utils.sh 已把 data / json 模式位参数 shift 掉，这里 $1 就是榜单名；
    # 手工 bash 调用常会顺手写上 card，这里一并吃掉（它就是默认模式，不是榜单名）
    [ "${1:-}" = "card" ] && shift
    local channel="${1:-}"

    log_info "======================================"
    log_info "B站 热搜榜卡片生成启动${channel:+（榜单：${channel}）}"
    log_info "当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    local date_str
    date_str=$(get_date_str)
    log_info "生成日期: $date_str"

    # 优先读新结构化表；新表为空（或库不可用）才直接 curl -f 抓接口（不写归档）
    local data items_json=""
    if items_json="$(read_from_db "$channel")" && [ -n "$items_json" ] && [ "$items_json" != "[]" ]; then
        log_info "数据读取成功（hp_external_item）"
    else
        log_warning "新表暂无数据，回退直接 curl -f 抓取"
        data=$(fetch_data) || exit 1
        items_json=$(parse_data "$data" "$channel") || exit 1
    fi
    log_info "数据解析完成"

    # ── data / json 模式：用「精简后的分组数据」替换默认的整份接口原始返回 ──
    # 原始响应带 icon 等图片字段，AI 只能看到开头 6000 字符；换成去噪后的分组 JSON，
    # 两组都能进上下文，AI 才能按用户点名的榜单作答。
    if [ "${CARD_OUTPUT_MODE:-card}" != "card" ]; then
        printf '%s' "$items_json" > "$CARD_RAW_FILE"
        printf 'json' > "${CARD_RAW_FILE}.fmt"
        flush_raw_output
    fi

    generate_card "$items_json" "$date_str" "$channel"
    log_success "卡片生成完成: $OUTPUT_FILE"
    log_info "======================================"

    echo "$OUTPUT_FILE"
}

main "$@"
