#!/bin/bash

# ======================================
# 年度数据核对报告（自定义定时规则触发）
# ======================================
#
# 功能说明：
#   1. 读库核对当前年份的节假日数据、月份配置与公司特别假
#   2. 用 update_report 模板渲染真实状态，推送到企业微信群
#   3. check 子命令只输出报告，便于排查与验证，不发送消息
#
# 使用方式：
#   bash scripts/update-tools/send_annual_report.sh               # 核对当前年并推送
#   bash scripts/update-tools/send_annual_report.sh check [年份]  # 只输出报告，可指定年份排查
#
# 说明：
#   数据更新本身由 annual_update.sh 在年度调度器里完成，本脚本不写库、不触发更新，
#   只把「这一年数据是否已就绪」如实报出来；状态缺失时报告标为失败，不假装成功。
#
# 作者：智能提醒系统
# 更新：2026-12-25
# ======================================

# 获取脚本所在目录的绝对路径
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
_SELF_DIR="$SCRIPT_DIR"

# 加载项目路径配置
source "${SCRIPT_DIR}/../project_config.sh"

# 加载统一配置（包含 TZ 与 WECOM_WEBHOOK）
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null

# 加载节假日配置（判断函数与年度数据块）
source "${PROJECT_DIR}/holiday_config.sh" 2>/dev/null

# 日志来源标识（仅用于推导 hp_run_logs 的 source，不创建文件）
if [ -z "$LOG_FILE" ]; then
    LOG_FILE="send_annual_report.log"
fi

# 引入统一日志工具
source "${PROJECT_DIR}/log_utils.sh"

# 引入模板与查库通道
source "${PROJECT_DIR}/template_utils.sh"
source "${PROJECT_DIR}/cache_db.sh"

# -----------------------------------------
# 取一个整数型的库内计数
# 参数：$1 - SQL（必须是返回单列 c 的聚合查询）
# 输出：计数；查询失败输出 0
# -----------------------------------------
annual_count() {
    local value
    value=$(db_query "$1" 2>/dev/null | jq -r '.[0].c // 0' 2>/dev/null) || value=0
    case "${value}" in
        ''|*[!0-9]*) printf '0' ;;
        *) printf '%s' "${value}" ;;
    esac
}

# -----------------------------------------
# 渲染并发送年度数据核对报告
# 参数：$1 - send（默认，推送）/ check（只输出报告）；$2 - 核对年份（可选，默认当前年）
# 返回：成功 0 | 渲染或推送失败 1
# -----------------------------------------
send_annual_report() {
    local mode="${1:-send}"
    local year="${2:-$(date '+%Y')}"
    case "${year}" in
        ''|*[!0-9]*) year=$(date '+%Y') ;;
    esac

    log_info "======================================"
    log_info "🚀 年度数据核对报告启动"
    log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "📅 核对年份: ${year}"
    log_info "======================================"

    # 1. 国务院节假日数据（hp_holiday_data 按年份整表替换）
    local holiday_rows holiday_block holiday_status
    holiday_rows=$(annual_count "SELECT COUNT(*) AS c FROM hp_holiday_data WHERE year = ${year}")
    if grep -q "declare -A HOLIDAYS_${year}=" "${PROJECT_DIR}/holiday_config.sh" 2>/dev/null; then
        holiday_block=1
    else
        holiday_block=0
    fi
    if [ "${holiday_rows}" -gt 0 ] && [ "${holiday_block}" -eq 1 ]; then
        holiday_status="✅ 成功（${holiday_rows} 条，HOLIDAYS_${year} 已生成）"
    else
        holiday_status="❌ 未更新（库内 ${holiday_rows} 条，HOLIDAYS_${year} $([ "${holiday_block}" -eq 1 ] && echo 已生成 || echo 缺失)）"
        log_warning "节假日配置未就绪：库内 ${holiday_rows} 条，配置块 ${holiday_block}"
    fi

    # 2. 公司特别假（holiday_config.sh 里原调休日改为放假的那条）
    local special_line special_date special_holiday_detail
    special_line=$(grep -F "公司特别假|2" "${PROJECT_DIR}/holiday_config.sh" 2>/dev/null \
        | grep -F "['${year}-" | head -1 || true)
    special_date=$(printf '%s' "${special_line}" | sed -n "s/.*\['\([0-9-]*\)'\].*/\1/p")
    if [ -n "${special_date}" ]; then
        special_holiday_detail="日期：${special_date}（公司特别假，比国务院提前 1 天放假）"
    else
        special_holiday_detail="未配置（${year} 年未识别到春节前调休日）"
    fi

    # 3. 月份配置（正常应为 12 个月，2 月按闰年动态计算）
    local month_rows month_status
    month_rows=$(annual_count "SELECT COUNT(*) AS c FROM hp_month_config WHERE year = ${year}")
    if [ "${month_rows}" -eq 12 ]; then
        month_status="✅ 成功更新（12 个月）"
    else
        month_status="❌ 未更新（仅 ${month_rows} 个月）"
        log_warning "月份配置未就绪：${month_rows}/12 个月"
    fi

    # 4/5. 24 节气与农历节日由运行时算法动态计算，本就不属于年度更新范围
    local solar_terms_status="✅ 运行时天文算法动态计算，无需年度更新"
    local lunar_festivals_status="✅ 运行时农历转换动态计算，无需年度更新"

    local report
    report=$(get_message "update_report" "${MESSAGE_STYLE:-default}" \
        "year=${year}" \
        "date_time=$(date '+%Y年%m月%d日 %H:%M:%S')" \
        "holiday_status=${holiday_status}" \
        "special_holiday_detail=${special_holiday_detail}" \
        "month_status=${month_status}" \
        "solar_terms_status=${solar_terms_status}" \
        "lunar_festivals_status=${lunar_festivals_status}"
    )

    if [ $? -ne 0 ] || [ -z "$report" ]; then
        log_error "更新报告模板渲染失败"
        return 1
    fi

    log_info "📊 核对结果：节假日 ${holiday_status}；月份 ${month_status}；特别假 ${special_holiday_detail}"

    if [ "${mode}" = "check" ]; then
        printf '%s\n' "${report}"
        log_success "核对报告已生成（check 模式不发送）"
        return 0
    fi

    # 规则触发时 runner 传入该规则的 webhookIds；独立运行为空，回退到全局 webhook
    if [ -n "${RULE_WEBHOOK_IDS:-}" ]; then
        source "${PROJECT_DIR}/custom_rules/sender.sh"
        if ! send_wecom_message "${report}" "${RULE_WEBHOOK_IDS}" "年度数据核对报告"; then
            log_error "年度数据核对报告推送失败"
            return 1
        fi
    elif ! send_wecom_message "${report}"; then
        log_error "年度数据核对报告推送失败"
        return 1
    fi
    log_success "年度数据核对报告推送成功"
    log_info "======================================"
    return 0
}

send_annual_report "$@"
