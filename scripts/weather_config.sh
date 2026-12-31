#!/bin/bash

# ======================================
# 工作日提醒系统 - 统一配置文件
# ======================================
#
# 功能说明：
#   1. 加载 .env 文件中的环境变量
#   2. 设置时区（Asia/Hong_Kong）
#   3. 配置企业微信 Webhook 地址
#   4. 配置聚合数据 API 密钥
#   5. 配置天气城市、星座等个性化参数
#   6. 通用企微推送同步留档到长链接分发队列（wecom 频道，进「我的消息」）
#
# 配置来源：
#   - .env 文件（包含 API密钥等敏感信息）
#   - webhooks.json 对应的已有业务表（企业微信 Webhook 地址及消息风格）
#   - 首次使用请复制 web/.env.example 为 web/.env 并填写配置
#
# 使用方式：
#   source "${PROJECT_DIR}/weather_config.sh"
#
# 提供的环境变量：
#   TZ                  - 时区设置
#   WECOM_WEBHOOKS      - 企业微信机器人 Webhook 地址（多个，换行分隔）
#   MESSAGE_STYLE       - 消息模板风格（来自 webhooks.json 的 style 字段）
#   JUHE_WEATHER_KEY    - 聚合数据天气 API 密钥
#   JUHE_ALMANAC_KEY    - 聚合数据老黄历 / 万年历 API 密钥
#   JUHE_HOROSCOPE_KEY  - 聚合数据星座运势 API 密钥
#   WEATHER_CITY_NAME   - 天气查询城市名称
#   ZODIAC_SIGN         - 星座名称
#
# 作者：智能提醒系统
# 更新：2026-12-31
# ======================================

# ======================================
# 获取脚本所在目录
# ======================================
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# 引入项目路径配置（提供 ENV_FILE：web/.env 优先，缺失时回退 scripts/.env）
source "${SCRIPT_DIR}/project_config.sh"
# 按需加载缓存数据库通道（webhooks.json 等改用库内条目）
source "${PROJECT_DIR}/cache_db.sh"
# 运行时配置唯一真源：hp_env_config
source "${PROJECT_DIR}/env_config.sh"

# ======================================
# 加载 .env 文件
# ======================================
# 上游已解析过 ENV_FILE 时直接沿用，避免与 project_config.sh 的规则脱节
ENV_FILE="${ENV_FILE:-${SCRIPT_DIR}/.env}"

if [ -f "$ENV_FILE" ]; then
    # 读取 .env 文件并导出变量
    set -a
    source "$ENV_FILE"
    set +a
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] ✅ 已加载配置文件: $ENV_FILE" >&2
else
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] ⚠️  警告: 未找到配置文件，请复制 web/.env.example 为 web/.env 并配置" >&2
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] 💡 提示: cp ${ROOT_DIR}/web/.env.example ${ROOT_DIR}/web/.env" >&2
fi

# 运行时配置从 hp_env_config 覆盖引导配置（web/.env 只保留 DB_* 连接信息）
load_db_env_config

# ======================================
# 时区设置
# ======================================
export TZ='Asia/Hong_Kong'

# ======================================
# 星座设置
# ======================================
#
# 星座不在此硬编码：由 get_zodiac_sign.sh 按当前日期判定（对照表见该脚本），
# fetch_real_horoscope.sh 会把判定结果作为默认星座；仅在需要固定星座时由外部
# 显式设置 ZODIAC_SIGN 覆盖。

# ======================================
# 从 webhooks.json 读取企业微信 Webhook 地址
# ======================================
WEBHOOKS_SQL="SELECT webhook_key AS id, name, url, style, created_at, updated_at FROM hp_webhooks ORDER BY id"

# 读取所有 webhook URL 和消息模板风格（JSON 来自缓存数据库，经 stdin 交给 python）
if [ "$(db_query "SELECT 1 FROM hp_webhooks LIMIT 1")" != "[]" ]; then
    read_result=$(db_query "$WEBHOOKS_SQL" | python3 -c "
import json, sys
try:
    hooks = json.load(sys.stdin)
    urls = [h['url'] for h in hooks if h.get('url')]
    style = hooks[0].get('style', 'default') if hooks else 'default'
    print(style if style else 'default')
    print('\n'.join(urls))
except Exception as e:
    print('default')
    sys.exit(0)
" 2>/dev/null)

    # 第一行为 style，其余为 URL
    MESSAGE_STYLE=$(echo "$read_result" | head -n 1)
    WECOM_WEBHOOKS=$(echo "$read_result" | tail -n +2)
else
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] ⚠️  警告: 未找到 webhooks.json，企业微信通知将不可用" >&2
    WECOM_WEBHOOKS=""
    MESSAGE_STYLE="default"
fi

# ======================================
# 导出变量供其他脚本使用
# ======================================
export WECOM_WEBHOOKS
export MESSAGE_STYLE
export WEATHER_CITY_NAME
export JUHE_HOROSCOPE_KEY
export JUHE_ALMANAC_KEY
export JUHE_WEATHER_KEY
# 高德地图 Web 服务 Key：通勤路况 / 路线规划 / POI 搜索，以及天气的备份数据源
export AMAP_KEY
export WEB_PORT
# 自动追加当前年份，确保 URL 始终指向当前年份的假期数据
HOLIDAY_API_URL="${HOLIDAY_API_URL}/$(date '+%Y')"
export HOLIDAY_API_URL
export PROJECT_DIR

# ======================================
# 配置验证（日志输出到 stderr）
# ======================================
if [ -z "$WECOM_WEBHOOKS" ]; then
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] ❌ 错误: 未配置任何企业微信 Webhook，请在 Web 管理界面添加机器人" >&2
fi

if [ -z "$JUHE_HOROSCOPE_KEY" ]; then
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] ⚠️  警告: JUHE_HOROSCOPE_KEY 未配置，星座运势功能将不可用" >&2
fi

if [ -z "$JUHE_ALMANAC_KEY" ]; then
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] ⚠️  警告: JUHE_ALMANAC_KEY 未配置，黄历功能将不可用" >&2
fi

if [ -z "$JUHE_WEATHER_KEY" ]; then
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] ⚠️  警告: JUHE_WEATHER_KEY 未配置，天气功能将不可用" >&2
fi

# ======================================
# 企微 Markdown 兼容清洗（与 Web 侧 normalizeWecomMarkdown 同口径）
# ======================================
# 企微群机器人 markdown 不支持表格语法，| 表头与 |---| 分隔行会原样显示成乱文本。
# 没有消息模板的数据由 LLM 排版（skill_text_llm.sh）后走本文件 / sender.sh 推送，
# 这里把连续的 | 表格块统一转成「- **首列**：其余列用 · 连接」的列表行，
# 表头与分隔行丢弃；非表格行原样保留。stdin 读入、stdout 输出，便于管道调用。
# 参数：无（消息正文走 stdin）
# ======================================
normalize_wecom_markdown() {
    python3 -c '
import re, sys

msg = sys.stdin.read()
sep = re.compile(r"^\s*\|?[\s:-]*-[\s:|-]*\|?\s*$")

def is_sep(line):
    return bool(sep.match(line)) and "-" in line

def convert(block):
    out = []
    has_sep = any(is_sep(line) for line in block)
    for i, line in enumerate(block):
        if is_sep(line) or (has_sep and i == 0):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        cells = [c for c in cells if c]
        if not cells:
            continue
        out.append("- " + cells[0] if len(cells) == 1 else "- **" + cells[0] + "**：" + " · ".join(cells[1:]))
    return out

result, buffer = [], []
for line in msg.split("\n"):
    if re.match(r"^\s*\|", line):
        buffer.append(line)
    else:
        if buffer:
            result.extend(convert(buffer))
            buffer = []
        result.append(line)
if buffer:
    result.extend(convert(buffer))
sys.stdout.write("\n".join(result))
'
}
export -f normalize_wecom_markdown

# ======================================
# 通用企业微信消息发送函数
# 遍历 WECOM_WEBHOOKS 中所有机器人逐一发送
# 参数：$1 - 消息内容（Markdown 格式）
# ======================================
send_wecom_notify() {
    local message="$1"

    if [ -z "$WECOM_WEBHOOKS" ]; then
        echo "[$(date '+%Y-%m-%d %H:%M:%S')] ❌ 企业微信 Webhook 未配置，请在 Web 管理界面添加机器人" >&2
        return 1
    fi

    # 使用 python3 对消息内容进行 JSON 转义，避免特殊字符破坏 JSON
    local json_payload
    json_payload=$(python3 -c "
import json, sys
msg = sys.stdin.read()
payload = {'msgtype': 'markdown', 'markdown': {'content': msg}}
print(json.dumps(payload, ensure_ascii=False))
" <<< "$message")

    local success=0
    local fail=0
    while IFS= read -r url; do
        [ -z "$url" ] && continue
        local response
        response=$(curl -s -X POST "$url" \
            -H 'Content-Type: application/json' \
            -d "$json_payload")
        if echo "$response" | grep -q '"errcode":0'; then
            if command -v log_success >/dev/null 2>&1; then
                log_success "[企微推送] 消息发送成功 (${url:0:60}...)"
            fi
            success=$((success + 1))
        else
            if command -v log_error >/dev/null 2>&1; then
                log_error "[企微推送] 消息发送失败 (${url:0:60}...): $response"
            else
                echo "[$(date '+%Y-%m-%d %H:%M:%S')] ❌ 消息发送失败 (${url:0:60}...): $response" >&2
            fi
            fail=$((fail + 1))
        fi
    done <<< "$WECOM_WEBHOOKS"

    [ "$fail" -eq 0 ] && return 0 || return 1
}

# ======================================
# 企微消息日志辅助函数
# ======================================
# 把企微消息体按行写入 hp_run_logs，便于排查。
# 仅在当前 shell 已 source 过 log_utils.sh（即 log_info 可用）时才打印，
# 避免在未初始化日志环境的场景下调用未定义函数。
#
# 参数：
#   $1 - 消息内容
#   $2 - 附加上下文字符串（如 "webhook_ids=xxx"），可选
_log_wecom_message_body() {
    # 若日志函数不可用则静默返回（例如 weather_config.sh 被单独 source 的场景）
    command -v log_info >/dev/null 2>&1 || return 0

    local message="$1"
    local extra_ctx="${2:-}"

    local byte_size
    byte_size=$(printf '%s' "$message" | wc -c | tr -d ' ')
    local line_count
    line_count=$(printf '%s\n' "$message" | wc -l | tr -d ' ')

    local header="📤 [企微推送] 准备发送消息（bytes=${byte_size}, lines=${line_count}"
    [ -n "$extra_ctx" ] && header="${header}, ${extra_ctx}"
    header="${header}）"
    log_info "$header"

    # 完整输出所有行，不截断
    while IFS= read -r line || [ -n "$line" ]; do
        log_info "    │ $line"
    done <<< "$message"
}
export -f _log_wecom_message_body

# ======================================
# 标准化消息推送函数（带日志输出 + 收件箱留档）
# ======================================
# 发送消息到企业微信
# 参数：$1 - 消息内容（Markdown格式）
send_wecom_message() {
    local message="$1"

    # 企微不渲染 Markdown 表格：推送前统一转列表，留档 / 日志 / 发送都用清洗后的正文
    message=$(printf '%s' "$message" | normalize_wecom_markdown)

    # 通用群发推送同步留档：交给 Web 端轮询分发到「我的消息」（wecom 频道，可单独关闭）。
    # 只镜像无受众区分的这些通用提醒；指定 webhookIds 的规则由 custom_rules/sender.sh 留档，
    # Web 侧权限审批 / 巡检简报等权限区分内容不经此函数，不会扩散到全体用户。
    # RULE_LOG_ID 由自定义规则调度器透传：委托脚本推送也能归属到具体规则，供详情页查当天正文。
    # 并发触发时写入偶发失败，重试 3 次仍失败则给出带原因的错误日志，不再静默丢记录。
    if declare -F db_exec >/dev/null 2>&1; then
        local push_log
        push_log=$(CONTENT="$message" RULE_LOG_ID="${RULE_LOG_ID:-}" python3 -c '
import json, os
content = os.environ.get("CONTENT", "")
first = next((line.strip() for line in content.splitlines() if line.strip()), "")
title = first.lstrip("#").strip()[:100] or "企微推送"
print(json.dumps([{
    "sql": "INSERT INTO hp_rule_push_logs (rule_id, rule_name, content, channel, broadcasted) VALUES (?, ?, ?, ?, 0)",
    "params": [os.environ.get("RULE_LOG_ID", ""), title, content, "wecom"]
}], ensure_ascii=False))
' 2>/dev/null)
        if [ -n "$push_log" ]; then
            local attempt ok=1 db_err=''
            for attempt in 1 2 3; do
                if db_err=$(printf '%s' "$push_log" | db_exec 2>&1 >/dev/null); then
                    ok=0
                    break
                fi
                [ "$attempt" -lt 3 ] && sleep 1
            done
            if [ "$ok" -ne 0 ]; then
                if command -v log_error >/dev/null 2>&1; then
                    log_error "[长链接推送] 企微推送内容入库失败（重试 3 次）[${RULE_LOG_ID:-<unknown>}]: ${db_err}"
                else
                    echo "[$(date '+%Y-%m-%d %H:%M:%S')] ❌ [长链接推送] 企微推送内容入库失败（重试 3 次）: ${db_err}" >&2
                fi
            fi
        fi
    fi

    # 推送前：把完整消息体逐行写入 hp_run_logs
    _log_wecom_message_body "$message"

    # 注意：按 webhook 粒度的成功/失败日志已由 send_wecom_notify 内部统一打印，
    # 此处只做整体结果汇总，避免引用函数外已失效的 $url / $response 变量。
    if send_wecom_notify "$message"; then
        return 0
    else
        return 1
    fi
}
export -f send_wecom_message
