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
#   3. 每月1号和15号 00:01 执行日志保留期清理（删除 hp_run_logs 里的过期记录）
#   4. 后台运行，通过 daemon.sh 统一管理
#
# 调度可配置化：
#   两个任务的日期 / 时间 / 开关与主循环节拍均可在 .env 中覆盖（见 schedule_config.sh），
#   每轮循环开头重读一次，改完不用重启：
#   SCHED_ANNUAL_POLL_SECONDS / SCHED_ANNUAL_UPDATE_{DATE,TIME,INTERVAL_MINUTES} /
#   SCHED_LOG_CLEAN_{DAYS,TIME}；
#   SCHED_ANNUAL_UPDATE_DATE 是窗口最后一天（前一天同为窗口），
#   SCHED_ANNUAL_UPDATE_TIME 是窗口内每天开始检查的时间（留空即停用），
#   SCHED_ANNUAL_UPDATE_INTERVAL_MINUTES 是检查/重试间隔（默认 60 分钟）；
#   保留天数由 LOG_RETENTION_DAYS 控制（默认 15 天），未配置则沿用默认值，
#   时间点留空即停用对应任务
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

# 引入调度配置（日期 / 时间 / 开关 / 节拍统一从 .env 读，支持热更新）
source "${PROJECT_DIR}/schedule_config.sh"

# 引入日志清理模块（提供 force_clean_logs：按保留天数删除库记录）
source "${SCRIPT_DIR}/view_logs/log_cleaner.sh"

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

# 防止多实例运行
# 防止多实例运行（使用 ps -eo pid,args 检测所有同名进程，排除自身与 grep 本身）
ANNUAL_PID_FILE="${PROJECT_DIR}/annual_scheduler.pid"

other_pids=$(ps -eo pid,args | grep "bash.*annual_scheduler.sh" | grep -v grep | awk '{print $1}' | grep -v "^$$\$")
if [ -n "$other_pids" ]; then
    other_count=$(echo "$other_pids" | wc -l)
    log_warning "⚠️  检测到 ${other_count} 个其他年度调度器实例，正在清理后启动..."
    for old_pid in $other_pids; do
        kill "$old_pid" 2>/dev/null
    done
    sleep 2
    for old_pid in $other_pids; do
        if kill -0 "$old_pid" 2>/dev/null; then
            kill -9 "$old_pid" 2>/dev/null
        fi
    done
    # 等待旧进程的 EXIT trap 完全执行完毕，避免新 PID 文件被误删
    sleep 1
fi

echo $$ > "$ANNUAL_PID_FILE"

# 进程退出时清理 PID 文件（仅当文件中记录的 PID 是自身时才删除，避免新实例的 PID 文件被旧实例的 trap 误删）
trap '[ -f "$ANNUAL_PID_FILE" ] && [ "$(cat "$ANNUAL_PID_FILE" 2>/dev/null)" = "$$" ] && rm -f "$ANNUAL_PID_FILE"' EXIT INT TERM

log_info "======================================"
log_info "🚀 年度自动更新调度器启动"
log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
if [ -n "${SCHED_ANNUAL_UPDATE_TIME+set}" ]; then
    annual_time_label="${SCHED_ANNUAL_UPDATE_TIME}"
else
    annual_time_label='00:00'
fi
log_info "⏰ 年度更新: 窗口 $(sched_get SCHED_ANNUAL_UPDATE_DATE 12-31) 及前一天，每日 ${annual_time_label:-停用} 起每 $(sched_get SCHED_ANNUAL_UPDATE_INTERVAL_MINUTES 60) 分钟检查（时间点留空即停用）"
log_info "🧹 日志清理: 每月 $(sched_get SCHED_LOG_CLEAN_DAYS '01,15') 号 $(sched_get SCHED_LOG_CLEAN_TIME 00:01)，保留 ${LOG_RETENTION_DAYS:-15} 天（时间点留空即停用）"
backup_time_label="$(sched_backup_time)"
log_info "💾 MySQL 全库备份: ${backup_time_label:-未启用（系统配置设置时间后生效）}（hp_env_config 控制，默认不执行）"
log_info "======================================"

# 记录上次执行日志清理的月份，避免重复执行
last_cleanup_month=""

# 记录上次执行全库备份的日期，避免同一天重复执行
last_backup_date=""

# 记录上次年度数据检查的时间戳（秒），用于窗口内的检查/重试节流
last_annual_check_epoch=0

# 本进程内已完成替换的目标年份：完成后连 check 都不再跑（重启后由 check 重新确认）
annual_done_year=""

while true; do
    # 热更新：每轮重读 .env，改完调度配置无需重启调度器
    sched_reload

    # 服务器落盘备份的唯一真源是 hp_env_config：覆盖 .env 旧值，未设置即显式停用
    SCHED_BACKUP_TIME="$(sched_backup_time)"

    # 获取当前日期和时间
    current_date=$(date '+%m-%d')
    current_time=$(date '+%H:%M')
    current_day=$(date '+%d')
    current_month=$(date '+%Y-%m')
    current_date_full=$(date '+%Y-%m-%d')

    # 检查是否到日志清理的日期与时间（日期清单与时间可在 .env 配置）
    clean_days=$(sched_get SCHED_LOG_CLEAN_DAYS '01,15')
    if [ -n "${clean_days}" ] && [[ ",${clean_days}," == *",${current_day},"* ]] \
        && sched_due SCHED_LOG_CLEAN_TIME 00:01; then
        if [ "$last_cleanup_month" != "$current_month-$current_day" ]; then
            log_info "🧹 触发日志清理任务！"
            log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
            
            # 执行日志清理（按 LOG_RETENTION_DAYS 删除 hp_run_logs 过期记录）
            force_clean_logs
            
            # 记录本次已执行（月份+日期，避免同一天重复执行）
            last_cleanup_month="$current_month-$current_day"
            
            log_success "日志清理任务执行完成"
            
            # 等待2分钟，避免重复执行
            sleep 120
        fi
    fi
    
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
                    "${PROJECT_DIR}/annual_update.sh" "${target_year}" sync > /dev/null 2>&1; then
                    annual_done_year="${target_year}"
                    log_success "年度更新执行完成（${target_year}），替换完成不再执行"
                else
                    log_warning "年度更新（${target_year}）未成功，${interval_minutes} 分钟后重试"
                fi
            fi
        fi
    fi
    
    # 每日 MySQL 全库备份（由 hp_env_config.SCHED_BACKUP_TIME 控制，留空即不执行）
    if sched_due SCHED_BACKUP_TIME '' && [ "$last_backup_date" != "$current_date_full" ]; then
        log_info "💾 触发 MySQL 全库备份！"
        if "${PROJECT_DIR}/backup_mysql.sh" > /dev/null 2>&1; then
            log_success "MySQL 全库备份执行完成"
        else
            log_warning "MySQL 全库备份执行失败，详见运行日志页 backup_mysql 来源（hp_run_logs）"
        fi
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
