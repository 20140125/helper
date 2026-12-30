#!/bin/bash

# ======================================
# 外部数据结构化表读写通道（函数库）
# ======================================
#
# 功能说明：
#   1. 下线 11 张 hp_cache_res_* 缓存表后的最终取数链路：
#      定时抓取 → 直接把最终结果写入 hp_external_batch / hp_external_item → 展示只读。
#   2. external_data_ingest：从 items JSON 文件读取数组，用 python3 生成参数化 SQL，
#      先 UPSERT 批次，再逐条 UPSERT 条目，同一 (source, channel, slot) 重跑幂等。
#   3. external_data_read：从 hp_external_item 读最新批次条目，输出 JSON 数组
#      （字段与 ingest 输入一致，另附 source / channel / slot 便于按榜单还原）。
#   4. external_data_split_parsed / external_data_assemble：6 个热搜脚本共用的
#      「parse_data 结果 ↔ 结构化条目」转换，避免各脚本重复实现。
#
# 设计约束：
#   - 全部函数可被 source；除 external_data_read / external_data_split_parsed /
#     external_data_assemble 的数据输出外，不产生任何多余 stdout。
#   - 出错一律写 stderr（复用 log_utils.sh 的 log_error）并返回非 0。
#   - 统一经 cache_db.sh 的 db_query / db_exec 直连业务表，无中间归档层。
#   - 连接配置沿用 log_db.sh 从 web/.env 解析的 DB_* 变量，口令走 MYSQL_PWD。
#
# 使用方式：
#   source "${PROJECT_DIR}/external_data/store.sh"
#   external_data_ingest tencent_hot 电视剧 2026-11-28T23 /tmp/items.json
#   external_data_read tencent_hot 电视剧            # 指定榜单
#   external_data_read tencent_hot ""               # 空 channel = 该 source 全部榜单
#
# 作者：智能提醒系统
# 更新：2026-11-28
# ======================================

set -euo pipefail

_EXTERNAL_DATA_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
# project_config.sh 提供 PROJECT_DIR / ENV_FILE；调用方已加载时不重复 source
if [ -z "${PROJECT_DIR:-}" ] || [ ! -f "${PROJECT_DIR}/log_db.sh" ]; then
    # shellcheck source=../project_config.sh
    source "${_EXTERNAL_DATA_DIR}/../project_config.sh"
fi
# 连接参数：log_db.sh 从 web/.env 解析 DB_HOST/PORT/USER/PASSWORD/NAME
# shellcheck source=../log_db.sh
source "${PROJECT_DIR}/log_db.sh"
# 日志函数复用 log_utils.sh（调用方多已加载，未加载时按自身日志名加载一次）
if ! command -v log_error >/dev/null 2>&1; then
    LOG_FILE="${LOG_FILE:-external_data.log}"
    # shellcheck source=../log_utils.sh
    source "${PROJECT_DIR}/log_utils.sh"
fi

# -----------------------------------------
# 统一的 mysql 客户端调用：配置来自 log_db.sh，口令不出现在命令行
# 参数: 其余参数原样透传给 mysql（-e / 从 stdin 读 SQL 由调用方决定）
# -----------------------------------------
_external_data_mysql() {
    MYSQL_PWD="$LOG_DB_PASSWORD" mysql \
        --host="$LOG_DB_HOST" --port="$LOG_DB_PORT" --user="$LOG_DB_USER" \
        --database="$LOG_DB_NAME" --default-character-set=utf8mb4 \
        --batch --skip-column-names --raw "$@"
}

# -----------------------------------------
# ingest SQL 生成器（python3）：JSON 数组 → 参数化 SQL
# 说明：SQL 字面量统一经 quote() 转义，避免拼接注入；整个批次包在一个事务里。
# -----------------------------------------
_EXTERNAL_DATA_INGEST_PY="$(cat <<'PY'
import json, sys, time

# 列长度与 46_external_data.sql 保持一致，超长先截断，避免严格模式下整批失败
LIMITS = {
    'title': 512, 'subtitle': 1024, 'value_text': 128, 'item_id': 128,
    'item_type': 64, 'item_url': 1024, 'image_url': 1024,
}

def quote(value):
    """任意值 → MySQL 单引号字符串字面量；None → NULL"""
    if value is None:
        return 'NULL'
    s = '1' if value is True else ('0' if value is False else str(value))
    s = s.replace('\\', '\\\\').replace("'", "''")
    s = s.replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t').replace('\x00', '')
    return "'" + s + "'"

def qtext(value, column):
    if value is None:
        return 'NULL'
    s = str(value)
    return quote(s[:LIMITS[column]])

def sql_int(value):
    if value is None or value == '' or isinstance(value, bool):
        return 'NULL'
    try:
        return str(int(value))
    except (TypeError, ValueError):
        return 'NULL'

def sql_num(value):
    if value is None or value == '' or isinstance(value, bool):
        return 'NULL'
    try:
        f = float(value)
    except (TypeError, ValueError):
        return 'NULL'
    if f != f or f in (float('inf'), float('-inf')):
        return 'NULL'
    return repr(f)

def sql_json(value):
    """extra 字段 → JSON 列字面量（对象 / 数组 / 标量都合法）"""
    if value is None:
        return 'NULL'
    return quote(json.dumps(value, ensure_ascii=False, separators=(',', ':'), default=str))

ITEM_COLUMNS = (
    'source', 'channel', 'slot', 'rank_no', 'title', 'subtitle', 'value_text',
    'value_num', 'trend', 'item_id', 'item_type', 'item_url', 'image_url', 'extra_json',
)

def main():
    source, channel, slot, path = sys.argv[1:5]
    if not source or not slot:
        sys.stderr.write('external_data_ingest: source / slot 不能为空\n')
        return 1
    try:
        with open(path, encoding='utf-8') as f:
            items = json.load(f)
    except Exception as exc:
        sys.stderr.write('external_data_ingest: 读取 %s 失败: %s\n' % (path, exc))
        return 1
    if not isinstance(items, list):
        sys.stderr.write('external_data_ingest: items_json_file 必须是 JSON 数组\n')
        return 1

    qs, qc, qslot = quote(source[:64]), quote(channel[:64]), quote(slot[:32])
    fetched_at = quote(time.strftime('%Y-%m-%d %H:%M:%S', time.localtime()))
    lines = ['START TRANSACTION;']
    # 1) 批次 UPSERT：item_count = 数组长度，fetched_at = 当前时间，meta_json 可空
    lines.append(
        'INSERT INTO `hp_external_batch` (`source`,`channel`,`slot`,`fetched_at`,`item_count`,`meta_json`) '
        'VALUES (%s,%s,%s,%s,%d,NULL) ON DUPLICATE KEY UPDATE '
        '`fetched_at`=VALUES(`fetched_at`), `item_count`=VALUES(`item_count`), '
        '`meta_json`=VALUES(`meta_json`);' % (qs, qc, qslot, fetched_at, len(items))
    )
    # 2) 同一 slot 重跑时清掉本次不再出现的 rank_no，保证幂等（不残留旧条目）
    ranks = [sql_int(it.get('rank_no', i + 1)) if isinstance(it, dict) else sql_int(i + 1)
             for i, it in enumerate(items)]
    valid_ranks = [r for r in ranks if r != 'NULL']
    stale = ('DELETE FROM `hp_external_item` WHERE `source`=%s AND `channel`=%s AND `slot`=%s'
             % (qs, qc, qslot))
    if valid_ranks:
        stale += ' AND `rank_no` NOT IN (%s)' % ','.join(valid_ranks)
    lines.append(stale + ';')

    # 3) 逐条 UPSERT：extra 落 extra_json，其余原生字段映射到通用列
    update_cols = [c for c in ITEM_COLUMNS if c not in ('source', 'channel', 'slot', 'rank_no')]
    update_sql = ', '.join('`%s`=VALUES(`%s`)' % (c, c) for c in update_cols)
    for idx, item in enumerate(items):
        if not isinstance(item, dict):
            sys.stderr.write('external_data_ingest: 第 %d 个元素不是 JSON 对象\n' % (idx + 1))
            return 1
        values = (
            qs, qc, qslot, ranks[idx],
            qtext(item.get('title'), 'title'),
            qtext(item.get('subtitle'), 'subtitle'),
            qtext(item.get('value_text'), 'value_text'),
            sql_num(item.get('value_num')),
            sql_int(item.get('trend')),
            qtext(item.get('item_id'), 'item_id'),
            qtext(item.get('item_type'), 'item_type'),
            qtext(item.get('item_url'), 'item_url'),
            qtext(item.get('image_url'), 'image_url'),
            sql_json(item.get('extra')),
        )
        lines.append(
            'INSERT INTO `hp_external_item` (%s) VALUES (%s) ON DUPLICATE KEY UPDATE %s;'
            % (', '.join('`%s`' % c for c in ITEM_COLUMNS), ', '.join(values), update_sql)
        )
    lines.append('COMMIT;')
    sys.stdout.write('\n'.join(lines) + '\n')
    return 0

sys.exit(main())
PY
)"

# -----------------------------------------
# read SQL 生成器（python3）：一行一个 JSON_OBJECT，避免 TSV 被正文里的换行/制表符破坏
# -----------------------------------------
_EXTERNAL_DATA_READ_SQL_PY="$(cat <<'PY'
import sys

def quote(value):
    s = str(value).replace('\\', '\\\\').replace("'", "''")
    s = s.replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t')
    return "'" + s + "'"

source, channel = sys.argv[1], sys.argv[2]
where = 'i.`source` = %s' % quote(source)
if channel:
    where += ' AND i.`channel` = %s' % quote(channel)
pairs = [
    ('rank_no', 'i.`rank_no`'), ('title', 'i.`title`'), ('subtitle', 'i.`subtitle`'),
    ('value_text', 'i.`value_text`'), ('value_num', 'i.`value_num`'), ('trend', 'i.`trend`'),
    ('item_id', 'i.`item_id`'), ('item_type', 'i.`item_type`'), ('item_url', 'i.`item_url`'),
    ('image_url', 'i.`image_url`'), ('extra', 'i.`extra_json`'),
    ('source', 'i.`source`'), ('channel', 'i.`channel`'), ('slot', 'i.`slot`'),
]
args = ', '.join('%s, %s' % (quote(k), col) for k, col in pairs)
# 直接查最终表，按批次表取每个 source+channel 的最新 slot，不再依赖视图对象
print('SELECT JSON_OBJECT(%s) FROM `hp_external_item` i WHERE %s '
      'AND i.`slot` = (SELECT MAX(b.`slot`) FROM `hp_external_batch` b '
      'WHERE b.`source` = i.`source` AND b.`channel` = i.`channel`) '
      'ORDER BY i.`channel`, i.`rank_no`;' % (args, where))
PY
)"

# -----------------------------------------
# read 结果归一化（python3）：逐行 JSON 对象 → JSON 数组；extra 恢复成对象
# -----------------------------------------
_EXTERNAL_DATA_READ_WRAP_PY="$(cat <<'PY'
import json, sys

rows = []
for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    try:
        obj = json.loads(line)
    except Exception as exc:
        sys.stderr.write('external_data_read: 结果行不是合法 JSON: %s\n' % exc)
        sys.exit(1)
    if not isinstance(obj, dict):
        sys.stderr.write('external_data_read: 结果行不是 JSON 对象\n')
        sys.exit(1)
    extra = obj.get('extra')
    if isinstance(extra, str):
        try:
            extra = json.loads(extra)
        except Exception:
            extra = {}
    if not isinstance(extra, dict):
        extra = {} if extra is None else {'value': extra}
    obj['extra'] = extra
    rows.append(obj)
print(json.dumps(rows, ensure_ascii=False))
PY
)"

# -----------------------------------------
# parse_data 结果 → 每个 channel 一个 items JSON 文件
# 参数：
#   $1 - 模式：groups（[{name,items}]，多榜单）| items（[{title,...}]，单榜单）
#   $2 - parse_data 输出的 JSON 字符串
#   $3 - 临时目录（由调用方创建并清理）
# 输出: 每行 "channel|items_json_file|条目数"，供调用方逐行 external_data_ingest
# 说明: extra 里保留全部原生字段，并附 __group_order 让读取侧还原榜单顺序。
# -----------------------------------------
_EXTERNAL_DATA_SPLIT_PY="$(cat <<'PY'
import json, os, sys

mode, payload, outdir = sys.argv[1], sys.argv[2], sys.argv[3]
try:
    data = json.loads(payload)
except Exception as exc:
    sys.stderr.write('external_data_split_parsed: 解析 parse_data 结果失败: %s\n' % exc)
    sys.exit(1)
if not isinstance(data, list):
    sys.stderr.write('external_data_split_parsed: parse_data 结果必须是 JSON 数组\n')
    sys.exit(1)
if mode == 'groups':
    groups = [(str(g.get('name') or ''), g.get('items') or [])
              for g in data if isinstance(g, dict) and isinstance(g.get('items'), list)]
elif mode == 'items':
    groups = [('', data)]
else:
    sys.stderr.write('external_data_split_parsed: 未知模式 %s\n' % mode)
    sys.exit(1)

written = 0
for gi, (channel, items) in enumerate(groups):
    out = []
    for i, item in enumerate(items):
        if not isinstance(item, dict):
            continue
        extra = dict(item)
        extra['__group_order'] = gi
        hot = item.get('hot')
        price = item.get('price')
        value_text = item.get('value_text')
        if value_text is None and hot not in (None, ''):
            value_text = str(hot)
        elif value_text is None and price not in (None, ''):
            value_text = str(price)
        out.append({
            'rank_no': item.get('rank_no', i + 1),
            'title': item.get('title'),
            'subtitle': item.get('subtitle') or item.get('desc'),
            'value_text': value_text,
            'value_num': item.get('value_num', hot if hot is not None else price),
            'trend': item.get('trend'),
            'item_id': item.get('item_id'),
            'item_type': item.get('item_type'),
            'item_url': item.get('item_url'),
            'image_url': item.get('image_url'),
            'extra': extra,
        })
    if not out:
        continue
    path = os.path.join(outdir, '%04d.json' % gi)
    try:
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(out, f, ensure_ascii=False)
    except Exception as exc:
        sys.stderr.write('external_data_split_parsed: 写 %s 失败: %s\n' % (path, exc))
        sys.exit(1)
    # 分隔符用 |（非 IFS 空白字符），保证 channel 为空时字段不串位
    print('%s|%s|%d' % (str(channel).replace('|', '/'), path, len(out)))
    written += 1
if written == 0:
    sys.stderr.write('external_data_split_parsed: 没有可入库的条目\n')
    sys.exit(1)
PY
)"

# -----------------------------------------
# read 结果 → parse_data 输出形状（供 generate_card / data 模式直接复用）
# 参数：$1 - 模式 groups | items；stdin 为 external_data_read 的 JSON 数组
# 输出: groups → [{name,items}]；items → [{title,...}]；空数组返回非 0 触发回退
# -----------------------------------------
_EXTERNAL_DATA_ASSEMBLE_PY="$(cat <<'PY'
import json, sys

mode = sys.argv[1]
try:
    rows = json.load(sys.stdin)
except Exception as exc:
    sys.stderr.write('external_data_assemble: 输入不是合法 JSON: %s\n' % exc)
    sys.exit(1)
if not isinstance(rows, list) or not rows:
    sys.exit(1)

def item_of(row):
    raw = row.get('extra')
    extra = dict(raw) if isinstance(raw, dict) else {}
    extra.pop('__group_order', None)
    # collect 写入的 item 可带 __compact（精简对象快照）：库里保留完整原生字段，
    # card / data 读回时只还原精简对象，不把 raw 等原生噪音带给 AI。
    compact = extra.pop('__compact', None)
    item = dict(compact) if isinstance(compact, dict) else dict(extra)
    item['title'] = row.get('title') or ''
    # 放开图片地址：库里 image_url 有值时随精简对象一起还原，
    # 让贾维斯按人设的图片规则用 Markdown 展示封面（只加这一列，不带 raw 噪音）
    image_url = row.get('image_url') or ''
    if image_url:
        item['image_url'] = image_url
    return item, extra

if mode == 'groups':
    groups = {}
    for row in rows:
        channel = row.get('channel') or ''
        item, _ = item_of(row)
        raw = row.get('extra')
        order = raw.get('__group_order', 0) if isinstance(raw, dict) else 0
        try:
            order = int(order)
        except (TypeError, ValueError):
            order = 0
        bucket = groups.setdefault(channel, {'order': order, 'items': []})
        bucket['items'].append(item)
    out = [{'name': ch, 'items': g['items']}
           for ch, g in sorted(groups.items(), key=lambda kv: (kv[1]['order'], kv[0]))]
elif mode == 'items':
    out = [item_of(row)[0] for row in rows]
else:
    sys.stderr.write('external_data_assemble: 未知模式 %s\n' % mode)
    sys.exit(1)
print(json.dumps(out, ensure_ascii=False))
PY
)"

# -----------------------------------------
# 写入一批最终结果
# 参数：
#   $1 - source（数据源 key，如 tencent_hot）
#   $2 - channel（榜单 / 子分类，无子分类传空字符串）
#   $3 - slot（时间槽，如 2026-11-28T23）
#   $4 - items JSON 文件路径（JSON 数组）
# 返回：0 成功 | 非 0 失败；失败原因写 stderr，不产生 stdout
# -----------------------------------------
external_data_ingest() {
    local source="${1:-}" channel="${2:-}" slot="${3:-}" items_file="${4:-}" sql
    if [ -z "$source" ] || [ -z "$slot" ] || [ -z "$items_file" ]; then
        log_error "external_data_ingest 用法: <source> <channel> <slot> <items_json_file>"
        return 1
    fi
    if [ ! -f "$items_file" ]; then
        log_error "external_data_ingest: items 文件不存在: ${items_file}"
        return 1
    fi
    log_db_available || {
        log_error "external_data_ingest: MySQL 不可用（检查 web/.env 的 DB_* 与 mysql 客户端）"
        return 1
    }

    if ! sql="$(python3 -c "$_EXTERNAL_DATA_INGEST_PY" "$source" "$channel" "$slot" "$items_file")"; then
        log_error "external_data_ingest: 生成 SQL 失败 (${source}/${channel}/${slot})"
        return 1
    fi
    # SQL 经 stdin 传入，避免大 JSON 超命令行长度限制；mysql 报错原样走 stderr
    if ! printf '%s\n' "$sql" | _external_data_mysql >/dev/null; then
        log_error "external_data_ingest: 写库失败 (${source}/${channel}/${slot})"
        return 1
    fi
    return 0
}

# -----------------------------------------
# 读取最新批次条目
# 参数：
#   $1 - source
#   $2 - channel（传空字符串表示读该 source 的全部 channel）
# 输出: JSON 数组（字段同 ingest 输入，另附 source / channel / slot）；空表输出 []
# -----------------------------------------
external_data_read() {
    local source="${1:-}" channel="${2:-}" sql rows
    if [ -z "$source" ]; then
        log_error "external_data_read 用法: <source> <channel>"
        return 1
    fi
    log_db_available || {
        log_error "external_data_read: MySQL 不可用（检查 web/.env 的 DB_* 与 mysql 客户端）"
        return 1
    }
    if ! sql="$(python3 -c "$_EXTERNAL_DATA_READ_SQL_PY" "$source" "$channel")"; then
        log_error "external_data_read: 生成查询 SQL 失败 (${source}/${channel})"
        return 1
    fi
    if ! rows="$(_external_data_mysql -e "$sql")"; then
        log_error "external_data_read: 查询 hp_external_item 失败 (${source}/${channel})"
        return 1
    fi
    printf '%s\n' "$rows" | python3 -c "$_EXTERNAL_DATA_READ_WRAP_PY"
}

# -----------------------------------------
# parse_data 结果拆成每个 channel 的 items 文件（collect 模式用）
# 参数：$1 - groups|items；$2 - parse_data JSON；$3 - 临时目录
# 输出: 每行 "channel|items_json_file|条目数"
# -----------------------------------------
external_data_split_parsed() {
    local mode="${1:-}" parsed="${2:-}" out_dir="${3:-}"
    if [ -z "$mode" ] || [ -z "$parsed" ] || [ -z "$out_dir" ] || [ ! -d "$out_dir" ]; then
        log_error "external_data_split_parsed 用法: <groups|items> <parsed_json> <out_dir>"
        return 1
    fi
    python3 -c "$_EXTERNAL_DATA_SPLIT_PY" "$mode" "$parsed" "$out_dir"
}

# -----------------------------------------
# external_data_read 结果还原成 parse_data 形状（card / data 模式用）
# 参数：$1 - groups|items；stdin - external_data_read 的 JSON 数组
# -----------------------------------------
external_data_assemble() {
    local mode="${1:-}"
    case "$mode" in
        groups|items) ;;
        *)
            log_error "external_data_assemble 用法: <groups|items>（stdin 为 read 结果）"
            return 1
            ;;
    esac
    python3 -c "$_EXTERNAL_DATA_ASSEMBLE_PY" "$mode"
}
