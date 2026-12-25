# Helper — 智能提醒系统

基于企业微信机器人的自动化提醒系统，提供工作日提醒、节假日祝福、生日提醒、自定义规则等功能，附带 Web 管理界面。

---

## 新手从这里开始

完整「从 0 到 1」教程（14 章 + AI Agent 开发系列 11 篇 + 贾维斯使用说明）已全量入库 `hp_knowledge_docs`，在 Web 管理界面「知识库管理」页查看，或直接问贾维斯；项目根不再保留 `docs/` / `knowledge/` Markdown 镜像。

> 全库初始化由 `sql/knowledge/38_knowledge_docs.sql` 导入（一个文档一条 INSERT）；该种子是初始化快照。服务器落盘备份默认不执行，如需自动备份请在「系统配置 → 定时任务调度」设置服务器落盘备份时间；也可在「数据库管理」页点「备份数据库」直接下载全库备份（不落盘）。

---

## 快速开始

### 1. 配置环境变量

```bash
cp web/.env.example web/.env
# .env 只填 DB_* 数据库连接；API Keys / 调度时间等运行时配置在 Web「系统配置」页维护（存 hp_env_config）
```

### 2. 启动守护进程

```bash
bash scripts/daemon.sh start
```

### 3. 启动 Web 管理界面

```bash
bash scripts/start_web.sh start     # 启动（Web 9527 + 启动器 3001）
bash scripts/start_web.sh stop      # 停止
bash scripts/start_web.sh restart   # 重启
bash scripts/start_web.sh status    # 查看状态
# 访问 http://localhost:9527
```

> 开发模式：`cd web && npm install && npx ts-node server.ts`

---

## 功能模块

### 核心调度

| 脚本 | 功能 |
|------|------|
| `daemon.sh` | 守护进程管理（start/stop/restart/status） |
| `reminder_daemon.sh` | 主守护进程，定时调度所有提醒 |
| `annual_scheduler.sh` | 年度更新调度 + 日志定期清理 |

### 提醒功能（子模块化）

| 主入口 | 功能 |
|--------|------|
| `workday_manager.sh` | 工作日管理：调休提醒、早安/午餐/下班提醒 |
| `festival_greetings.sh` | 节日祝福：节假日、农历节日、二十四节气、特殊节日 |
| `daily_data_manager.sh` | 每日数据：凌晨预获取、查库读取、早安数据组装 |
| `custom_rules.sh` | 自定义规则：触发判断、模板渲染、消息发送 |
| `view_logs.sh` | 日志管理：查看/筛选/统计/清理 |

### 独立提醒

| 脚本 | 功能 |
|------|------|
| `birthday_reminder.sh` | 生日提醒（阳历 + 农历） |
| `weekly_summary.sh` | 每周五工作总结报告 |
| `monthly_reminder.sh` | 月初问候 + 月底总结 |
| `holiday_countdown.sh` | 假期倒计时/进度/余额提醒 |
| `history_today.sh` | 历史上的今天（维基百科 API） |
| `inspirational_quotes.sh` | 每日励志语录 |

### 数据获取

| 脚本 | 功能 |
|------|------|
| `fetch_real_weather.sh` | 天气 API（聚合数据） |
| `fetch_real_almanac.sh` | 黄历 API（聚合数据） |
| `fetch_real_horoscope.sh` | 星座运势 API（聚合数据） |
| `get_zodiac_sign.sh` | 根据当前日期判断所属星座 |

### 公共工具

| 脚本 | 功能 |
|------|------|
| `project_config.sh` | 项目路径自动配置 |
| `weather_config.sh` | 统一配置（.env 加载、Webhook） |
| `holiday_config.sh` | 节假日/调休日数据与判断 |
| `log_utils.sh` / `log_db.sh` | 统一日志工具（JSON/TEXT，全量写入 `hp_run_logs`） |
| `template_utils.sh` | 消息模板渲染 |
| `greetings_loader.sh` | 祝福语加载器 |
| `date_utils.py` | 日期管理（农历互转、工作日计算） |

### 年度更新

| 脚本 | 功能 |
|------|------|
| `annual_update.sh` | 年度数据更新（节假日/公司特别假/月份配置，3 步流程；更新报告由自定义规则推送） |
| `update-tools/` | 更新子工具：节假日获取、配置生成、月度更新、通知 |

---

## Web 管理界面

基于 Express + Vue 3 的可视化管理界面。详见 [web/README.md](web/README.md)。

| 页面 | 功能 |
|------|------|
| 仪表盘 | 守护进程状态监控、快速控制 |
| 系统配置 | 维护 `hp_env_config` 运行时配置（保存立即生效）；上传全站系统背景图 |
| 运行日志 | 按记录查看 `hp_run_logs`：来源类型 / 级别 / 关键词筛选、分页、展开详情；列表直接显示请求地址 |
| 定时提醒 | 规则 CRUD 与测试 |
| AI 审批 | 贾维斯增删改审批单：通过执行 / 驳回 / 删除失败单（仅超级管理员） |
| 技能库 | 贾维斯技能唯一入口（`hp_ai_skill_docs`）：安装 / 卸载、编辑说明书正文与 AI 帮写 |
| AI 回话分析 | 按运行查看步骤分析、会话内容、工具汇总与本次消耗 |
| 贾维斯人设 | 编辑贾维斯完整 system prompt（正文存 `hp_env_config.AI_PERSONA`），保存后下一次对话生效 |
| 导航数据管理 | 维护侧边栏分组、页面入口与贾维斯页面注册表（数据库唯一真源） |
| 数据库管理 | MySQL 连接状态、库表结构与数据预览、SQL 执行、建表脚本初始化（仅超级管理员） |

顶栏主题菜单可调整系统背景图开启时的「背景遮挡不透明度」（20–100，按用户保存），数值越低背景图越清楚。

---

## 环境要求

| 依赖 | 版本 | 用途 |
|------|------|------|
| Bash | ≥ 4.0 | 脚本运行 |
| Python 3 | ≥ 3.6 | 农历转换、JSON 处理 |
| Node.js | ≥ 16 | Web 管理界面 |
| curl | 任意 | API 请求 |

---

## 贾维斯 Agent 架构

Web 服务内嵌的运维 Agent「贾维斯」：拿系统真实数据 → 给结论 → 给排障建议。入口有三类：Web 对话、企业微信群消息 / Webhook、无人值守巡检（`inspection-scheduler`）。

### 一次请求的时序

```mermaid
sequenceDiagram
    participant U as 用户 / 群消息 / 巡检
    participant W as chat-webhook
    participant P as system-prompt 组装
    participant L as Agent Loop
    participant T as 工具层（快照）
    participant D as MySQL 业务表
    U->>W: 一条消息
    W->>P: 人设(AI_PERSONA) + 工具名 + 技能索引 + 长期记忆
    P->>L: system prompt + 历史消息
    loop 最多 N 轮：只读工具并发、副作用工具串行
        L->>T: getAvailableTools / buildToolDefinitions
        T->>D: 读 description / parameters / required_permissions 快照
        L->>LLM: 工具定义 + 上下文
        LLM-->>L: tool_calls 或最终正文
        L->>D: 执行工具（副作用先过 consent / 审批）
        D-->>L: 结构化结果（注入清洗后回灌）
    end
    L->>D: 写 hp_ai_run_traces / hp_ai_messages
    L-->>U: 结论
```

### 关键设计取舍

| 取舍 | 做法 | 原因 |
|------|------|------|
| 技能渐进式披露 | 说明书正文存 `hp_ai_skill_docs`，常驻提示词只放「技能名 + 一句话说明」，命中后由 `load_skill` 取全文 | 省常驻 token；改技能不改代码、不重启、不发版 |
| 工具定义入库 | `description` / `parameters` / `required_permissions` 全在技能表，`*-tool.ts` 只剩 `invoke` | 单一真源 + 10 秒轮询热更新 |
| 并发边界 | 只读工具 `Promise.all` 并发，副作用工具串行 | 查询多为本地 IO；并行推送会放大成重复消息 |
| 失败自愈 | 参数失败时只保留必填项降级重试；反思轮次与迭代轮次双重上限 | 少烧 token，又避免模型卡死 |
| 安全护栏 | `user_consent_phrase` 摘录原话、`request_approval` 审批单、提示注入清洗 / 边界 / 告警三层 | 副作用操作不靠模型自觉 |
| 上下文隔离 | `delegate_task` 子 Agent 独立上下文、只有只读工具 | 大量原始返回不挤占主上下文 |
| 可观测 | 每次运行写 trace（步骤 / token / 耗时 / 成本），「AI 回话分析」页按步骤、会话、工具汇总复盘 | 能回答"它为什么这么调" |

> 结构化外部数据（`hp_external_batch` / `hp_external_item`）由定时采集器写入，卡片、AI、Web 只读，不再触发网络请求。

### 评测与回归

| 命令 | 作用 |
|------|------|
| `cd web && npm run test:tools` | 工具层离线单测：技能 / Schema 快照、权限、consent、参数防御（CI 自动跑） |
| `npm run eval -- --dry-run` | 评测环境前置检查：种子库、工具定义、样本集，不调 LLM（CI 自动跑） |
| `npm run eval` | 40 条单轮评测，断言工具选择 / 参数 / consent，并与 `evals/baseline.json` 对比 |
| `npm run eval -- --update-baseline` | 固化新基线，生成 `evals/baseline.json` 与 `evals/baseline.md` |

改 system prompt、工具描述或模型后跑一次评测，通过率 / 工具选择准确率 / 拒答正确率 / 平均 token 一起看，退化就回滚。CI 的 `web:test` 阶段会起一份 MySQL service、导入 `helper_database.sql` 种子，再跑单测、规范巡检与评测前置检查。

### 5 分钟演示动线

1. `/skill-store` 停用某个技能 → 立刻问贾维斯，技能索引随之变化（改库即生效，无需重启）。
2. 问「系统整体状态怎么样 / 最近日志有没有 ERROR」→ 观察它并发调用只读工具。
3. `/ai-chat-admin` 打开这次运行 → 看步骤分析、会话内容、工具汇总与本次消耗。
4. 让副作用操作走一遍 `request_approval` → 在「AI 审批」页通过后才真正执行。
5. 跑 `npm run eval`，对照 `evals/baseline.md` 讲评测闭环。

---

## 配置说明

运行时配置的唯一真源是 MySQL `hp_env_config`，由 Web「系统配置」页维护，保存后立即生效；调度类键每轮从库热更新。`web/.env` 只保留 `DB_*` 数据库连接引导配置（缺失时回退 `scripts/.env`，由 `project_config.sh` 解析），不再回写。完整说明见知识库管理页的「03 配置初始化」「环境变量配置」或 [web/README.md](web/README.md)。

| 配置项（系统配置页维护） | 说明 |
|------|------|
| `JUHE_WEATHER_KEY` | 聚合数据天气 API Key |
| `JUHE_ALMANAC_KEY` | 聚合数据黄历 API Key |
| `JUHE_HOROSCOPE_KEY` | 聚合数据星座 API Key |
| `WEATHER_CITY_NAME` | 天气查询城市（默认：深圳） |
| `BIRTHDAY_LIST` | 生日配置列表 |
| `SCHED_BACKUP_TIME` | 服务器落盘备份时间，留空即不执行 |
| `WEB_PORT` | Web 界面端口（默认：9527） |

> **Webhook 配置**已迁移到 Web 管理界面，启动后在「系统配置」页面添加机器人即可。

---

## 目录结构

```
helper/
├── README.md                  # 本文档
├── CHANGELOG                  # 变更日志
├── CONTRIBUTING.md            # 贡献指南
├── scripts/                   # Shell 脚本（核心业务逻辑）
│   ├── daemon.sh              # 守护进程管理
│   ├── reminder_daemon.sh     # 主守护进程
│   ├── workday_manager.sh     # 工作日管理（含子模块）
│   ├── festival_greetings.sh  # 节日祝福（含子模块）
│   ├── daily_data_manager.sh  # 每日数据（含子模块）
│   ├── custom_rules.sh        # 自定义规则（含子模块）
│   ├── view_logs.sh           # 日志管理（查库 / 清理，含子模块）
│   ├── ...                    # 独立提醒 & 工具脚本
│   └── start_web.sh           # Web 服务管理
├── web/                       # Web 管理界面（详见 web/README.md）
├── helper_database.sql        # 数据库初始化入口（SOURCE 聚合器）
└── sql/                       # 模块化建表 SQL（按业务模块分目录；知识库文档全文种子一个文档一条 INSERT）
```

> 运行时业务数据全部以 MySQL 业务表为唯一真源，由各领域模块直连读写；`sql/` 下的建表与种子脚本用于全新安装初始化，项目不再有 `.cache/` 缓存文件。读多写少的配置（语言包 / 导航 / RBAC / 接口元数据 / 内容库 / 运行时配置 / 技能字典）由 `web/utils/query-cache` 的进程内 TTL 缓存承接，写操作成功后立即失效、外部改库由 TTL 兜底；消息会话、外部抓取结果等实时数据仍直连库。

> **开发规范**：见 `.codebuddy/skills/` 下的 [Shell 脚本规范](/.codebuddy/skills/helper-scripts-spec/SKILL.md) 和 [全栈开发规范](/.codebuddy/skills/helper-web-spec/SKILL.md)。