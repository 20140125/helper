#!/bin/bash

# ======================================
# 真实星座运势获取脚本
# ======================================
#
# 功能说明：
#   1. 调用聚合数据API获取星座运势（免费 key 支持 today/tomorrow/week/month/year 共 5 档）
#   2. 日 / 周 / 月运按当前日期所属星座自动判定，年运覆盖 12 星座；采集按周期闸门
#      去重并在采集后收敛存量批次（today/tomorrow 每天、week 每周、month 每月、year 每年）
#   3. 返回综合、爱情、事业、财运、健康等多维度运势
#   4. 原始数据交 hp_external_batch / hp_external_item（分类表已下线）
#
# 数据来源：
#   - 聚合数据星座运势API  http://web.juhe.cn/constellation/getAll
#   - API密钥：.env 中的 JUHE_HOROSCOPE_KEY
#
# 使用方式：
#   bash fetch_real_horoscope.sh                            # 今日（默认）
#   bash fetch_real_horoscope.sh show 水瓶座                 # 今日指定星座
#   bash fetch_real_horoscope.sh show 水瓶座 tomorrow        # 明日
#   bash fetch_real_horoscope.sh show 水瓶座 week            # 本周
#   bash fetch_real_horoscope.sh show 水瓶座 month           # 本月
#   bash fetch_real_horoscope.sh show 水瓶座 year            # 今年
#   bash fetch_real_horoscope.sh collect                    # 定时抓取写入 hp_external_*（日/周/月按当天星座，年运覆盖 12 星座）
#   bash fetch_real_horoscope.sh prune                      # 周期去重：每周期只保留最新批次
#
# 作者：智能提醒系统
# 更新：2026-12-25
# ======================================

# 获取脚本所在目录，加载项目路径配置
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/project_config.sh"

# 加载统一配置（包含 TZ 和 API Keys）
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null || true

# 日志来源标识配置（不创建文件）
LOG_FILE="fetch_real_horoscope.log"

# 引入统一日志工具
source "${PROJECT_DIR}/log_utils.sh"

# 外部数据源切换：不再引入 api_archive.sh / cache_db.sh 归档链路。
# fetcher.sh 自包含 json_get_* 轻量解析，读写统一走 external_data/store.sh。

# 自动判断当前日期的星座
if [ -f "${PROJECT_DIR}/get_zodiac_sign.sh" ]; then
    DEFAULT_ZODIAC=$(bash "${PROJECT_DIR}/get_zodiac_sign.sh" 2>/dev/null || printf '摩羯座')
else
    DEFAULT_ZODIAC="摩羯座"
fi

# 星座配置（如果未配置则使用自动判断的星座）
ZODIAC_SIGN="${ZODIAC_SIGN:-$DEFAULT_ZODIAC}"

# 聚合数据API配置
JUHE_API_KEY="${JUHE_HOROSCOPE_KEY:-}"  # 在 .env 中配置 JUHE_HOROSCOPE_KEY

# ======================================
# 加载子模块（规范：主脚本+同名子目录）
# ======================================
source "${SCRIPT_DIR}/fetch_real_horoscope/renderer.sh"
source "${SCRIPT_DIR}/fetch_real_horoscope/fetcher.sh"
source "${SCRIPT_DIR}/fetch_real_horoscope/period.sh"

# 主入口
# 用法:
#   bash fetch_real_horoscope.sh                      # 默认星座今日运势
#   bash fetch_real_horoscope.sh show 天秤座           # 指定星座今日运势
#   bash fetch_real_horoscope.sh show 天秤座 week     # 指定星座本周运势
#   bash fetch_real_horoscope.sh show 天秤座 month    # 指定星座本月运势
#   bash fetch_real_horoscope.sh show 天秤座 year     # 指定星座今年运势
#   bash fetch_real_horoscope.sh show 天秤座 tomorrow # 指定星座明日运势
main() {
    log_info "======================================"
    log_info "🚀 真实星座运势获取脚本启动"
    log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    local action="${1:-show}"
    # keyword_map.sh 里周期类关键字用 `_` 占位表示「默认星座」；
    # 不透传，否则会把 `_` 当星座名请求 API 并写出 api_responses/horoscope__.json
    local zodiac_arg="${2:-$ZODIAC_SIGN}"
    if [ "$zodiac_arg" = "_" ]; then
        zodiac_arg="$ZODIAC_SIGN"
    fi
    local type_arg="${3:-today}"
    log_info "🎯 动作: ${action}, 星座: ${zodiac_arg}, 周期: ${type_arg}（默认星座: ${DEFAULT_ZODIAC}）"

    case "$action" in
        collect)
            # 定时抓取：日 / 周 / 月运按当天日期判定的星座（每天 / 每周 / 每月），
            # 年运每年覆盖 12 星座各一条；按周期闸门去重，单个失败不中断
            local ok=0 fail=0 skip=0 period zodiac out targets
            # collect 分支统一开启全字段写入；fetcher.sh 独立 collect 时也自行设置
            export FULL_FIELDS=1
            for period in today tomorrow week month year; do
                if [ "$period" = "year" ]; then
                    targets=("${HOROSCOPE_ZODIACS[@]}")
                else
                    targets=("$zodiac_arg")
                fi
                for zodiac in "${targets[@]}"; do
                    if _horoscope_collected_in_period "$zodiac" "$period"; then
                        log_info "[${period}/${zodiac}] 本周期已采集，跳过（channel=$(_horoscope_channel "$zodiac" "$period")）"
                        skip=$((skip + 1))
                        continue
                    fi
                    if out="$(collect_horoscope "$zodiac" "$period")"; then
                        log_success "[${period}/${zodiac}] ${out:-成功}"
                        ok=$((ok + 1))
                    else
                        log_error "[${period}/${zodiac}] 星座运势抓取失败"
                        fail=$((fail + 1))
                    fi
                done
            done
            # 采集后收敛存量数据：同一 (channel, 周期) 只保留最新批次，失败只警告
            local pruned=0
            if ! pruned="$(_horoscope_prune_period_batches)"; then
                log_warning "星座运势周期去重失败（不影响本次采集结果）"
                pruned=0
            fi
            printf 'source=horoscope channels_ok=%s channels_fail=%s channels_skip=%s pruned=%s\n' "$ok" "$fail" "$skip" "$pruned"
            log_info "======================================"
            [ "$fail" -eq 0 ] && exit 0 || exit 1
            ;;
        prune)
            # 手工触发周期去重（不改星座、不请求接口）
            local pruned
            if ! pruned="$(_horoscope_prune_period_batches)"; then
                log_error "星座运势周期去重失败"
                log_info "======================================"
                exit 1
            fi
            log_success "星座运势周期去重完成（删除 ${pruned} 个冗余批次）"
            printf 'source=horoscope pruned=%s\n' "$pruned"
            log_info "======================================"
            exit 0
            ;;
        show|message)
            if get_real_horoscope "$zodiac_arg" "$type_arg"; then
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
            log_error "用法: $0 {show|message|collect|prune} [星座名] [today|tomorrow|week|month|year]"
            log_info "======================================"
            exit 1
            ;;
    esac
}

main "$@"
