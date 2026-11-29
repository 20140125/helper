#!/bin/bash
# ======================================
# 微博 热搜榜 Top15
# ======================================
#
# 数据源：微博 Ajax API (hot_band)
#
# 使用方式：
#   bash scripts/tools/weibo_hot.sh                    # 全部榜单（要闻 + 热搜）
#   bash scripts/tools/weibo_hot.sh card 要闻           # 只出「要闻」榜单的卡片
#   bash scripts/tools/weibo_hot.sh data [要闻]         # 出精简后的榜单数据（供 AI / 调度器）
#   bash scripts/tools/weibo_hot.sh collect             # 定时抓取：直接抓接口写入新结构化表（不归档）
# 说明：card / data 优先读 hp_external_item；新表为空才回退直接 curl -f 抓接口。
# 说明：接口一次返回两组内容 —— hotgov（要闻置顶，1 条）与 band_list（热搜，约 50 条），
#       以前只取 band_list，要闻整条丢弃。不传榜单名时两组全出；传了就只保留该组。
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

OUTPUT_FILE="${CARD_OUTPUT_DIR}/weibo_hot_card.png"
SVG_FILE="/tmp/weibo_hot_card.svg"
EXTERNAL_SOURCE="weibo_hot"

fetch_data() {
    local url="https://weibo.com/ajax/statuses/hot_band"
    # 直接 curl -f 抓接口（card / data 回退用）：保留原有重试 / 超时 / Headers，
    # 不再调用 cached_curl / 不写 api_responses 归档
    local result="" attempt=1 max_attempts=3 retry_sleep=2
    while [ "$attempt" -le "$max_attempts" ]; do
        if result="$(curl -fsS --max-time 15 "$url" \
            -H "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" \
            -H "Referer: https://weibo.com/" 2>/dev/null)" && [ -n "$result" ]; then
            break
        fi
        result=""
        attempt=$((attempt + 1))
        if [ "$attempt" -le "$max_attempts" ]; then
            sleep "$retry_sleep"
        fi
    done

    if [ -z "$result" ]; then
        log_error "微博热搜数据获取失败"
        return 1
    fi

    # 两组内容任一有数据就算成功（只判 band_list 会在热搜为空、只有要闻时误判失败）
    local count
    count=$(echo "$result" | jq '((.data.band_list | length) + (if .data.hotgov then 1 else 0 end))' 2>/dev/null)
    if [ "$count" = "0" ] || [ -z "$count" ]; then
        log_error "微博热搜数据为空"
        return 1
    fi

    echo "$result"
}

parse_data() {
    local data="$1"
    # $2 = 榜单名（可空）：「要闻」= hotgov、「热搜」= band_list；空表示全量
    local channel="${2:-}"
    local per_group="${WEIBO_HOT_PER_GROUP:-15}"
    echo "$data" | CHANNEL="$channel" PER_GROUP="$per_group" FULL_FIELDS="${FULL_FIELDS:-0}" node -e "
const raw = require('fs').readFileSync(0, 'utf8');
let json;
try { json = JSON.parse(raw); } catch { process.stderr.write('响应不是合法 JSON'); process.exit(1); }
const perGroup = Number(process.env.PER_GROUP || 15);
const wanted = String(process.env.CHANNEL || '').trim();
// FULL_FIELDS=1（collect 用）：精简对象之外补齐接口原生字段 + raw（完整原始对象）+
// __compact（精简快照，store.sh 的 external_data_assemble 据此把 card/data 还原成精简结构）。
// 默认 0：保持原 {title} / {title, hot} 精简输出，card/data 行为不变。
const FULL = process.env.FULL_FIELDS === '1';
const S = (v) => (v == null ? '' : String(v).trim());
const N = (v) => (v == null || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));
const decorate = (base, it) => {
    if (!FULL) return base;
    const word = S(it.word ?? it.word_scheme ?? base.title);
    return {
        ...base,
        subtitle: S(it.category ?? it.subject_label ?? it.flag_desc ?? it.icon_desc),
        // 微博无原生趋势字段：is_new / icon_desc「新」= 新上榜（上升 1），其余留空
        trend: (it.is_new === 1 || it.icon_desc === '新' || it.small_icon_desc === '新') ? 1 : null,
        // band_list 无稳定数值 ID，退化用词条 scheme；hotgov 用 mid
        item_id: S(it.mid ?? it.id ?? it.word_scheme ?? it.word),
        // 接口仅 hotgov 带 url；band_list 拼装微博官方搜索链接
        item_url: S(it.url) || (word ? 'https://s.weibo.com/weibo?q=' + encodeURIComponent(word) : ''),
        image_url: S(it.small_icon ?? it.icon ?? it.tail_icon),
        item_type: S(it.icon_desc ?? it.label_name ?? it.flag_desc),
        value_text: S(it.num),
        value_num: N(it.num),
        raw: it,
        __compact: base,
    };
};
const gov = json?.data?.hotgov;
const govItems = gov
    ? [decorate({ title: S(gov.note ?? gov.word ?? gov.name) }, gov)].filter((it) => it.title)
    : [];
const pick = (list) => (list ?? []).map((it) => decorate({
    title: S(it.note ?? it.word),
    hot: Number(it.num ?? 0),
}, it)).filter((it) => it.title).slice(0, perGroup);
let groups = [
    { name: '要闻', items: govItems },
    { name: '热搜', items: pick(json?.data?.band_list) },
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
    curl -fsS --max-time 15 \
        "https://weibo.com/ajax/statuses/hot_band" \
        -H "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" \
        -H "Referer: https://weibo.com/" 2>/dev/null
}

# ── collect 模式：解析全部榜单 → 逐 channel 写新表 → stdout 仅一行简短结果 ──
collect_to_db() {
    local slot raw parsed tmp_dir manifest ch file count
    local channels=0 items=0 fail=0
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    if ! raw="$(fetch_collect)" || [ -z "$raw" ]; then
        log_error "微博热搜 collect 抓取失败"
        return 1
    fi
    if ! parsed="$(FULL_FIELDS=1 parse_data "$raw" "")"; then
        log_error "微博热搜 collect 解析失败"
        return 1
    fi
    if ! tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/weibo_hot.XXXXXX")"; then
        log_error "微博热搜 collect 创建临时目录失败"
        return 1
    fi
    if ! manifest="$(external_data_split_parsed groups "$parsed" "$tmp_dir")"; then
        rm -rf "$tmp_dir"
        log_error "微博热搜 collect 拆分榜单失败"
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
        log_error "微博热搜 collect 入库失败（${fail} 个榜单）"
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
    # $3 = 榜单名（可空）：指定时标题带上榜单名，避免「只要要闻」却出个总榜标题
    local channel="${3:-}"

    # 渲染行：每个分组一个标题行 + 组内条目行；num 在组内重新编号
    local rows_json
    rows_json=$(node -e "
const groups = JSON.parse(process.argv[1]);
function trunc(s, n) { return s && s.length > n ? s.slice(0, n) + '...' : (s || ''); }
function fmtHot(v) {
    if (!v || v <= 0) return '';
    if (v >= 10000) return (v / 10000).toFixed(1) + 'w';
    return String(v);
}
const out = [];
for (const g of groups) {
    out.push({ kind: 'group', name: g.name, count: g.items.length + ' 条' });
    g.items.forEach((item, i) => {
        out.push({
            kind: 'item',
            num: String(i + 1).padStart(2, '0'),
            title: trunc(item.title, 28),
            hot: fmtHot(item.hot ?? 0),
            top3: i < 3,
        });
    });
}
console.log(JSON.stringify(out));
" "$groups_json")

    # Bash 层：svg_header + 分组标题行 + 条目行 + svg_footer 组装
    local count; count=$(echo "$rows_json" | jq 'length')
    local group_h=52
    local row_h=72
    local row_gap=10 # 行间距（总行距 = row_h + row_gap = 82，与原脚本一致）
    local start_y=195
    # 高度按行类型累加（分组标题行与条目行高度不同）
    local h=$start_y
    local i=0 kind
    while [ "$i" -lt "$count" ]; do
        kind=$(echo "$rows_json" | jq -r ".[$i].kind")
        if [ "$kind" = "group" ]; then
            h=$((h + group_h + row_gap))
        else
            h=$((h + row_h + row_gap))
        fi
        i=$((i + 1))
    done
    h=$((h + 70))

    {
        local total_items
        total_items=$(echo "$rows_json" | jq '[.[] | select(.kind == "item")] | length')
        local card_title="微博 热搜榜"
        local card_sub="${date_str}  ${total_items} 条 · 多榜单"
        if [ -n "$channel" ]; then
            card_title="微博 ${channel}榜"
            card_sub="${date_str}  ${total_items} 条"
        fi
        svg_header "$h" "#C62828" "#4E0000" "$card_title" "$card_sub"

        local y=$start_y
        i=0
        while [ "$i" -lt "$count" ]; do
            local row name title num hot top3 title_color bg
            row=$(echo "$rows_json" | jq -c ".[$i]")
            kind=$(echo "$row" | jq -r '.kind')
            if [ "$kind" = "group" ]; then
                name=$(echo "$row" | jq -r '.name')
                svg_group_title "$y" "$name" "$(echo "$row" | jq -r '.count')" "$group_h"
                y=$((y + group_h + row_gap))
            else
                num=$(echo "$row"   | jq -r '.num')
                title=$(echo "$row" | jq -r '.title')
                hot=$(echo "$row"   | jq -r '.hot')
                top3=$(echo "$row"  | jq -r '.top3')
                if [ "$top3" = "true" ]; then
                    title_color="#ffffff"; bg="highlight"
                else
                    title_color="#ffffff99"; bg="#ffffff08"
                fi
                svg_list_row "$num" "$y" "$title" "$hot" "#FF9800" "$bg" "$title_color" "$row_h" "#ffffff12"
                y=$((y + row_h + row_gap))
            fi
            i=$((i + 1))
        done

        svg_footer "$h" "数据来源：新浪微博"
    } > "$SVG_FILE"

    render_card "$SVG_FILE" "$OUTPUT_FILE"
}

main() {
    # collect 模式：定时抓取写入新结构化表，不渲染卡片、不写 api_responses 归档
    if [ "${1:-}" = "collect" ]; then
        collect_to_db || exit 1
        exit 0
    fi

    # $1 = 榜单名（可空）：「要闻」或「热搜」
    # 位置参数顺序：card_utils.sh 已把 data / json 模式位参数 shift 掉，这里 $1 就是榜单名；
    # 手工 bash 调用常会顺手写上 card，这里一并吃掉（它就是默认模式，不是榜单名）
    [ "${1:-}" = "card" ] && shift
    local channel="${1:-}"

    log_info "======================================"
    log_info "微博 热搜榜卡片生成启动${channel:+（榜单：${channel}）}"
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
    # 原始响应带 small_icon / icon 等图片字段，AI 只能看到开头 6000 字符；
    # 换成去噪后的分组 JSON，两组都能进上下文，AI 才能按用户点名的榜单作答。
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
