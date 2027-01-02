#!/bin/bash

# ======================================
# 节假日祝福模块
# ======================================
#
# 功能说明：
#   1. 每个假期段只发一次当天祝福（段内首个有祝福语的节日日），连休中间天交给「假期提醒」规则
#   2. 提前提醒只在假期前一天发，避免今天已在假期中还叠加一条同样的节日祝福
#   3. 构建节假日祝福消息并发送
#
# 依赖：
#   - holiday_config.sh（节假日配置，hp_holiday_data）
#   - greetings_loader.sh（祝福语加载器）
#   - template_utils.sh（消息模板工具）
#   - hp_env_config.HOLIDAY_TIPS（节假日 tips 文案）
#
# 作者：智能提醒系统
# 更新：2027-01-01
# ======================================

# 读取指定日期的放假日信息
# 参数：
#   $1 - 日期（YYYY-MM-DD）
# 返回：0=放假日并输出 "名称|2" | 1=非放假日或数据不可用
_get_holiday_info() {
    local check_date="$1"
    local year="${check_date%%-*}"
    local var_name="HOLIDAYS_${year}"
    local holiday_info=""

    # 按待查日期所属年份加载：12-31 检查明年 01-01 时不会查错年份的数组
    _holidays_ensure_year "$year" || return 1
    declare -p "$var_name" >/dev/null 2>&1 || return 1
    eval "holiday_info=\"\${${var_name}[\$check_date]:-}\""
    [ -n "$holiday_info" ] && [ "${holiday_info##*|}" = "2" ] || return 1
    printf '%s' "$holiday_info"
}

# 判断指定日期是否为假期段第一天（前一天不是放假日）
# 参数：
#   $1 - 日期（YYYY-MM-DD）
# 返回：0=假期段第一天 | 1=非放假日或假期段中间/最后一天
_is_holiday_first_day() {
    local check_date="$1"
    _get_holiday_info "$check_date" >/dev/null || return 1
    local previous_date
    previous_date=$(pc_date_add_days "$check_date" -1) || return 1
    ! _get_holiday_info "$previous_date" >/dev/null
}

# 判断指定日期是否为假期段中第一个有节日祝福语的日子
# 参数：
#   $1 - 日期（YYYY-MM-DD）
# 返回：0=应发节日祝福 | 1=非放假日、无祝福语或段内已发过
# 说明：公司特别假等填充日没有祝福语，段内首个真实节日（如除夕）才是祝福日；
#       连休中间天不再重复发同一份祝福语，状态反馈交给「假期提醒」规则
_is_holiday_greeting_day() {
    local check_date="$1"
    local holiday_info holiday_name greeting
    holiday_info=$(_get_holiday_info "$check_date") || return 1
    holiday_name="${holiday_info%|*}"
    greeting=$(get_holiday_greeting "$holiday_name")
    [ -n "$greeting" ] || return 1

    # 往前回溯同一段连续放假日：只要前面已有可祝福的节日，本次就不重复发
    local previous_date="$check_date"
    local prev_info prev_name prev_greeting
    local i
    for i in 1 2 3 4 5 6 7 8 9 10; do
        previous_date=$(pc_date_add_days "$previous_date" -1) || return 1
        prev_info=$(_get_holiday_info "$previous_date") || return 0
        prev_name="${prev_info%|*}"
        prev_greeting=$(get_holiday_greeting "$prev_name")
        [ -n "$prev_greeting" ] && return 1
    done
    return 1
}

# 检查是否为节假日并发送祝福
# 参数：$1 - 检查日期（YYYY-MM-DD），$2 - 是否为提前提醒（true/false）
_check_holiday_greeting() {
    local check_date="$1"
    local is_advance="${2:-false}"

    local holiday_info holiday_name
    holiday_info=$(_get_holiday_info "$check_date") || holiday_info=''
    if [ -z "$holiday_info" ]; then
        log_info "$check_date 不是节假日"
        return 0
    fi
    holiday_name="${holiday_info%|*}"
    log_info "🎉 检测到节假日: $holiday_name ($check_date)"

    local greeting_content
    greeting_content=$(get_holiday_greeting "$holiday_name")

    # 清明节/中元节不宜说"快乐"，使用"安康"
    local holiday_display_name
    case "$holiday_name" in
        *清明*|*中元*)
            holiday_display_name="${holiday_name}安康"
            ;;
        *)
            holiday_display_name="${holiday_name}快乐"
            ;;
    esac

    # tips 文案由 hp_env_config.HOLIDAY_TIPS 提供（JSON 四组，支持 {holiday_name}）
    local tips_json tip_key holiday_tips
    tips_json=$(db_query "SELECT env_value FROM hp_env_config WHERE env_key = 'HOLIDAY_TIPS'" 2>/dev/null \
        | jq -r '.[0].env_value // empty' 2>/dev/null) || tips_json=''
    if [ -z "$tips_json" ]; then
        log_error "hp_env_config 未配置 HOLIDAY_TIPS"
        return 1
    fi

    if [ "$is_advance" = "true" ]; then
        case "$holiday_name" in
            *清明*|*中元*) tip_key="advance_solemn" ;;
            *) tip_key="advance_normal" ;;
        esac
    else
        case "$holiday_name" in
            *清明*) tip_key="today_solemn" ;;
            *) tip_key="today_normal" ;;
        esac
    fi
    holiday_tips=$(printf '%s' "$tips_json" | jq -r --arg k "$tip_key" '.[$k] // empty' \
        | sed "s/{holiday_name}/${holiday_name}/g")
    if [ -z "$holiday_tips" ]; then
        log_error "HOLIDAY_TIPS 缺少 ${tip_key}"
        return 1
    fi

    local message=""
    if [ "$is_advance" = "true" ]; then
        message=$(get_message "holiday" "${MESSAGE_STYLE:-default}" \
            "holiday_name=📅 明天是${holiday_display_name}" \
            "date_time=$(date '+%Y年%m月%d日 %H:%M')" \
            "greeting=${greeting_content}" \
            "holiday_tips=${holiday_tips}"
        )
    else
        message=$(get_message "holiday" "${MESSAGE_STYLE:-default}" \
            "holiday_name=${holiday_display_name}" \
            "date_time=$(date '+%Y年%m月%d日 %H:%M')" \
            "greeting=${greeting_content}" \
            "holiday_tips=${holiday_tips}"
        )
    fi

    local emit_priority="today"
    [ "$is_advance" = "true" ] && emit_priority="advance"
    festival_emit "holiday" "$emit_priority" "$message"
}

cmd_holiday() {
    LOG_FILE="festival_greetings.log"
    source "${PROJECT_DIR}/log_utils.sh"

    log_info "======================================"
    log_info "🚀 节假日祝福检查启动"
    log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    # 当天祝福只在假期段首个节日日发：连休中间天已有「假期提醒」，不再重复同一份祝福语
    log_debug "检查今天: $TODAY"
    if _is_holiday_greeting_day "$TODAY"; then
        _check_holiday_greeting "$TODAY" false
    else
        log_info "今天不是假期段首个节日日，跳过当天节日祝福"
    fi

    # 提前提醒只在假期前一天发：今天已在假期中时不叠加「明天也是XX」的第二条祝福
    log_debug "检查明天: $TOMORROW"
    if ! _get_holiday_info "$TODAY" >/dev/null && _is_holiday_first_day "$TOMORROW"; then
        _check_holiday_greeting "$TOMORROW" true
    else
        log_info "今天已在假期中或明天不是假期段第一天，跳过提前提醒"
    fi

    log_success "节假日祝福检查完成"
    log_info "======================================"
}
