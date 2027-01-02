#!/bin/bash
# ======================================
# tools 取数脚本公共库：外部数据采集通道
# ======================================
#
# 功能说明：
#   1. 提供唯一的 _external_data_call，供 tools/ 及外部数据取数脚本复用
#   2. store.sh 自带 set -euo pipefail：统一放进子 shell 调用，
#      既避免改变调用脚本的 shell 选项，也不把外部数据采集模块的函数带进调用脚本
#
# 使用方式（由调用脚本 source，不设 SCRIPT_DIR / LOG_FILE）：
#   source "${SCRIPT_DIR}/_common.sh"          # tools/ 下脚本
#   source "${PROJECT_DIR}/tools/_common.sh"   # scripts/ 下主脚本
#   依赖：调用时 ${PROJECT_DIR} 已由 project_config.sh 提供
#
# 作者：智能提醒系统
# 更新：2027-01-02
# ======================================

# 参数：$1=store.sh 中的函数名，其余参数原样转发
_external_data_call() {
    local fn="$1"; shift
    ( source "${PROJECT_DIR}/external_data/store.sh"; "$fn" "$@" )
}
