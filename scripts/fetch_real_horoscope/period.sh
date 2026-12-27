#!/bin/bash
# ======================================
# fetch_real_horoscope - 采集周期闸门子模块
# ======================================
# 由主脚本 fetch_real_horoscope.sh source 加载；fetcher.sh 独立 collect 时自行加载
# 不设置 SCRIPT_DIR / LOG_FILE（由主脚本统一管理）
# 依赖：fetcher.sh 的 EXTERNAL_SOURCE / _horoscope_channel / _external_data_call、python3
#
# 周期粒度（星座按当天日期判定，channel=<星座>_<周期>）：
#   today / tomorrow → 每天；week → 接口周（周日起）；month → 自然月；year → 自然年
# slot 仍是实际抓取日 YYYY-MM-DD（Web 批次页按日期展示/筛选），闸门把 channel
# 最新批次的 slot 换算成周期键：同一周期内已采集则跳过，星座换月产生新 channel
# 时按新 channel 各采一次；读取侧同样按本周期键命中，避免非采集日回退调接口。
# 周期去重：collect 结束后清理同一 (channel, 周期) 的旧批次，保证每周期只留一条。
# ======================================

# 周期键计算 + 本周期批次匹配 + 周期去重（key / match / prune 共用一份周期键逻辑）
_HOROSCOPE_PERIOD_PY="$(cat <<'PY'
import json, sys
from datetime import datetime, timedelta

def period_key(type_, slot):
    d = datetime.strptime(str(slot)[:10], "%Y-%m-%d").date()
    if type_ in ("today", "tomorrow"):
        return d.isoformat()
    if type_ == "week":
        # 聚合数据周运以「周日 - 周六」为一周（date 如 2026年12月27日-2027年01月02日），
        # ISO 周（周一起）会把周日归到上一周，导致新一周的周运被闸门误判为「已采集」。
        # 用所属周日作为周期键：周日取当天，周一至周六回溯到上周日。
        return (d - timedelta(days=(d.weekday() + 1) % 7)).isoformat()
    if type_ == "month":
        return d.strftime("%Y-%m")
    if type_ == "year":
        return d.strftime("%Y")
    return ""

def quote(value):
    s = str(value).replace('\\', '\\\\').replace("'", "''")
    s = s.replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t')
    return "'" + s + "'"

mode = sys.argv[1]
if mode == "key":
    print(period_key(sys.argv[2], sys.argv[3]))
    sys.exit(0)
if mode == "match":
    type_, current = sys.argv[2], sys.argv[3]
    try:
        rows = json.load(sys.stdin)
    except Exception:
        sys.exit(1)
    for row in rows:
        if not isinstance(row, dict):
            continue
        try:
            if period_key(type_, row.get("slot")) != current:
                continue
        except (TypeError, ValueError):
            continue
        extra = row.get("extra")
        if isinstance(extra, dict) and str(extra.get("error_code")) == "0":
            print(json.dumps(extra, ensure_ascii=False))
            sys.exit(0)
    sys.exit(1)
if mode != "prune":
    sys.exit(1)
# prune：stdin 为 external_data_mysql 的 "channel<TAB>slot" 行，
# stdout 为删除冗余批次的 SQL；每个 (channel, 周期键) 只保留 slot 最大的批次
groups = {}
for line in sys.stdin:
    parts = line.rstrip('\n').split('\t')
    if len(parts) < 2:
        continue
    channel, slot = parts[0], parts[1]
    try:
        key = period_key(channel.rsplit('_', 1)[-1], slot)
    except (TypeError, ValueError):
        continue
    if not key:
        continue
    groups.setdefault((channel, key), []).append(slot)
stale = []
for (channel, _), slots in groups.items():
    keep = max(slots)
    stale.extend((channel, s) for s in slots if s != keep)
if not stale:
    sys.exit(0)
lines = ['START TRANSACTION;']
for channel, slot in stale:
    where = "`source`=%s AND `channel`=%s AND `slot`=%s" % (quote('horoscope'), quote(channel), quote(slot))
    lines.append('DELETE FROM `hp_external_item` WHERE %s;' % where)
    lines.append('DELETE FROM `hp_external_batch` WHERE %s;' % where)
lines.append('COMMIT;')
sys.stdout.write('\n'.join(lines) + '\n')
PY
)"

# -----------------------------------------
# 当前（或指定日期）所属周期键
# 参数：$1=周期 $2=日期 YYYY-MM-DD（可选，默认今天）
# 输出：周期键字符串；周期非法时输出空串
# -----------------------------------------
_horoscope_period_key() {
    local type="${1:-today}" date_str="${2:-$(TZ=Asia/Shanghai date '+%Y-%m-%d')}"
    python3 -c "$_HOROSCOPE_PERIOD_PY" key "$type" "$date_str"
}

# -----------------------------------------
# 读取侧：stdin 为 external_data_read 的 JSON 数组，输出本周期成功批次的接口原生 JSON
# 参数：$1=周期；本周期内无成功批次返回非 0
# -----------------------------------------
_horoscope_period_response() {
    local type="$1" period
    period="$(_horoscope_period_key "$type")" || return 1
    python3 -c "$_HOROSCOPE_PERIOD_PY" match "$type" "$period"
}

# -----------------------------------------
# 采集闸门：本周期该 channel 是否已采集成功
# 参数：$1=星座 $2=周期；返回 0=已采集（应跳过）| 非 0=需采集
# -----------------------------------------
_horoscope_collected_in_period() {
    local zodiac="$1" type="$2" channel period rows
    channel="$(_horoscope_channel "$zodiac" "$type")"
    if ! period="$(_horoscope_period_key "$type")" || [ -z "$period" ]; then
        return 1
    fi
    rows="$(_external_data_call external_data_read "$EXTERNAL_SOURCE" "$channel")" || return 1
    printf '%s' "$rows" | _horoscope_period_response "$type" >/dev/null
}

# store.sh 的 mysql 通道放进子 shell 调用，避免其 set -euo pipefail 改变主脚本运行环境
_horoscope_mysql_call() {
    ( source "${PROJECT_DIR}/external_data/store.sh"; log_db_available; _external_data_mysql "$@" )
}

# -----------------------------------------
# 周期去重：同一 channel 同一周期只保留 slot 最大的批次，删除旧批次及其条目
# 输出：删除的批次数（无冗余输出 0）；DB 不可用 / SQL 失败返回非 0
# -----------------------------------------
_horoscope_prune_period_batches() {
    local rows sql pruned
    rows="$(_horoscope_mysql_call -e "SELECT channel, slot FROM hp_external_batch WHERE source = 'horoscope' ORDER BY channel, slot;")" || return 1
    sql="$(printf '%s\n' "$rows" | python3 -c "$_HOROSCOPE_PERIOD_PY" prune)" || return 1
    if [ -z "$sql" ]; then
        printf '0\n'
        return 0
    fi
    printf '%s\n' "$sql" | _horoscope_mysql_call || return 1
    pruned="$(printf '%s\n' "$sql" | grep -c '^DELETE FROM `hp_external_batch`' || true)"
    printf '%s\n' "$pruned"
}
