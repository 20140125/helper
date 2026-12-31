#!/bin/bash
# ======================================
# 提交 / 构建前规范巡检（阻断式）
# ======================================
#
# 功能说明：
#   1. 由 .githooks/pre-commit、web/frontend 的 prebuild 钩子与 CI build 阶段调用
#   2. 依次执行 ESLint、前端类型检查（vue-tsc）与 .codebuddy/skills/helper-web-spec/scripts 下 7 个 check-*.ts
#      （经 web/package.json 的 lint:* / typecheck 别名调用）
#   3. 内层脚本通过 __SPEC_PROGRESS__ 事件上报文件进度，事件行与 npm 命令回显由本脚本吞掉；
#      总进度条按任务落定：每项任务完成只输出一条（9 项等权，11% → 100%），
#      同一任务不会重复出现进度条，终端、IDE 内置终端与 CI 表现一致
#   4. 失败项若实现了 --fix，先自动修一次并复检；仍有需人工修改的问题才以非零码退出
#      （CI 来源只校验不改写；pre-commit 下会把自动修复内容重新暂存，避免提交旧内容）
#
# 说明：本脚本运行在 git 钩子与 npm 生命周期中，数据库可能尚未就绪，
#       日志只走 stdout（钩子输出可见），不加载写库型 log_utils.sh。
#
# 使用方式：
#   bash docker/code-spec-inspect.sh <触发来源>（pre-commit / npm-prebuild / ci / manual）
#
# 作者：智能提醒系统
# 更新：2026-12-31
# ======================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../scripts/project_config.sh"

BAR_WIDTH=20
PROGRESS_EVENT='__SPEC_PROGRESS__'

# 所有输出都稳定落定成行，不使用 \r / 光标控制（IDE 终端会折叠或清掉刷新帧）
print_line() {
    printf '%s\n' "$1"
}

log() {
    print_line "[spec-inspect] $1"
}

# 生成 [████░░░░] 35% 形式的进度条
# 参数：$1 百分比
render_bar() {
    local pct="$1" filled i bar=""
    filled=$((pct * BAR_WIDTH / 100))
    for ((i = 0; i < BAR_WIDTH; i++)); do
        if [ "$i" -lt "$filled" ]; then
            bar="${bar}█"
        else
            bar="${bar}░"
        fi
    done
    printf '[%s] %s%%' "$bar" "$pct"
}

# 单任务完成帧：整轮唯一的总进度条按任务推进，每项任务只落定这一条
# 参数：$1 当前项 $2 总项数 $3 任务名 $4 耗时秒数
finish_task() {
    local idx="$1" total="$2" task="$3" elapsed="$4"
    local pct=$((idx * 100 / total))
    log "$(render_bar "$pct")  ${idx}/${total} ✅ ${task}（${elapsed}s）"
}

# 执行单个巡检任务：吞掉文件级进度事件与 npm 的命令回显（只留脚本输出的问题定位）
# 读循环放在管道末端（子 shell），退出码直接取 PIPESTATUS[0]，避免状态文件竞态
# 参数：$1 任务名；其余参数经 -- 原样追加给 npm run（用于 --fix）
# 返回：任务退出码
run_task() {
    local task="$1" line rc
    shift
    local -a extra=()
    [ "$#" -gt 0 ] && extra=(-- "$@")
    (cd "${ROOT_DIR}/web" && SPEC_INSPECT=1 npm run "$task" "${extra[@]}") 2>&1 |
        while IFS= read -r line; do
            case "$line" in
                "${PROGRESS_EVENT} "*|"> "*|"") ;;
                *) print_line "$line" ;;
            esac
        done
    rc=${PIPESTATUS[0]}
    return "$rc"
}

# ESLint + helper-web-spec 的全套巡检别名，顺序按「快 → 慢」排列；
# 失败项先尝试 --fix 与复检，复检仍失败才停止
INSPECT_TASKS=(
    lint
    lint:style
    lint:timer
    lint:route
    lint:import-order
    lint:model-service
    lint:a11y
    typecheck
    lint:unused
)

# 真正实现了写文件的巡检项（见 SKILL.md「--fix 支持现状」）；其余项失败只能人工修
FIXABLE_TASKS=(lint:route lint:import-order lint:unused lint:unused:changed)

is_fixable() {
    local task="$1" t
    for t in "${FIXABLE_TASKS[@]}"; do
        [ "$t" = "$task" ] && return 0
    done
    return 1
}

# 失败项自动修复：跑一次 --fix → 复检原任务 → 仍失败才交给人工
# CI 只校验不改写；pre-commit 下把本轮修复重新 git add，避免提交里仍是修复前的内容
# 参数：$1 任务名 $2 触发来源
# 返回：0=已自动修复且复检通过
try_auto_fix() {
    local task="$1" source="$2"
    is_fixable "$task" || return 1
    [ "$source" = "ci" ] && return 1

    log "🔧 ${task} 检查未通过，自动执行一次 --fix ..."
    local -a before=() after=() to_add=()
    local -A seen=()
    local f
    if [ "$source" = "pre-commit" ]; then
        mapfile -d '' -t before < <(git -C "$ROOT_DIR" -c core.quotePath=false diff --name-only -z)
        for f in "${before[@]}"; do seen["$f"]=1; done
    fi

    # --fix 即使返回非零也可能是「部分修好、个别需手动处理」，一律再复检确认
    if ! run_task "$task" --fix; then
        log "ℹ️  ${task} 的 --fix 未全部修复，继续复检确认"
    fi

    # 只重新暂存本轮 --fix 改到的、本来已被跟踪的文件；不碰其它未暂存改动与未跟踪文件
    if [ "$source" = "pre-commit" ]; then
        mapfile -d '' -t after < <(git -C "$ROOT_DIR" -c core.quotePath=false diff --name-only -z)
        for f in "${after[@]}"; do
            [ -n "${seen[$f]:-}" ] && continue
            git -C "$ROOT_DIR" ls-files --error-unmatch -- "$f" >/dev/null 2>&1 || continue
            to_add+=("$f")
        done
        if [ "${#to_add[@]}" -gt 0 ]; then
            git -C "$ROOT_DIR" add -- "${to_add[@]}"
            log "🔄 已重新暂存自动修复的 ${#to_add[@]} 个文件"
        fi
    fi

    if run_task "$task"; then
        log "✅ ${task} 已自动修复，复检通过"
        return 0
    fi
    log "⚠️  ${task} 自动修复后仍有需人工处理的问题"
    return 1
}

# 执行规范巡检
# 参数：
#   $1 - 触发来源（pre-commit / npm-prebuild / ci / manual）
# 返回：通过 0 | 未通过 1
run_inspection() {
    local source="${1:-manual}"
    log "======================================"
    log "🔍 规范巡检（${source}）"

    # CI 下钩子跳过，由流水线以 ci 来源显式跑一次
    if [ -n "${CI:-}" ] && [ "$source" != "ci" ]; then
        log "⏭️ CI 环境由流水线显式巡检，钩子跳过"
        log "======================================"
        return 0
    fi

    if [ ! -d "${ROOT_DIR}/web/node_modules" ]; then
        log "❌ 未安装依赖，先执行 cd web && npm ci"
        log "======================================"
        return 1
    fi

    # typecheck 走 web/frontend 的 vue-tsc，前端依赖单独安装
    if [ ! -x "${ROOT_DIR}/web/frontend/node_modules/.bin/vue-tsc" ]; then
        log "❌ 未安装前端依赖（缺 vue-tsc），先执行 cd web/frontend && npm ci"
        log "======================================"
        return 1
    fi

    # 提交前 / 构建前只跑 git 变更文件（最耗时的 AST 检查）；CI 保持全量避免漏检
    if [ "$source" != "ci" ]; then
        INSPECT_TASKS[$(( ${#INSPECT_TASKS[@]} - 1 ))]="lint:unused:changed"
    fi

    local total=${#INSPECT_TASKS[@]} idx=0 started
    log "共 ${total} 项巡检：${INSPECT_TASKS[*]}"
    for task in "${INSPECT_TASKS[@]}"; do
        idx=$((idx + 1))
        started=$(date +%s)
        if ! run_task "$task"; then
            if ! try_auto_fix "$task" "$source"; then
                log "❌ 规范巡检未通过（${task}，第 ${idx}/${total} 项），已阻止${source}；剩余问题见上方 文件:行"
                log "======================================"
                return 1
            fi
        fi
        finish_task "$idx" "$total" "$task" "$(( $(date +%s) - started ))"
    done

    log "✅ 规范巡检通过"
    log "======================================"
    return 0
}

run_inspection "$@"
