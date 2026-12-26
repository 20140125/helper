#!/bin/bash

# ======================================
# 真实黄历获取脚本
# ======================================
#
# 功能说明：
#   1. 调用聚合数据老黄历API获取当日黄历信息（宜忌/五行/吉凶神）
#   2. 调用聚合数据万年历【当日】API 获取阳历+农历+节日（calendar_day）
#   3. 调用聚合数据万年历【当月】API 批量获取整月阳农对照（calendar_month）
#   4. 原始数据交 hp_external_batch / hp_external_item（分类表已下线）
#
# 数据来源：
#   - 聚合数据老黄历API
#   - API密钥：.env 中的 JUHE_ALMANAC_KEY
#
# 使用方式：
#   bash fetch_real_almanac.sh                           # 今天的黄历（老黄历）
#   bash fetch_real_almanac.sh show                      # 同上
#   bash fetch_real_almanac.sh show 2026-03-10           # 指定日期黄历
#   bash fetch_real_almanac.sh calendar_day              # 今日万年历（阳历+农历+节日）
#   bash fetch_real_almanac.sh calendar_day 2026-03-10   # 指定日期万年历
#   bash fetch_real_almanac.sh calendar_month            # 本月整月万年历
#   bash fetch_real_almanac.sh calendar_month 2026-03    # 指定月份整月万年历
#   bash fetch_real_almanac.sh collect                   # 定时抓取：3 个接口写入 hp_external_*
#
# 作者：智能提醒系统
# 更新：2026-11-28
# ======================================

# 获取脚本所在目录，加载项目路径配置
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/project_config.sh"

# 加载统一配置（包含 TZ 和 API Keys）
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null || true

# 日志来源标识配置（不创建文件）
LOG_FILE="fetch_real_almanac.log"

# 引入统一日志工具
source "${PROJECT_DIR}/log_utils.sh"

# 外部数据源切换：不再引入 api_archive.sh / cached_curl 归档链路。
# 子模块自包含 json_get_* 轻量解析，读写统一走 external_data/store.sh。

# 老黄历用 JUHE_ALMANAC_KEY；万年历 calendar/day、calendar/month 是聚合数据的独立接口，
# 需单独申请 KEY（用老黄历 KEY 会返回 error_code=10001「错误的请求KEY」）。
# 在系统配置页配置 JUHE_CALENDAR_API_KEY 后，下面两个 channel 会自动纳入采集。
JUHE_ALMANAC_API_KEY="${JUHE_ALMANAC_KEY:-}"
JUHE_CALENDAR_API_KEY="${JUHE_CALENDAR_API_KEY:-}"

# ======================================
# 加载子模块（规范：主脚本+同名子目录）
# ======================================
source "${SCRIPT_DIR}/fetch_real_almanac/main_api.sh"
source "${SCRIPT_DIR}/fetch_real_almanac/calendar_day.sh"
source "${SCRIPT_DIR}/fetch_real_almanac/calendar_month.sh"

# 主入口
main() {
    log_info "======================================"
    log_info "🚀 真实黄历获取脚本启动"
    log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    local action="${1:-show}"
    local date_arg="${2:-}"
    log_info "🎯 动作: ${action}, 日期参数: ${date_arg:-<默认>}"

    case "$action" in
        collect)
            # 定时抓取：3 个 almanac 子源逐个写库（source=almanac，channel 区分），
            # 单个失败不中断其余，最后统一汇报
            local ok=0 fail=0 skip=0 out
            local subs=(collect_laohuangli)
            # 未申请万年历接口 KEY 时跳过两个 channel，不把上游授权问题记成采集失败
            if [ -n "$JUHE_CALENDAR_API_KEY" ]; then
                subs+=(collect_calendar_day collect_calendar_month)
            else
                skip=2
                log_info "未配置 JUHE_CALENDAR_API_KEY，跳过 calendar_day / calendar_month（万年历接口需单独申请 KEY）"
            fi
            # collect 分支统一开启全字段写入；3 个子模块独立 collect 时也各自设置
            export FULL_FIELDS=1
            for sub in "${subs[@]}"; do
                if out="$($sub)"; then
                    log_success "[${sub}] ${out:-成功}"
                    ok=$((ok + 1))
                else
                    log_error "[${sub}] 抓取失败"
                    fail=$((fail + 1))
                fi
            done
            printf 'source=almanac channels_ok=%s channels_fail=%s channels_skip=%s\n' "$ok" "$fail" "$skip"
            log_info "======================================"
            [ "$fail" -eq 0 ] && exit 0 || exit 1
            ;;
        show|message)
            local target="${date_arg:-$(date +%Y%m%d)}"
            if get_real_almanac "$target"; then
                log_success "脚本执行完成"
                log_info "======================================"
                exit 0
            else
                log_error "脚本执行失败"
                log_info "======================================"
                exit 1
            fi
            ;;
        calendar_day)
            if get_calendar_day "$date_arg"; then
                log_success "脚本执行完成"
                log_info "======================================"
                exit 0
            else
                log_error "脚本执行失败"
                log_info "======================================"
                exit 1
            fi
            ;;
        calendar_month)
            if get_calendar_month "$date_arg"; then
                log_success "脚本执行完成"
                log_info "======================================"
                exit 0
            else
                log_error "脚本执行失败"
                log_info "======================================"
                exit 1
            fi
            ;;
        *)
            log_error "用法: $0 {show|message|calendar_day|calendar_month|collect} [日期|月份]"
            log_info "======================================"
            exit 1
            ;;
    esac
}

main "$@"
