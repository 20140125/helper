#!/bin/bash

# ======================================
# 节假日判断工具（只读业务表，不存数据）
# ======================================
#
# 功能说明：
#   1. 提供节假日、调休日、工作日的判断函数
#   2. 按年份惰性加载 hp_holiday_data，数据唯一真源是业务表，本地不再存副本
#   3. 支持多年份共存，进程内每年只查一次库
#
# 数据来源：
#   - hp_holiday_data（date / name / is_holiday / wage / target / year）
#   - is_holiday=1 → 放假（标记 2）；is_holiday=0 且 wage=1 → 调休上班（标记 3）
#   - 公司特别假等额外放假日同样是该表的一行，不再写入本文件
#
# 提供函数：
#   _holidays_ensure_year <year> - 预加载某年数据（直接引用 HOLIDAYS_YYYY 的脚本先调它）
#   is_holiday <date>            - 判断是否为放假日
#   is_adjust_workday <date>     - 判断是否为调休上班日
#   is_workday <date>            - 综合判断是否为工作日
#
# 使用方式：
#   source "${PROJECT_DIR}/holiday_config.sh"
#   is_holiday "2026-01-01" && echo "今天是假期"
#   is_workday "2026-03-10" && echo "今天需要上班"
#
# 作者：智能提醒系统
# 更新：2026-12-30
# ======================================

# ======================================
# 跨平台日期工具：委托给 platform_compat.sh（由 project_config.sh 加载）
# 若调用方未加载 project_config.sh，此处直接补加载，保证本文件独立可用
# ======================================
if ! declare -F pc_date_weekday >/dev/null 2>&1; then
    source "${PROJECT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}/platform_compat.sh"
fi

get_weekday_num() {
    pc_date_weekday "$1"
}

date_add_days() {
    pc_date_add_days "$1" "$2"
}

# 已加载年份标记（避免 db_query 起 ts-node 子进程被循环判断反复调用）
declare -A _HOLIDAYS_LOADED=()

# ======================================
# 函数名称: _holidays_ensure_year
# 功能描述: 从 hp_holiday_data 惰性加载某年数据到 HOLIDAYS_YYYY 内存数组
# 参数说明:
#   $1 - 年份（YYYY），省略取当前年
# 返回值: 0 已就绪；1 年份非法或数据通道不可用
# 说明: 数组名与原本地配置一致，直引数组的调用方只需在访问前调用本函数；
#       db_query 由 cache_db.sh 提供，未加载时按需补加载
# ======================================
_holidays_ensure_year() {
    local year="${1:-$(date '+%Y')}"
    [[ "$year" =~ ^[0-9]{4}$ ]] || return 1
    [ -n "${_HOLIDAYS_LOADED[$year]:-}" ] && return 0

    if ! declare -F db_query >/dev/null 2>&1; then
        source "${PROJECT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}/cache_db.sh"
    fi

    local var_name="HOLIDAYS_${year}"
    declare -gA "$var_name" 2>/dev/null || return 1
    local rows
    rows="$(db_query "SELECT DATE_FORMAT(date, '%Y-%m-%d') AS date, name, is_holiday, wage, target FROM hp_holiday_data WHERE year = ${year} ORDER BY date_key" 2>/dev/null)" || rows='[]'

    local d info
    while IFS=$'\t' read -r d info; do
        [ -n "$d" ] || continue
        eval "${var_name}[\"\$d\"]=\"\$info\""
    done < <(printf '%s' "$rows" | jq -r '
        .[] |
        (if (.is_holiday == 1) then "2" else "3" end) as $type |
        (if $type == "3" then ((.target // .name // "") + "调休上班") else (.name // "") end) as $hname |
        select($type == "2" or .wage == 1) |
        [.date, ($hname + "|" + $type)] | @tsv
    ' 2>/dev/null)

    _HOLIDAYS_LOADED[$year]=1
    return 0
}

# ======================================
# 函数名称: is_holiday
# 功能描述: 判断指定日期是否为法定节假日或放假日
# 参数说明:
#   $1 - 待检查的日期（格式：YYYY-MM-DD），可选，默认为当前日期
# 返回值:
#   0 - 是放假日（包括法定节假日、公司特别假等）
#   1 - 不是放假日
# 实现逻辑:
#   1. 获取日期参数，默认使用当前日期
#   2. 提取年份，从库里惰性加载该年的 HOLIDAYS_YYYY 数组
#   3. 使用 eval 间接引用获取该日期在数组中的值
#   4. 检查值是否存在且以 "|2" 结尾（2 表示放假标记）
# 使用示例:
#   is_holiday "2026-01-01" && echo "今天是假期"
# ======================================
is_holiday() {
    local check_date="${1:-$(date '+%Y-%m-%d')}"
    local year="${check_date%%-*}"
    local var_name="HOLIDAYS_${year}"
    local h_info

    _holidays_ensure_year "$year" || return 1
    # 使用间接引用检查数组元素（避免 echo|cut 子进程，防止输出污染数据通道）
    eval "h_info=\"\${${var_name}[\$check_date]:-}\""
    [ -n "$h_info" ] && [ "${h_info##*|}" = "2" ]
}

# ======================================
# 函数名称: is_adjust_workday
# 功能描述: 判断指定日期是否为调休上班日
# 参数说明:
#   $1 - 待检查的日期（格式：YYYY-MM-DD），可选，默认为当前日期
# 返回值:
#   0 - 是调休上班日（原本是周末，但需要上班补假）
#   1 - 不是调休上班日
# 实现逻辑:
#   1. 获取日期参数，默认使用当前日期
#   2. 提取年份，从库里惰性加载该年的 HOLIDAYS_YYYY 数组
#   3. 使用 eval 间接引用获取该日期在数组中的值
#   4. 检查值是否存在且以 "|3" 结尾（3 表示调休上班标记）
# 使用示例:
#   is_adjust_workday "2026-01-04" && echo "今天是调休上班日"
# ======================================
is_adjust_workday() {
    local check_date="${1:-$(date '+%Y-%m-%d')}"
    local year="${check_date%%-*}"
    local var_name="HOLIDAYS_${year}"
    local h_info

    _holidays_ensure_year "$year" || return 1
    # 使用间接引用检查数组元素（避免 echo|cut 子进程，防止输出污染数据通道）
    eval "h_info=\"\${${var_name}[\$check_date]:-}\""
    if [ -n "$h_info" ] && [ "${h_info##*|}" = "3" ]; then
        # 输出节日名称（去掉 |3 后缀），供调用方通过命令替换捕获
        echo "${h_info%|3}"
        return 0
    fi
    return 1
}

# ======================================
# 函数名称: is_workday
# 功能描述: 判断指定日期是否为工作日（综合考虑调休、节假日和周末）
# 参数说明:
#   $1 - 待检查的日期（格式：YYYY-MM-DD），可选，默认为当前日期
# 返回值:
#   0 - 是工作日（需要上班）
#   1 - 不是工作日（休息日）
# 实现逻辑（按优先级判断）:
#   1. 优先级1：如果是调休上班日 → 返回 0（是工作日）
#      即使是周末，只要标记为调休上班，就需要上班
#   2. 优先级2：如果是法定节假日 → 返回 1（不是工作日）
#      即使是周一到周五，只要是节假日就不用上班
#   3. 优先级3：普通日期按星期判断
#      - 获取星期几（1=周一, 7=周日）
#      - 周一到周五（1-5）→ 返回 0（是工作日）
#      - 周六周日（6-7）→ 返回 1（不是工作日）
# 使用示例:
#   is_workday "2026-01-04" && echo "今天需要上班"
#   is_workday "2026-01-01" || echo "今天休息"
# ======================================
is_workday() {
    local check_date="${1:-$(date '+%Y-%m-%d')}"
    # 注意：is_adjust_workday 命中时会向 stdout 输出节日名，这里只关心返回码，必须静默
    is_adjust_workday "$check_date" >/dev/null && return 0
    is_holiday "$check_date" >/dev/null && return 1
    local day
    day=$(get_weekday_num "$check_date") || return 1
    [ "$day" -le 5 ]
}

# 计算本周剩余工作日数（不含今天，含调休上班日）
# 使用示例:
#   remaining_workdays_this_week          # 默认今天
#   remaining_workdays_this_week "2026-05-08"
# 返回: stdout 输出剩余工作日天数
remaining_workdays_this_week() {
    local base_date="${1:-$(TZ=Asia/Shanghai date '+%Y-%m-%d')}"
    local dow
    dow=$(get_weekday_num "$base_date") || return 1
    local count=0
    local i
    local _old_u=${-//[^u]/}
    set +u
    for i in $(seq 1 $((7 - dow))); do
        local check_date
        check_date=$(date_add_days "$base_date" "$i") || continue
        if is_workday "$check_date"; then
            count=$((count + 1))
        fi
    done
    [ -n "$_old_u" ] && set -u
    echo $count
}

# 判断某天是否为本周最后一个工作日
# 使用示例:
#   is_last_workday_of_week && echo "今天是本周最后一个工作日"
#   is_last_workday_of_week "2026-05-09" && echo "5/9是本周最后一个工作日"
# 返回: 0=是最后一个工作日, 1=不是
is_last_workday_of_week() {
    local base_date="${1:-$(TZ=Asia/Shanghai date '+%Y-%m-%d')}"
    local _old_u=${-//[^u]/}
    set +u
    # 今天必须是工作日
    if ! is_workday "$base_date"; then
        [ -n "$_old_u" ] && set -u
        return 1
    fi
    [ -n "$_old_u" ] && set -u
    # 本周剩余天数是否还有工作日
    local remaining
    remaining=$(remaining_workdays_this_week "$base_date")
    [ "$remaining" -eq 0 ]
}
