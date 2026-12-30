#!/bin/bash

# ======================================
# 更新月份配置数据（年度更新子工具）
# ======================================
#
# 功能说明：
#   1. 以 hp_month_config 已有年份的 12 行为源，派生目标年份配置
#   2. 动态计算闰年2月天数（28天或29天）与 is_leap_year
#   3. 事务内按年份替换，其他年份不动（运行时不落盘）
#
# 使用方式：
#   bash scripts/update-tools/update_month_config.sh <年份>
#
# 数据来源：库内上一年（或最近的已有年份）的月份数据；空库需先执行
#   sql/calendar/11_month_config.sql 导入初始化基线。
#
# 作者：智能提醒系统
# 更新：2026-12-30
# ======================================

# 获取脚本所在目录的绝对路径
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
_SELF_DIR="$SCRIPT_DIR"

# 加载项目路径配置
source "${SCRIPT_DIR}/../project_config.sh"

# 业务表读写通道（放在 project_config.sh 之后）
source "${PROJECT_DIR}/cache_db.sh"

# 加载统一配置（包含环境变量）
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null

# 设置日志来源标识（仅在直接执行且未设置 LOG_FILE 时生效）
if [ -z "$LOG_FILE" ]; then
    LOG_FILE="update_month_config.log"
fi

# 引入统一日志工具
source "${PROJECT_DIR}/log_utils.sh"
# 参数：
#   $1 - 年份
# 返回：
#   成功：返回0
#   失败：返回1
update_month_config() {
    local year="$1"

    log_info "📅 更新 ${year} 年月份配置..."

    # 判断是否为闰年
    is_leap_year() {
        local year=$1
        if [ $((year % 4)) -eq 0 ] && [ $((year % 100)) -ne 0 ] || [ $((year % 400)) -eq 0 ]; then
            echo "true"
        else
            echo "false"
        fi
    }

    # 判断当前年份是否为闰年
    local leap_year_status=$(is_leap_year "$year")
    local leap_flag=0
    local feb_days=28
    if [ "$leap_year_status" = "true" ]; then
        log_info "🎉 ${year} 年是闰年，2月将有29天"
        feb_days=29
        leap_flag=1
    else
        log_info "📊 ${year} 年是平年，2月有28天"
    fi

    # 选源年份：优先上一年，其次库内最近的已有年份；只认满 12 个月的年份
    local candidates source_year
    candidates=$(db_query "SELECT year, COUNT(*) AS c FROM hp_month_config WHERE year <> ${year} GROUP BY year ORDER BY year DESC" 2>/dev/null)
    source_year="$(printf '%s' "$candidates" | python3 -c '
import json, sys
try:
    rows = json.load(sys.stdin)
except Exception:
    sys.exit(1)
prev = int(sys.argv[1]) - 1
full = [int(r["year"]) for r in rows if int(r.get("c") or 0) == 12]
if not full:
    sys.exit(1)
print(prev if prev in full else max(full))
' "$year" 2>/dev/null)" || source_year=''

    # 库里只有目标年份（或全空）时无法复制：已有 12 行就只就地校正 2 月
    if [ -z "$source_year" ]; then
        local own_count
        own_count=$(db_query "SELECT COUNT(*) AS c FROM hp_month_config WHERE year = ${year}" 2>/dev/null \
            | python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["c"])' 2>/dev/null)
        if [ "$own_count" != "12" ]; then
            log_error "库中没有可作为源的完整年份月份数据"
            log_info "💡 先执行 sql/calendar/11_month_config.sql 导入初始化基线后重试"
            return 1
        fi
        if printf '[{"sql":"UPDATE hp_month_config SET days = ?, is_leap_year = ? WHERE year = ? AND month = ?","params":[%s,%s,%s,"02"]}]' \
            "$feb_days" "$leap_flag" "$year" | db_exec >/dev/null 2>&1; then
            log_success "${year} 年月份配置已就地校正 2 月（${feb_days} 天）"
            return 0
        fi
        log_error "月份配置写入失败"
        return 1
    fi

    log_info "📚 复制 ${source_year} 年的 12 个月配置派生 ${year} 年"

    # 读源年份 12 行 → 组装 DELETE + INSERT 参数化写语句（事务内按年份替换）
    local source_rows month_payload
    source_rows=$(db_query "SELECT month, name, name_cn, days, description, is_leap_year FROM hp_month_config WHERE year = ${source_year} ORDER BY month" 2>/dev/null)
    month_payload="$(printf '%s' "$source_rows" | python3 -c '
import json, sys
year = int(sys.argv[1])
feb_days = int(sys.argv[2])
leap = int(sys.argv[3])
rows = json.load(sys.stdin)
if len(rows) != 12:
    print("错误：源年份月份数据不是 12 条", file=sys.stderr)
    sys.exit(1)
out = []
for r in rows:
    m = r["month"]
    out.append([m, r["name"], r["name_cn"], feb_days if m == "02" else r["days"], r["description"], leap if m == "02" else None, year])
cols = "month, name, name_cn, days, description, is_leap_year, year"
ph = ",".join(["(" + ",".join(["?"] * 7) + ")"] * len(out))
params = [x for r in out for x in r]
print(json.dumps([
    {"sql": "DELETE FROM hp_month_config WHERE year = ?", "params": [year]},
    {"sql": "INSERT INTO hp_month_config (" + cols + ") VALUES " + ph, "params": params}
]))
' "$year" "$feb_days" "$leap_flag" 2>/dev/null)" || month_payload=''

    if [ -n "$month_payload" ] && printf '%s' "$month_payload" | db_exec >/dev/null 2>&1; then
        log_success "月份配置更新成功"
        log_info "📁 ${year} 年 12 个月已写入 hp_month_config（其他年份保留）"

        # 显示配置摘要
        log_info "=== 月份配置摘要 ==="
        log_info "年份: $year"
        log_info "数据来源: ${source_year} 年"
        log_info "闰年状态: $leap_year_status"
        log_info "2月天数: $feb_days"
        log_info "更新时间: $(date)"
        log_info "======================================"

        return 0
    else
        log_error "月份配置写入失败"
        return 1
    fi
}

# 主函数：处理命令行参数
main() {
    if [ $# -lt 1 ]; then
        log_error "用法: $0 <年份>"
        log_info "示例: $0 2027"
        exit 1
    fi

    local year="$1"

    # 年份一律由调用方传入（annual_update.sh 传目标年份、触发脚本 autoArgs 传推导出的目标年份），脚本内不写死默认年份
    if [[ ! "$year" =~ ^[0-9]{4}$ ]]; then
        log_error "年份参数无效：${year}（需为 4 位数字）"
        exit 1
    fi

    log_info "======================================"
    log_info "🚀 月份配置更新脚本启动"
    log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "📦 目标年份: ${year}"
    log_info "======================================"

    # 调用更新配置函数
    if update_month_config "$year"; then
        log_success "脚本执行完成"
        log_info "======================================"
        exit 0
    else
        log_error "月份配置更新失败"
        log_info "======================================"
        exit 1
    fi
}

# 如果直接运行此脚本，则执行主函数
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
    main "$@"
fi
