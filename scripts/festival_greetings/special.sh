#!/bin/bash

# ======================================
# 特殊节日提醒模块
# ======================================
#
# 功能说明：
#   1. 检查今天/明天是否为特殊节日
#   2. 发送特殊节日祝福消息（情人节、妇女节等）
#
# 依赖：
#   - greetings_loader.sh（祝福语加载器）
#   - template_utils.sh（消息模板工具）
#   - hp_env_config.SPECIAL_DAYS（日期清单，MM-DD=名称;...）
#
# 作者：智能提醒系统
# 更新：2026-12-30
# ======================================

_check_special_day() {
    local today=$(date '+%Y-%m-%d')
    local month_day=$(date '+%m-%d')

    log_info "🔍 检查特殊节日（${today}）"

    # 日期清单由 hp_env_config.SPECIAL_DAYS 提供，名称对应 hp_greetings 的 special_days 分类
    if [ -z "${SPECIAL_DAYS:-}" ]; then
        log_warning "hp_env_config 未配置 SPECIAL_DAYS，跳过特殊节日提醒"
        return 1
    fi

    declare -A SPECIAL_DAYS_MAP=()
    local mmdd day_label
    while IFS='=' read -r mmdd day_label; do
        [ -n "$mmdd" ] && [ -n "$day_label" ] && SPECIAL_DAYS_MAP["$mmdd"]="$day_label"
    done < <(printf '%s' "$SPECIAL_DAYS" | tr ';' '\n')

    # 检查今天
    if [ -n "${SPECIAL_DAYS_MAP[$month_day]}" ]; then
        local day_name="${SPECIAL_DAYS_MAP[$month_day]}"
        log_info "🎉 今天是: $day_name"

        local greeting=$(get_special_day_greeting "$day_name")

        local message
        message=$(get_message "special_day" "${MESSAGE_STYLE:-default}" \
            "date_time=$(date '+%Y年%m月%d日 %H:%M')" \
            "day_name=${day_name}" \
            "greeting=${greeting}"
        )

        if [ $? -ne 0 ] || [ -z "$message" ]; then
            log_error "模板渲染失败"
            return 1
        fi

        festival_emit "special_day" "today" "$message"
        return 0
    fi

    # 检查明天（提前提醒）
    local tomorrow=$(pc_date_shift 1 '%m-%d')
    if [ -n "${SPECIAL_DAYS_MAP[$tomorrow]}" ]; then
        local day_name="${SPECIAL_DAYS_MAP[$tomorrow]}"
        log_info "📅 明天是: $day_name（提前提醒）"

        local advance_message
        advance_message=$(get_message "special_day" "advance" \
            "date_time=$(date '+%Y年%m月%d日 %H:%M')" \
            "day_name=${day_name}"
        )

        if [ $? -ne 0 ] || [ -z "$advance_message" ]; then
            log_error "节日提前提醒模板渲染失败，跳过发送"
            return 1
        fi

        festival_emit "special_day" "advance" "$advance_message"
        return 0
    fi

    log_info "ℹ️  今天和明天都不是特殊节日"
    return 1
}

cmd_special() {
    LOG_FILE="festival_greetings.log"
    source "${PROJECT_DIR}/log_utils.sh"

    log_info "======================================"
    log_info "🚀 特殊节日提醒脚本启动"
    log_info "📅 当前日期: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    _check_special_day

    log_success "脚本执行完成"
    log_info "======================================"
}
