#!/bin/bash
# ======================================
# 新股日历播报（自定义规则定时推送）
# ======================================
#
# 功能说明：
#   1. 调用 ipo_calendar.py 取当日新股申购 / 公布中签 / 上市事件
#   2. data 子命令或 CARD_OUTPUT_MODE=data：stdout 原样输出播报正文
#      （贾维斯 trigger_script 的文本取数通道，不加载日志与推送配置、不推企微）
#   3. 无参数：供自定义规则委托执行，正文非空才推送，空正文静默
#
# 使用方式：
#   bash scripts/tools/ipo_calendar.sh [data]
#
# 作者：智能提醒系统
# 更新：2026-12-29
# ======================================

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# weather_config.sh / log_utils.sh 被 source 后会把 SCRIPT_DIR 改成 scripts/，
# 故先固化本脚本所在目录，保证推送模式下也能定位同目录的 ipo_calendar.py
_SELF_DIR="$SCRIPT_DIR"
source "${SCRIPT_DIR}/../project_config.sh"

fetch_ipo_message() {
    python3 "${_SELF_DIR}/ipo_calendar.py"
}

# 数据模式：data 子命令，或 trigger_script 对工具脚本注入的 CARD_OUTPUT_MODE=data；
# stdout 只承载播报正文，日志与推送配置一律不加载
if [ "${1:-}" = "data" ] || [ "${CARD_OUTPUT_MODE:-}" = "data" ]; then
    fetch_ipo_message
    exit $?
fi

source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null
LOG_FILE="tools.log"
source "${PROJECT_DIR}/log_utils.sh"

content=$(fetch_ipo_message) || {
    log_error "新股日历脚本执行失败"
    exit 1
}
if [ -z "$content" ]; then
    log_info "当日无新股申购 / 公布中签 / 上市事件，静默跳过"
    exit 0
fi

# RULE_LOG_ID 由自定义规则调度器透传，供详情页按规则归属当天正文
send_wecom_message "$content"
