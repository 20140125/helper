#!/bin/bash
# ======================================
# 今日头条热榜定时抓取（toutiaohot）
# ======================================
#
# 功能说明：
#   1. 抓取今日头条热榜 hot-board 全量条目
#   2. collect 模式：解析后逐条写入 hp_external_batch / hp_external_item
#      （source=toutiaohot，channel 为空，slot=YYYY-MM-DDTHH）
#   3. 不产卡片、不写归档；展示侧只读结构化表
#
# 使用方式：
#   bash scripts/external_data/toutiao_hot.sh collect
#
# 作者：智能提醒系统
# 更新：2026-12-24
# ======================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../project_config.sh"
# 与项目其它脚本一致：cron 由 systemd/UTC 启动时显式切回项目时区
export TZ=Asia/Shanghai
LOG_FILE="external_data.log"
source "${PROJECT_DIR}/log_utils.sh"
source "${SCRIPT_DIR}/store.sh"

EXTERNAL_SOURCE="toutiaohot"
HOT_BOARD_URL="https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc"

# -----------------------------------------
# 直接抓接口（collect 唯一取数入口）
# -----------------------------------------
fetch_collect() {
    curl -fsS --max-time 20 "$HOT_BOARD_URL" \
        -H "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" \
        2>/dev/null
}

# -----------------------------------------
# collect：抓取 → 结构化 → 写 hp_external_*
# 返回：成功 0（stdout 只留一行计数）；任一环节失败非 0
# -----------------------------------------
collect_to_db() {
    local slot raw tmp_file count
    slot="$(TZ=Asia/Shanghai date '+%Y-%m-%dT%H')"
    if ! raw="$(fetch_collect)" || [ -z "$raw" ]; then
        log_error "今日头条热榜 collect 抓取失败"
        return 1
    fi
    if ! tmp_file="$(mktemp "${TMPDIR:-/tmp}/toutiaohot.XXXXXX.json")"; then
        log_error "今日头条热榜 collect 创建临时文件失败"
        return 1
    fi
    if ! printf '%s' "$raw" | python3 -c '
import json, sys
try:
    payload = json.load(sys.stdin)
except Exception:
    sys.exit(1)
rows = payload.get("data") if isinstance(payload, dict) else None
if not isinstance(rows, list) or not rows:
    sys.exit(1)
items = []
for i, row in enumerate(rows, 1):
    if not isinstance(row, dict):
        continue
    title = str(row.get("Title") or "").strip()
    if not title:
        continue
    hot = str(row.get("HotValue") or "").strip()
    try:
        hot_num = float(hot) if hot else None
    except ValueError:
        hot_num = None
    image = row.get("Image")
    image_url = image.get("url") if isinstance(image, dict) else None
    cluster = row.get("ClusterId")
    compact = {
        "rank_no": len(items) + 1,
        "title": title,
        # Label 是 hot / 新 这类角标，不是描述文案，只留在 extra.raw 里
        "subtitle": None,
        "value_text": hot or None,
        "value_num": hot_num,
        "item_id": str(cluster) if cluster is not None else None,
        "item_type": "hot",
        "item_url": str(row.get("Url") or "").strip() or None,
        "image_url": image_url,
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
        log_error "今日头条热榜 collect 解析失败"
        return 1
    fi
    count="$(python3 -c 'import json,sys; print(len(json.load(open(sys.argv[1]))))' "$tmp_file")"
    if ! external_data_ingest "$EXTERNAL_SOURCE" "" "$slot" "$tmp_file"; then
        rm -f "$tmp_file"
        log_error "今日头条热榜 collect 入库失败"
        return 1
    fi
    rm -f "$tmp_file"
    printf 'source=%s slot=%s items=%s\n' "$EXTERNAL_SOURCE" "$slot" "$count"
}

main() {
    log_info "======================================"
    log_info "今日头条热榜 collect 启动"
    log_info "当前时间: $(TZ=Asia/Shanghai date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    if [ "${1:-}" != "collect" ]; then
        log_error "用法: bash scripts/external_data/toutiao_hot.sh collect"
        exit 1
    fi
    collect_to_db || exit 1
    log_success "今日头条热榜 collect 完成"
}

main "$@"
