---
name: scripts-spec
description: "项目 `scripts/` 目录 Shell 脚本编写规范。本包只提供约定，不提供任何脚本、函数库或运行时实现；所需模块均由目标项目自行实现。Use this skill whenever the user mentions Shell scripts, bash scripts, script specifications, scripts directory, convention review, daemon processes, crontab, scheduled tasks, information cards, modular splitting, lazy loading, path initialization, message conventions, or script structure in any project. 凡涉及 scripts/ 下任何文件——新建、修改、加提醒逻辑、修 Bug、重构、规范审查——都先使用本技能。触发关键词：Shell脚本、bash脚本、脚本规范、scripts目录、守护进程、crontab、定时任务、信息卡片、模块化拆分、按需加载、路径初始化、消息约定、脚本结构、shell scripting、bash scripting、script standards。"
---

# Scripts 编写规范

本包是**纯规范包**：只定义 `scripts/` 目录 Shell 脚本的写法约定，不提供任何脚本文件、公共函数库、配置模块或可执行实现。

文中出现的「项目配置模块 / 统一日志函数 / 统一消息发送函数 / 项目公共渲染库 / 项目守护进程入口 / 日期工具」都是**角色名**，具体文件、函数签名与实现均由目标项目自行实现并维护，**本包不提供**。规范只约束这些角色之间的协作方式与调用顺序。

在目标项目下写或改任何 Shell 脚本都必须先遵循本规范。

## 参考文件

| 文件 | 内容 | 何时读 |
|------|------|--------|
| `references/01-basics.md` | 文件头、路径初始化、配置加载顺序、按需加载、日志能力 | **每次必读** |
| `references/02-function-style.md` | 函数定义、主入口模式、启动/结束日志、分割线 | 写新脚本 |
| `references/03-messaging.md` | 消息发送、消息体可靠编码、模板与签名 | 脚本发消息 |
| `references/04-modular.md` | 主脚本+同名子目录、`cmd_xxx` 路由、`auto` 递归、拆分阈值 | 大脚本或拆分 |
| `references/05-tools.md` | 子工具脚本、CLI 参数、dry-run、source/执行双模式 | 抽工具 |
| `references/06-daemon.md` | 守护进程：多实例检测、PID trap、crontab 保活、日志清理、自检 | 写守护进程 |
| `references/07-info-cards.md` | 图片产出（信息卡片）：公共渲染库、stdout 路径契约、渲染注意 | 写产出图片/文件的脚本 |

## 核心规则（展开看 references）

1. **路径初始化**：以 `SCRIPT_DIR` 定位脚本所在目录，再加载项目配置模块；路径与模块位置由项目定义。
2. **日志**：调用统一日志函数（普通信息/成功/警告/错误/调试），不直接用 `echo` 输出日志；日志级别、格式、输出目标与轮转由项目约定。
3. **配置加载顺序**：业务基础配置（时区、消息通道等）→ 日历类配置 → 日志路径 → 统一日志函数 → 其他业务配置；顺序固定，日志函数依赖前置的日志路径。
4. **按需加载**：未调用就不加载；每个加载动作都对应脚本内实际使用的函数或变量。纯数据输出工具不加载日志函数——其 stdout 是数据通道。
5. **启动/结束横幅**：38 个 `=` 分割线 + 脚本名 + 时间；结束时统一成功或失败日志。
6. **消息发送**：经项目统一消息发送函数；通道配置从项目配置读取；消息体做可靠 JSON 编码；消息签名由项目定义。
7. **模块化**：主脚本超 300 行或含 ≥3 个独立函数组，拆为「主脚本 + 同名子目录」；子模块不设 `SCRIPT_DIR` 和日志路径；`auto` 子命令用 `exec "$0" <子命令>` 自递归。
8. **守护进程**：多实例检测用 `ps ... | grep`，不用 `pgrep -f`（会匹配自身命令行）；PID trap 先自检 PID 一致再删；crontab 配 `@reboot` 与周期保活两条。
9. **图片产出脚本（信息卡片）**：复用项目公共渲染库，不手写重复渲染逻辑；成功时 stdout 只打印产物路径，不用日志函数打印；渲染由项目选定的渲染器完成；时区显式传入，符号避开 emoji。

> 每条规则的原因、写法和常见坑都在 references 里——动手前先读对应文件。

## 自检

修改完脚本按 `references/06-daemon.md` 文末《自检清单》逐项核对：冗余加载、日志输出通道、守护进程反模式三类问题均不得出现。
