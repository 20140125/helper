#!/bin/bash
# ======================================
# 提交 / 构建前规范巡检（阻断式）
# ======================================
#
# 功能说明：
#   1. 由 .githooks/pre-commit、web/frontend 的 prebuild 钩子与 CI build 阶段调用
#   2. 依次执行 ESLint 与 .codebuddy/skills/helper-web-spec/scripts 下 7 个 check-*.ts
#      （经 web/package.json 的 lint:* 别名调用）
#   3. 内层脚本通过 __SPEC_PROGRESS__ 事件上报文件进度，本脚本统一渲染一条总进度条：
#      8 项任务等权 + 当前任务的文件进度折算百分比，TTY 下原地刷新，非 TTY 下按 10% 采样打印
#   4. 任一失败即以非零码退出，阻止提交 / 构建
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

# TTY 且非 CI 时才原地刷新进度条
INTERACTIVE=0
if [ -t 1 ] && [ -z "${CI:-}" ]; then
    INTERACTIVE=1
fi
PROGRESS_ACTIVE=0
BAR_WIDTH=20
PROGRESS_EVENT='__SPEC_PROGRESS__'

log() {
    if [ "$INTERACTIVE" -eq 1 ] && [ "$PROGRESS_ACTIVE" -eq 1 ]; then
        clear_line
    fi
    printf '[spec-inspect] %s\n' "$1"
}

# 清掉当前进度条行（TTY）
clear_line() {
    if [ "$INTERACTIVE" -eq 1 ]; then
        printf '\r\033[K'
    fi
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

# 渲染总进度条（在 run_task 的管道子 shell 中调用，状态变量只在子 shell 内有效）
# 参数：$1 当前项 $2 总项数 $3 当前任务已审查 $4 当前任务总数 $5 任务名 $6 当前文件
draw_progress() {
    local idx="$1" total="$2" cur="$3" tot="$4" task="$5" file="$6"
    local pct line
    [ "$tot" -le 0 ] && tot=1
    pct=$(( ((idx - 1) * 100 + cur * 100 / tot) / total ))
    [ "$pct" -gt 100 ] && pct=100
    line="[spec-inspect] $(render_bar "$pct")  ${idx}/${total} ▶ ${task}  ${cur}/${tot} ${file}"

    if [ "$INTERACTIVE" -eq 1 ]; then
        printf '\r\033[K%s' "$line"
        LAST_LINE="$line"
    elif [ "$pct" -ge "$((LAST_PCT + 10))" ] || [ "$pct" -eq 100 ]; then
        printf '%s\n' "$line"
        LAST_PCT=$((pct / 10 * 10))
    fi
}

# 单任务完成帧（父 shell 调用）
# 参数：$1 当前项 $2 总项数 $3 任务名 $4 耗时秒数
finish_task() {
    local idx="$1" total="$2" task="$3" elapsed="$4"
    local pct=$((idx * 100 / total)) line
    line="[spec-inspect] $(render_bar "$pct")  ${idx}/${total} ✅ ${task}（${elapsed}s）"
    if [ "$INTERACTIVE" -eq 1 ]; then
        printf '\r\033[K%s' "$line"
    else
        printf '%s\n' "$line"
    fi
}

# 执行单个巡检任务：把进度事件转成总进度条，其余行原样输出
# 参数：$1 任务名 $2 当前项 $3 总项数
# 返回：任务退出码
run_task() {
    local task="$1" idx="$2" total="$3"
    (cd "${ROOT_DIR}/web" && SPEC_INSPECT=1 npm run "$task") 2>&1 |
        while IFS= read -r line; do
            case "$line" in
                "${PROGRESS_EVENT} "*)
                    local rest cur tot file
                    rest="${line#"${PROGRESS_EVENT}" }"
                    cur="${rest%% *}"
                    rest="${rest#* }"
                    tot="${rest%% *}"
                    file="${rest#* }"
                    draw_progress "$idx" "$total" "$cur" "$tot" "$task" "$file"
                    ;;
                *)
                    clear_line
                    printf '%s\n' "$line"
                    if [ "$INTERACTIVE" -eq 1 ] && [ -n "${LAST_LINE:-}" ]; then
                        printf '\r\033[K%s' "$LAST_LINE"
                    fi
                    ;;
            esac
        done
    return "${PIPESTATUS[0]}"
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

    # 提交前 / 构建前只跑 git 变更文件（最耗时的 AST 检查）；CI 保持全量避免漏检
    if [ "$source" != "ci" ]; then
        INSPECT_TASKS[$(( ${#INSPECT_TASKS[@]} - 1 ))]="lint:unused:changed"
    fi

    local total=${#INSPECT_TASKS[@]} idx=0 started
    log "共 ${total} 项巡检：${INSPECT_TASKS[*]}"
    PROGRESS_ACTIVE=1
    for task in "${INSPECT_TASKS[@]}"; do
        idx=$((idx + 1))
        started=$(date +%s)
        if ! run_task "$task" "$idx" "$total"; then
            PROGRESS_ACTIVE=0
            clear_line
            log "❌ 规范巡检未通过（${task}，第 ${idx}/${total} 项），已阻止${source}"
            log "   修复：cd web && npm run lint:fix（ESLint）；巡检脚本按 references/12 的 --fix / 手工修正"
            log "======================================"
            return 1
        fi
        finish_task "$idx" "$total" "$task" "$(( $(date +%s) - started ))"
    done

    PROGRESS_ACTIVE=0
    if [ "$INTERACTIVE" -eq 1 ]; then
        printf '\n'
    fi
    log "✅ 规范巡检通过"
    log "======================================"
    return 0
}

run_inspection "$@"
