#!/bin/bash

# ======================================
# 年度自动更新调度器（守护进程方式）
# ======================================
#
# 功能说明：
#   1. 由于crontab不可用，使用守护进程每分钟检查是否到达执行时间
#   2. 每年12月最后两天（默认 12-30、12-31）轮询年度更新（annual_update.sh）：
#      先 check 判断次年数据是否已更新，未更新才 sync 获取并替换，替换完成不再执行；
#      绝不在次年 1 月 1 日才跑（那时「当前年+1」已是下下年）
#   3. 后台运行，通过 daemon.sh 统一管理
#
# 调度可配置化：
#   年度更新任务的日期 / 时间 / 开关与主循环节拍均可在 .env 中覆盖（见 schedule_config.sh），
#   每轮循环开头重读一次，改完不用重启：
#   SCHED_ANNUAL_POLL_SECONDS / SCHED_ANNUAL_UPDATE_{DATE,TIME,INTERVAL_MINUTES}；
#   SCHED_ANNUAL_UPDATE_DATE 是窗口最后一天（前一天同为窗口），
#   SCHED_ANNUAL_UPDATE_TIME 是窗口内每天开始检查的时间（留空即停用），
#   SCHED_ANNUAL_UPDATE_INTERVAL_MINUTES 是检查/重试间隔（默认 60 分钟）；
#   时间点留空即停用对应任务；
#   hp_run_logs 的过期记录由 Web 服务按 LOG_RETENTION_DAYS（默认 15 天）每日清理，不在本调度器内处理
#
# 服务器落盘备份例外：
#   MySQL 全库备份由 hp_env_config.SCHED_BACKUP_TIME 控制（系统配置页维护），
#   每轮循环直接查库；用户设置了 HH:mm 才执行，未设置（留空）即不执行，默认不设置。
#   .env 里的 SCHED_BACKUP_TIME 不再生效，也不再有 03:00 缺省值
#
# 使用方式：
#   通过 daemon.sh 启动：bash daemon.sh start
#   直接启动：nohup bash annual_scheduler.sh &
#
# 作者：智能提醒系统
# 更新：2026-12-30
# ======================================

# 获取脚本所在目录，加载项目路径配置
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/project_config.sh"

# 加载统一配置（包含 TZ）
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null

LOG_FILE="annual_scheduler.log"

# 引入统一日志工具
source "${PROJECT_DIR}/log_utils.sh"

# 多实例检测公共库（other_instance_pids / stop_instance_pids）
source "${SCRIPT_DIR}/instance_lock.sh"

# 引入调度配置（日期 / 时间 / 开关 / 节拍统一从 .env 读，支持热更新）
source "${PROJECT_DIR}/schedule_config.sh"

# -----------------------------------------
# 读取服务器落盘备份开关（hp_env_config.SCHED_BACKUP_TIME）
# 输出: 合法的 HH:mm；未设置 / 格式不合法一律输出空
# 说明: 库里的值会进入 sched_in_window 的算术判断，先做严格格式校验
# -----------------------------------------
sched_backup_time() {
    local value=""
    value="$(log_db_env_config SCHED_BACKUP_TIME)" || value=""
    if [[ "${value}" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]]; then
        printf '%s' "${value}"
    fi
}

# -----------------------------------------
# 把备份脚本的 stderr 逐行写入 hp_run_logs，让失败原因在运行日志页可见
# 参数: $1 - 临时错误文件路径
# 返回: 0
# 说明: 只做暂存，文件由调用方 / EXIT trap 删除，不落日志文件
# -----------------------------------------
flush_backup_stderr() {
    local err_file="${1:-}" line
    [ -n "${err_file}" ] && [ -s "${err_file}" ] || return 0
    while IFS= read -r line || [ -n "${line}" ]; do
        [ -n "${line}" ] && log_error "backup_mysql: ${line}"
    done < "${err_file}"
}

# -----------------------------------------
# 把年度更新脚本的 stderr 逐行写入 hp_run_logs，让失败原因在运行日志页可见
# 参数: $1 - 临时错误文件路径
# 返回: 0
# 说明: 只做暂存，文件由 EXIT trap 删除，不落日志文件
# -----------------------------------------
flush_annual_stderr() {
    local err_file="${1:-}" line
    [ -n "${err_file}" ] && [ -s "${err_file}" ] || return 0
    while IFS= read -r line || [ -n "${line}" ]; do
        [ -n "${line}" ] && log_error "annual_update: ${line}"
    done < "${err_file}"
}

# 防止多实例运行
# 防止多实例运行（使用 ps -eo pid,args 检测所有同名进程，排除自身与 grep 本身）
ANNUAL_PID_FILE="${PROJECT_DIR}/annual_scheduler.pid"

other_pids=$(other_instance_pids "annual_scheduler.sh")
if [ -n "$other_pids" ]; then
    other_count=$(echo "$other_pids" | wc -l)
    log_warning "⚠️  检测到 ${other_count} 个其他年度调度器实例，正在清理后启动..."
    stop_instance_pids $other_pids
    # stop_instance_pids 末尾会等待旧进程的 EXIT trap 完全执行完毕，避免新 PID 文件被误删
fi

echo $$ > "$ANNUAL_PID_FILE"

# 进程退出时清理 PID 文件（仅当文件中记录的 PID 是自身时才删除，避免新实例的 PID 文件被旧实例的 trap 误删）
trap '[ -f "$ANNUAL_PID_FILE" ] && [ "$(cat "$ANNUAL_PID_FILE" 2>/dev/null)" = "$$" ] && rm -f "$ANNUAL_PID_FILE"; [ -n "${BACKUP_ERR:-}" ] && rm -f "$BACKUP_ERR"; [ -n "${ANNUAL_ERR:-}" ] && rm -f "$ANNUAL_ERR"' EXIT INT TERM

log_info "======================================"
log_info "🚀 年度自动更新调度器启动"
log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
if [ -n "${SCHED_ANNUAL_UPDATE_TIME+set}" ]; then
    annual_time_label="${SCHED_ANNUAL_UPDATE_TIME}"
else
    annual_time_label='00:00'
fi
log_info "⏰ 年度更新: 窗口 $(sched_get SCHED_ANNUAL_UPDATE_DATE 12-31) 及前一天，每日 ${annual_time_label:-停用} 起每 $(sched_get SCHED_ANNUAL_UPDATE_INTERVAL_MINUTES 60) 分钟检查（时间点留空即停用）"
backup_time_label="$(sched_backup_time)"
log_info "💾 MySQL 全库备份: ${backup_time_label:-未启用（系统配置设置时间后生效）}（hp_env_config 控制，默认不执行）"
log_info "======================================"

# 记录上次执行全库备份的日期，避免同一天重复执行
last_backup_date=""

# 备份脚本 stderr 的临时暂存文件（全局，供 EXIT trap 清理）
BACKUP_ERR=""

# 年度更新脚本 stderr 的临时暂存文件（全局，每轮循环开头清空，供 EXIT trap 清理）
ANNUAL_ERR="$(mktemp "${TMPDIR:-/tmp}/annual_update_stderr.XXXXXX")" || ANNUAL_ERR=""

# 记录上次年度数据检查的时间戳（秒），用于窗口内的检查/重试节流
last_annual_check_epoch=0

# 本进程内已完成替换的目标年份：完成后连 check 都不再跑（重启后由 check 重新确认）
annual_done_year=""

while true; do
    # 清空上一轮年度更新的错误明细，避免重复入库
    : > "${ANNUAL_ERR:-/dev/null}"

    # 热更新：每轮重读 .env，改完调度配置无需重启调度器
    sched_reload

    # 服务器落盘备份的唯一真源是 hp_env_config：覆盖 .env 旧值，未设置即显式停用
    SCHED_BACKUP_TIME="$(sched_backup_time)"

    # 获取当前日期和时间
    current_date=$(date '+%m-%d')
    current_time=$(date '+%H:%M')
    current_date_full=$(date '+%Y-%m-%d')

    # 年度数据更新窗口：窗口最后一天及前一天（默认 12-31、12-30），
    # 窗口内先 check 判断目标年数据是否已更新，未更新才 sync 获取并替换
    annual_date=$(sched_get SCHED_ANNUAL_UPDATE_DATE 12-31)
    # 时间点显式留空即停用：与 sched_due 一样区分「键未配置」与「配了空值」
    if [ -n "${SCHED_ANNUAL_UPDATE_TIME+set}" ]; then
        annual_time="${SCHED_ANNUAL_UPDATE_TIME}"
    else
        annual_time='00:00'
    fi
    if [[ "${annual_date}" =~ ^[0-9]{2}-[0-9]{2}$ ]] \
        && [[ "${annual_time}" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]] \
        && [[ "${current_time}" > "${annual_time}" || "${current_time}" = "${annual_time}" ]]; then
        annual_prev_date=$(date -d "$(date '+%Y')-${annual_date} -1 day" '+%m-%d' 2>/dev/null) || annual_prev_date=''
        if [ -n "${annual_prev_date}" ] \
            && { [ "$current_date" = "${annual_date}" ] || [ "$current_date" = "${annual_prev_date}" ]; }; then
            interval_minutes=$(sched_get SCHED_ANNUAL_UPDATE_INTERVAL_MINUTES 60)
            case "${interval_minutes}" in ''|*[!0-9]*) interval_minutes=60 ;; esac
            now_epoch=$(date '+%s')
            if [ $((now_epoch - last_annual_check_epoch)) -ge $((interval_minutes * 60)) ]; then
                last_annual_check_epoch=${now_epoch}
                # 12 月窗口内为次年准备数据，其余月份按当年核对（与 annual_update.sh 一致）
                if [ "$(date '+%m')" = "12" ]; then
                    target_year=$(( $(date '+%Y') + 1 ))
                else
                    target_year=$(date '+%Y')
                fi
                if [ "${annual_done_year}" = "${target_year}" ]; then
                    : # 替换已完成，本进程内不再执行任何年度更新动作
                elif "${PROJECT_DIR}/annual_update.sh" "${target_year}" check > /dev/null 2>&1; then
                    annual_done_year="${target_year}"
                    log_info "📅 ${target_year} 年数据已更新，无需执行"
                elif ANNUAL_TRIGGER_SOURCE=system ANNUAL_TRIGGERED_BY=annual_scheduler \
                    "${PROJECT_DIR}/annual_update.sh" "${target_year}" sync > /dev/null 2> "${ANNUAL_ERR:-/dev/null}"; then
                    annual_done_year="${target_year}"
                    log_success "年度更新执行完成（${target_year}），替换完成不再执行"
                else
                    log_warning "年度更新（${target_year}）未成功，${interval_minutes} 分钟后重试"
                    if [ -n "${ANNUAL_ERR}" ] && [ -s "${ANNUAL_ERR}" ]; then
                        flush_annual_stderr "${ANNUAL_ERR}"
                    else
                        log_error "年度更新脚本未输出错误详情，请查看运行日志页 annual_update 来源（hp_run_logs）"
                    fi
                fi
            fi
        fi
    fi
    
    # 每日 MySQL 全库备份（由 hp_env_config.SCHED_BACKUP_TIME 控制，留空即不执行）
    if sched_due SCHED_BACKUP_TIME '' && [ "$last_backup_date" != "$current_date_full" ]; then
        log_info "💾 触发 MySQL 全库备份！"
        # backup_mysql.sh 无执行位，直接调用会以 126 退出且不产生任何日志，故显式用 bash；
        # stderr 暂存后入库，避免失败原因只落在被丢弃的输出里
        BACKUP_ERR="$(mktemp "${TMPDIR:-/tmp}/annual_backup_stderr.XXXXXX")" || BACKUP_ERR=""
        if bash "${PROJECT_DIR}/backup_mysql.sh" > /dev/null 2> "${BACKUP_ERR:-/dev/null}"; then
            log_success "MySQL 全库备份执行完成"
        else
            log_warning "MySQL 全库备份执行失败，错误明细已写入运行日志（本来源）"
            if [ -n "${BACKUP_ERR}" ] && [ -s "${BACKUP_ERR}" ]; then
                flush_backup_stderr "${BACKUP_ERR}"
            else
                log_error "备份脚本未输出错误详情，请查看运行日志页 backup_mysql 来源（hp_run_logs）"
            fi
        fi
        [ -n "${BACKUP_ERR}" ] && rm -f "${BACKUP_ERR}"
        BACKUP_ERR=""
        last_backup_date="$current_date_full"
        sleep 120
    fi

    # 主循环节拍（可在 .env 配 SCHED_ANNUAL_POLL_SECONDS，默认 60 秒）
    poll_seconds=$(sched_get SCHED_ANNUAL_POLL_SECONDS 60)
    case "${poll_seconds}" in
        ''|*[!0-9]*) poll_seconds=60 ;;
    esac
    sleep "${poll_seconds}"
done
