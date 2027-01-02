#!/bin/bash

# ======================================
# 自定义规则 - 规则执行调度
# ======================================
#
# 提供规则执行的核心调度逻辑：
#   run_rule  - 根据模板/消息类型分发执行
#
# 调度策略：
#   1. 有 template_id 且在 TEMPLATE_SCRIPT_MAP 中
#      → 委托给对应脚本执行；映射表分两层：
#        【全量状态标识 *_all】日常定时规则的唯一入口，不传 RULE_TEMPLATE_ID，
#          由脚本按当天状态处理：festival_all / birthday_all 自选细分模板；
#          holiday_all / monthly_all / year_all 各自只有一个模板，按状态填阶段文案
#          （festival_all 走 all 子命令一次跑完四个检查）。
#        【单模板标识 / 技能标识】用于精确指定某一种状态、测试与按需新建取数规则，
#          委托时传 RULE_TEMPLATE_ID 锁定该模板，脚本只发规则指定的那一份。
#        手动触发不带 RULE_TEMPLATE_ID，保持脚本按当天状态全量判断的原有行为。
#   2. 有 template_id 但无独立脚本
#      → 本地渲染模板消息（template_renderer.sh）
#   3. 无 template_id
#      → 使用 custom_rule 模板构建消息（message_builder.sh）
#
# 依赖模块：
#   sender.sh            - send_wecom_message
#   message_builder.sh   - build_custom_rule_message
#   template_renderer.sh - build_template_message_local
#
# 作者：智能提醒系统
# 更新：2026-12-25
# ======================================

# ======================================
# 模板 → 脚本映射表
# ======================================
# 格式: ["template_id"]="脚本文件名:子命令"
# 这些模板直接委托给对应脚本执行
#
# template_id 说明：
#   - 提醒类沿用消息模板库的 type（morning / birthday / holiday …）
#   - 卡片技能类 template_id 与 scripts/tools/ 下脚本文件名（去 .sh）一致，
#     映射见下方 TEMPLATE_SCRIPT_MAP
#
# 卡片技能（脚本位于 scripts/tools/ 下）由 run_rule 统一开推送闸门，见下方委托逻辑

declare -A TEMPLATE_SCRIPT_MAP=(
    # ══ 全量状态标识（*_all）：日常定时规则唯一入口，脚本按当天状态自选模板 ══
    #     runner.sh 不传 RULE_TEMPLATE_ID；手动触发与 test 也是同一套状态判断
    ["holiday_all"]="holiday_countdown.sh:"            # 假期提醒：唯一模板，按当天状态填 holiday_phase / phase_tip
    ["festival_all"]="festival_greetings.sh:all"       # all 子命令跑完节日/农历/节气/特殊日期
    ["monthly_all"]="monthly_reminder.sh:"             # 月度提醒：唯一模板，按状态填 month_phase / phase_tip
    ["birthday_all"]="birthday_reminder.sh:check"      # 当天生日祝福（唯一入口）
    ["year_all"]="annual_reminder.sh:"                 # 年度提醒：唯一模板，按状态填 year_phase / phase_tip
    # ══ 单模板标识与技能标识：精确指定某一种状态、测试或按需新建取数规则 ══
    #     委托时传 RULE_TEMPLATE_ID 锁定模板，脚本只发规则指定的那一份
    # workday_manager.sh 内置
    ["morning"]="workday_manager.sh:morning"
    ["lunch"]="workday_manager.sh:lunch"
    ["evening"]="workday_manager.sh:evening"
    ["adjustment"]="workday_manager.sh:adjust"
    # birthday_reminder.sh（仅生日当天祝福；提前倒计时推送已下线）
    ["birthday"]="birthday_reminder.sh:check"
    # festival_greetings.sh（festival_all = 一次跑完节日/农历/节气/特殊节日，脚本内部判断当天有没有）
    ["holiday"]="festival_greetings.sh:holiday"
    ["lunar_festival"]="festival_greetings.sh:lunar"
    ["solar_term"]="festival_greetings.sh:solar_term"
    ["special_day"]="festival_greetings.sh:special"
    # weekly_summary.sh
    ["weekend"]="weekly_summary.sh:"
    # tools/commute_card.sh：家↔公司驾车通勤卡片（方向按触发时间自动判断）
    ["commute"]="tools/commute_card.sh:"
    # update-tools/send_annual_report.sh（自定义规则无参数触发，脚本自己读库核对数据状态）
    ["update_report"]="update-tools/send_annual_report.sh:"

    # ── 卡片技能类（template_id = 技能 key，脚本位于 scripts/tools/ 下）──
    # 未纳入的：qrcode（content 必填）、diagram_card（spec 必填）——参数无法在规则里表达
    # ── 天气 ──
    ["weather_card_gen"]="tools/weather_card_gen.sh:"
    ["weather_alert_card"]="tools/weather_alert_card_gen.sh:"
    ["air_quality"]="tools/air_quality.sh:"
    # ── 日历 ──
    ["calendar"]="tools/calendar.sh:"
    ["almanac_card"]="tools/almanac_card.sh:"
    # ── 财经 ──
    ["stock_market"]="tools/stock_market.sh:"
    ["ipo_calendar"]="tools/ipo_calendar.sh:"
    ["hk_stock"]="tools/hk_stock.sh:"
    ["us_stock"]="tools/us_stock.sh:"
    ["exchange_rate"]="tools/exchange_rate.sh:"
    ["gold_silver"]="tools/gold_silver.sh:"
    ["oil_price_card"]="tools/oil_price_card_gen.sh:"
    ["crypto_price"]="tools/crypto_price.sh:"
    # ── 新闻 ──
    ["ai_news_card"]="tools/ai_news_card_gen.sh:"
    ["ent_news"]="tools/ent_news.sh:"
    ["intl_news"]="tools/intl_news.sh:"
    ["weibo_hot"]="tools/weibo_hot.sh:"
    # ── 影视 ──
    ["bilibili_hot"]="tools/bilibili_hot.sh:"
    ["tencent_hot"]="tools/tencent_hot.sh:"
    ["iqiyi_hot"]="tools/iqiyi_hot.sh:"
    ["douyin_hot"]="tools/douyin_hot.sh:"
    # ── 科技 ──
    ["github_trending"]="tools/github_trending.sh:"
    ["steam_hot"]="tools/steam_hot.sh:"
    ["earthquake"]="tools/earthquake.sh:"
    # ── 生活 ──
    ["daily_word"]="tools/daily_word.sh:"
    ["history_today"]="tools/history_today_card.sh:"
    ["daily_wallpaper"]="tools/daily_wallpaper.sh:"
    ["horoscope_card"]="tools/horoscope_card.sh:"
    ["holiday_nager"]="tools/holiday_nager.sh:"
)

# ======================================
# 执行单条规则（发送消息）
# ======================================
# 参数：
#   $1 - 规则名称
#   $2 - 消息内容（自定义内容模式使用）
#   $3 - 规则类型（可选）
#   $4 - 触发条件（可选）
#   $5 - 规则时间（可选）
#   $6 - webhookIds（逗号分隔，可选）
#   $7 - template_id（可选）
#   $8 - custom_content（true 时直接用 message，false 时用模板）
#   $9 - output_mode（历史参数，卡片出图已下线；保留占位兼容 rule_reader.sh 的 10 参数调用）
#   $10 - rule_id（规则 ID，写入推送留档用于详情页归属，可选）
# 返回：
#   成功：返回 0
#   失败：返回 1

# ======================================
# 规则消息发送（预览感知）
# ======================================
# 参数：$1 正文；$2 webhookIds；$3 规则名；$4 规则 ID；$5 模板 key
# 说明：RULE_PREVIEW=1 时输出「模板 key + 正文」而不推送，供预览接口与测试按钮解析
send_rule_message() {
    local content="$1" webhook_ids="$2" name="$3" rule_id="$4" template_key="${5:-}"
    if [ "${RULE_PREVIEW:-}" = "1" ]; then
        printf 'TEMPLATE_KEY=%s\n%s\n' "${template_key:-custom}" "$content"
        return 0
    fi
    send_wecom_message "$content" "$webhook_ids" "$name" "$rule_id"
}

run_rule() {
    local name="$1"
    local message="$2"
    local rule_type="${3:-}"
    local rule_condition="${4:-}"
    local rule_time="${5:-}"
    local webhook_ids="${6:-}"
    local template_id="${7:-}"
    local custom_content="${8:-false}"
    local output_mode="${9:-text}"
    local rule_id="${10:-}"

    log_info "▶ 触发规则: ${name}"

    local content

    if [ "$custom_content" = "true" ]; then
        # ── 自定义内容模式：直接使用 message 字段，不走模板 ──
        log_info "  ✏️ 使用自定义内容（custom_content=true）"
        if [ -z "$message" ]; then
            log_error "已开启自定义内容但 message 为空"
            return 1
        fi
        content=$(build_custom_rule_message "$name" "$message" "$rule_type" "$rule_condition" "$rule_time")
    elif [ -n "$template_id" ]; then
        # ── 使用消息模板推送 ──
        log_info "  📋 使用消息模板: ${template_id}"

        if [[ -n "${TEMPLATE_SCRIPT_MAP[$template_id]:-}" ]]; then
            # 已有脚本支持 → 直接委托给对应脚本
            local script_entry="${TEMPLATE_SCRIPT_MAP[$template_id]}"
            local script_file="${script_entry%%:*}"    # 冒号前：脚本文件名
            local sub_cmd="${script_entry#*:}"          # 冒号后：子命令（可为空）
            local script_path="${SCRIPT_DIR}/${script_file}"

            if [ ! -f "$script_path" ]; then
                log_error "脚本不存在: ${script_path}，回退到本地构建"
            else
                # ── 取数技能：默认走 LLM 文本排版，PNG 卡片已下线 ──
                if [[ "$script_file" == tools/* ]] && skill_text_supported "$template_id"; then
                    content=$(render_skill_text "$template_id")
                    if [ -n "$content" ]; then
                        send_rule_message "$content" "$webhook_ids" "$name" "$rule_id" "$template_id"
                        return $?
                    fi
                    log_error "技能 [${template_id}] 文本渲染失败（卡片出图已下线，不再回退图片）"
                    return 1
                fi
                # 黑名单技能（stdout 已是完整播报正文 / 无异常天气需静默跳过）不走文本形态，
                # 仍要委托脚本执行；它们自行调用 send_wecom_message，不能在这里直接 return 1。

                log_info "  🚀 委托给 ${script_file}${sub_cmd:+ ${sub_cmd}} 执行"
                local out rc=0
                # *_all 全量标识：置空 RULE_TEMPLATE_ID，让脚本按当天状态自选模板
                local effective_template_id="$template_id"
                case "$template_id" in
                    *_all) effective_template_id="" ;;
                esac
                out=$(
                    export RULE_WEBHOOK_IDS="${webhook_ids:-}" RULE_TEMPLATE_ID="$effective_template_id" RULE_LOG_ID="$rule_id"
                    # 天气预警在 CRON_MODE 下无异常天气静默跳过，避免每天刷屏
                    if [ "$template_id" = "weather_alert_card" ]; then
                        export CRON_MODE=1
                    fi
                    bash "$script_path" ${sub_cmd:+"$sub_cmd"}
                ) || rc=$?
                [ -n "$out" ] && log_info "  📄 脚本输出: ${out}"
                # 预览模式：把委托脚本渲染出的「模板 key + 正文」透传给调用方（Web 预览接口 / 测试按钮）
                if [ "${RULE_PREVIEW:-}" = "1" ] && [ -n "$out" ]; then
                    printf '%s\n' "$out"
                fi
                if [ "$rc" -ne 0 ]; then
                    log_error "委托脚本执行失败（exit=${rc}）: ${script_file}"
                fi
                return "$rc"
            fi
        fi

        # 没有独立脚本 / 脚本不存在 → 本地构建消息
        log_info "  🔧 本地构建模板消息: ${template_id}"
        content=$(build_template_message_local "$template_id" "$name")
        if [ $? -ne 0 ] || [ -z "$content" ]; then
            log_error "消息模板 [${template_id}] 渲染失败，回退到自定义消息"
            if [ -n "$message" ]; then
                content=$(build_custom_rule_message "$name" "$message" "$rule_type" "$rule_condition" "$rule_time")
            else
                log_error "无消息内容可发送"
                return 1
            fi
        fi
    else
        # ── 使用 custom_rule 模板 + message 字段 ──
        content=$(build_custom_rule_message "$name" "$message" "$rule_type" "$rule_condition" "$rule_time")
    fi

    if [ $? -ne 0 ] || [ -z "$content" ]; then
        log_error "消息内容构建失败"
        return 1
    fi

    send_rule_message "$content" "$webhook_ids" "$name" "$rule_id" "$template_id"
}
