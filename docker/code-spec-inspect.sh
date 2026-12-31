#!/bin/bash
# ======================================
# 提交 / 构建前规范巡检（阻断式）
# ======================================
#
# 功能说明：
#   1. 由 .githooks/pre-commit 与 web/frontend 的 prebuild 钩子调用
#   2. 依次执行 npm run lint（ESLint）与 npm run lint:style（字段级写法 / JSDoc）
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

    if ! (cd "${ROOT_DIR}/web" && npm run lint && npm run lint:style); then
        log "❌ 规范巡检未通过，已阻止${source}"
        log "   修复：cd web && npm run lint:fix（ESLint）；字段级写法按 references/11 手工修正"
        log "======================================"
        return 1
    fi

    log "✅ 规范巡检通过"
    log "======================================"
    return 0
}

run_inspection "$@"
