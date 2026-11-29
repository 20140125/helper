# 5. 子工具脚本与辅助模式

> 本包只提供规范，不提供任何脚本或工具实现。日期工具、外部解释器调用方式等均由目标项目自行实现并封装，本包不提供具体文件。

---

## 何时遵循本文件

- 新增周期性数据更新子工具
- 抽取通用能力为独立工具脚本
- 为工具增加 CLI 参数、dry-run 或 source/执行双模式

---

## 子工具脚本规范

子工具位于项目约定的子工具目录：

- **命名**：功能动词 + 对象名称，下划线分隔；不绑定具体项目名。
- **核心业务与 main 分离**：

```bash
业务函数名() {
    local input_file="$1"
    local output_file="$2"
    # 业务逻辑
    return 0
}

main() {
    if [ $# -lt 2 ]; then
        log_error "用法: $0 <输入路径> <输出路径>"
        exit 1
    fi
    if 业务函数名 "$1" "$2"; then
        log_success "执行完成"
        exit 0
    else
        log_error "执行失败"
        exit 1
    fi
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
    main "$@"
fi
```

- 通过退出码（`exit 0` / `exit 1`）向父脚本传递状态。
- 不直接修改父脚本变量，通过文件传递数据。

---

## 错误处理

```bash
# 命令执行检查
local result
result=$(some_command 2>/dev/null)
if [ $? -ne 0 ] || [ -z "$result" ]; then
    log_error "命令执行失败：<具体原因>"
    return 1
fi

# 文件存在性
if [ ! -f "$input_file" ]; then
    log_error "输入文件不存在: $input_file"
    return 1
fi

# 外部数据获取失败 → 给出可操作的手动处理提示
if [ -z "$result" ]; then
    log_error "数据获取失败"
    log_info "请按项目文档手动补齐数据后重试"
    return 1
fi
```

- 错误信息必须带具体原因，不写笼统的「失败」。
- 外部解释器与日期工具由项目选定并统一封装，脚本不硬编码其路径和调用方式。

---

## CLI 参数处理

```bash
case "${1:-check}" in
    check)  main ;;
    test)   log_info "测试模式..." ;;
    run_one)
        if [ -z "$2" ]; then
            log_error "用法: $0 run_one <id>"
            exit 1
        fi
        run_single "$2"
        ;;
    *)
        log_error "未知参数: ${1:-}"
        log_error "用法: $0 {check|test|run_one <id>}"
        exit 1
        ;;
esac
```

- 参数不足时输出用法与示例。
- 未知参数 `log_error` + `exit 1`。
- 可选参数用 `${参数:-默认值}`。

---

## Dry-Run 模式

```bash
DRY_RUN=false

do_send_message() {
    local message="$1"
    if [ "$DRY_RUN" = true ]; then
        log_info "[DRY-RUN] 以下消息将被发送："
        printf '%s\n' "$message"
    else
        send_message "$message"
    fi
}

case "${1:-check}" in
    check)          main ;;
    dry-run|dryrun) DRY_RUN=true; main ;;
esac
```

- 全局 `DRY_RUN` 控制，默认 `false`；所有发送经过同一个发送函数。
- 同时接受 `dry-run` 和 `dryrun`。
- 数据协议工具不得用日志或额外输出污染 stdout。

---

## Source/执行双模式

部分脚本既可被 `source` 引入作函数库，也可直接执行：

```bash
# 函数定义区（无论 source 还是执行都加载）
get_data() { ... }
render_data() { ... }

main() {
    case "${1:-}" in
        validate)  validate_data ;;
        preview)   preview_data ;;
        *)
            log_error "用法: $0 {validate|preview}"
            exit 1
            ;;
    esac
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
    main "$@"
fi
```

- `source` 时只提供函数，不执行 `main`。
- 直接执行时按 CLI 子命令分发。
- 适用场景：工具既作函数库被其他脚本调用，又提供校验/预览等命令行入口。
