# 6. 守护进程编写规范

> 从 `annual_scheduler.sh` 与 `reminder_daemon.sh` 提炼，所有后台常驻脚本遵守。

---

## 核心问题

守护进程需解决两个问题：
1. **多实例共存**：`daemon.sh` / `watchdog.sh` 等多个启动源可能同时拉起实例
2. **PID 文件竞态**：旧实例 trap 可能误删新实例的 PID 文件

启动链路：`docker/entrypoint.sh` → `start_web.sh start` + `daemon.sh start`，末行前台执行 `watchdog.sh daemon`（每 60 秒巡检拉起）。容器内无 cron / systemd，**不要用 crontab 保活**。

---

## 运行锁与多实例检测

**常驻脚本自身**（`reminder_daemon.sh`）用 `flock` 运行锁，后到实例直接让位退出；不要在常驻脚本里用 `ps + grep`——命令替换 fork 的子 shell 会继承同一条 `bash ...reminder_daemon.sh` 命令行，被误判成另一个实例：

```bash
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
    log_warning "已有守护进程持有运行锁，本实例退出（PID: $$）"
    exit 0
fi
```

**管理脚本**（`daemon.sh` / `annual_scheduler.sh` / `watchdog.sh`）统一 `source "${SCRIPT_DIR}/instance_lock.sh"`，不要各自内联 `ps` 管道：

```bash
source "${SCRIPT_DIR}/instance_lock.sh"
other_pids=$(other_instance_pids "xxx.sh")
if [ -n "$other_pids" ]; then
    log_warning "⚠️  检测到多实例，正在清理..."
    stop_instance_pids $other_pids       # kill → 等待 → kill -9 → 等旧进程 trap 执行完毕
fi
```

公共库提供 `instance_pids` / `other_instance_pids` / `stop_instance_pids` / `kill_all_old_processes` / `acquire_action_lock`（flock 管理动作互斥，fd 9）；检测原则上用 `ps -eo pid,args | grep` 而非 `pgrep -f`，后者会匹配到自身命令行。

---

## PID 文件管理

写入：`echo $$ > "$PID_FILE"`

安全回收（trap 自检 `$$` 一致才删，防止旧进程 trap 误删新实例 PID）：
```bash
trap '[ -f "$PID_FILE" ] && [ "$(cat "$PID_FILE" 2>/dev/null)" = "$$" ] && rm -f "$PID_FILE"' EXIT INT TERM
```

---

## 完整启动骨架

```bash
#!/bin/bash
# ======================================
# XXX 守护进程
# ======================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/project_config.sh"
source "${PROJECT_DIR}/weather_config.sh" 2>/dev/null
LOG_FILE="${PROJECT_DIR}/xxx.log"
source "${PROJECT_DIR}/log_utils.sh"

# 单实例约束（运行锁）
PID_FILE="${PROJECT_DIR}/xxx.pid"
LOCK_FILE="${PROJECT_DIR}/xxx.lock"
source "${SCRIPT_DIR}/instance_lock.sh"
exec 9>"$LOCK_FILE"
flock -n 9 || exit 0

echo $$ > "$PID_FILE"
trap '[ -f "$PID_FILE" ] && [ "$(cat "$PID_FILE" 2>/dev/null)" = "$$" ] && rm -f "$PID_FILE"' EXIT INT TERM

log_info "======================================"
log_info "🚀 XXX 守护进程启动 (PID=$$)"
log_info "======================================"

while true; do
    # 业务逻辑
    sleep 60
done
```

---

## Watchdog 常驻看护

容器内无 cron / systemd，保活由 `scripts/watchdog.sh` 承担（`docker/entrypoint.sh` 末行 `exec scripts/watchdog.sh daemon` 前台保活）：

```bash
bash scripts/watchdog.sh ensure   # 一次性检查拉起 + 保证常驻看护（登录钩子调用，带节流）
bash scripts/watchdog.sh check    # 仅一次性检查拉起
bash scripts/watchdog.sh daemon  # 常驻循环，每 60 秒检查一次（内部使用）
bash scripts/watchdog.sh status  # 查看守护进程 / 年度调度器 / Web / 启动器 / 看护自身状态
bash scripts/watchdog.sh stop    # 停止常驻看护
```

看护覆盖 `reminder_daemon.sh`、`annual_scheduler.sh`、Web 服务与启动器；缺失时按 `daemon.sh start` / `start_web.sh start` 幂等拉起，失败要落 `log_warning` 而不是假报成功。`watchdog.sh` 自身的多实例检测同样走 `instance_lock.sh`。

---

## 日志清理（Web 服务范式）

`hp_run_logs` 过期记录由 `web/server.ts` 在启动时及每 24 小时按 `LOG_RETENTION_DAYS`（默认 15 天）统一清理，
`annual_scheduler.sh` 不再包含日志清理任务，也不分散到各守护进程——避免重复触发、统一管理保留策略。

---

## 自检命令

改完脚本跑下列三条，结果应全部为空：

```bash
# 1. 冗余 log_utils 加载（source 了但没用）
for f in $(find scripts -maxdepth 2 -name "*.sh" ! -name "*.bak"); do
    loaded=$(grep -c "source.*log_utils" "$f")
    used=$(grep -cE "log_info|log_success|log_warning|log_error|log_debug|log_duration|log_separator" "$f")
    [ "$loaded" -gt 0 ] && [ "$used" -eq 0 ] && echo "⚠️  冗余 log_utils: $f"
done

# 2. echo 违规（用 echo 输出日志）；tools/ 与 external_data/ 下的取数脚本
#    stdout 是内容文本契约，echo 属正常输出，不算日志违规
grep -rn --include="*.sh" -E '^\s*echo\s+"[^$]' scripts/ \
  | grep -v "scripts/tools/\|scripts/external_data/\|update-tools/" \
  | grep -v "inspirational_quotes\|get_zodiac_sign"

# 3. 守护进程反模式
grep -rn --include="*.sh" -E 'pgrep -f' scripts/
grep -rn --include="*.sh" -E "trap '.*rm -f.*PID" scripts/ | grep -v '\$(cat'
```
