#!/bin/bash

# ======================================
# 生日检查模块
# ======================================
#
# 功能说明：
#   遍历生日列表，检查今天是否有人生日
#   - 调用 parser 解析公历/农历生日
#   - 调用 sender 发送生日当天祝福
#
# 所属：birthday_reminder 子模块
#
# 依赖：
#   - birthday_reminder/parser.sh（生日解析）
#   - birthday_reminder/sender.sh（消息发送）
#
# 作者：智能提醒系统
# 更新：2026-04-22
# ======================================

# 检查今天是否有人生日
# 功能：遍历配置列表收集当天寿星，本次执行最多推送一条生日祝福
# 说明：多位寿星合并进同一条祝福语；提前 N 天的倒计时推送已下线
check_today_birthday() {
    local today
    today=$(date '+%m-%d')
    # 规则委托时由 runner.sh 指定本次只发的模板；手动触发为空
    local only_template="${RULE_TEMPLATE_ID:-}"

    log_info "🔍 检查生日提醒（今天：$today，仅当天生日推送）"

    local birthday_names=() birthday_str_first=""

    for entry in "${BIRTHDAY_LIST[@]}"; do
        local name birthday_str userid
        IFS='|' read -r name birthday_str userid <<< "$entry"

        # 统一解析生日信息（公历/农历只调用一次 python3）
        local parsed
        parsed=$(parse_birthday_entry "$birthday_str")

        if [ "$parsed" = "ERROR" ]; then
            log_error "  ❌ ${name}: 农历日期转换失败，跳过"
            continue
        fi

        local birth_md birthday_display days_remaining
        IFS='|' read -r birth_md birthday_display days_remaining <<< "$parsed"

        if [[ "$birthday_str" == lunar:* ]]; then
            log_success "  🌙 ${name}: ${birthday_str} → 公历${birth_md}（还有 ${days_remaining} 天）"
        else
            log_info "  📅 ${name}: ${birthday_str}（还有 ${days_remaining} 天）"
        fi

        # 只在生日当天收集；提前 N 天不再推送
        if [ "$birth_md" = "$today" ] \
            && { [ -z "$only_template" ] || [ "$only_template" = "birthday" ] || [ "$only_template" = "birthday_all" ]; }; then
            birthday_names+=("$name")
            [ -z "$birthday_str_first" ] && birthday_str_first="$birthday_str"
        fi
    done

    if [ "${#birthday_names[@]}" -eq 0 ]; then
        log_info "ℹ️  今天没有生日祝福需要发送"
        return 0
    fi

    local joined="${birthday_names[0]}"
    for name in "${birthday_names[@]:1}"; do
        joined="${joined}、${name}"
    done
    # 只有一位寿星时才保留农历生日附注，多人合并避免附注归属不清
    local wish_birthday_str=""
    if [ "${#birthday_names[@]}" -eq 1 ]; then
        wish_birthday_str="$birthday_str_first"
    fi
    log_info "🎂 本次只推送一条生日祝福，合并 ${#birthday_names[@]} 位寿星：${joined}"
    send_birthday_greeting "$joined" "" "$wish_birthday_str"
}
