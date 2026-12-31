#!/bin/bash

# ======================================
# 日志清理模块（数据库版）
# ======================================
#
# 功能说明：
#   交互式清空全部日志记录（过期记录由 Web 服务按 LOG_RETENTION_DAYS 每日清理）
#
# 作者：智能提醒系统
# 更新：2026-12-31
# ======================================

# 清空所有日志（交互式）
clean_logs() {
    _log_db_check || return 1

    echo -e "${YELLOW}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
    echo -e "${YELLOW}    🧹 清空 hp_run_logs 全部记录${NC}"
    echo -e "${YELLOW}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
    echo ""

    read -r -p "确定要清空所有日志记录吗？此操作不可恢复 (y/N) " -n 1
    echo ""

    if [[ $REPLY =~ ^[Yy]$ ]]; then
        local removed
        removed=$(log_db_query "DELETE FROM hp_run_logs; SELECT ROW_COUNT();" | tail -1)
        echo -e "${GREEN}✅ 已删除 ${removed:-0} 条日志记录${NC}"
    else
        echo -e "${YELLOW}⚠️  操作已取消${NC}"
    fi
}
