#!/bin/bash
# ======================================
# calendar 子模块：节假日倒计时计算
# ======================================
# 被 calendar.sh 主入口 source，禁止直接执行
# 依赖主入口已 source：project_config.sh / log_utils.sh / holiday_config.sh
# 提供：calc_days_until / calculate_holidays
# ======================================

# 天数计算
# 参数: $1=目标日期(YYYY-MM-DD) $2=今日 epoch
# 输出: "已过" | "?" | "N天"
calc_days_until() {
    local target_date="$1"
    local today_epoch="$2"
    local target_epoch
    target_epoch=$(pc_date_to_epoch "$target_date" 'Asia/Shanghai')
    if [ -z "$target_epoch" ]; then echo "?"; return; fi
    local diff=$(( (target_epoch - today_epoch) / 86400 ))
    if [ "$diff" -lt 0 ]; then echo "已过"; else echo "${diff}天"; fi
}

# 从 hp_holiday_data 读取当年（及次年元旦）的放假日，计算倒计时
# 输出: 每行 "名称|日期范围|剩余天数"
calculate_holidays() {
    local year
    year=$(TZ=Asia/Shanghai date +%Y)
    local today_epoch
    today_epoch=$(TZ=Asia/Shanghai date +%s)

    # 数据通道由 holiday_config.sh 按需加载，这里补一次保证独立调用也可用
    if ! declare -F db_query >/dev/null 2>&1; then
        source "${PROJECT_DIR}/cache_db.sh"
    fi

    local -A holiday_start holiday_end
    local rows
    rows=$(db_query "SELECT DATE_FORMAT(date, '%Y-%m-%d') AS date, name FROM hp_holiday_data WHERE is_holiday = 1 AND (year = ${year} OR (year = $((year+1)) AND date_key = '01-01')) ORDER BY date" 2>/dev/null) || rows='[]'
    if [ -z "$rows" ] || [ "$rows" = "[]" ]; then
        log_warning "hp_holiday_data 中无 ${year} 年节假日数据"
        echo ""
        return
    fi

    local key name group next_year_loaded=0
    local -A holiday_label
    while IFS=$'\t' read -r key name; do
        [ -n "$key" ] || continue
        [[ "$key" == "$((year+1))-"* ]] && next_year_loaded=1
        # 跳过公司特别假
        case "$name" in 调休*|公司*) continue ;; esac
        # 初一~初七/除夕归类为春节
        case "$name" in 初一|初二|初三|初四|初五|初六|初七|除夕) name="春节" ;; esac

        # 按年份 + 名称分组，避免跨年同名节日（如元旦）被合并
        group="${key:0:4}_${name}"
        holiday_label[$group]="$name"
        if [ -z "${holiday_start[$group]:-}" ] || [[ "$key" < "${holiday_start[$group]}" ]]; then
            holiday_start[$group]="$key"
        fi
        if [ -z "${holiday_end[$group]:-}" ] || [[ "$key" > "${holiday_end[$group]}" ]]; then
            holiday_end[$group]="$key"
        fi
    done < <(printf '%s' "$rows" | jq -r '.[] | [.date, (.name // "")] | @tsv')

    # 按日期排序
    local items=""
    local sorted_holidays
    sorted_holidays=$(for group in "${!holiday_start[@]}"; do
        echo "${holiday_start[$group]}|$group"
    done | sort)

    while IFS='|' read -r start_date group; do
        [ -z "$start_date" ] && continue
        local name="${holiday_label[$group]}"
        local end_date="${holiday_end[$group]}"
        local d
        d=$(calc_days_until "$start_date" "$today_epoch")
        if [ "$d" = "已过" ]; then continue; fi

        # 格式化日期范围
        local start_m start_d end_m end_d date_range
        start_m=$(pc_date_format "$start_date" '%-m')
        start_d=$(pc_date_format "$start_date" '%-d')
        end_m=$(pc_date_format "$end_date" '%-m')
        end_d=$(pc_date_format "$end_date" '%-d')
        if [ "$start_date" = "$end_date" ]; then
            date_range="${start_m}月${start_d}日"
        elif [ "$start_m" = "$end_m" ]; then
            date_range="${start_m}月${start_d}日-${end_d}日"
        else
            date_range="${start_m}月${start_d}日-${end_m}月${end_d}日"
        fi

        items="${items}${name}|${date_range}|${d}\n"
    done <<< "$sorted_holidays"

    # 次年数据尚未更新时，按历法补一行元旦倒计时（1 月 1 日为历法常量，非业务数据）
    if [ "$next_year_loaded" -eq 0 ]; then
        local d
        d=$(calc_days_until "$((year+1))-01-01" "$today_epoch")
        items="${items}元旦|1月1日|${d}\n"
    fi

    echo -e "$items"
}
