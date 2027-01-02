#!/bin/bash

# ======================================
# 消息模板渲染工具
# ======================================
#
# 功能说明：
#   1. 从 JSON 配置文件加载消息模板
#   2. 按消息风格加载模板（当前只保留 default）
#   3. 动态渲染模板（替换占位符）
#   4. 支持模板校验和预览
#
# 使用方式：
#   被其他脚本引入：
#     source "${PROJECT_DIR}/template_utils.sh"
#     msg=$(get_message "morning" "default" "city=深圳" "weather=多云")
#
#   直接执行（校验/预览/查询）：
#     bash scripts/template_utils.sh validate
#     bash scripts/template_utils.sh preview morning default "city=深圳"
#     bash scripts/template_utils.sh types
#     bash scripts/template_utils.sh styles morning
#
# 配置环境变量：
#   TEMPLATE_KEY   - 模板来源标识（默认 message_templates.json，实际读 hp_message_templates）
#   MESSAGE_STYLE  - 消息风格（当前只有 default，默认 default）
#
# 数据来源：
#   - 消息模板：message_templates.json 对应的已有业务表（运行时不落盘）
#
# 子模块：
#   - template_utils/loader.sh    — 模板加载（load_template）
#   - template_utils/renderer.sh  — 模板渲染（render_template）
#   - template_utils/validator.sh — 校验查询 + CLI（validate/preview/types/styles）
#
# 作者：智能提醒系统
# 更新：2026-11-28
# ======================================

# 获取脚本所在目录，加载项目路径配置
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/project_config.sh"
# 按需加载缓存数据库通道（缓存 JSON 不再落盘）
source "${PROJECT_DIR}/cache_db.sh"

# ======================================
# 配置加载
# ======================================

# 默认配置
TEMPLATE_KEY="${TEMPLATE_KEY:-message_templates.json}"

# 三张业务表 → 嵌套 JSON（供 loader.sh / validator.sh 的 jq 原样复用）
get_templates_json() {
    local t s n
    t=$(db_query "SELECT template_key, style, content, version FROM hp_message_templates ORDER BY id")
    s=$(db_query "SELECT style_key, name, description, target FROM hp_template_styles ORDER BY id")
    n=$(db_query "SELECT template_key, display_name FROM hp_template_names ORDER BY id")
    jq -n --argjson t "$t" --argjson s "$s" --argjson n "$n" '
      {
        version: (($t[0].version // "1.0.0") | tostring),
        description: "Helper 智能提醒系统消息模板配置",
        templates: ($t | reduce .[] as $r ({}; .[$r.template_key] = ((.[$r.template_key] // {}) + {($r.style): $r.content}))),
        styles: ($s | reduce .[] as $r ({}; .[$r.style_key] = {name: $r.name, description: $r.description, target: $r.target})),
        template_names: ($n | reduce .[] as $r ({}; .[$r.template_key] = $r.display_name)),
        metadata: {author: "helper", version: "1.0.0"}
      }'
}

# 模板表是否有数据
templates_table_has_rows() {
    [ "$(db_query "SELECT template_key FROM hp_message_templates LIMIT 1")" != "[]" ]
}
MESSAGE_STYLE="${MESSAGE_STYLE:-default}"

# 设置日志来源标识（仅在直接执行且未设置 LOG_FILE 时生效）
if [ -z "$LOG_FILE" ]; then
    LOG_FILE="template_utils.log"
fi

# 引入统一日志工具（必须在 LOG_FILE 设置之后）
source "${PROJECT_DIR}/log_utils.sh"

# ======================================
# 加载子模块
# ======================================

source "${SCRIPT_DIR}/template_utils/loader.sh"
source "${SCRIPT_DIR}/template_utils/renderer.sh"
source "${SCRIPT_DIR}/template_utils/validator.sh"
log_debug "template_utils 子模块加载完成"

# ======================================
# 高级接口
# ======================================

# ======================================
# 内容配置层：品牌落款 / 骨架双语 / 模块订阅
# ======================================
# 说明：配置真源是 hp_env_config，骨架文案真源是 hp_i18n_messages；
#       统一在 get_message 注入，调用脚本无需感知，Web 预览侧同口径。
CONTENT_CONFIG_LOADED=0
declare -A CONTENT_ACTIONS=()
declare -A CONTENT_PHRASES=()

load_content_config() {
    [ "$CONTENT_CONFIG_LOADED" = "1" ] && return 0
    local rows
    rows=$(db_query "SELECT env_key, env_value FROM hp_env_config WHERE env_key IN ('BRAND_FOOTER','MESSAGE_LANG')" 2>/dev/null) || rows='[]'
    CONTENT_BRAND_FOOTER=$(printf '%s' "$rows" | jq -r '.[] | select(.env_key == "BRAND_FOOTER") | .env_value' 2>/dev/null | head -n 1)
    CONTENT_LANG=$(printf '%s' "$rows" | jq -r '.[] | select(.env_key == "MESSAGE_LANG") | .env_value' 2>/dev/null | head -n 1)
    [ -z "$CONTENT_BRAND_FOOTER" ] && CONTENT_BRAND_FOOTER='💡 *此消息由智能提醒系统发送*'
    [ "$CONTENT_LANG" = "en" ] || CONTENT_LANG="zh"

    local lang_rows key value
    lang_rows=$(db_query "SELECT key_path, value FROM hp_i18n_messages WHERE lang = '${CONTENT_LANG}' AND (key_path LIKE 'messageTemplates.labels.%' OR key_path LIKE 'messageTemplates.actions.%')" 2>/dev/null) || lang_rows='[]'
    while IFS=$'\t' read -r key value; do
        [ -n "$key" ] || continue
        case "$key" in
            messageTemplates.labels.action) CONTENT_LABEL_ACTION="$value" ;;
            messageTemplates.labels.time) CONTENT_LABEL_TIME="$value" ;;
            messageTemplates.labels.reference) CONTENT_LABEL_REFERENCE="$value" ;;
            messageTemplates.actions.*) CONTENT_ACTIONS["${key##*.}"]="$value" ;;
        esac
    done < <(printf '%s' "$lang_rows" | jq -r '.[] | [.key_path, (.value // "")] | @tsv' 2>/dev/null)
    [ -z "$CONTENT_LABEL_ACTION" ] && CONTENT_LABEL_ACTION='现在做'
    [ -z "$CONTENT_LABEL_TIME" ] && CONTENT_LABEL_TIME='当前时间'
    [ -z "$CONTENT_LABEL_REFERENCE" ] && CONTENT_LABEL_REFERENCE='今日参考（娱乐向，按需看）'

    # 模板行级翻译表：模板页仍维护中文原文，en 时按整行精确覆盖，不误伤业务变量内容
    local phrase_rows zh_line en_line
    phrase_rows=$(db_query "SELECT value FROM hp_i18n_messages WHERE lang = 'zh' AND key_path LIKE 'messageTemplates.phrases.%'" 2>/dev/null) || phrase_rows='[]'
    while IFS=$'\t' read -r zh_line en_line; do
        [ -n "$zh_line" ] && CONTENT_PHRASES["$zh_line"]="$en_line"
    done < <(printf '%s' "$phrase_rows" | jq -r '.[] | (.value | fromjson) | [.zh, .en] | @tsv' 2>/dev/null)

    # 三餐等模板的当天事实：复用 hp_daily_data 已预取的天气，只取当天一行；
    # 预取缺失 / 格式变化时留空，由 renderer.sh 折叠多余空行（Web 侧 content-config.ts 同口径）
    local weather_rows weather_text
    weather_rows=$(db_query "SELECT weather FROM hp_daily_data WHERE date = CURDATE() LIMIT 1" 2>/dev/null) || weather_rows='[]'
    weather_text=$(printf '%s' "$weather_rows" | jq -r '.[0].weather // ""' 2>/dev/null)
    CONTENT_DAILY_WEATHER_BRIEF=$(printf '%s' "$weather_text" | python3 -c '
import sys, datetime, re
w = sys.stdin.read()
ymd = datetime.datetime.now().strftime("%Y-%m-%d")
line = next((l for l in w.split("\n") if l.startswith("📅") and "**%s**" % ymd in l), "")
if line:
    print(re.sub(r"^📅\s+", "📅 ", line).replace("\\/", "/").strip())
else:
    temp = re.search(r"\*\*当前温度\*\*：([^\n]+)", w)
    cond = re.search(r"\*\*天气状况\*\*：([^\n]+)", w)
    parts = [m.group(1).strip() for m in (temp, cond) if m and m.group(1).strip()]
    print("🌤️ " + " · ".join(parts) if parts else "")
' 2>/dev/null)
    CONTENT_CONFIG_LOADED=1
}

# 英文模式下把模板固定中文行替换为翻译表对应英文行
# 参数：$1 - 模板正文
apply_template_phrases() {
    local template="$1" line out=""
    [ "$CONTENT_LANG" = "en" ] || { printf '%s' "$template"; return 0; }
    while IFS= read -r line || [ -n "$line" ]; do
        local translated="${CONTENT_PHRASES[$line]:-}"
        out="${out}${translated:-${line}}"$'\n'
    done <<< "$template"
    printf '%s' "${out%$'\n'}"
}

# 语录归一化：数据本身每行带 > 前缀且中间有空行，合并成单个连续引用块
# 参数：$1 - 原始语录文本
normalize_quote() {
    printf '%s' "$1" | python3 -c '
import sys
lines = []
for line in sys.stdin.read().splitlines():
    text = line.strip()
    if text.startswith("> "):
        text = text[2:].strip()
    elif text.startswith(">"):
        text = text[1:].strip()
    if text:
        lines.append("> " + text)
print("\n".join(lines), end="")
' 2>/dev/null
}

# 拼装早安模板的「今日参考」块（固定四模块，无配置开关；无数据的模块自动跳过）
# 参数：$1... 调用方传入的 key=value
build_reference_modules() {
    local out="" pair key val mod
    for mod in horoscope almanac history quote; do
        key="${mod}_content"
        [ "$mod" = "quote" ] && key="quote"
        val=""
        for pair in "$@"; do
            case "$pair" in "${key}="*) val="${pair#*=}" ;; esac
        done
        [ -n "$val" ] || continue
        # 语录数据自带 > 前缀与空行，归一化成单个连续引用块，避免与模板的引用样式叠加
        [ "$mod" = "quote" ] && val="$(normalize_quote "$val")"
        if [ -z "$out" ]; then
            out="**📎 ${CONTENT_LABEL_REFERENCE}**"$'\n\n'"${val}"
        else
            out="${out}"$'\n\n'"${val}"
        fi
    done
    printf '%s' "$out"
}

# 一步到位：加载并渲染模板
# 参数：
#   $1 - 消息类型（morning/lunch/evening/birthday/holiday）
#   $2 - 消息风格（当前只有 default，可选，默认使用 MESSAGE_STYLE）
#   $3... - 键值对（格式: key=value）
# 返回：
#   成功：输出渲染后的消息到 stdout 并返回 0
#   失败：返回 1
get_message() {
    local type="$1"
    local style="${2:-$MESSAGE_STYLE}"
    shift 2  # 移除前两个参数

    # 加载模板
    local template
    template=$(load_template "$type" "$style")
    if [ $? -ne 0 ]; then
        return 1
    fi

    # 语录归一化：调用方传入的 quote 每行自带 > 前缀，先统一成连续引用块
    local args=() pair
    for pair in "$@"; do
        case "$pair" in
            quote=*) args+=("quote=$(normalize_quote "${pair#*=}")") ;;
            *) args+=("$pair") ;;
        esac
    done

    # 注入内容配置层变量（骨架变量在前，调用方业务变量在后）
    load_content_config
    template=$(apply_template_phrases "$template")
    local extras=(
        "footer_brand=${CONTENT_BRAND_FOOTER}"
        "label_action=${CONTENT_LABEL_ACTION}"
        "label_time=${CONTENT_LABEL_TIME}"
        "label_reference=${CONTENT_LABEL_REFERENCE}"
        "daily_weather_brief=${CONTENT_DAILY_WEATHER_BRIEF}"
    )
    local action_text="${CONTENT_ACTIONS[$type]:-}"
    if [ -n "$action_text" ]; then
        # 动作句允许携带业务占位符（如 {lunch_suggestion}），先用调用方参数预渲染一次
        extras+=("action_${type}=$(render_template "$action_text" "${args[@]}" 2>/dev/null)")
    fi
    if [[ "$template" == *"{reference_modules}"* ]]; then
        extras+=("reference_modules=$(build_reference_modules "${args[@]}")")
    fi

    # 渲染模板
    render_template "$template" "${extras[@]}" "${args[@]}"
}

# ======================================
# 预览模式发送（不推送、不留档）
# ======================================
# 参数：$1 模板 key；$2 渲染后的消息正文
# 说明：RULE_PREVIEW=1 时把「模板 key + 正文」输出到 stdout 供 Web 预览接口解析；
#       否则走 send_wecom_message 正常推送。日志一律走 stderr，不污染数据通道。
send_or_preview_message() {
    local template_key="$1"
    local message="$2"
    if [ "${RULE_PREVIEW:-}" = "1" ]; then
        printf 'TEMPLATE_KEY=%s\n%s\n' "$template_key" "$message"
        return 0
    fi
    send_wecom_message "$message"
}

# ======================================
# 入口
# ======================================

# 如果直接运行此脚本，则执行主函数
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
    main "$@"
fi
