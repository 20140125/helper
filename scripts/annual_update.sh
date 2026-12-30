#!/bin/bash

# ======================================
# 年度自动更新脚本（增强版）
# ======================================
# 
# 功能说明：
#   1. 获取国务院节假日数据并保存到 hp_holiday_data
#   2. 生成公司定制版节假日配置文件（自动识别春节前调休日应用公司特别假政策）
#   3. 更新月份配置数据（动态计算闰年2月天数）
#
# 使用方式：
#   bash scripts/annual_update.sh [年份] [check|sync]
#   bash scripts/annual_update.sh              # 按默认目标年份同步（获取并替换）
#   bash scripts/annual_update.sh 2027         # 显式指定年份同步
#   bash scripts/annual_update.sh 2027 check   # 只判断 2027 年数据是否就绪，不写库
#
# 目标年份：不传年份时，12 月取次年、其余月份取当年；绝不能等到次年 1 月 1 日
#   才跑（那时 CURRENT_YEAR+1 已经是下下年）。可由调用方显式传年份覆盖。
# check：核对 hp_holiday_data 目标年记录、hp_month_config 的 12 个月；
#   holiday_config.sh 只读库，不存数据；0=已更新（无需再跑），1=未更新。
# sync：已就绪直接跳过；否则按目标年份依次获取并写入（两张业务表按 year 多年份共存，
#   只替换目标年份、历史年份保留），任一步失败返回 1 供调度器重试。
#
# 更新报告推送不在本脚本内：由自定义规则「年度更新报告」
#   （date 01-01 07:55，template_id=update_report）经 custom_rules/runner.sh
#   委托 update-tools/send_annual_report.sh 读库核对后推送。
#
# 已无需年度更新的模块（运行时动态计算）：
#   - 24节气：使用 date_utils.py solar_term 天文算法
#   - 农历节日：使用 date_utils.py 本地工具动态转换
# 
# 数据存储：
#   - 节假日数据：hp_holiday_data（按 year 列多年份共存，写入只替换目标年份）
#   - 月份配置：hp_month_config（按 year 列多年份共存，写入只替换目标年份）
#   - 节假日配置：holiday_config.sh（追加新年份数据）
# 
# 注意事项：
#   - 农历生日无需年度更新（使用 lunar:MM-DD 格式永久有效）
#   - 建议每年12月运行，为下一年准备数据
#   - 如遇API失败，可手动补充JSON数据后重新运行
# 
# 作者：智能提醒系统
# 更新：2026-12-30
# ======================================

# 获取脚本所在目录，加载项目路径配置
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/project_config.sh"

# 业务表读写通道（放在 project_config.sh 之后）
source "${PROJECT_DIR}/cache_db.sh"

# 加载统一配置（包含 TZ，日期计算需要项目时区）
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null

# 日志来源标识（仅用于推导 hp_run_logs 的 source，不创建文件）
LOG_FILE="annual_update.log"

# 官方节假日数据完整性阈值（口径与 get_holidays.sh / send_annual_report.sh 一致）：
# 国务院每年约 39 行节假日 + 调休；「公司特别假」是用户显式登记的业务数据，不计入
ANNUAL_MIN_HOLIDAY_ROWS=20

# 引入统一日志工具
source "${PROJECT_DIR}/log_utils.sh"

log_info "======================================"
log_info "🚀 年度自动更新开始（增强版）"
log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
log_info "======================================"

# 默认目标年份：12 月要为次年准备数据，其余月份（含次年 1 月）只认当年，
# 避免把「当前年 + 1」机械外推成下下年；显式传年份时以传入值为准
CURRENT_YEAR=$(date '+%Y')
if [ "$(date '+%m')" = "12" ]; then
    DEFAULT_TARGET_YEAR=$((CURRENT_YEAR + 1))
else
    DEFAULT_TARGET_YEAR=$CURRENT_YEAR
fi

# 兼容 [年份] [check|sync] 与 [check|sync] [年份] 两种写法
case "${1:-}" in
    check|sync)
        MODE="$1"
        TARGET_YEAR="${2:-$DEFAULT_TARGET_YEAR}"
        ;;
    *)
        TARGET_YEAR="${1:-$DEFAULT_TARGET_YEAR}"
        MODE="${2:-sync}"
        ;;
esac

if [[ ! "$TARGET_YEAR" =~ ^[0-9]{4}$ ]]; then
    log_error "年份参数无效：${TARGET_YEAR}（需为 4 位数字）"
    exit 1
fi
case "$MODE" in
    check|sync) ;;
    *)
        log_error "未知模式: ${MODE}（用法: $0 [年份] [check|sync]）"
        exit 1
        ;;
esac

log_info "📅 当前年份: ${CURRENT_YEAR}"
log_info "📅 目标年份: ${TARGET_YEAR}"
log_info "🧭 执行模式: ${MODE}"
log_info "🏢 放假标准: 公司员工福利政策"

# -----------------------------------------
# 执行记录入库（hp_trigger_runs）
# 说明：Node 侧 runScript / execUpdateScript 已记录时由 ANNUAL_RUN_RECORDED=1 跳过，避免重复；
#       调度器或命令行直接跑本脚本时补一条，保证每次触发更新都有记录
# -----------------------------------------
ANNUAL_RUN_STARTED_MS=$(date '+%s%3N')
export ANNUAL_RUN_STARTED_AT="$(date '+%Y-%m-%d %H:%M:%S.%3N')"

record_annual_run() {
    local exit_code="$1"
    local finished_at duration_ms status summary
    finished_at=$(date '+%Y-%m-%d %H:%M:%S.%3N')
    duration_ms=$(( $(date '+%s%3N') - ANNUAL_RUN_STARTED_MS ))
    status='success'
    [ "$exit_code" -eq 0 ] || status='failed'
    summary="目标年份 ${TARGET_YEAR}；节假日 ${holiday_data_status:-未执行}；公司特别假/配置 ${holiday_config_status:-未执行}；月份 ${month_config_status:-未执行}"

    if ! python3 -c '
import json, os, sys
year, status, summary, duration, finished = sys.argv[1:6]
sql = ("INSERT INTO hp_trigger_runs "
       "(script_key, script_path, trigger_source, status, args_json, stdout, stderr, "
       "error_message, duration_ms, triggered_by, started_at, finished_at) "
       "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
params = [
    "annual_update.sh", "scripts/annual_update.sh",
    os.environ.get("ANNUAL_TRIGGER_SOURCE", "manual"), status,
    json.dumps([year, "sync"]), summary, "",
    None if status == "success" else "年度更新部分步骤失败，详见 hp_run_logs",
    int(duration), os.environ.get("ANNUAL_TRIGGERED_BY") or None,
    os.environ.get("ANNUAL_RUN_STARTED_AT", ""), finished,
]
print(json.dumps([{"sql": sql, "params": params}]))
' "$TARGET_YEAR" "$status" "$summary" "$duration_ms" "$finished_at" | db_exec; then
        log_warning "年度更新执行记录写入 hp_trigger_runs 失败（不影响数据更新结果）"
    fi
}

if [ "$MODE" = "sync" ] && [ "${ANNUAL_RUN_RECORDED:-}" != "1" ]; then
    trap 'record_annual_run "$?"' EXIT
fi

# -----------------------------------------
# 判断目标年份数据是否已更新（核对口径与 send_annual_report.sh 一致）
# 参数：$1 - 目标年份
# 返回：0 已就绪；1 未就绪
# -----------------------------------------
annual_data_ready() {
    local year="$1"
    local holiday_rows month_rows
    holiday_rows=$(db_query "SELECT COUNT(*) AS c FROM hp_holiday_data WHERE year = ${year} AND name <> '公司特别假'" 2>/dev/null \
        | jq -r '.[0].c // 0' 2>/dev/null)
    month_rows=$(db_query "SELECT COUNT(*) AS c FROM hp_month_config WHERE year = ${year}" 2>/dev/null \
        | jq -r '.[0].c // 0' 2>/dev/null)
    case "${holiday_rows}" in ''|*[!0-9]*) holiday_rows=0 ;; esac
    case "${month_rows}" in ''|*[!0-9]*) month_rows=0 ;; esac

    # 唯一真源是业务表：holiday_config.sh 只提供判断函数，不再有本地数据块
    [ "${holiday_rows}" -ge "${ANNUAL_MIN_HOLIDAY_ROWS}" ] && [ "${month_rows}" -eq 12 ]
}

if [ "$MODE" = "check" ]; then
    if annual_data_ready "$TARGET_YEAR"; then
        log_success "${TARGET_YEAR} 年数据已更新，无需写入"
        exit 0
    fi
    log_warning "⏳ ${TARGET_YEAR} 年数据未就绪，需要获取并写入"
    exit 1
fi

# 替换完成就不再执行：数据本身就是完成标记，调度器重启后也不会重复拉取
if annual_data_ready "$TARGET_YEAR"; then
    log_success "${TARGET_YEAR} 年数据已更新，跳过本次同步"
    exit 0
fi

# 三步里任一步失败都返回 1，调度器据此在窗口内重试
OVERALL_STATUS=0

# ======================================
# 功能1: 获取国务院节假日数据
# ======================================
# 说明：
#   - 调用独立工具文件获取节假日数据
#   - 优先使用 hp_holiday_data 中已有的数据
#   - 如无数据，则从API获取
#   - 支持多个备用API，提高成功率
#   - 数据保存到 hp_holiday_data
# ======================================

log_info "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
log_info "【1️⃣  获取国务院节假日基础数据】"
log_info "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# 节假日数据表标识（表名不带年份，数据由 year 列区分，写入只替换目标年份）
HOLIDAY_DATA_LABEL="hp_holiday_data"

# 调用独立工具文件获取节假日数据
log_info "🔧 调用独立工具获取节假日数据..."
if "${PROJECT_DIR}/update-tools/get_holidays.sh" "$TARGET_YEAR" "$HOLIDAY_DATA_LABEL"; then
    holiday_api_data="$(db_query "SELECT date_key FROM hp_holiday_data WHERE year = ${TARGET_YEAR} AND name <> '公司特别假' LIMIT 1" | jq -c 'if length > 0 then {code:0} else empty end' 2>/dev/null)"
    if [ -n "$holiday_api_data" ]; then
        holiday_data_status="成功"
        log_success "节假日数据获取成功"
    else
        holiday_data_status="数据为空"
        OVERALL_STATUS=1
        log_error "获取的节假日数据为空"
    fi
else
    holiday_data_status="获取失败"
    OVERALL_STATUS=1
    log_error "节假日数据获取失败"
fi

log_info "📊 节假日数据获取状态: $holiday_data_status"

# ======================================
# 功能2: 生成公司定制版节假日配置文件
# ======================================
# 说明：
#   - 调用独立工具文件生成节假日配置
#   - 解析JSON数据，提取节假日和调休日
#   - 自动识别春节前调休日并应用公司特别假政策
#   - 生成 holiday_config.sh 配置文件
#   - 如该年份数据已存在，则跳过更新
# ======================================

log_info "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
log_info "【2️⃣  生成公司节假日配置文件】"
log_info "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# 调用独立工具文件生成节假日配置（自动识别公司特别假）
log_info "🔧 调用独立工具生成节假日配置..."
if "${PROJECT_DIR}/update-tools/generate_holiday_config.sh" "$TARGET_YEAR" "$HOLIDAY_DATA_LABEL"; then
    holiday_config_status="成功"
    log_success "节假日配置生成成功"
else
    holiday_config_status="生成失败"
    OVERALL_STATUS=1
    log_error "节假日配置生成失败"
fi

log_info ""
log_success "节假日配置生成完成（状态: $holiday_config_status）"


# ======================================
# 功能3: 更新月份配置数据
# ======================================
# 说明：
#   - 调用独立工具文件更新月份配置数据
#   - 从库内已有年份复制 12 个月，派生目标年份
#   - 动态计算闰年2月天数与 is_leap_year
#   - 数据按 year 写入 hp_month_config 业务表（只替换目标年份）
# ======================================

log_info "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
log_info "【3️⃣  更新月份配置数据】"
log_info "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# 调用独立工具文件更新月份配置数据
log_info "🔧 调用独立工具更新月份配置数据..."
if "${PROJECT_DIR}/update-tools/update_month_config.sh" "$TARGET_YEAR"; then
    month_config_status="成功"
    log_success "月份配置数据更新成功"
else
    month_config_status="生成失败"
    OVERALL_STATUS=1
    log_error "月份配置数据更新失败"
fi

log_info ""
log_success "月份配置更新完成（状态: $month_config_status）"


# ======================================
# 更新报告推送改由自定义规则定义
# ======================================
# 本脚本只负责数据更新，不再直接发企业微信通知：
#   「年度更新数据推送」规则（update_report 模板）委托 send_annual_report.sh
#   自行读库核对状态后推送，避免年度调度器与规则各发一次。
log_info "📋 更新报告由自定义规则「年度更新数据推送」推送，本脚本不发送消息"

# ======================================
# 脚本执行总结
# ======================================

log_info ""
if [ "$OVERALL_STATUS" -eq 0 ]; then
    log_success "年度自动更新完成"
else
    log_warning "年度自动更新部分失败，调度器会在窗口内重试"
fi
log_info "======================================"
log_info "📅 目标年份: ${TARGET_YEAR}"
log_info "⏱️  执行时间: $(date '+%Y-%m-%d %H:%M:%S')"
log_info "📝 运行日志已写入 hp_run_logs（来源：annual_update）"
log_info ""
log_info "💡 提示："
log_info "   - 请检查各配置文件是否正确更新"
log_info "   - 如有API失败，请手动补充数据"
log_info "   - 建议在年初再次运行以获取最新数据"
log_info "======================================"

# ======================================
# 清理备份文件
# ======================================

log_info ""
log_info "🧹 清理临时备份文件..."

# 删除所有 holiday_config.sh.backup.* 备份文件
backup_files=$(find "${PROJECT_DIR}" -maxdepth 1 -name "holiday_config.sh.backup.*" 2>/dev/null)

if [ -n "$backup_files" ]; then
    backup_count=$(echo "$backup_files" | wc -l)
    log_info "  🗑️  发现 $backup_count 个备份文件，正在删除..."
    
    echo "$backup_files" | while read -r backup_file; do
        if [ -f "$backup_file" ]; then
            rm -f "$backup_file"
            log_info "     已删除: $(basename "$backup_file")"
        fi
    done
    
    log_success "备份文件清理完成"
else
    log_info "  没有发现备份文件"
fi

exit "$OVERALL_STATUS"
