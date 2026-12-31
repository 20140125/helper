#!/bin/bash
# ======================================
# 安装提交前规范巡检钩子
# ======================================
#
# 功能说明：
#   1. 把仓库级 core.hooksPath 指向版本库内的 .githooks/（不覆盖其它仓库）
#   2. 若此前继承了平台级 hooksPath，拷贝其已有钩子到 .githooks/ 保留原能力
#   3. clone 到新目录后执行一次即可，无需全局配置
#
# 使用方式：
#   bash docker/install-git-hooks.sh
#
# 作者：智能提醒系统
# 更新：2026-12-31
# ======================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../scripts/project_config.sh"

log() {
    printf '[install-hooks] %s\n' "$1"
}

# 解析继承的 hooksPath 为绝对路径
# 参数：
#   $1 - hooksPath 原值
# 返回：输出绝对路径；无法解析时输出空
resolve_hooks_path() {
    local raw="$1"
    case "$raw" in
        '~'*) printf '%s' "${HOME}${raw#\~}" ;;
        /*) printf '%s' "$raw" ;;
        *) printf '%s' "${ROOT_DIR}/${raw}" ;;
    esac
}

# 拷贝继承钩子，避免设置 core.hooksPath 后丢失平台能力
# 参数：
#   $1 - 继承的 hooks 目录
# 返回：无
inherit_hooks() {
    local inherited="$1" hook name
    for hook in "$inherited"/*; do
        [ -f "$hook" ] || continue
        name="$(basename "$hook")"
        if [ -e "${HOOKS_DIR}/${name}" ]; then
            continue
        fi
        cp -p "$hook" "${HOOKS_DIR}/${name}"
        log "✅ 保留原有钩子: ${name}"
    done
}

HOOKS_DIR="${ROOT_DIR}/.githooks"
INHERITED="$(git -C "$ROOT_DIR" config --get core.hooksPath 2>/dev/null || printf '')"

main() {
    if [ ! -f "${HOOKS_DIR}/pre-commit" ]; then
        log "❌ 缺少 ${HOOKS_DIR}/pre-commit"
        return 1
    fi

    if [ -n "$INHERITED" ] && [ "$INHERITED" != ".githooks" ]; then
        inherit_hooks "$(resolve_hooks_path "$INHERITED")"
    fi

    chmod +x "${HOOKS_DIR}"/*
    git -C "$ROOT_DIR" config --local core.hooksPath .githooks
    log "✅ core.hooksPath 已指向 .githooks，提交前规范巡检生效"
    log "   自检：bash docker/code-spec-inspect.sh manual"
    return 0
}

main "$@"
