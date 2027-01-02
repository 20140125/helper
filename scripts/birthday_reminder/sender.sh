#!/bin/bash

# ======================================
# 生日消息发送模块
# ======================================
#
# 功能说明：
#   1. 统一消息发送（支持 dry-run 模式）
#   2. 发送生日当天的祝福消息（唯一推送入口）
#
# 所属：birthday_reminder 子模块
#
# 依赖：
#   - greetings_loader.sh（祝福语加载器）
#   - template_utils.sh（消息模板工具）
#   - send_wecom_message()（企业微信发送）
#
# 作者：智能提醒系统
# 更新：2026-04-22
# ======================================

# 统一的消息发送（支持 dry-run 模式）
# 参数：
#   $1 - 消息内容
#   $2 - 模板 key（默认 birthday）
do_send_message() {
    local message="$1"
    local template_key="${2:-birthday}"
    if [ "${RULE_PREVIEW:-}" = "1" ]; then
        send_or_preview_message "$template_key" "$message"
        return $?
    fi
    if [ "$DRY_RUN" = true ]; then
        log_info "📝 [DRY-RUN] 以下消息将被发送："
        log_info "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
        echo "$message"
        log_info "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    else
        send_wecom_message "$message"
    fi
}

# 发送生日祝福（当天唯一推送入口）
# 参数：
#   $1 - 姓名（多位寿星用「、」连接）
#   $2 - 用户ID
#   $3 - 生日字符串（可选，仅一位寿星时用于农历附注）
send_birthday_greeting() {
    local name="$1"
    local userid="$2"
    local birthday_str="${3:-}"

    log_info "🎂 发送生日祝福给: $name"

    # 从祝福语库获取随机祝福语（{name} 在加载器内已替换）
    local birthday_wish
    birthday_wish=$(get_birthday_greeting "$name")

    # 如果是农历生日，在祝福语末尾追加农历信息
    if [[ "$birthday_str" == lunar:* ]]; then
        local lunar_date="${birthday_str#lunar:}"
        birthday_wish=$(printf '%s\n\n💫 农历生日：%s' "$birthday_wish" "${lunar_date}")
    fi

    local message
    message=$(get_message "birthday" "${MESSAGE_STYLE:-default}" \
        "date_time=$(date '+%Y年%m月%d日 %H:%M')" \
        "name=${name}" \
        "birthday_wish=${birthday_wish}"
    )

    if [ $? -ne 0 ] || [ -z "$message" ]; then
        log_warning "生日模板渲染失败，使用祝福语直接发送"
        message="${birthday_wish}"
    fi

    do_send_message "$message" "birthday"
}
