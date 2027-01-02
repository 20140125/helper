#!/bin/bash
# ======================================
# 守护进程多实例检测 / 管理动作互斥公共库
# ======================================
#
# 功能说明：
#   1. instance_pids / other_instance_pids：ps -eo pid,args 精确检测同名实例
#      （不用 pgrep 全命令行匹配，避免匹配到自身命令行）
#   2. stop_instance_pids：清理其它实例并等待旧进程 EXIT trap 执行完毕
#   3. kill_all_old_processes：daemon.sh 的旧进程清理 + PID 文件回收语义
#   4. acquire_action_lock：flock 管理动作互斥锁（fd 9，与既有锁路径一致）
#
# 使用方式（由调用脚本 source，不设 SCRIPT_DIR / LOG_FILE / PID 路径）：
#   source "${SCRIPT_DIR}/instance_lock.sh"
#   依赖：调用方已 source project_config.sh 与 log_utils.sh（log_warning / log_error / log_info）
#
# 作者：智能提醒系统
# 更新：2027-01-02
# ======================================

# 列出匹配到的进程 PID（不排除自身）
# 参数：$1 - ps 命令行匹配片段（如 reminder_daemon.sh）
instance_pids() {
    local pattern="$1"
    ps -eo pid,args | grep "bash.*${pattern}" | grep -v grep | awk '{print $1}'
}

# 列出除自身以外的同名进程 PID
# 参数：$1 - ps 命令行匹配片段
other_instance_pids() {
    instance_pids "$1" | grep -v "^$$\$"
}

# 停止其它实例：kill → 等待 → 仍存活则 kill -9 → 等旧进程 trap 执行完毕
# 参数：若干 PID（由调用方按空白分词传入）
stop_instance_pids() {
    local p
    for p in "$@"; do
        kill "$p" 2>/dev/null
    done
    sleep 2
    for p in "$@"; do
        if kill -0 "$p" 2>/dev/null; then
            kill -9 "$p" 2>/dev/null
        fi
    done
    sleep 1
}

# 杀掉所有同名旧进程（排除自身和 grep）
# 参数: $1 - 脚本名称（如 reminder_daemon.sh）
# 参数: $2 - 对应的 PID 文件路径
kill_all_old_processes() {
  local script_name="$1"
  local pid_file="$2"

  # 获取所有同名进程的 PID（通过 ps + grep 精确匹配，排除 grep 自身）
  local pids
  pids=$(instance_pids "$script_name")

  if [ -n "$pids" ]; then
    local count
    count=$(echo "$pids" | wc -l)
    log_warning "发现 ${count} 个旧的 ${script_name} 进程，正在清理..."
    for old_pid in $pids; do
      kill "$old_pid" 2>/dev/null
    done
    # 等待进程退出
    sleep 2
    # 仍然存活的进程强制终止
    for old_pid in $pids; do
      if kill -0 "$old_pid" 2>/dev/null; then
        kill -9 "$old_pid" 2>/dev/null
        log_warning "强制终止残留进程（PID: ${old_pid}）"
      fi
    done
    # 等待 kill -9 和旧进程的 EXIT trap 执行完毕
    sleep 1
    # 确认所有进程都已退出后才清理 PID 文件
    local still_alive=false
    for old_pid in $pids; do
      if kill -0 "$old_pid" 2>/dev/null; then
        still_alive=true
        log_error "进程 ${old_pid} 仍未退出，跳过 PID 文件清理"
      fi
    done
    if [ "$still_alive" = false ]; then
      rm -f "$pid_file"
    fi
  else
    # 没有运行中的进程，安全清理残留 PID 文件
    rm -f "$pid_file"
  fi
}

# 获取管理动作互斥锁（fd 9，进程存活期间持有、退出自动释放）
# 参数：$1 - 锁文件路径；$2 - flock 等待秒数；$3 - 动作名（仅用于日志）
# 返回：持有锁 0 | 已有其它操作在执行 1
acquire_action_lock() {
  local lock_file="$1"
  local wait_secs="$2"
  local action="$3"
  exec 9>"${lock_file}"
  if ! flock -w "${wait_secs}" 9; then
    log_warning "已有守护进程管理操作在执行，跳过本次 ${action}"
    return 1
  fi
  return 0
}
