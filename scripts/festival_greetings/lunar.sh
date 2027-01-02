#!/bin/bash

# ======================================
# 传统农历节日提醒模块
# ======================================
#
# 功能说明：
#   1. 农历节日日期转换（农历→公历）
#   2. 检查今天是否为农历节日
#   3. 发送农历节日祝福消息
#   4. 列出当年所有农历节日
#
# 依赖：
#   - date_utils.py（农历日期转换）
#   - greetings_loader.sh（祝福语加载器）
#   - template_utils.sh（消息模板工具）
#   - hp_env_config.LUNAR_FESTIVALS（日期清单，MM-DD=名称;...）
#
# 作者：智能提醒系统
# 更新：2026-12-30
# ======================================

# 日期清单由 hp_env_config.LUNAR_FESTIVALS 提供，名称对应 hp_greetings 的 lunar_festivals 分类
declare -A LUNAR_FESTIVALS_MAP=()

_load_lunar_festivals() {
    log_info "🔄 正在转换农历节日为 ${CURRENT_YEAR} 年公历日期..."

    if [ -z "${LUNAR_FESTIVALS:-}" ]; then
        log_error "hp_env_config 未配置 LUNAR_FESTIVALS"
        return 1
    fi

    # MM-DD=名称;... → date_utils.py 需要的 JSON
    local festivals_json
    festivals_json="$(printf '%s' "$LUNAR_FESTIVALS" | python3 -c '
import json, sys
out = {}
for item in sys.stdin.read().strip().split(";"):
    if "=" not in item:
        continue
    d, n = item.split("=", 1)
    d, n = d.strip(), n.strip()
    if d and n:
        out[d] = n
print(json.dumps(out))
')" || festivals_json=''

    if [ -z "$festivals_json" ] || [ "$festivals_json" = "{}" ]; then
        log_error "LUNAR_FESTIVALS 配置格式无效（需 MM-DD=名称;...）"
        return 1
    fi

    # 完整性阈值按配置条目数计算，不再写死节日个数
    local expected_count=0 mmdd label
    while IFS='=' read -r mmdd label; do
        if [ -n "$mmdd" ] && [ -n "$label" ]; then
            expected_count=$((expected_count+1))
        fi
    done < <(printf '%s' "$LUNAR_FESTIVALS" | tr ';' '\n')

    local output
    output=$(python3 "${PROJECT_DIR}/date_utils.py" lunar_festivals "$festivals_json" 2>/dev/null)

    if [ $? -ne 0 ] || [ -z "$output" ]; then
        log_error "❌ 农历节日日期转换失败"
        return 1
    fi

    local count=0
    while IFS='|' read -r mmdd festival_name; do
        if [ -n "$mmdd" ] && [ -n "$festival_name" ]; then
            LUNAR_FESTIVALS_MAP["$mmdd"]="$festival_name"
            ((count++))
        fi
    done <<< "$output"

    if [ "$count" -lt "$expected_count" ]; then
        log_warning "⚠️ 节日数据不完整（成功 ${count}/${expected_count} 个）"
        return 1
    fi

    log_success "成功加载 ${count} 个农历节日"
    return 0
}

_check_lunar_festival() {
    log_info "🔍 检查传统农历节日（${CURRENT_YEAR}-${TODAY_MD}）"

    if ! _load_lunar_festivals; then
        log_error "无法检查农历节日：日期转换失败"
        return 1
    fi

    if [ -n "${LUNAR_FESTIVALS_MAP[$TODAY_MD]}" ]; then
        local festival_name="${LUNAR_FESTIVALS_MAP[$TODAY_MD]}"

        log_info "🎉 今天是：$festival_name"
        log_info "📤 准备发送祝福..."

        local greeting_msg=$(get_lunar_festival_greeting "$festival_name")

        local message
        message=$(get_message "lunar_festival" "${MESSAGE_STYLE:-default}" \
            "date_time=$(date '+%Y年%m月%d日 %H:%M')" \
            "festival_name=${festival_name}" \
            "greeting=${greeting_msg}"
        )

        if [ $? -ne 0 ] || [ -z "$message" ]; then
            log_warning "模板渲染失败，使用祝福语直接发送"
            message="${greeting_msg}"
        fi

        festival_emit "lunar_festival" "today" "$message"
    else
        log_info "今天不是农历节日"
        return 0
    fi
}

cmd_lunar() {
    LOG_FILE="festival_greetings.log"
    source "${PROJECT_DIR}/log_utils.sh"

    log_info "======================================"
    log_info "🚀 传统农历节日提醒脚本启动"
    log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    _check_lunar_festival

    log_success "脚本执行完成"
    log_info "======================================"
}

cmd_list_lunar() {
    LOG_FILE="festival_greetings.log"
    source "${PROJECT_DIR}/log_utils.sh"

    log_info "======================================"
    log_info "📅 传统农历节日列表（${CURRENT_YEAR}年）"
    log_info "======================================"

    if ! _load_lunar_festivals; then
        log_error "加载失败"
        log_info "======================================"
        exit 1
    fi

    for date in $(echo "${!LUNAR_FESTIVALS_MAP[@]}" | tr ' ' '\n' | sort); do
        festival_name="${LUNAR_FESTIVALS_MAP[$date]}"
        log_info "  ${date}  ${festival_name}"
    done

    log_success "脚本执行完成"
    log_info "======================================"
}
