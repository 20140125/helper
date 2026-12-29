#!/bin/bash
# ======================================
# A股收盘数据快照（贾维斯触发取数）
# ======================================
#
# 功能说明：
#   1. 调用 a_share_close.py 取当日收盘指数 / 市场宽度 / 个股三榜 / 板块榜
#   2. stdout 输出结构化快照，交给贾维斯做复盘；不做企微推送以规避字符限制
#   3. data 子命令与无参数等价，便于技能文本与 trigger_script 两种口径调用
#
# 使用方式：
#   bash scripts/tools/a_share_close.sh [data]
#
# 作者：智能提醒系统
# 更新：2026-12-29
# ======================================

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../project_config.sh"

# stdout 是纯数据通道：不加载 weather_config / log_utils，避免日志污染
python3 "${SCRIPT_DIR}/a_share_close.py"
