# 6. 守护进程编写规范

> 本包只提供规范，不提供项目守护进程入口或任何脚本实现。项目配置模块、统一日志函数等角色均由目标项目自行实现并维护。文中尖括号内容与变量名均为占位符，实际名称、路径与取值由项目定义。

---

## 何时遵循本文件

- 编写后台常驻脚本
- 修改 crontab 保活配置
- 排查多实例、PID 竞态、日志膨胀等问题

---

## 核心问题

守护进程需解决两个问题：

1. **多实例共存**：crontab 保活可能在旧进程未退出时拉起新实例。
2. **PID 文件竞态**：旧实例的 trap 可能误删新实例的 PID 文件。

---

## 多实例检测

用 `ps -eo pid,args | grep`，不用 `pgrep -f`——后者会匹配自身命令行导致误判：

```bash
other_pids=$(ps -eo pid,args | grep "bash.*<守护进程标识>" | grep -v grep | awk '{print $1}' | grep -v "^$$\$")
if [ -n "$other_pids" ]; then
    log_warning "检测到多实例，正在清理..."
    for p in $other_pids; do kill "$p" 2>/dev/null; done
    sleep 2
    for p in $other_pids; do kill -0 "$p" 2>/dev/null && kill -9 "$p" 2>/dev/null; done
    sleep 1  # 等旧进程 trap 执行完毕
fi
```

尖括号内容为占位符，进程标识由项目定义。

---

## PID 文件管理

- 写入：`echo $$ > "$PID_FILE"`，PID 文件路径由项目定义。
- 安全回收：trap 先确认文件内容与 `$$` 一致再删除，防止旧进程误删新实例 PID。

```bash
trap '[ -f "$PID_FILE" ] && [ "$(cat "$PID_FILE" 2>/dev/null)" = "$$" ] && rm -f "$PID_FILE"' EXIT INT TERM
```

---

## 完整启动骨架

```bash
#!/bin/bash
# ======================================
# <守护进程名>
# ======================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "<项目配置模块路径>"
source "<业务基础配置模块路径>"
LOG_FILE="${<项目根目录变量>}/<日志文件名>"
source "<统一日志函数路径>"

# 多实例检测
PID_FILE="${<项目根目录变量>}/<PID文件名>"
other_pids=$(ps -eo pid,args | grep "bash.*<守护进程标识>" | grep -v grep | awk '{print $1}' | grep -v "^$$\$")
if [ -n "$other_pids" ]; then
    for p in $other_pids; do kill "$p" 2>/dev/null; done; sleep 2
    for p in $other_pids; do kill -0 "$p" 2>/dev/null && kill -9 "$p" 2>/dev/null; done; sleep 1
fi

echo $$ > "$PID_FILE"
trap '[ -f "$PID_FILE" ] && [ "$(cat "$PID_FILE" 2>/dev/null)" = "$$" ] && rm -f "$PID_FILE"' EXIT INT TERM

log_info "======================================"
log_info "启动：<守护进程名> (PID=$$)"
log_info "======================================"

while true; do
    # 业务逻辑
    sleep <间隔秒数>
done
```

---

## Crontab 保活

```cron
# 开机后延时启动（等项目依赖就绪）
@reboot sleep <延时秒数> && bash <项目守护进程入口> start >> <cron日志文件> 2>&1

# 周期检查存活，未运行则拉起
*/<保活周期分钟数> * * * * bash <项目守护进程入口> status 2>/dev/null | grep -q "<未运行标识>" && bash <项目守护进程入口> start >> <cron日志文件> 2>&1
```

- 必须配置两条：`@reboot` 启动 + 周期保活检查。
- 入口路径、未运行标识、日志路径与保活周期由项目定义，本包不提供具体实现。

---

## 日志清理

- 集中在一个维护点统一执行，不分散到各守护进程——便于统一管理保留策略。
- 避开整点洪峰（清理日列表与清理时间由项目配置定义）。
- 用 `last_cleanup` 标记防同一周期重复执行。
- 保留天数由项目配置定义。
- 清理后等待秒数由项目约定。

```bash
if [[ " $CLEANUP_DAYS " == *" $current_day "* ]] && [ "$current_time" = "$CLEANUP_TIME" ]; then
    if [ "$last_cleanup" != "$current_month-$current_day" ]; then
        <日志清理函数> "${<项目根目录变量>}" <保留天数>
        last_cleanup="$current_month-$current_day"
        sleep <清理后等待秒数>
    fi
fi
```

---

## 自检清单

改完脚本逐项核对，所有项均应满足：

| 检查项 | 问题判定 | 处理 |
|--------|----------|------|
| 冗余加载 | 加载了日志函数但脚本内未调用任何日志函数 | 删除该加载 |
| 日志输出通道 | 用 `echo` 输出日志，或日志写入 stdout；数据工具的 stdout 被日志污染 | 日志走 stderr/日志文件，数据通道保持纯净 |
| 多实例检测 | 使用 `pgrep -f` | 改用 `ps` + `grep`，并排除自身 PID |
| PID 回收 | trap 删除 PID 文件前未校验文件内容与 `$$` 一致 | 加一致性自检 |
| 保活配置 | crontab 缺少 `@reboot` 或周期保活 | 补齐两条 |
