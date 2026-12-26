#!/bin/bash
# ======================================
# 容器内 MySQL 首次初始化（种子库）
# ======================================
#
# 功能说明：
#   1. 以 helper_database.sql 为入口导入建表语句与模块化种子（SOURCE 相对路径）
#   2. 默认屏蔽企微推送地址，避免本地环境按种子规则向真实群发消息
#      （ENABLE_WECOM_PUSH=1 可保留真实地址）
#   3. 写入本地超管默认验证码（DEV_ADMIN_CODE），让全新种子库无需 SMTP 即可登录
#   4. 幂等重放并校验前端语言包种子，避免嵌套 SOURCE 静默漏行导致首屏报错
#
# 注意：这里只做「干净种子初始化」，运行时配置的唯一真源是 hp_env_config；
#       需要真实迁移数据时按 README 的备份还原路径执行，不要在此注入 .env 导出的配置快照。
#
# 说明：由 mysql 容器的 /docker-entrypoint-initdb.d 调用，仅在数据卷为空时执行一次；
#       此时服务端以 --skip-networking 启动，必须用 unix socket 连接。
#
# 作者：智能提醒系统
# 更新：2026-12-25
# ======================================

set -e

# 初始化日志（stdout，进入 docker compose logs mysql）
# 参数：
#   $1 - 日志内容
# 返回：无
log() {
    printf '[init-db] %s\n' "$1"
}

# 执行一条初始化 SQL
# 参数：
#   $1 - SQL 语句
# 返回：成功 0 | 失败 1
run_sql() {
    local sql="$1"
    mysql --protocol=socket -uroot -p"${MYSQL_ROOT_PASSWORD}" "${MYSQL_DATABASE}" -e "${sql}"
}

main() {
    # helper_database.sql 内是 SOURCE sql/xxx.sql 相对路径，工作目录必须是仓库根
    cd /seed || exit 1
    log "导入 helper_database.sql（建表 + 种子）"
    run_sql "SOURCE helper_database.sql;"

    # 35 号种子自带 ON DUPLICATE KEY UPDATE，重放只补齐缺失 key；
    # brand / 审批详情等较新文案若漏入库，前端会在 t.brand.wordmark 处报 undefined
    log "幂等补齐前端语言包并校验 brand 文案"
    run_sql "SOURCE sql/i18n/35_i18n_messages.sql;"
    local brand_count
    brand_count=$(mysql --protocol=socket -uroot -p"${MYSQL_ROOT_PASSWORD}" "${MYSQL_DATABASE}" \
        --batch --skip-column-names -e "SELECT COUNT(*) FROM hp_i18n_messages WHERE namespace = 'brand';" 2>/dev/null)
    if [ "${brand_count:-0}" -lt 4 ]; then
        log "❌ 语言包 brand 文案不完整（${brand_count:-0}/4），初始化中止"
        return 1
    fi

    if [ "${ENABLE_WECOM_PUSH:-0}" != "1" ]; then
        log "屏蔽种子内的企微 webhook（本地环境默认不向真实群推送）"
        run_sql "UPDATE hp_webhooks SET url = 'http://127.0.0.1:9/noop' WHERE url <> 'http://127.0.0.1:9/noop';"
    fi

    if [[ "${DEV_ADMIN_CODE:-}" =~ ^[0-9]{6}$ ]]; then
        log "写入本地超管默认验证码（无需 SMTP 即可登录）"
        run_sql "UPDATE hp_env_config SET env_value = '${DEV_ADMIN_CODE}' WHERE env_key = 'DEFAULT_AUTH_CODE';"
    fi

    log "✅ 初始化完成（干净种子库）"
    log "ℹ️ 需要真实迁移数据？见 README「与生产 Linux 一致的 Docker 环境」的数据持久化条目，从备份还原"
}

main "$@"
