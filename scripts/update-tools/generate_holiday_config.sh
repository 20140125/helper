#!/bin/bash

# ======================================
# 写入公司特别假（年度更新子工具）
# ======================================
#
# 功能说明：
#   1. 唯一真源是 hp_holiday_data，本脚本只把「公司特别假」作为该表的一行写入
#   2. 日期可传 MM-DD 或 YYYY-MM-DD，多个用英文逗号分隔；不传则自动识别春节前调休日
#   3. 已存在公司特别假时保留，不覆盖用户显式配置的日期
#   4. holiday_config.sh 只读库、不再保存数据副本，故本脚本不写任何配置文件
#
# 使用方式：
#   bash scripts/update-tools/generate_holiday_config.sh <年份> [数据表标识] [特别假日期]
#   bash scripts/update-tools/generate_holiday_config.sh 2027 hp_holiday_data 02-04
#   bash scripts/update-tools/generate_holiday_config.sh 2027 hp_holiday_data "2027-02-04,2027-02-05"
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

# 加载统一配置（包含 WECOM_WEBHOOK 等环境变量）
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null

# 设置日志来源标识（仅在直接执行且未设置 LOG_FILE 时生效）
if [ -z "$LOG_FILE" ]; then
    LOG_FILE="generate_holiday_config.log"
fi

# 引入统一日志工具
source "${PROJECT_DIR}/log_utils.sh"

# -----------------------------------------
# 公司特别假日期 → db_exec 参数化写入语句
# 输入: stdin 每行一个 YYYY-MM-DD；输出 JSON 数组
# 说明: uk_date 唯一键按完整日期去重，重复执行是幂等 UPSERT
# -----------------------------------------
company_holiday_payload() {
    python3 -c '
import json, sys
dates = [d.strip() for d in sys.stdin.read().splitlines() if d.strip()]
sql = ("INSERT INTO hp_holiday_data "
       "(date_key, date, name, is_holiday, wage, rest, is_after, target, year) "
       "VALUES (?, ?, ?, 1, 1, NULL, 0, NULL, ?) "
       "ON DUPLICATE KEY UPDATE name = VALUES(name), is_holiday = 1, "
       "wage = VALUES(wage), is_after = 0, target = NULL, year = VALUES(year)")
print(json.dumps([
    {"sql": sql, "params": [d[5:], d, "公司特别假", int(d[:4])]}
    for d in dates
]))
'
}

# -----------------------------------------
# 写入公司特别假
# 参数：
#   $1 - 年份
#   $2 - 数据表标识（默认 hp_holiday_data，仅作日志标签）
#   $3 - 特别假日期（可选，逗号分隔）
# 返回：0 成功 / 无需写入；1 失败
# -----------------------------------------
generate_company_holiday_config() {
    local year="$1"
    local data_label="${2:-hp_holiday_data}"
    local custom_dates="$3"

    # 只有「公司特别假」不算该年数据就绪：自动识别春节前调休日要依赖官方节假日行
    if [ "$(db_query "SELECT date_key FROM hp_holiday_data WHERE year = ${year} AND name <> '公司特别假' LIMIT 1")" = "[]" ]; then
        log_error "hp_holiday_data 无 ${year} 年官方节假日数据: ${data_label}"
        return 1
    fi

    local -a dates=()
    if [ -n "$custom_dates" ]; then
        local raw d
        IFS=',' read -ra raw_dates <<< "$custom_dates"
        for raw in "${raw_dates[@]}"; do
            d=$(printf '%s' "$raw" | xargs)
            case "$d" in
                [0-9][0-9]-[0-9][0-9]) d="${year}-${d}" ;;
                [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) ;;
                *)
                    log_warning "跳过非法特别假日期: ${raw}"
                    continue
                    ;;
            esac
            if [[ "$d" != "${year}-"* ]]; then
                log_warning "特别假日期 ${d} 不属于 ${year} 年，跳过"
                continue
            fi
            dates+=("$d")
            log_info "📌 使用用户指定的特别假日期: ${d}"
        done
    else
        # 已有公司特别假就不再自动改写，避免把用户配置的日期换回春节前调休日
        local existing
        existing=$(db_query "SELECT DATE_FORMAT(date, '%Y-%m-%d') AS date FROM hp_holiday_data WHERE year = ${year} AND name = '公司特别假' ORDER BY date" \
            | jq -r '.[].date' 2>/dev/null)
        if [ -n "$existing" ]; then
            log_info "🔒 ${year} 年已有公司特别假（${existing//$'\n'/, }），保留不改写"
            return 0
        fi
        local candidate
        candidate=$(db_query "SELECT DATE_FORMAT(date, '%Y-%m-%d') AS date FROM hp_holiday_data WHERE year = ${year} AND is_holiday = 0 AND wage = 1 AND is_after = 0 AND target = '春节' ORDER BY date LIMIT 1" \
            | jq -r '.[0].date // empty' 2>/dev/null)
        if [ -n "$candidate" ]; then
            dates+=("$candidate")
            log_info "✅ 自动识别到春节前调休日: ${candidate}，改为公司特别假"
        else
            log_warning "未找到春节前调休日，不写入公司特别假"
        fi
    fi

    if [ ${#dates[@]} -eq 0 ]; then
        log_info "无需写入公司特别假"
        return 0
    fi

    local payload
    if ! payload=$(printf '%s\n' "${dates[@]}" | company_holiday_payload); then
        log_error "公司特别假写入语句生成失败"
        return 1
    fi
    if ! printf '%s' "$payload" | db_exec; then
        log_error "公司特别假写入 ${data_label} 失败"
        return 1
    fi
    log_success "🎁 公司特别假已写入 ${data_label}: ${dates[*]}"
    return 0
}

# 主函数：处理命令行参数
main() {
    if [ $# -lt 1 ]; then
        log_error "用法: $0 <年份> [数据表标识] [指定特别假日期（逗号分隔）]"
        log_info "示例: $0 2027 hp_holiday_data 02-04"
        log_info "示例: $0 2027 hp_holiday_data          # 自动识别春节前调休日"
        exit 1
    fi

    local year="$1"
    local data_label="${2:-hp_holiday_data}"
    local custom_dates="${3:-}"

    if [[ ! "$year" =~ ^[0-9]{4}$ ]]; then
        log_error "年份参数无效：${year}（需为 4 位数字）"
        exit 1
    fi

    log_info "======================================"
    log_info "🚀 公司特别假写入脚本启动"
    log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "📦 处理年份: ${year}"
    log_info "======================================"

    if generate_company_holiday_config "$year" "$data_label" "$custom_dates"; then
        log_success "脚本执行完成"
        log_info "======================================"
        exit 0
    else
        log_error "公司特别假写入失败"
        log_info "======================================"
        exit 1
    fi
}

# 如果直接运行此脚本，则执行主函数
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
    main "$@"
fi
