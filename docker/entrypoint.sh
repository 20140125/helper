#!/bin/bash
# ======================================
# 容器启动引导（Linux 运行环境）
# ======================================
#
# 功能说明：
#   1. 等待 MySQL 就绪并准备容器内 Node 依赖（避免挂载宿主机 mac 原生模块）
#   2. 按需构建前端产物、清理宿主机遗留的 PID / 锁文件
#   3. 拉起 Web 服务与守护进程，最后把项目自带 watchdog 作为前台保活进程
#
# 说明：本脚本是容器引导阶段，数据库可能尚未就绪，日志统一走 stdout
#       （docker compose logs 可见），不加载写库型 log_utils.sh。
#
# 使用方式：由 docker-compose.yml 的 app 服务调用
#
# 作者：智能提醒系统
# 更新：2026-12-25
# ======================================

# 容器引导日志（stdout，仅用于启动阶段排障）
# 参数：
#   $1 - 日志内容
# 返回：无
log() {
    printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1"
}

# 等待 MySQL 可连接
# 参数：无
# 返回：成功 0 | 超时 1
wait_mysql() {
    local waited=0
    while ! mysqladmin ping -h "${DB_HOST:-mysql}" -P "${DB_PORT:-3306}" \
        -u "${DB_USER:-helper}" -p"${DB_PASSWORD}" --silent >/dev/null 2>&1; do
        waited=$((waited + 1))
        if [ "$waited" -ge 60 ]; then
            log "❌ MySQL 在 60 秒内未就绪，启动中止"
            return 1
        fi
        sleep 1
    done
    log "✅ MySQL 已就绪"
}

# 准备容器内 Node 依赖
# 参数：无
# 返回：成功 0 | 失败 1
prepare_node() {
    if [ ! -x /app/web/node_modules/.bin/ts-node ]; then
        log "📦 安装后端依赖（web/node_modules 为容器卷）"
        (cd /app/web && npm ci --prefer-offline --no-audit --no-fund) || return 1
    fi
    if [ ! -x /app/web/frontend/node_modules/.bin/vite ]; then
        log "📦 安装前端依赖（web/frontend/node_modules 为容器卷）"
        (cd /app/web/frontend && npm ci --prefer-offline --no-audit --no-fund) || return 1
    fi
}

# 按需构建前端产物
# 参数：无
# 返回：成功 0 | 失败 1
prepare_frontend() {
    if [ "${APP_REBUILD_FRONTEND:-0}" = "1" ] || [ ! -f /app/web/public/index.html ]; then
        log "🏗️ 构建前端产物到 web/public"
        (cd /app/web/frontend && npm run build) || return 1
    else
        log "⏭️ 复用已有前端产物（APP_REBUILD_FRONTEND=1 可强制重建）"
    fi
}

# 清理宿主机遗留的运行时 PID / 锁文件
# 参数：无
# 返回：无
clean_runtime_files() {
    rm -f /app/scripts/*.pid /app/scripts/*.lock /app/web/.runtime/*.pid
    log "🧹 已清理遗留 PID / 锁文件"
}

# 等待 9527 端口可用
# 参数：无
# 返回：成功 0 | 超时 1
wait_web() {
    local waited=0
    while ! curl -fsS http://127.0.0.1:9527/ >/dev/null 2>&1; do
        waited=$((waited + 1))
        if [ "$waited" -ge 90 ]; then
            log "❌ Web 服务 90 秒内未就绪，详见 docker compose logs app"
            return 1
        fi
        sleep 1
    done
    log "✅ Web 服务已就绪（http://localhost:9527）"
}

# 采集兜底：错过 01:00 预取窗口（如 VM/容器重启）时按今日批次完整度补跑
# 阈值 20：一次完整 collect_all.sh 约 30 个批次，低于该值说明当天只跑了部分或没跑
# 参数：无
# 返回：无
ensure_daily_external_data() {
    local stats count sources min_batches="${COLLECT_BOOT_MIN_BATCHES:-20}"
    stats=$(MYSQL_PWD="${DB_PASSWORD}" mysql \
        --host="${DB_HOST}" --port="${DB_PORT}" --user="${DB_USER}" --database="${DB_NAME}" \
        --batch --skip-column-names \
        -e "SELECT COUNT(*), COUNT(DISTINCT source) FROM hp_external_batch WHERE fetched_at >= CURDATE();" 2>/dev/null) || stats=''
    count=$(printf '%s' "$stats" | awk '{print $1}')
    sources=$(printf '%s' "$stats" | awk '{print $2}')
    case "${count:-0}" in
        ''|*[!0-9]*) count=0 ;;
    esac
    if [ "$count" -lt "$min_batches" ]; then
        log "🌐 今日采集批次不足（${count} 批 / ${sources:-0} 个来源），后台补跑 collect_all.sh"
        (timeout 900 bash /app/scripts/external_data/collect_all.sh >/dev/null 2>&1 &)
    else
        log "⏭️ 今日已有 ${count} 批 / ${sources} 个来源，跳过补跑"
    fi
}

# 存量库升级补种：按种子补齐运行时配置正文与新增业务表
# 背景：32 号初始化种子只在首次全库初始化时执行，而 CITY_SLUG_MAP / AIR_QUALITY_LEVELS /
#       SKILL_TEXT_LLM_PROMPT 等被 shell 取数脚本直接读库；升级后不补种会静默降级或报错。
# 说明：两个脚本均可重复执行（ON DUPLICATE 只补空值 / CREATE TABLE IF NOT EXISTS），
#       失败只告警不阻断启动，避免数据库抖动导致整个容器起不来。
# 参数：无
# 返回：成功 0 | 任一脚本失败 1
ensure_runtime_data() {
    local seed rc=0
    for seed in /app/sql/config/53_runtime_data.sql /app/sql/ai/50_ai_memory_hits.sql /app/sql/ai/54_ai_chat_shares.sql /app/sql/ai/55_ai_run_trace_source.sql /app/sql/database/56_database_audit_logs.sql; do
        if [ ! -f "$seed" ]; then
            log "⚠️ 运行时补种脚本缺失: ${seed}"
            rc=1
            continue
        fi
        if MYSQL_PWD="${DB_PASSWORD}" mysql \
            --host="${DB_HOST:-mysql}" --port="${DB_PORT:-3306}" \
            --user="${DB_USER:-helper}" --database="${DB_NAME}" \
            < "$seed" 2>/dev/null; then
            log "✅ 运行时数据已核对: $(basename "$seed")"
        else
            log "❌ 运行时数据补齐失败: ${seed}（城市映射 / 空气质量 / 文本排版 / 记忆明细可能不可用）"
            rc=1
        fi
    done
    return "$rc"
}

# 启动全部服务并交由 watchdog 常驻保活
# 参数：无
# 返回：成功 0 | 失败 1
start_stack() {
    log "🚀 启动 Web 服务与启动器"
    bash /app/scripts/start_web.sh start || return 1
    log "🚀 启动提醒守护进程与年度调度器"
    bash /app/scripts/daemon.sh start || return 1
    wait_web || return 1
    ensure_daily_external_data
    log "🔁 交给 watchdog 常驻保活（间隔 ${CHECK_INTERVAL:-30}s）"
    exec bash /app/scripts/watchdog.sh daemon
}

main() {
    log "======================================"
    log "🚀 Helper Linux 运行环境启动"
    log "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log "======================================"
    wait_mysql || exit 1
    ensure_runtime_data || true
    prepare_node || exit 1
    prepare_frontend || exit 1
    clean_runtime_files
    start_stack
    log "======================================"
}

main "$@"
