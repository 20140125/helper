#!/bin/bash
# ======================================
# 提交 / 构建前规范巡检（阻断式）
# ======================================
#
# 功能说明：
#   1. 由 .githooks/pre-commit 与 web/frontend 的 prebuild 钩子调用
#   2. 依次执行 ESLint 与 .codebuddy/skills/helper-web-spec/scripts 下 7 个 check-*.ts
#      （经 web/package.json 的 lint:* 别名调用）
#   3. 任一失败即以非零码退出，阻止提交 / 构建；CI 由流水线显式巡检，钩子跳过
#
# 说明：本脚本运行在 git 钩子与 npm 生命周期中，数据库可能尚未就绪，
#       日志只走 stdout（钩子输出可见），不加载写库型 log_utils.sh。
#
# 使用方式：
#   bash docker/code-spec-inspect.sh <触发来源>
#
# 作者：智能提醒系统
# 更新：2026-12-31
# ======================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../scripts/project_config.sh"

# 钩子日志（stdout）
# 参数：
#   $1 - 日志内容
# 返回：无
log() {
    printf '[spec-inspect] %s\n' "$1"
}

# 任务级进度条（8 格）
# 参数：
#   $1 - 当前项
#   $2 - 总项数
# 返回：输出 [██░░░░░░] 形式的进度条
progress_bar() {
    local current="$1" total="$2" width=8 filled i bar=""
    filled=$((current * width / total))
    for ((i = 0; i < width; i++)); do
        if [ "$i" -lt "$filled" ]; then
            bar="${bar}█"
        else
            bar="${bar}░"
        fi
    done
    printf '[%s]' "$bar"
}

# ESLint + helper-web-spec 的全套巡检别名，顺序按「快 → 慢」排列，失败即停止
INSPECT_TASKS=(
    lint
    lint:style
    lint:timer
    lint:route
    lint:import-order
    lint:model-service
    lint:a11y
    lint:unused
)

# 执行规范巡检
# 参数：
#   $1 - 触发来源（pre-commit / prebuild / manual）
# 返回：通过 0 | 未通过 1
run_inspection() {
    local source="${1:-manual}"
    log "======================================"
    log "🔍 规范巡检（${source}）"

    if [ -n "${CI:-}" ]; then
        log "⏭️ CI 环境由流水线显式巡检，钩子跳过"
        log "======================================"
        return 0
    fi

    if [ ! -d "${ROOT_DIR}/web/node_modules" ]; then
        log "❌ 未安装依赖，先执行 cd web && npm ci"
        log "======================================"
        return 1
    fi

    local total=${#INSPECT_TASKS[@]} idx=0 started bar
    log "共 ${total} 项巡检：${INSPECT_TASKS[*]}"
    for task in "${INSPECT_TASKS[@]}"; do
        idx=$((idx + 1))
        bar="$(progress_bar "$idx" "$total")"
        started=$(date +%s)
        log "${bar} ${idx}/${total} ▶ ${task}"
        if ! (cd "${ROOT_DIR}/web" && npm run "$task"); then
            log "${bar} ❌ 规范巡检未通过（${task}，第 ${idx}/${total} 项），已阻止${source}"
            log "   修复：cd web && npm run lint:fix（ESLint）；巡检脚本按 references/12 的 --fix / 手工修正"
            log "======================================"
            return 1
        fi
        log "${bar} ${idx}/${total} ✅ ${task}（$(( $(date +%s) - started ))s）"
    done

    log "✅ 规范巡检通过"
    log "======================================"
    return 0
}

run_inspection "$@"
