#!/bin/bash

# ======================================
# 自定义规则 - 规则数据读取
# ======================================
#
# 提供统一的规则数据读取函数：
#   read_rule_data             - 读取单条规则数据（通用）
#   read_rule_data_full        - 读取单条规则数据（含 enabled 字段，测试用）
#   is_duplicate_trigger       - 检查规则是否在本分钟已触发过
#   update_last_triggered_at   - 更新规则的 lastTriggeredAt 字段
#   get_enabled_rule_ids       - 获取所有已启用规则的 ID 列表
#   get_enabled_rule_count     - 获取已启用规则的数量
#   get_rule_name_by_id        - 根据规则 ID 获取规则名称
#   get_matching_rule_ids      - 获取当前时间窗口内待触发的规则 ID 列表
#
# 输出变量：
#   RULE_NAME, RULE_TYPE, RULE_CONDITION, RULE_MESSAGE,
#   RULE_TIME, RULE_WEBHOOK_IDS, RULE_TEMPLATE_ID, RULE_CUSTOM_CONTENT
#   （read_rule_data_full 额外输出 RULE_ENABLED）
#
# 作者：智能提醒系统
# 更新：2026-11-28
# ======================================

# ======================================
# 缓存数据库通道：主脚本已加载时复用；守护进程独立 source 本文件时按需补齐
# ======================================
if ! declare -F db_query >/dev/null 2>&1; then
    _RULE_READER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
    if [ -z "${PROJECT_DIR:-}" ]; then
        source "${_RULE_READER_DIR}/project_config.sh"
    fi
    source "${PROJECT_DIR}/cache_db.sh"
fi

# 平表行 → 旧版规则数组（供下面各 python3 原样复用）
# DATE_FORMAT 把 DATETIME 投影回带 T 的格式，保证防重与触发窗口解析不变
# ORDER BY sort_order, id 与 Web 页拖拽排序一致，数组顺序即触发顺序；同序号按 id 兜底
get_rules_json() {
    db_query "SELECT r.rule_key, r.name, r.type, r.condition_value, r.time, r.message, r.template_id, r.enabled, r.created_at, r.updated_at, DATE_FORMAT(r.last_triggered_at, '%Y-%m-%dT%H:%i:%S') AS last_triggered_at, (SELECT GROUP_CONCAT(h.webhook_key) FROM hp_rule_webhooks w JOIN hp_webhooks h ON h.id = w.webhook_id WHERE w.rule_id = r.id) AS webhook_ids FROM hp_custom_rules r ORDER BY r.sort_order, r.id" | python3 -c '
import json, sys
out = []
for r in json.load(sys.stdin):
    out.append({
        "id": str(r.get("rule_key") or ""),
        "name": str(r.get("name") or ""),
        "type": str(r.get("type") or ""),
        "condition": str(r.get("condition_value") or ""),
        "time": str(r.get("time") or ""),
        "message": str(r.get("message") or ""),
        "template_id": r.get("template_id") or "",
        "enabled": int(r.get("enabled") or 0) == 1,
        "custom_content": "",
        "output_mode": "",
        "webhookIds": [x for x in str(r.get("webhook_ids") or "").split(",") if x],
        "created_at": str(r.get("created_at") or ""),
        "updated_at": str(r.get("updated_at") or ""),
        "lastTriggeredAt": r.get("last_triggered_at") or None,
    })
print(json.dumps(out, ensure_ascii=False))
'
}

# 规则表是否有数据
rules_table_has_rows() {
    [ "$(db_query "SELECT id FROM hp_custom_rules LIMIT 1")" != "[]" ]
}

# ======================================
# 读取单条规则数据
# ======================================
# 参数：$1 - 规则 ID
# 返回：0=成功, 1=失败
# 通过全局变量输出结果

read_rule_data() {
    local rule_id="$1"
    local rule_data
    rule_data=$(get_rules_json | RULE_ID="$rule_id" python3 -c "
import json, sys, base64, os
rules = json.load(sys.stdin)
r = next((x for x in rules if x['id']==os.environ.get('RULE_ID','')), None)
if not r:
    sys.exit(1)
# 每行输出 base64 编码后的字段值，绕开 message 含换行符导致的错位问题
fields = [
    r['name'],
    r['type'],
    r['condition'],
    r.get('message',''),
    r.get('time',''),
    ','.join(r.get('webhookIds',[])),
    r.get('template_id',''),
    'true' if r.get('custom_content',False) else 'false',
    # 历史占位字段 output_mode（卡片出图已下线），保持 10 参数调用不变
    r.get('output_mode','') or 'text',
]
for f in fields:
    sys.stdout.write(base64.b64encode(f.encode('utf-8')).decode('ascii') + '\n')
" 2>/dev/null)

    if [ $? -ne 0 ] || [ -z "$rule_data" ]; then
        return 1
    fi

    # 按行取 base64，解码后赋值（base64 输出是单行 ASCII，行号稳定）
    RULE_NAME=$(echo "$rule_data"  | sed -n '1p' | base64 -d 2>/dev/null)
    RULE_TYPE=$(echo "$rule_data"  | sed -n '2p' | base64 -d 2>/dev/null)
    RULE_CONDITION=$(echo "$rule_data" | sed -n '3p' | base64 -d 2>/dev/null)
    RULE_MESSAGE=$(echo "$rule_data" | sed -n '4p' | base64 -d 2>/dev/null)
    RULE_TIME=$(echo "$rule_data"     | sed -n '5p' | base64 -d 2>/dev/null)
    RULE_WEBHOOK_IDS=$(echo "$rule_data" | sed -n '6p' | base64 -d 2>/dev/null)
    RULE_TEMPLATE_ID=$(echo "$rule_data" | sed -n '7p' | base64 -d 2>/dev/null)
    RULE_CUSTOM_CONTENT=$(echo "$rule_data" | sed -n '8p' | base64 -d 2>/dev/null)
    RULE_OUTPUT_MODE=$(echo "$rule_data" | sed -n '9p' | base64 -d 2>/dev/null)

    return 0
}

# ======================================
# 读取单条规则数据（含 enabled 字段）
# ======================================
# 参数：$1 - 规则 ID
# 返回：0=成功, 1=失败

read_rule_data_full() {
    local rule_id="$1"
    local rule_data
    rule_data=$(get_rules_json | RULE_ID="$rule_id" python3 -c "
import json, sys, base64, os
rules = json.load(sys.stdin)
r = next((x for x in rules if x['id']==os.environ.get('RULE_ID','')), None)
if not r:
    sys.exit(1)
# 每行输出 base64 编码后的字段值，绕开 message 含换行符导致的错位问题
fields = [
    r['name'],
    r['type'],
    r['condition'],
    r.get('message',''),
    str(r.get('enabled',False)).lower(),
    r.get('time',''),
    ','.join(r.get('webhookIds',[])),
    r.get('template_id',''),
    'true' if r.get('custom_content',False) else 'false',
    # 历史占位字段 output_mode（卡片出图已下线），保持 10 参数调用不变
    r.get('output_mode','') or 'text',
]
for f in fields:
    sys.stdout.write(base64.b64encode(f.encode('utf-8')).decode('ascii') + '\n')
" 2>/dev/null)

    if [ $? -ne 0 ] || [ -z "$rule_data" ]; then
        return 1
    fi

    # 按行取 base64，解码后赋值（base64 输出是单行 ASCII，行号稳定）
    RULE_NAME=$(echo "$rule_data"      | sed -n '1p' | base64 -d 2>/dev/null)
    RULE_TYPE=$(echo "$rule_data"      | sed -n '2p' | base64 -d 2>/dev/null)
    RULE_CONDITION=$(echo "$rule_data" | sed -n '3p' | base64 -d 2>/dev/null)
    RULE_MESSAGE=$(echo "$rule_data"   | sed -n '4p' | base64 -d 2>/dev/null)
    RULE_ENABLED=$(echo "$rule_data"   | sed -n '5p' | base64 -d 2>/dev/null)
    RULE_TIME=$(echo "$rule_data"      | sed -n '6p' | base64 -d 2>/dev/null)
    RULE_WEBHOOK_IDS=$(echo "$rule_data" | sed -n '7p' | base64 -d 2>/dev/null)
    RULE_TEMPLATE_ID=$(echo "$rule_data" | sed -n '8p' | base64 -d 2>/dev/null)
    RULE_CUSTOM_CONTENT=$(echo "$rule_data" | sed -n '9p' | base64 -d 2>/dev/null)
    RULE_OUTPUT_MODE=$(echo "$rule_data" | sed -n '10p' | base64 -d 2>/dev/null)

    return 0
}

# ======================================
# 检查规则是否在本分钟内已触发过（防重）
# ======================================
# 参数：
#   $1 - 规则 ID
# 返回：
#   0 - 是重复触发（本分钟已触发过）
#   1 - 不是重复触发（可以继续执行）

is_duplicate_trigger() {
    local rule_id="$1"

    local current_minute
    current_minute=$(date '+%Y-%m-%dT%H:%M')

    local last_triggered
    last_triggered=$(get_rules_json | RULE_ID="$rule_id" python3 -c "import json,sys,os; r=next((x for x in json.load(sys.stdin) if x['id']==os.environ.get('RULE_ID','')), None); print(r.get('lastTriggeredAt','') if r else '')" 2>/dev/null)

    local last_triggered_minute
    last_triggered_minute=$(echo "$last_triggered" | cut -c1-16)

    if [ "$last_triggered_minute" = "$current_minute" ]; then
        log_info "  规则本分钟已触发过，跳过（lastTriggeredAt: ${last_triggered}）"
        return 0
    fi

    return 1
}

# ======================================
# 更新规则的 lastTriggeredAt 字段
# ======================================
# 参数：
#   $1 - 规则 ID
# 返回：
#   0 - 更新成功
#   1 - 更新失败

update_last_triggered_at() {
    local rule_id="$1"

    local current_datetime
    current_datetime=$(date '+%Y-%m-%d %H:%M:%S')

    # 单条 UPDATE：不再读整份改一条再整份写回，避免与 Web 端并发覆盖
    local payload
    payload=$(RULE_ID="$rule_id" TRIGGER_AT="$current_datetime" python3 -c '
import json, os
print(json.dumps([{
    "sql": "UPDATE hp_custom_rules SET last_triggered_at = ? WHERE rule_key = ?",
    "params": [os.environ["TRIGGER_AT"], os.environ["RULE_ID"]]
}]))
') || return 1
    [ -n "$payload" ] || return 1
    printf '%s' "$payload" | db_exec
}

# ======================================
# 获取所有已启用规则的 ID 列表
# ======================================
# 参数：无
# 返回：每行一个规则 ID（stdout）

get_enabled_rule_ids() {
    get_rules_json | python3 -c "
import json, sys
try:
    rules = json.load(sys.stdin)
    for r in rules:
        if r.get('enabled', False):
            print(r['id'])
except Exception:
    pass
" 2>/dev/null
}

# ======================================
# 获取已启用规则的数量
# ======================================
# 参数：无
# 返回：数量（stdout）

get_enabled_rule_count() {
    get_rules_json | python3 -c "
import json, sys
try:
    rules = json.load(sys.stdin)
    print(len([r for r in rules if r.get('enabled', False)]))
except Exception:
    print(0)
" 2>/dev/null
}

# ======================================
# 根据规则 ID 获取规则名称
# ======================================
# 参数：$1 - 规则 ID
# 返回：规则名称（stdout），找不到时返回规则 ID 本身

get_rule_name_by_id() {
    local rule_id="$1"
    get_rules_json | RULE_ID="$rule_id" python3 -c "
import json, os, sys
try:
    r = next((x for x in json.load(sys.stdin) if x['id']==os.environ.get('RULE_ID','')), None)
    print(r['name'] if r else os.environ.get('RULE_ID',''))
except Exception:
    print(os.environ.get('RULE_ID',''))
" 2>/dev/null
}

# ======================================
# 获取当前时间窗口内待触发的规则 ID 列表
# ======================================
# 参数：
#   $1 - 当前分钟数（HH*60+MM）
#   $2 - 当前日期（YYYY-MM-DD），用于过滤今天已触发的规则
# 返回：每行一个规则 ID（stdout）

get_matching_rule_ids() {
    local now_minutes="$1"
    local current_date="$2"
    get_rules_json | NOW_MINUTES="$now_minutes" CURRENT_DATE="$current_date" python3 -c "
import json, os, sys
from datetime import datetime
try:
    rules = json.load(sys.stdin)
    now_min = int(os.environ.get('NOW_MINUTES', '0'))
    for r in rules:
        last = r.get('lastTriggeredAt', '')
        last_date = ''
        if last:
            try:
                last_date = datetime.strptime(last, '%Y-%m-%dT%H:%M:%S').strftime('%Y-%m-%d')
            except Exception:
                pass
        t = r.get('time', '')
        if t and r.get('enabled', False) and last_date != os.environ.get('CURRENT_DATE', ''):
            parts = t.split(':')
            target_min = int(parts[0]) * 60 + int(parts[1])
            if now_min >= target_min and now_min <= target_min + 2:
                print(r['id'])
except Exception:
    pass
" 2>/dev/null
}
