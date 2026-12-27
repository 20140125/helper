#!/bin/bash

# ======================================
# 外部数据定时抓取入口（全部数据源）
# ======================================
#
# 功能说明：
#   1. 遍历调用各数据源脚本的 collect 模式：直接抓接口 → 最终结果写入
#      hp_external_batch / hp_external_item，不再写 api_responses 归档。
#   2. COLLECTORS 每项为 "source_key|相对 PROJECT_DIR 的脚本路径"，
#      支持 tools/ 之外的脚本（fetch_real_*.sh、card_utils/quote.sh 等）。
#   3. 单个脚本失败不中断整体，逐个记录日志，最后打印成功 / 失败计数。
#   4. 由 daily_data_manager/prefetch.sh 在预取流程末尾调用（也可 cron / 手工触发）。
#
# 覆盖的 source：
#   tencent_hot / weibo_hot / bilibili_hot / douyin_hot / iqiyi_hot / steam_hot
#   crypto_price / earthquake / wallpaper / holidays / air_quality / ent_news / intl_news
#   weather / history_today / almanac / horoscope / daily_word
#   exchange_rate / github_trending / toutiaohot / ai_news / oil_price
# 说明：holidays 一年只抓一次，由 tools/holiday_nager.sh 的年度闸门判断（当年已有批次即跳过）；
#       finance（腾讯行情）不走凌晨预取：由 A 股大盘推送（09:30 / 15:00）出卡片前
#       调 collect_finance 入库，避免 01:00 的过期价格被推送读到。
#       horoscope 由 fetch_real_horoscope/period.sh 的周期闸门控制：日 / 周 / 月运星座按
#       当天日期判定，year 年运覆盖 12 星座；today/tomorrow 每天、week 每周、month 每月、
#       year 每年，本周期已采集则跳过；
#       collect 结束还会按 (channel, 周期) 去重，只保留最新批次。
#       history_today_card.sh / almanac_card.sh 与三个 fetch_real_almanac 子模块、
#       fetch_real_horoscope/fetcher.sh 也各自支持 collect，但读的是同一 source / channel，
#       已由上面的 canonical collector 覆盖，故不重复排进定时任务，避免重复请求接口。
#
# 使用方式：
#   bash scripts/external_data/collect_all.sh
#
# 作者：智能提醒系统
# 更新：2026-12-24（finance 改由推送时抓取，不再凌晨预取）
# ======================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../project_config.sh"
# 与项目其它脚本一致：cron 由 systemd/UTC 启动时显式切回项目时区
export TZ=Asia/Shanghai
LOG_FILE="external_data.log"
source "${PROJECT_DIR}/log_utils.sh"

# 每项：日志标签（通常就是 source key）| 相对 ${PROJECT_DIR} 的脚本路径
COLLECTORS=(
    # 6 个热搜榜单
    "tencent_hot|tools/tencent_hot.sh"
    "weibo_hot|tools/weibo_hot.sh"
    "bilibili_hot|tools/bilibili_hot.sh"
    "douyin_hot|tools/douyin_hot.sh"
    "iqiyi_hot|tools/iqiyi_hot.sh"
    "steam_hot|tools/steam_hot.sh"
    # 卡片类数据源
    "crypto_price|tools/crypto_price.sh"
    "earthquake|tools/earthquake.sh"
    "wallpaper|tools/daily_wallpaper.sh"
    "holidays|tools/holiday_nager.sh"
    "air_quality|tools/air_quality.sh"
    "ent_news|tools/ent_news.sh"
    "intl_news|tools/intl_news.sh"
    "daily_word|tools/daily_word.sh"
    "exchange_rate|tools/exchange_rate.sh"
    "github_trending|tools/github_trending.sh"
    # 非 tools/ 目录的数据源
    "weather|fetch_real_weather.sh"
    "history_today|history_today.sh"
    "almanac|fetch_real_almanac.sh"
    "horoscope|fetch_real_horoscope.sh"
    # 今日头条热榜（脚本与本入口同目录，不属卡片脚本）
    "toutiaohot|external_data/toutiao_hot.sh"
    # 卡片脚本自带 collect 模式：只写结构化表，不渲染卡片
    "ai_news|tools/ai_news_card_gen.sh"
    "oil_price|tools/oil_price_card_gen.sh"
    # finance（腾讯行情）已移到 A 股大盘推送时抓取，见 tools/stock_market.sh
)

# -----------------------------------------
# 逐个调用 collect 模式，失败只计数不中断
# 返回：全部成功 0；有任一失败 1（脚本仍会打完计数再退出）
# -----------------------------------------
run_collectors() {
    local entry name relpath script output rc ok=0 fail=0
    for entry in "${COLLECTORS[@]}"; do
        IFS='|' read -r name relpath <<< "$entry"
        script="${PROJECT_DIR}/${relpath}"
        if [ ! -f "$script" ]; then
            log_warning "[${name}] collect 脚本不存在，跳过: ${script}"
            fail=$((fail + 1))
            continue
        fi
        # 2>&1 合并后由 log_* 统一落到 stderr + hp_run_logs，stdout 只留最后一行计数
        if output="$(bash "$script" collect 2>&1)"; then
            log_success "[${name}] collect 成功: ${output:-（无输出）}"
            ok=$((ok + 1))
        else
            rc=$?
            log_error "[${name}] collect 失败 (exit ${rc}): ${output:-（无输出）}"
            fail=$((fail + 1))
        fi
    done
    printf '外部数据抓取完成：成功 %d / 失败 %d（共 %d）\n' "$ok" "$fail" "${#COLLECTORS[@]}"
    log_success "外部数据抓取完成：成功 ${ok} / 失败 ${fail}（共 ${#COLLECTORS[@]}）"
    [ "$fail" -eq 0 ]
}

main() {
    log_info "======================================"
    log_info "🚀 外部数据定时抓取启动"
    log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    local rc=0
    if ! run_collectors; then rc=1; fi
    if [ "$rc" -eq 0 ]; then
        log_success "脚本执行完成"
    else
        log_warning "脚本执行完成（部分数据源抓取失败，详见上方日志）"
    fi
    log_info "======================================"
    return "$rc"
}

main "$@"
