#!/bin/bash

# ======================================
# 统一节日祝福脚本
# ======================================
# 
# 功能说明：
#   1. 节假日祝福
#   2. 传统农历节日提醒
#   3. 二十四节气提醒
#   4. 特殊节日提醒（情人节、妇女节等）
# 
# 子命令：
#   holiday      - 节假日祝福（检查今天和明天）
#   lunar        - 传统农历节日提醒
#   solar_term   - 二十四节气提醒
#   special      - 特殊节日提醒（情人节、妇女节等）
#   list_lunar   - 列出当年所有农历节日
#   all          - 依次执行所有检查（默认）
# 
# 数据来源：
#   - 节假日配置：holiday_config.sh（hp_holiday_data）
#   - 农历节日 / 特殊节日日期：hp_env_config 的 LUNAR_FESTIVALS / SPECIAL_DAYS
#   - 祝福语配置：greetings.json 对应的已有业务表（各分类）
#   - 祝福语加载器：greetings_loader.sh
#   - 消息模板：message_templates.json 对应的已有业务表
#   - 模板工具：template_utils.sh
#   - 节气/农历计算：date_utils.py
# 
# 模块拆分：
#   festival_greetings/holiday.sh      - 节假日祝福
#   festival_greetings/lunar.sh        - 传统农历节日提醒
#   festival_greetings/solar_term.sh   - 二十四节气提醒
#   festival_greetings/special.sh      - 特殊节日提醒
#
# 作者：智能提醒系统
# 更新：2026-03-24
# ======================================

# ======================================
# 加载配置文件
# ======================================

# 获取脚本所在目录，加载项目路径配置
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/project_config.sh"

# 加载统一配置（包含 TZ 和 WECOM_WEBHOOK）
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null

# 节假日判断函数（festival_greetings/holiday.sh 会调用 _holidays_ensure_year）
source "${PROJECT_DIR}/holiday_config.sh"

# 日志来源标识（仅用于推导 hp_run_logs 的 source，不创建文件）
LOG_FILE="festival_greetings.log"

# 引入统一日志工具
source "${PROJECT_DIR}/log_utils.sh"

# 加载统一的祝福语加载器
source "${PROJECT_DIR}/greetings_loader.sh" 2>/dev/null

# 加载消息模板工具
source "${PROJECT_DIR}/template_utils.sh" 2>/dev/null

# ======================================
# 全局变量
# ======================================

TODAY=$(date '+%Y-%m-%d')
TODAY_MD=$(date '+%m-%d')
TOMORROW=$(pc_date_shift 1 '%Y-%m-%d')
TOMORROW_MD=$(pc_date_shift 1 '%m-%d')
CURRENT_YEAR=$(date '+%Y')

# ======================================
# 一天一条：候选收集与统一发送
# ======================================
# 说明：all 子命令一次跑完四个检查，先收集当天所有候选，再按
#       「当天实节 > 提前提醒」选一条推送，避免同一天连发多条节日消息。
# 收集模式由 all 分支开启；单模块子命令仍沿原入口直接发送。
FESTIVAL_COLLECT="${FESTIVAL_COLLECT:-0}"
declare -a FESTIVAL_CANDIDATES=()

# 登记一条节日消息候选
# 参数：$1 模板 key；$2 优先级（today/advance）；$3 消息正文
festival_emit() {
    local template_key="$1" priority="$2" message="$3"
    if [ "$FESTIVAL_COLLECT" != "1" ]; then
        send_or_preview_message "$template_key" "$message"
        return $?
    fi
    FESTIVAL_CANDIDATES+=("${priority}|${template_key}|${message}")
    log_info "📥 已收集候选：${template_key}（${priority}）"
}

# 从候选中选一条发送（当天实节优先，同级先收集者优先）
festival_flush() {
    local count="${#FESTIVAL_CANDIDATES[@]}"
    if [ "$count" -eq 0 ]; then
        log_info "ℹ️  今天没有节日祝福需要发送"
        return 0
    fi

    local chosen="" chosen_key="" chosen_priority="" item priority template_key message
    for item in "${FESTIVAL_CANDIDATES[@]}"; do
        priority="${item%%|*}"
        template_key="${item#*|}"; template_key="${template_key%%|*}"
        if [ -z "$chosen" ] || { [ "$priority" = "today" ] && [ "$chosen_priority" != "today" ]; }; then
            chosen="$item"; chosen_key="$template_key"; chosen_priority="$priority"
        fi
    done

    if [ "$count" -gt 1 ]; then
        log_info "🎯 当天共 ${count} 条候选，只推送优先级最高的一条：${chosen_key}（${chosen_priority}）"
    fi
    message="${chosen#*|}"; message="${message#*|}"
    send_or_preview_message "$chosen_key" "$message"
}

# ======================================
# 加载子模块
# ======================================

source "${SCRIPT_DIR}/festival_greetings/holiday.sh"
source "${SCRIPT_DIR}/festival_greetings/lunar.sh"
source "${SCRIPT_DIR}/festival_greetings/solar_term.sh"
source "${SCRIPT_DIR}/festival_greetings/special.sh"

# ======================================
# 主入口：子命令路由
# ======================================

log_info "======================================"
log_info "🚀 节日祝福脚本启动 (${1:-all})"
log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
log_info "======================================"

case "${1:-all}" in
    holiday|check)
        cmd_holiday
        ;;
    lunar)
        cmd_lunar
        ;;
    solar_term|solar)
        cmd_solar_term
        ;;
    special)
        cmd_special
        ;;
    list_lunar|list)
        cmd_list_lunar
        ;;
    all)
        # 依次执行所有检查（供 festival_all 规则一次性调用），收集候选中只发一条
        FESTIVAL_COLLECT=1
        cmd_holiday
        cmd_lunar
        cmd_solar_term
        cmd_special
        festival_flush
        ;;
    *)
        log_error "未知参数: ${1:-}"
        log_error "用法: $0 {holiday|lunar|solar_term|special|list_lunar|all}"
        log_info "  holiday     - 节假日祝福（检查今天和明天）"
        log_info "  lunar       - 传统农历节日提醒"
        log_info "  solar_term  - 二十四节气提醒"
        log_info "  special     - 特殊节日提醒（情人节、妇女节等）"
        log_info "  list_lunar  - 列出当年所有农历节日"
        log_info "  all         - 依次执行所有检查（默认）"
        exit 1
        ;;
esac