#!/bin/bash

# ======================================
# 获取国务院节假日数据（年度更新子工具）
# ======================================
#
# 功能说明：
#   1. 检查 hp_holiday_data 中是否已有匹配请求年份的数据，匹配则直接使用
#   2. 如无数据或年份不匹配，则从API获取
#   3. 支持多个备用API，提高成功率
#   4. 数据按 year 写入 hp_holiday_data 业务表（事务内只替换目标年份，历史年份保留；运行时不落盘）
#
# 使用方式：
#   bash scripts/update-tools/get_holidays.sh <年份> [数据表标识]
#   bash scripts/update-tools/get_holidays.sh 2026 hp_holiday_data
#
# 作者：智能提醒系统
# 更新：2026-11-28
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
    LOG_FILE="get_holidays.log"
fi

# 引入统一日志工具
source "${PROJECT_DIR}/log_utils.sh"

# 官方节假日数据完整性阈值（口径与 annual_update.sh / send_annual_report.sh 一致）：
# 国务院每年约 39 行节假日 + 调休；「公司特别假」是用户显式登记的业务数据，不计入，
# 否则种子里仅有 1 行公司特别假就会被误判为「该年已更新」，全年官方节假日永远拉不到。
ANNUAL_MIN_HOLIDAY_ROWS=20

# 参数：
#   $1 - 年份
#   $2 - 数据表标识（默认 hp_holiday_data）
# 返回：
#   成功：输出JSON数据并返回0
#   失败：返回1
# 平表行 → 旧版 API JSON 形状（供年份判断与调用方原样复用）
# 参数：$1 - 目标年份（多年份共存，只取该年记录）
get_holiday_json() {
    local year="$1"
    db_query "SELECT date_key, DATE_FORMAT(date, '%Y-%m-%d') AS date, name, is_holiday, wage, rest, is_after, target FROM hp_holiday_data WHERE year = ${year} ORDER BY date_key" \
        | jq -c '{code:0, holiday: (reduce .[] as $r ({}; .[$r.date_key] = {
            holiday: ($r.is_holiday == 1), name: $r.name, wage: $r.wage,
            date: $r.date, rest: $r.rest, after: ($r.is_after == 1), target: $r.target
        }))}'
}

# API JSON → db_exec payload（展开成 hp_holiday_data 行，事务内按年份替换，其他年份不动）
holiday_to_sql() {
    local year="$1"
    python3 -c "
import json, sys
target_year = int(sys.argv[1])
d = json.load(sys.stdin)
cols = ['date_key','date','name','is_holiday','wage','rest','is_after','target','year']
rows = []
for k, v in d.get('holiday', {}).items():
    date = str(v.get('date', ''))[:10]
    # 只接受请求年份的日期：跨年噪声不属于本次更新，也不该被别的年份替换掉
    if not date[:4].isdigit() or int(date[:4]) != target_year:
        continue
    rows.append([k, date, str(v.get('name','')), 1 if v.get('holiday') else 0,
                 v.get('wage', 1), v.get('rest'), 1 if v.get('after') else 0,
                 v.get('target'), target_year])
if not rows:
    print('错误：API 返回中没有 ' + str(target_year) + ' 年的有效日期', file=sys.stderr)
    sys.exit(1)
ph = ','.join(['(' + ','.join(['?'] * len(cols)) + ')'] * len(rows))
params = [x for r in rows for x in r]
print(json.dumps([
    # 公司特别假是用户显式登记的业务数据，不是 API 数据，刷新官方节假日时保留
    {'sql': 'DELETE FROM hp_holiday_data WHERE year = ? AND name <> ?', 'params': [target_year, '公司特别假']},
    # 与保留下来的「公司特别假」撞日期时不覆盖该行，只做无冲突收尾
    {'sql': 'INSERT INTO hp_holiday_data (' + ', '.join(cols) + ') VALUES ' + ph
            + ' ON DUPLICATE KEY UPDATE date_key = VALUES(date_key)', 'params': params}
]))
" "$year"
}

get_holidays_api() {
    local year="$1"
    local data_label="${2:-hp_holiday_data}"

    # 只查请求年份的记录：多年份共存时，其他年份的数据不参与判断
    local existing_data
    existing_data="$(get_holiday_json "$year")" || existing_data=''
    if [ -n "$existing_data" ] && echo "$existing_data" | jq -e --argjson min "$ANNUAL_MIN_HOLIDAY_ROWS" \
        '[.holiday[] | select(.name != "公司特别假")] | length >= $min' >/dev/null 2>&1; then
        log_info "📁 发现已存在的 ${year} 年库内数据: ${data_label}"
        log_success "库内数据匹配年份 ${year}，直接使用"
        echo "$existing_data"
        return 0
    fi

    log_info "🔍 获取 ${year} 年官方节假日数据..."

    # 设置User-Agent来绕过Cloudflare检测
    local user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

    # API 1: timor.tech
    local result=$(curl -s --connect-timeout 10 \
        -H "User-Agent: $user_agent" \
        -H "Accept: application/json" \
        "https://timor.tech/api/holiday/year/${year}" 2>/dev/null)

    # 验证是否为有效JSON（排除HTML页面）
    if [ -n "$result" ] && ! echo "$result" | grep -qi "<!DOCTYPE\\|<html"; then
        # 进一步验证JSON结构
        if echo "$result" | grep -q '"holiday"' && echo "$result" | grep -q '"code"'; then
            log_success " 获取成功 (timor.tech)"
            # 只替换目标年份的 hp_holiday_data 行，历史年份保留
            if ! printf '%s' "${result}" | holiday_to_sql "${year}" | db_exec; then
                log_error "节假日数据写入 ${data_label} 失败"
                return 1
            fi
            log_info "💾 ${year} 年数据已保存到: ${data_label}（其他年份保留）"
            echo "$result"
            return 0
        fi
    fi

    log_error " API 获取失败，无法获取节假日数据"
    log_info "💡 提示: 可能遇到Cloudflare人机验证或网络限制"
    log_info "💡 解决方案："
    log_info "     1. 在浏览器中访问 https://timor.tech/api/holiday/year/${year}"
    log_info "     2. 将返回的 JSON 数据写入 hp_holiday_data"
    log_info "     3. 重新运行此脚本"
    return 1
}

# 主函数：处理命令行参数
main() {
    if [ $# -lt 1 ]; then
        log_error "用法: $0 <年份> [数据表标识]"
        log_info "示例: $0 2026 hp_holiday_data"
        exit 1
    fi

    local year="$1"
    local data_label="${2:-hp_holiday_data}"

    if [[ ! "$year" =~ ^[0-9]{4}$ ]]; then
        log_error "年份参数无效：${year}（需为 4 位数字）"
        exit 1
    fi

    log_info "======================================"
    log_info "🚀 节假日数据获取脚本启动"
    log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "📦 处理年份: ${year}"
    log_info "======================================"

    # 调用获取函数
    if get_holidays_api "$year" "$data_label"; then
        log_success "脚本执行完成"
        log_info "======================================"
        exit 0
    else
        log_error "节假日数据获取失败"
        log_info "======================================"
        exit 1
    fi
}

# 如果直接运行此脚本，则执行主函数
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
    main "$@"
fi
