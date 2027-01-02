#!/bin/bash

# ======================================
# 年度提醒脚本
# ======================================
#
# 功能说明：
#   1. 12-31 发送「年末总结提醒」，做全年收尾
#   2. 01-01 发送「年初提醒」，做新年开局
#   3. 其它日期静默跳过，不发送任何消息
#   4. 模板只有 year_all 一个，按当天日期把 {year_phase} / {phase_tip} 填进同一份正文
#   5. 按公司节假日配置统计全年上班天数 {year_workdays}
#
# 使用方式：
#   bash scripts/annual_reminder.sh          # 按当天日期判断并推送
#   bash scripts/annual_reminder.sh check    # 只输出渲染结果，不推送
#
# 作者：智能提醒系统
# 更新：2027-01-02
# ======================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/project_config.sh"

# 加载统一配置（包含 TZ、WECOM_WEBHOOK、MESSAGE_STYLE 与消息发送函数）
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null

# 节假日/工作日判断（is_workday 与 hp_holiday_data 为唯一真源）
source "${PROJECT_DIR}/holiday_config.sh"

LOG_FILE="annual_reminder.log"
source "${PROJECT_DIR}/log_utils.sh"
source "${SCRIPT_DIR}/template_utils.sh"

current_date=$(date '+%m-%d')
year=$(date '+%Y')
date_time=$(date '+%Y年%m月%d日 %H:%M')

# 统计全年上班天数（与 is_workday 口径一致：调休上班优先，其次放假，最后按周一至周五）
# 返回：输出天数
count_year_workdays() {
    local check_date total=0
    local dates
    dates=$("$PC_PYTHON" - "$year" <<'PY'
import sys
from datetime import date, timedelta
y = int(sys.argv[1])
d, end = date(y, 1, 1), date(y, 12, 31)
while d <= end:
    print(d.isoformat())
    d += timedelta(days=1)
PY
)
    while IFS= read -r check_date; do
        [ -n "$check_date" ] || continue
        if is_workday "$check_date" >/dev/null; then
            total=$((total + 1))
        fi
    done <<< "$dates"
    echo "$total"
}

# ======================================
# 主函数
# ======================================
main() {
    local mode="${1:-send}"

    log_info "======================================"
    log_info "🚀 年度提醒脚本启动"
    log_info "📅 当前日期: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    # 模板只有 year_all 一个：按当天日期生成阶段文案与建议
    local phase="" tip=""
    case "$current_date" in
        12-31)
            phase="${year}年最后一天"
            tip="建议今日内提交年度总结，归档文档并清理遗留事项。"
            ;;
        01-01)
            phase="${year}年第一天"
            tip="建议明确全年方向与第一周计划，跨年事项做好交接。"
            ;;
        *)
            log_info "今天不是年末/年初，跳过"
            log_success "年度提醒检查完成"
            log_info "======================================"
            return 0
            ;;
    esac

    local year_workdays
    year_workdays=$(count_year_workdays)
    log_info "🎯 当天状态: ${phase}（全年上班 ${year_workdays} 天）"
    local msg
    msg=$(get_message "year_all" "$MESSAGE_STYLE" \
        "date_time=${date_time}" \
        "year=${year}" \
        "year_phase=${phase}" \
        "phase_tip=${tip}" \
        "year_workdays=${year_workdays}")
    if [ $? -ne 0 ] || [ -z "$msg" ]; then
        log_error "年度消息模板渲染失败"
        return 1
    fi

    if [ "$mode" = "check" ]; then
        printf '%s\n' "$msg"
        log_success "年度提醒检查完成"
        log_info "======================================"
        return 0
    fi

    send_or_preview_message "year_all" "$msg"
    local rc=$?
    log_success "年度提醒检查完成"
    log_info "======================================"
    return "$rc"
}

main "$@"
