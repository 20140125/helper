#!/bin/bash
# ======================================
# 本机域名访问设置（helper.com 系列）
# ======================================
#
# 功能说明：
#   1. 幂等写入 /etc/hosts 的域名块（带标记，可随时回滚）
#   2. 把域名加入 macOS 系统代理绕过列表，避免浏览器经代理绕过 hosts
#   3. 检查域名解析、代理绕过与各服务可达性，给出明确状态
#   4. 移除域名块与代理绕过条目，恢复原状
#
# 使用方式：
#   bash docker/setup-domain.sh status    # 查看状态（默认，不改系统）
#   bash docker/setup-domain.sh apply     # 写入/更新 hosts + 代理绕过（自动提权）
#   bash docker/setup-domain.sh remove    # 移除 hosts 块（自动提权）
#
# 作者：智能提醒系统
# 更新：2026-12-27
# ======================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../scripts/project_config.sh"
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null
LOG_FILE="setup-domain.log"
source "${PROJECT_DIR}/log_utils.sh"

HOSTS_FILE="/etc/hosts"
BEGIN_MARK="# >>> helper local domains (managed by docker/setup-domain.sh) >>>"
END_MARK="# <<< helper local domains <<<"
DOMAINS=(helper.com www.helper.com dev.helper.com panel.helper.com db.helper.com)
PROXY_BYPASS=(helper.com '*.helper.com')

# 输出 hosts 域名块（数据通道，不写日志）
# 返回：stdout 为完整文本块
hosts_block() {
    printf '%s\n' "$BEGIN_MARK"
    local domain
    for domain in "${DOMAINS[@]}"; do
        printf '127.0.0.1 %s\n' "$domain"
    done
    printf '%s\n' "$END_MARK"
}

# 去掉已有标记块，结果写入目标文件
# 参数：
#   $1 - 输出文件路径
strip_block() {
    local target="$1"
    awk -v begin="$BEGIN_MARK" -v end="$END_MARK" '
        $0 == begin { skip = 1; next }
        $0 == end   { skip = 0; next }
        skip == 0   { print }
    ' "$HOSTS_FILE" > "$target"
}

# 刷新本机 DNS 缓存，让 hosts 立即生效
flush_dns() {
    if [ "$(uname)" = "Darwin" ]; then
        dscacheutil -flushcache 2>/dev/null
        killall -HUP mDNSResponder 2>/dev/null
    fi
}

# 写入（或更新）域名块
# 返回：成功 0 | 失败 1
apply_hosts() {
    local tmp
    tmp="$(mktemp)" || { log_error "无法创建临时文件"; return 1; }
    if ! strip_block "$tmp"; then
        rm -f "$tmp"
        log_error "读取 ${HOSTS_FILE} 失败"
        return 1
    fi
    hosts_block >> "$tmp"
    if ! cat "$tmp" > "$HOSTS_FILE"; then
        rm -f "$tmp"
        log_error "写入 ${HOSTS_FILE} 失败"
        return 1
    fi
    rm -f "$tmp"
    flush_dns
    log_success "已写入 ${#DOMAINS[@]} 个域名到 ${HOSTS_FILE}（重复执行不会产生重复条目）"
}

# 移除域名块
# 返回：成功 0 | 失败 1
remove_hosts() {
    local tmp
    tmp="$(mktemp)" || { log_error "无法创建临时文件"; return 1; }
    if ! strip_block "$tmp"; then
        rm -f "$tmp"
        log_error "读取 ${HOSTS_FILE} 失败"
        return 1
    fi
    if ! cat "$tmp" > "$HOSTS_FILE"; then
        rm -f "$tmp"
        log_error "写入 ${HOSTS_FILE} 失败"
        return 1
    fi
    rm -f "$tmp"
    flush_dns
    log_success "已移除域名块，${HOSTS_FILE} 恢复原状"
}

# 当前启用的网络服务名（数据通道）
active_service() {
    networksetup -listallnetworkservices 2>/dev/null | tail -n +2 | grep -v '^\*' | head -1
}

# 读取系统代理绕过域名，每行一个（数据通道）
bypass_list() {
    local service
    service="$(active_service)"
    [ -n "$service" ] || return 0
    networksetup -getproxybypassdomains "$service" 2>/dev/null | tr ',' '\n' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//' | grep -v '^$'
}

# 加入 / 移出系统代理绕过列表；未启用代理或非 macOS 时静默跳过
# 参数：
#   $1 - apply|remove
setup_proxy_bypass() {
    local mode="$1"
    [ "$(uname)" = "Darwin" ] || return 0
    if ! scutil --proxy 2>/dev/null | grep -q 'HTTPEnable : 1'; then
        log_info "系统 HTTP 代理未启用，无需配置绕过"
        return 0
    fi
    local service domain kept=() changed=0 verb="加入"
    [ "$mode" = "remove" ] && verb="移出"
    service="$(active_service)"
    [ -n "$service" ] || { log_warning "未找到启用的网络服务，跳过代理绕过配置"; return 0; }
    while IFS= read -r domain; do
        if printf '%s\n' "${PROXY_BYPASS[@]}" | grep -Fqx "$domain"; then
            [ "$mode" = "remove" ] && { changed=1; continue; }
        fi
        kept+=("$domain")
    done < <(bypass_list)
    if [ "$mode" = "apply" ]; then
        for domain in "${PROXY_BYPASS[@]}"; do
            if ! printf '%s\n' "${kept[@]}" | grep -Fqx "$domain"; then
                kept+=("$domain")
                changed=1
            fi
        done
    fi
    [ "$changed" -eq 1 ] || return 0
    if networksetup -setproxybypassdomains "$service" "${kept[@]}" 2>/dev/null; then
        log_success "已${verb}代理绕过列表（${service}）：${PROXY_BYPASS[*]}"
    else
        log_warning "代理绕过列表写入失败；在 系统设置 → 网络 → 代理 → 忽略这些主机与域 手动添加 ${PROXY_BYPASS[*]}"
    fi
}

# 探测一个 URL 的 HTTP 状态码
# 参数：
#   $1 - 标签
#   $2 - URL
#   $3 - 期望状态码
#   $4 - 可选 Host 头（hosts 未配置时，用 127.0.0.1 + Host 头等价验证本机反代）
probe_http() {
    local label="$1" url="$2" expect="$3" host_header="${4:-}"
    local code
    if [ -n "$host_header" ]; then
        code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 3 -H "Host: ${host_header}" "$url" 2>/dev/null)" || code="000"
    else
        code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 3 "$url" 2>/dev/null)" || code="000"
    fi
    if [ "$code" = "$expect" ]; then
        log_success "${label}: ${code} ${url}"
    elif [ "$code" = "000" ]; then
        log_warning "${label}: 无响应（服务未启动或反代未运行） ${url}"
    elif [ "$code" = "502" ]; then
        log_warning "${label}: 502 后端未就绪（面板用 docker compose -f docker/manage.compose up -d 启动） ${url}"
    else
        log_warning "${label}: ${code}，期望 ${expect} ${url}"
    fi
}

# 按 hosts 状态构造探测 URL：未配置时探测本机反代，避免请求打到公网
# 参数：
#   $1 - hosts 状态（已配置/缺失）
#   $2 - 域名
#   $3 - 路径
probe_url() {
    local state="$1" domain="$2" path="$3"
    if [ "$state" = "已配置" ]; then
        printf 'http://%s%s' "$domain" "$path"
    else
        printf 'http://127.0.0.1%s' "$path"
    fi
}

# 构造 Host 头，仅 hosts 未配置时需要
# 参数：
#   $1 - hosts 状态（已配置/缺失）
#   $2 - 域名
probe_host() {
    local state="$1" domain="$2"
    if [ "$state" != "已配置" ]; then
        printf '%s' "$domain"
    fi
}

# 检查域名解析与各服务状态
check_status() {
    local domain ip
    local block_state="缺失"
    if grep -Fq "$BEGIN_MARK" "$HOSTS_FILE"; then
        block_state="已配置"
    fi
    log_info "hosts 域名块：${block_state}（${HOSTS_FILE}）"

    if [ "$(uname)" = "Darwin" ] && scutil --proxy 2>/dev/null | grep -q 'HTTPEnable : 1'; then
        if bypass_list | grep -Fqx '*.helper.com'; then
            log_info "系统代理绕过：已配置（浏览器直连本机 hosts）"
        else
            log_warning "系统代理绕过：缺失，浏览器会走代理而绕过 hosts，重新执行 apply"
        fi
    fi

    for domain in "${DOMAINS[@]}"; do
        ip="$(python3 -c 'import socket,sys; print(socket.gethostbyname(sys.argv[1]))' "$domain" 2>/dev/null)" || ip=""
        if [ "$ip" = "127.0.0.1" ]; then
            log_info "${domain} → ${ip}"
        elif [ -z "$ip" ]; then
            log_warning "${domain} 解析失败，执行 bash docker/setup-domain.sh apply"
        else
            log_warning "${domain} → ${ip}，未指向 127.0.0.1（hosts 未生效或已被其他配置覆盖）"
        fi
    done

    local state="$block_state" db_target="db.helper.com" db_hint="db.helper.com:3306"
    if [ "$state" = "已配置" ]; then
        log_info "--- 服务可达性（域名直连）---"
    else
        log_info "--- 服务可达性（本机反代 Host 头等价验证，hosts 未配置）---"
        db_target="127.0.0.1"
        db_hint="127.0.0.1:3306（db 别名待 hosts 生效）"
    fi
    probe_http "主界面 www.helper.com    " "$(probe_url "$state" www.helper.com /)" "200" "$(probe_host "$state" www.helper.com)"
    probe_http "裸域跳转 helper.com      " "$(probe_url "$state" helper.com '/login?from=domain')" "301" "$(probe_host "$state" helper.com)"
    probe_http "启动器 dev.helper.com    " "$(probe_url "$state" dev.helper.com /api/launcher/status)" "200" "$(probe_host "$state" dev.helper.com)"
    probe_http "面板   panel.helper.com  " "$(probe_url "$state" panel.helper.com /)" "200" "$(probe_host "$state" panel.helper.com)"
    if python3 -c 'import socket,sys; socket.create_connection((sys.argv[1], 3306), 2).close()' "$db_target" 2>/dev/null; then
        log_success "数据库 ${db_hint} 可连接"
    else
        log_warning "数据库 ${db_hint} 不可连接（mysql 容器未启动？）"
    fi

    if command -v docker >/dev/null 2>&1; then
        local gateway_state
        gateway_state="$(docker compose -f "${ROOT_DIR}/docker-compose.yml" ps --format '{{.Status}}' gateway 2>/dev/null)"
        if [ -n "$gateway_state" ]; then
            log_info "gateway 容器：${gateway_state}"
        else
            log_warning "gateway 容器未运行，执行 docker compose up -d gateway"
        fi
    fi
    log_info "正式入口：http://www.helper.com（原 http://localhost:9527 仍可用）"
    log_info "回滚方式：bash docker/setup-domain.sh remove"
}

# 需要管理员权限时自动提权，用户无需记额外命令
# 参数：
#   $1 - 当前动作
need_root() {
    local action="$1"
    if [ "$(id -u)" -ne 0 ]; then
        log_info "修改 ${HOSTS_FILE} 与网络代理设置需要管理员权限，正在提权..."
        if ! sudo -v 2>/dev/null; then
            log_error "提权失败，请在自己的终端执行：bash $0 ${action}"
            return 1
        fi
        exec sudo /bin/bash "$0" "$action"
    fi
}

main() {
    log_info "======================================"
    log_info "🚀 本机域名访问设置启动"
    log_info "📅 当前时间: $(date '+%Y-%m-%d %H:%M:%S')"
    log_info "======================================"

    local action="${1:-status}"
    case "$action" in
        status)
            check_status
            ;;
        apply)
            need_root "$action" || exit 1
            apply_hosts || exit 1
            setup_proxy_bypass apply
            check_status
            ;;
        remove)
            need_root "$action" || exit 1
            remove_hosts || exit 1
            setup_proxy_bypass remove
            ;;
        *)
            log_error "用法: $0 [status|apply|remove]"
            log_info "======================================"
            exit 1
            ;;
    esac

    log_success "脚本执行完成"
    log_info "======================================"
}

main "$@"
