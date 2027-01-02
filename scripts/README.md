# Scripts — 提醒脚本目录

本目录包含智能提醒系统的所有脚本，负责定时发送企业微信消息、管理守护进程、预获取数据、生成信息卡片以及年度数据更新。

> 编码规范详见 [Shell 脚本编写规范](../.codebuddy/skills/helper-scripts-spec/SKILL.md)。

---

## 快速开始

> 以下命令在 Linux 生产机或容器内执行；macOS 开发机缺 `flock` 与 GNU 工具链，改用 [根 README](../README.md) 的 Docker 环境，在 `app` 容器内执行相同命令。

```bash
# 守护进程管理（reminder_daemon + annual_scheduler 一起管理）
bash scripts/daemon.sh start          # 启动
bash scripts/daemon.sh stop           # 停止
bash scripts/daemon.sh restart        # 重启
bash scripts/daemon.sh status         # 查看状态

# Web 服务管理（server.ts:9527 + web-launcher.ts:3001）
bash scripts/start_web.sh start       # 启动
bash scripts/start_web.sh stop        # 停止
bash scripts/start_web.sh restart     # 重启
bash scripts/start_web.sh status      # 查看状态

# 自然语言路由（执行即推送文本）
bash scripts/reminder.sh "生日提醒"    # 按关键字路由到对应提醒脚本
bash scripts/reminder.sh --list       # 列出所有关键字
bash scripts/reminder.sh "快捷指令"    # 推送所有可用关键字到企微

# 信息卡片（执行即产出 PNG 绝对路径）
bash scripts/tools/card.sh "天气"      # 按关键字路由到对应卡片脚本
bash scripts/tools/card.sh --list     # 列出所有卡片关键字
```

---

## 目录结构

```
scripts/
├── requirements.txt            # Python 依赖（date_utils.py 需要）
# 注：环境变量配置不在本目录，统一放 ../web/.env（模板 ../web/.env.example）
│
├── ── 基础设施 ──
├── project_config.sh           # 项目路径配置（所有脚本首先 source）
├── weather_config.sh           # 加载 .env + 时区 + 全局变量 + 企微发送封装
├── log_utils.sh                # 统一日志工具（替代 echo；彩色 stderr + 入库 hp_run_logs）
├── instance_lock.sh            # 多实例检测 / 管理动作 flock 互斥公共库
├── log_db.sh                   # 日志数据库通道（读 DB_* / INSERT / 查询 / 清理）
├── holiday_config.sh           # 工作日/调休判断（按年从 hp_holiday_data 惰性加载，本地不存数据）
├── template_utils.sh           # 消息模板渲染入口
├── template_utils/             # 模板子模块（loader/renderer/validator）
│
├── ── 守护进程 ──
├── reminder_daemon.sh          # 主守护进程（定时调度所有提醒）
├── daemon.sh                   # 守护进程统一管理（start|stop|restart|status）
├── watchdog.sh                 # 服务看护（常驻检查拉起，负责自举与保活）
├── annual_scheduler.sh         # 年度调度器（年末触发 + 按需全库落盘备份，默认不执行）
├── backup_mysql.sh             # MySQL 全库服务器落盘备份（hp_env_config 开关，默认不执行）
├── backup_mysql_download.sh    # MySQL 全库备份下载流（正文存 hp_database_backup_scripts，Web 按钮执行）
│
├── ── 统一路由入口 ──
├── reminder.sh                 # 提醒类脚本自然语言路由（执行即推送文本）
├── reminder/                   # cli / router / runner / keyword_map / help_push
│
├── ── 数据获取 ──
├── daily_data_manager.sh       # 每日数据管理（预获取/缓存/早安组装）
├── daily_data_manager/         # prefetch / cache_reader / morning_assembler
├── fetch_real_weather.sh       # 天气 API 封装
├── fetch_real_almanac.sh       # 黄历 API 封装
├── fetch_real_horoscope.sh     # 星座 API 封装
├── history_today.sh            # 历史上的今天（维基百科）
├── inspirational_quotes.sh     # 励志语录（本地随机读取）
│
├── ── 提醒脚本 ──
├── workday_manager.sh          # 工作日管理入口（调休/早安/午餐/下班）
├── workday_manager/            # workday_check / adjust / morning / lunch / evening
├── festival_greetings.sh       # 节日祝福入口
├── festival_greetings/         # holiday / lunar / solar_term / special
├── birthday_reminder.sh        # 生日提醒
├── birthday_reminder/          # checker / parser / sender
├── monthly_reminder.sh         # 月度提醒（单模板按状态填文案）
├── holiday_countdown.sh        # 假期倒计时
├── weekly_summary.sh           # 每周总结（周五 18:30）
├── custom_rules.sh             # 自定义规则入口
├── custom_rules/               # rule_reader / trigger / message_builder /
│                               # template_renderer / sender / runner / utils
│
├── ── 配置与工具 ──
├── greetings_loader.sh         # 祝福语加载器
├── annual_update.sh            # 年度数据更新主脚本
├── date_utils.py               # Python 日期工具（农历/公历转换）
├── get_zodiac_sign.sh          # 按当前日期判断星座
├── view_logs.sh                # 日志查看入口
├── view_logs/                  # log_config / log_viewer / log_reporter / log_cleaner
├── start_web.sh                # Web 服务管理
│
├── ── 年度更新 ──
└── update-tools/
    ├── get_holidays.sh             # 获取国务院节假日原始数据
    ├── generate_holiday_config.sh  # 写入公司特别假（hp_holiday_data 的一行）
    ├── update_month_config.sh      # 更新月度配置
    ├── send_update_notification.sh # 发送更新完成通知（手动触发工具，需状态参数）
    └── send_annual_report.sh       # 读库核对年度数据状态并推送（自定义规则触发，无参数）

└── tools/                      # 取数脚本（输出内容文本；PNG 出图已下线）
    ├── card.sh                     # 卡片统一路由入口
    ├── card_utils.sh               # 卡片公共库入口
    ├── _common.sh                  # 取数脚本公共库（_external_data_call）
    ├── card_utils/                 # svg / datetime / misc / weather_data / weather_alerts
    │
    ├── weather_card_gen.sh         # 天气预报卡片
    ├── weather_alert_card_gen.sh   # 异常天气预警
    ├── air_quality.sh              # 空气质量 / AQI
    ├── calendar.sh                 # 日历提醒（+ calendar/ 子模块）
    ├── daily_word.sh               # 每日一言
    ├── oil_price_card_gen.sh       # 今日油价
    │
    ├── ai_news_card_gen.sh         # AI 新闻
    ├── weibo_hot.sh                # 微博热搜（含「要闻」「热搜」两个榜单，可传榜单名只看一个）
    ├── douyin_hot.sh               # 抖音热搜（含「热搜」「热点」两个榜单，可传榜单名只看一个）
    ├── ent_news.sh                 # 娱乐新闻
    ├── intl_news.sh                # 国际新闻
    │
    ├── stock_market.sh             # A 股大盘
    ├── hk_stock.sh                 # 港股大盘
    ├── us_stock.sh                 # 美股大盘
    ├── gold_silver.sh              # 黄金白银
    ├── exchange_rate.sh            # 汇率
    │
    ├── bilibili_hot.sh             # B 站排行（含「置顶」「热搜」两个榜单，可传榜单名只看一个）
    ├── tencent_hot.sh              # 腾讯视频（9 个榜单：热搜/电视剧/电影/综艺/动漫/少儿/纪录片/游戏/科技，可传榜单名只看一个）
    ├── iqiyi_hot.sh                # 爱奇艺
    ├── github_trending.sh          # GitHub Trending
    ├── steam_hot.sh                # Steam 热门（热销/特惠/新品/即将推出 四个榜单，可传榜单名只看一个）
    │
    ├── is_cn_workday.sh            # 工作日判断（供定时闸门调用）
    └── is_tomorrow_cn_workday.sh   # 明日是否工作日
```

---

## 架构图

> 按模块拆分为多张流程图，便于查看和维护。

### 1. 守护进程调度总览

```mermaid
graph TB
    watchdog["watchdog.sh<br/>常驻服务看护"]
    daemon["daemon.sh<br/>守护进程统一管理"]
    reminder_daemon["reminder_daemon.sh<br/>主守护进程"]
    annual_scheduler["annual_scheduler.sh<br/>年度调度器"]
    start_web["start_web.sh<br/>Web 服务"]

    watchdog -->|"每 60 秒检查拉起"| daemon
    watchdog -->|"每 60 秒检查拉起"| start_web

    daemon -->|"管理"| reminder_daemon
    daemon -->|"管理"| annual_scheduler

    reminder_daemon -->|"01:00"| daily_mgr["daily_data_manager.sh<br/>预获取"]
    reminder_daemon -->|"07:55"| daily_mgr2["daily_data_manager.sh<br/>备用预获取"]
    reminder_daemon -->|"08:00"| workday["workday_manager.sh"]
    reminder_daemon -->|"08:00"| festival["festival_greetings.sh"]
    reminder_daemon -->|"08:00"| monthly["monthly_reminder.sh"]
    reminder_daemon -->|"08:00"| holiday_cd["holiday_countdown.sh"]
    reminder_daemon -->|"09:00"| birthday_r["birthday_reminder.sh"]
    reminder_daemon -->|"12:00"| lunch["workday_manager.sh lunch"]
    reminder_daemon -->|"18:00"| evening["workday_manager.sh evening"]
    reminder_daemon -->|"周五 18:30"| weekly["weekly_summary.sh"]
    reminder_daemon -->|"定时"| custom["custom_rules.sh"]

    annual_scheduler -->|"12-30/31 轮询"| annual_update["annual_update.sh"]

    start_web -->|"启动"| web_server["web/server.ts :9527"]
    start_web -->|"启动"| web_launcher["web/web-launcher.ts :3001"]
    web_server -->|"启动 + 每 24 小时"| log_clean["日志清理（保留 15 天）"]

    classDef entry fill:#ff6b6b,color:#fff,stroke:#c0392b
    classDef reminder fill:#6c5ce7,color:#fff,stroke:#5f27cd
    classDef web fill:#e17055,color:#fff,stroke:#d35400

    class watchdog,daemon,reminder_daemon,annual_scheduler,start_web entry
    class workday,festival,monthly,holiday_cd,birthday_r,weekly,custom,daily_mgr,daily_mgr2,lunch,evening reminder
    class web_server,web_launcher,annual_update,log_clean web
```

### 2. 核心基础层

```mermaid
graph LR
    project_config["project_config.sh<br/>项目路径配置"]
    weather_config["weather_config.sh<br/>.env + 时区 + Webhook"]
    log_utils["log_utils.sh<br/>统一日志工具"]
    holiday_config["holiday_config.sh<br/>节假日/调休判断"]
    template_utils["template_utils.sh<br/>消息模板渲染"]

    project_config -.->|"所有脚本 source"| weather_config
    weather_config -.-> log_utils
    holiday_config -.-> template_utils
    template_utils --> tu_sub["template_utils/<br/>loader · renderer · validator"]

    classDef core fill:#4ecdc4,color:#fff,stroke:#16a085
    class project_config,weather_config,log_utils,holiday_config,template_utils,tu_sub core
```

### 3. 数据获取层

```mermaid
graph TB
    daily_mgr["daily_data_manager.sh<br/>每日数据入口"]

    daily_mgr --> dm_prefetch["prefetch.sh<br/>凌晨预获取"]
    daily_mgr --> dm_cache["cache_reader.sh<br/>缓存读取"]
    daily_mgr --> dm_morning["morning_assembler.sh<br/>早安数据组装"]

    dm_prefetch --> fetch_weather["fetch_real_weather.sh<br/>天气 API"]
    dm_prefetch --> fetch_almanac["fetch_real_almanac.sh<br/>黄历 API"]
    dm_prefetch --> fetch_horoscope["fetch_real_horoscope.sh<br/>星座 API"]
    dm_prefetch --> history["history_today.sh<br/>历史上的今天"]

    dm_morning --> greetings["greetings_loader.sh<br/>祝福语加载器"]
    dm_morning --> quotes["inspirational_quotes.sh<br/>励志语录"]
    dm_morning --> zodiac["get_zodiac_sign.sh<br/>星座判断"]
    dm_morning --> date_utils["date_utils.py<br/>农历/日期工具"]

    classDef fetch fill:#45b7d1,color:#fff,stroke:#2980b9
    classDef morning fill:#f9ca24,color:#333,stroke:#f0932b

    class daily_mgr,dm_prefetch,dm_cache,dm_morning,fetch_weather,fetch_almanac,fetch_horoscope fetch
    class greetings,history,quotes,zodiac,date_utils morning
```

### 4. 提醒脚本模块

```mermaid
graph TB
    workday["workday_manager.sh<br/>工作日管理入口"]
    workday --> wd_check["workday_check.sh"]
    workday --> wd_adjust["adjust.sh<br/>调休"]
    workday --> wd_morning["morning.sh<br/>早安"]
    workday --> wd_lunch["lunch.sh<br/>午餐"]
    workday --> wd_evening["evening.sh<br/>下班"]

    festival["festival_greetings.sh<br/>节日祝福入口"]
    festival --> fs_holiday["holiday.sh<br/>法定节假日"]
    festival --> fs_lunar["lunar.sh<br/>农历节日"]
    festival --> fs_solar["solar_term.sh<br/>二十四节气"]
    festival --> fs_special["special.sh<br/>特殊节日"]

    birthday["birthday_reminder.sh"]
    birthday --> b_checker["checker.sh"]
    birthday --> b_parser["parser.sh"]
    birthday --> b_sender["sender.sh"]

    custom["custom_rules.sh<br/>自定义规则入口"]
    custom --> cr_reader["rule_reader.sh"]
    custom --> cr_trigger["trigger.sh"]
    custom --> cr_msg["message_builder.sh"]
    custom --> cr_tpl["template_renderer.sh"]
    custom --> cr_sender["sender.sh"]
    custom --> cr_runner["runner.sh"]
    custom --> cr_utils["utils.sh"]

    classDef reminder fill:#6c5ce7,color:#fff,stroke:#5f27cd
    class workday,wd_check,wd_adjust,wd_morning,wd_lunch,wd_evening,festival,fs_holiday,fs_lunar,fs_solar,fs_special,birthday,b_checker,b_parser,b_sender,custom,cr_reader,cr_trigger,cr_msg,cr_tpl,cr_sender,cr_runner,cr_utils reminder
```

### 5. 统一路由入口（reminder.sh）

```mermaid
graph TB
    reminder["reminder.sh<br/>提醒类脚本路由入口"]
    reminder --> r_cli["cli.sh<br/>print_help/print_list"]
    reminder --> r_map["keyword_map.sh<br/>静态 KEYWORD_MAP"]
    reminder --> r_router["router.sh<br/>关键字归一化+查找"]
    reminder --> r_runner["runner.sh<br/>子脚本执行"]
    reminder --> r_help["help_push.sh<br/>cmd_help_push"]

    r_router -.->|"动态关键字"| custom_rules["hp_custom_rules 业务表"]
    r_runner -->|"按关键字路由"| workday_manager
    r_runner -->|"按关键字路由"| festival_greetings
    r_runner -->|"按关键字路由"| birthday_reminder
    r_runner -->|"按关键字路由"| monthly_reminder
    r_runner -->|"按关键字路由"| holiday_countdown
    r_runner -->|"按关键字路由"| weekly_summary
    r_runner -->|"按关键字路由"| custom_rules_sh["custom_rules.sh"]

    classDef router fill:#00b894,color:#fff,stroke:#00a381
    class reminder,r_cli,r_map,r_router,r_runner,r_help router
```

### 6. 信息卡片体系（tools/）

```mermaid
graph TB
    card["tools/card.sh<br/>卡片统一路由入口"]
    card_utils["tools/card_utils.sh"]
    card_utils --> cu_svg["card_utils/svg.sh<br/>SVG→PNG 渲染"]
    card_utils --> cu_dt["datetime.sh"]
    card_utils --> cu_misc["misc.sh"]
    card_utils --> cu_wd["weather_data.sh"]
    card_utils --> cu_wa["weather_alerts.sh"]

    card -->|"天气/空气/日历/一言"| live["weather_card_gen · weather_alert_card_gen<br/>air_quality · calendar · daily_word · oil_price_card_gen"]
    card -->|"新闻资讯"| news["ai_news · weibo_hot · douyin_hot · ent_news · intl_news"]
    card -->|"财经行情"| fin["stock_market · hk_stock · us_stock · gold_silver · exchange_rate"]
    card -->|"娱乐/排行"| rank["bilibili_hot · tencent_hot · iqiyi_hot · github_trending · steam_hot"]

    live -.-> card_utils
    news -.-> card_utils
    fin -.-> card_utils
    rank -.-> card_utils

    classDef card fill:#fd79a8,color:#fff,stroke:#e84393
    class card,card_utils,cu_svg,cu_dt,cu_misc,cu_wd,cu_wa,live,news,fin,rank card
```

### 7. 年度更新与日志工具

```mermaid
graph TB
    annual_update["annual_update.sh<br/>年度更新主流程"]
    annual_update --> get_holidays["get_holidays.sh<br/>获取国务院节假日"]
    annual_update --> gen_holiday["generate_holiday_config.sh<br/>写入公司特别假"]
    annual_update --> upd_month["update_month_config.sh<br/>更新月份配置"]
    annual_rule["自定义规则「年度更新数据推送」"] --> annual_report["send_annual_report.sh<br/>读库核对并推送更新报告"]

    view_logs["view_logs.sh<br/>日志查看入口"]
    view_logs --> vl_config["log_config.sh"]
    view_logs --> vl_viewer["log_viewer.sh"]
    view_logs --> vl_reporter["log_reporter.sh"]
    view_logs --> vl_cleaner["log_cleaner.sh"]

    classDef update fill:#00b894,color:#fff,stroke:#00a381
    classDef tools fill:#b2bec3,color:#333,stroke:#636e72

    class annual_update,get_holidays,gen_holiday,upd_month,annual_rule,annual_report update
    class view_logs,vl_config,vl_viewer,vl_reporter,vl_cleaner tools
```

**模块说明：**

| 层级 | 说明 |
|------|------|
| 🚀 入口/守护进程 | `daemon.sh` 统一管理 `reminder_daemon` + `annual_scheduler`；`watchdog.sh` 常驻看护负责保活；`start_web.sh` 管理 Web 服务与启动器 |
| ⚙️ 核心基础 | 路径、配置、日志、节假日、模板 — 所有脚本 `source` 的基础 |
| 🌐 数据获取层 | `daily_data_manager/` 子模块：预获取 → 缓存 → 组装 |
| 🔔 提醒脚本 | 4 个主入口 + 同名子目录，外加独立提醒脚本 |
| 🎯 统一路由 | `reminder.sh` 按关键字路由到提醒脚本；`tools/card.sh` 按关键字路由到卡片脚本 |
| 🖼️ 信息卡片 | `tools/` 下 20+ 张卡片，统一使用 `card_utils.sh` 公共库（输出内容文本） |
| 🔄 年度更新 | `update-tools/` 子目录，年底自动更新节假日与月度配置 |
| 🛠️ 工具 | `view_logs/` 子模块：日志查看/统计/清理 |

---

## 环境变量配置

```bash
cp web/.env.example web/.env
```

> `web/.env`（缺失时回退 `scripts/.env`，由 `project_config.sh` 解析）只保留 `DB_*` 数据库连接引导配置；
> 下表所有运行时配置项都存 `hp_env_config`，由 Web「系统配置」页维护。
> 脚本经 `env_config.sh` 从库加载（`SCHED_*` 由 `schedule_config.sh` 每轮循环重读，改库即生效），
> 日志保留天数由 `log_db.sh` 查库读取。

| 变量 | 必填 | 说明 |
|------|------|------|
| `WECOM_WEBHOOK` | — | 企业微信 Webhook（已迁移到 Web 管理界面 → 系统配置 → 企业微信机器人） |
| `JUHE_WEATHER_KEY` | — | 聚合数据天气 API Key |
| `JUHE_ALMANAC_KEY` | — | 聚合数据老黄历 / 万年历 API Key |
| `JUHE_HOROSCOPE_KEY` | — | 聚合数据星座 API Key |
| `WEATHER_CITY_NAME` | — | 天气查询城市（默认：深圳） |
| `HOLIDAY_API_URL` | — | 节假日 API 地址（默认 timor.tech） |
| `BIRTHDAY_LIST` | — | 生日列表（Web「系统配置 → 生日提醒」按人录入，无需手写格式；存储格式 `姓名\|生日;...`，支持 `MM-DD`、`YYYY-MM-DD`、`lunar:MM-DD`。历史数据的第三段企业微信 ID 仅作兼容保留，当前不生效） |
| `WEB_PORT` | — | Web 管理界面端口（默认 9527） |
| `VITE_PORT` | — | Vite 端口（默认 5173） |
| `MAIL_HOST` / `MAIL_PORT` / `MAIL_USERNAME` / `MAIL_PASSWORD` / `MAIL_ENCRYPTION` / `MAIL_FROM_ADDRESS` / `MAIL_FROM_NAME` | — | 登录验证码邮件配置 |
| `AUTH_CODE_MAIL_SUBJECT` / `AUTH_CODE_MAIL_BRAND` / `AUTH_CODE_MAIL_SUBTITLE` / `AUTH_CODE_MAIL_CODE_LABEL` / `AUTH_CODE_MAIL_EXPIRY_HINT` / `AUTH_CODE_MAIL_CODE_COLOR` / `AUTH_CODE_TTL_MINUTES` | — | 不在 `.env` 配置：由系统配置页「登录验证码邮件」分区写入 `hp_env_config`，可实时预览邮件效果，保存后下一封验证码邮件即刻生效 |
| `JWT_SECRET` | — | Web 管理界面 JWT 签名密钥 |
| `SCHED_BACKUP_TIME` | — | 不在 `.env` 配置：由系统配置页写入 `hp_env_config`，默认不设置即不执行服务器落盘备份；设置 HH:mm 后每日触发。`BACKUP_RETENTION_DAYS`（默认 7 天）同在「系统任务调度」分区维护，`BACKUP_DIR` 可覆盖备份目录 |

> Webhook 现由 Web 界面管理（数据存数据库 `hp_webhooks` / `hp_webhooks` 业务表），支持多机器人、按场景路由。

---

## 调度时间表

| 时间 | 任务 | 触发来源 |
|------|------|----------|
| 启动 + 每 24 小时 | 清理过期运行日志（保留 `LOG_RETENTION_DAYS` 天，默认 15） | `web/server.ts` |
| 用户设置的时间 | MySQL 全库服务器落盘备份（按 `BACKUP_RETENTION_DAYS` 保留，默认 7 天；默认不执行） | `backup_mysql.sh`（`annual_scheduler.sh` 按 `hp_env_config.SCHED_BACKUP_TIME` 触发） |
| 00:05 | 清理旧标记文件 | `reminder_daemon.sh` |
| 01:00 | 预获取当天数据（天气/黄历/星座/历史，星座按周期闸门去重） | `daily_data_manager.sh prefetch` |
| 07:55 | 备用数据预获取（保险机制） | `reminder_daemon.sh` |
| 08:00 | 早安问候（模板 `morning`） | `custom_rules.sh` |
| 08:00 | 节日祝福（模板 `holiday`） | `custom_rules.sh` |
| 08:00 | 农历节日（模板 `lunar_festival`） | `custom_rules.sh` |
| 08:00 | 特殊日期（模板 `special_day`） | `custom_rules.sh` |
| 08:00 | 节气提醒（模板 `solar_term`） | `custom_rules.sh` |
| 08:00 | 月度提醒（模板 `monthly_all`） | `custom_rules.sh` |
| 08:00 | 假期提醒（模板 `holiday_all`） | `custom_rules.sh` |
| 09:00 | 生日祝福（模板 `birthday`） | `custom_rules.sh` |
| 12:00 | 午餐提醒（模板 `lunch`） | `custom_rules.sh` |
| 18:00 | 晚间问候（模板 `evening`） | `custom_rules.sh` |
| 18:00 | 调休提醒（仅明天补班时发，模板 `adjustment`） | `custom_rules.sh` |
| 18:30 | 周末问候（最后工作日 + 放假周跳过，模板 `weekend`） | `custom_rules.sh` |
| 定时 | 其它自定义规则 | `custom_rules.sh` |
| 12-30 / 12-31 每 60 分钟 | 年度数据更新（先判断、后替换，完成即停） | `annual_update.sh` |

> **推送类提醒全部由自定义规则触发**（`hp_custom_rules` 业务表，Web「定时提醒」页配置）：
> 时间、工作日条件、推送目标、开关都在规则上；各脚本内部自行判断当天该不该发。
> `reminder_daemon.sh` 不再直接发任何提醒，只负责数据预取与触发规则。

守护进程由 **`watchdog.sh` 常驻看护**保活：登录钩子调 `ensure` 自举拉起常驻 `daemon` 循环，每 60 秒检查并拉起缺失的守护进程 / 年度调度器 / Web 服务（本环境无 cron / systemd，不再使用 crontab `@reboot` 与 `*/5` 保活）；`daemon.sh` 的 start/stop/restart 由 `daemon.lock` 的 flock 互斥。运行日志统一写入 `hp_run_logs`，不落文件。

**调度可配置化**：上表的时间点、任务开关、主循环节拍与触发窗口全部存 `hp_env_config`，可在 Web「系统配置」页修改（见 `schedule_config.sh`），
守护进程每轮循环开头重读一次，**改完自动生效，无需重启**；未配置的项沿用上表默认值。

| 配置项 | 默认 | 说明 |
|--------|------|------|
| `SCHED_POLL_SECONDS` | 30 | 提醒守护进程主循环节拍（秒） |
| `SCHED_WINDOW_MINUTES` | 2 | 触发窗口：目标时间 ~ 目标时间+N 分钟 |
| `SCHED_PREFETCH_TIME` | 01:00 | 当日数据预取（留空即停用） |
| `SCHED_PREFETCH_BACKUP_TIME` | 07:55 | 备用预取（当天缓存缺失才跑） |
| `SCHED_ANNUAL_POLL_SECONDS` | 60 | 年度调度器主循环节拍（秒） |
| `SCHED_ANNUAL_UPDATE_DATE` / `_TIME` | 12-31 / 00:00 | 年度数据更新窗口最后一天及前一天 / 每日开始检查时间（时间点留空即停用） |
| `SCHED_ANNUAL_UPDATE_INTERVAL_MINUTES` | 60 | 窗口内检查 / 重试间隔（分钟） |
| `LOG_RETENTION_DAYS` | 15 | 日志保留天数，Web 服务启动及每 24 小时按此值删除过期记录 |

Web 端「系统配置 → 系统任务调度」分区可直接修改这些键（写入 `hp_env_config`，脚本每轮循环重读）：时间点用时间选择器，
年度更新日期用月日选择器，全部必填。

> 这里**只放不发消息的系统任务**（数据预取、年度更新）与节拍参数。
> 所有推送类提醒（早安 / 节日节气 / 月度 / 倒计时 / 生日 / 午餐 / 下班 / 调休预告 / 每周总结）
> 都在「定时提醒」规则里配（`hp_custom_rules` 业务表）。

**08:00 提醒优先级：**
1. 调休上班提醒（最高）
2. 节假日祝福 → 农历节日 → 二十四节气 → 特殊节日
3. 月度提醒（一个模板，按当天状态填文案）
4. 假期倒计时
5. 常规早安提醒（星座+黄历+励志语录）

> 农历节日 / 特殊节日的日期清单由 `hp_env_config` 的 `LUNAR_FESTIVALS` / `SPECIAL_DAYS` 维护（`MM-DD=名称;...`），
> 祝福语正文以 `hp_greetings` 为唯一真源；`BIRTHDAY_LIST` 同理，脚本内不再保留任何人员数据兜底。
> 其它由配置页维护的数据清单：`CITY_SLUG_MAP`（城市名归一化）、`HOLIDAY_TIPS`（节假日文案）、
> `SKILL_TEXT_LLM_PROMPT`（LLM 排版提示词）、`AIR_QUALITY_LEVELS`（AQI 等级与建议），脚本内均无静态副本。

---

## 手动触发

```bash
# 直接调用子脚本
bash scripts/workday_manager.sh morning     # 早安提醒
bash scripts/workday_manager.sh lunch       # 午餐提醒
bash scripts/workday_manager.sh evening     # 下班提醒
bash scripts/festival_greetings.sh all      # 节日祝福
bash scripts/birthday_reminder.sh           # 生日检查
bash scripts/custom_rules.sh                # 执行所有启用的自定义规则
bash scripts/custom_rules.sh test <ruleId>  # 测试指定规则（跳过触发条件）

# 按自然语言关键字路由
bash scripts/reminder.sh "生日提醒"
bash scripts/reminder.sh "周报"
bash scripts/reminder.sh "晚餐提醒"         # 动态匹配 custom_rules.json 中的规则名

# 生成信息卡片（返回 PNG 绝对路径）
bash scripts/tools/card.sh "天气"
bash scripts/tools/card.sh "A股大盘"
bash scripts/tools/card.sh "github trending"
```

### 自定义规则可委托的 template_id

规则命中 `custom_rules/runner.sh` 的 `TEMPLATE_SCRIPT_MAP` 时，到点直接委托给对应脚本执行（不再走消息模板渲染）。三类 template_id：

| 类别 | template_id | 说明 |
|------|-------------|------|
| 全量状态标识 | `holiday_all` `festival_all` `monthly_all` `birthday_all` `year_all` | 日常定时规则的唯一入口；runner 不传 `RULE_TEMPLATE_ID`，脚本按当天状态自选细分模板（`festival_all` 走 `all` 子命令一次跑完四个检查，先收集候选再按「当天实节 > 提前提醒」只发一条，避免同日多条节日消息）。`holiday_all` / `monthly_all` / `year_all` 各自只有一个模板，按状态填 `{holiday_phase}` / `{month_phase}` / `{year_phase}` 与 `{phase_tip}` |
| 提醒类 | `morning` `lunch` `evening` `adjustment` `birthday` `holiday` `lunar_festival` `solar_term` `special_day` `weekend` `update_report` | 委托 `scripts/` 下的提醒脚本，走 `send_wecom_message` 发 Markdown；用于精确指定某一种状态、测试与按需新建取数规则 |
| 卡片技能类 | `weather_card_gen` `weather_alert_card` `air_quality` `calendar` `almanac_card` `stock_market` `hk_stock` `us_stock` `exchange_rate` `gold_silver` `oil_price_card` `crypto_price` `ai_news_card` `ent_news` `intl_news` `weibo_hot` `bilibili_hot` `tencent_hot` `iqiyi_hot` `douyin_hot` `github_trending` `steam_hot` `earthquake` `daily_word` `history_today` `daily_wallpaper` `horoscope_card` `holiday_nager` | 委托 `scripts/tools/` 下的卡片脚本，取实时数据出 PNG 图片推送 |

### 卡片技能的输出形态：text（默认）/ card

规则上的 `output_mode` 开关控制卡片技能定时推送的形态：

| 值 | 行为 |
|----|------|
| `text`（默认） | 取 `bash tools/<key>.sh data` 的实时数据 → 交给 LLM 排版（`skill_text.sh` → `skill_text_llm.sh`）→ 走 `send_wecom_message`（尊重规则的 `webhookIds`） |
| `card` | 委托 `scripts/tools/<script>.sh` 出 PNG 图片卡片 → 走 `msgtype=image` |

相关约定：

- **排版统一交给 LLM**：`skill_text_llm.sh <技能key>` 内部跑 `bash tools/<key>.sh data`，把原始数据和业务名一起交给模型，
  直接产出可推送的 Markdown（15 行以内、禁止编造数值与日期）。没有解析器、也没有通用模板这一层
- 新增技能默认就有文本形态，**不用再加任何解析规则或模板**
- **企微不渲染 Markdown 表格**：`SKILL_TEXT_LLM_PROMPT` 已禁用表格、要求列表排版；推送前由
  `weather_config.sh` 的 `normalize_wecom_markdown` 把漏网的表格块转成列表（Web 侧 `normalizeWecomMarkdown` 同口径），
  没配消息模板的数据也不会把 `|` 与 `|---|` 原样发到群里
- LLM 受限流 / 余额不足 / 网络异常失败 → 回退卡片模式；`SKILL_TEXT_LLM=false` 可整体关掉文本形态
- 关闭方式：在「系统配置」页把 `SKILL_TEXT_LLM` 设为 `false`（存 `hp_env_config`）

约定与边界：

- 卡片技能类的 template_id 与 `scripts/tools/` 下脚本文件名（去 .sh）一致，映射见 `scripts/custom_rules/runner.sh` 的 `TEMPLATE_SCRIPT_MAP`
- 日常规则用 `*_all`：runner 委托时置空 `RULE_TEMPLATE_ID`，脚本按当天状态全量判断并自选细分模板；手动触发、测试与单模板标识则是另一层——单模板标识会 export `RULE_TEMPLATE_ID` 锁定本次只发的那一份，脚本仍先判断当天状态
- 假期/月度/年度各只有一个入口和一个模板（`holiday_all` / `monthly_all` / `year_all`）：脚本按当天状态生成阶段文案与 `{phase_tip}` 填进同一份正文，不再按状态分模板
- 消息模板正文的固定骨架不能改：每条都以 `{footer_brand}` 结尾（渲染为 `💡 *此消息由智能提醒系统发送*`），正文不再放 `━` 视觉分隔线；`bash scripts/template_utils.sh validate` 逐条校验落款并拦住残留分隔线
- 早餐 / 午餐 / 晚餐模板的 `> {daily_weather_brief}` 是当天事实：由 `template_utils.sh` 的 `load_content_config` 与 Web 预览侧 `content-config.ts` 从已预取的 `hp_daily_data.weather` 里取「未来天气」段当天那一行（取不到退回当前温度 / 天气状况，再取不到留空），不新增取数接口；空值时 `renderer.sh` / `core.ts` 会折叠多余空行
- 行首图标的唯一真源是寄语库文案（`sql/content/18_reminder_quotes.sql` 的 `quotes` / `*_tips` / `*_nutrition` / `weekend` 桶都自带图标，`quotes` 桶统一 `💪`）；模板正文与 `{reference_modules}` 只套引用块样式，不给 `{greeting}` / `{tips}` / `{quote}` 再叠图标前缀，标题与小节图标属于静态骨架、不在此列
- 卡片技能统一走 LLM 文本排版（PNG 出图 / `msgtype=image` 推送已下线）：无模板数据由 `skill_text_llm.sh` 排版成 Markdown 后走 `send_wecom_message`，尊重规则的 `webhookIds`；`weather_alert_card` 额外置 `CRON_MODE=1`，无异常天气时静默跳过
- 企微不渲染 Markdown 表格，推送前由 `normalize_wecom_markdown` 把表格块转成列表（Web 侧 `normalizeWecomMarkdown` 同口径）
- `qrcode`（content 必填）与 `diagram_card`（spec 必填）未纳入映射——参数无法在规则里表达
- 定时推送实时数据时务必用 template_id，不要把数据写死进 `message`，否则每天推的都是旧数据

---

## 年度数据更新

由 `annual_scheduler.sh` 在 **12 月最后两天**（`SCHED_ANNUAL_UPDATE_DATE` 默认 12-31，连同前一天即 12-30/12-31）按间隔轮询，绝不在次年 1 月 1 日才触发（那时「当前年 + 1」已是下下年）。每轮先 `check` 判断次年数据是否已更新（`hp_holiday_data` 目标年记录 + `hp_month_config` 12 个月），未就绪才 `sync` 获取并写入目标年份；两张业务表按 `year` 列多年份共存，写入只替换目标年份、历史年份保留，写入完成不再执行。也可手动执行：

```bash
bash scripts/annual_update.sh              # 按默认目标年份同步（12 月取次年，其余月份取当年）
bash scripts/annual_update.sh 2027         # 显式指定年份同步
bash scripts/annual_update.sh 2027 check   # 只判断 2027 年数据是否就绪，不写库；0=已更新，1=未更新
```

`sync` 主要步骤：

1. 获取国务院节假日数据 → `hp_holiday_data` 业务表（只替换目标年份的行）
2. 写入公司特别假 → `hp_holiday_data`（可传 `MM-DD` / `YYYY-MM-DD`，不传则自动识别春节前调休日；`holiday_config.sh` 只读库、不存副本）
3. 更新月份配置 → `hp_month_config` 业务表（从库内已有年份复制 12 个月，按目标年份重算 2 月天数与闰年标记后只替换该年份）

任一步失败返回 1，调度器按 `SCHED_ANNUAL_UPDATE_INTERVAL_MINUTES` 间隔重试；三步全成功后数据本身就是完成标记，调度器重启也不会重复拉取。

24 节气与农历节日运行时动态计算，无需更新；企业微信更新报告不再由本流程发送，改由自定义规则「年度更新报告」（`update_report` 模板 → `send_annual_report.sh` 读库核对）在 1 月 1 日推送核对结果。

---

## 日志与缓存

**日志统一入库**：脚本日志、Web console 日志、接口访问日志全部写入 MySQL 表
`hp_run_logs`（`log_utils.sh` → `log_db.sh`），不再生成 `scripts/*.log`、
`scripts/web_access.log`、`web/.runtime/*.jsonl` 等文件。每个脚本原有的
`LOG_FILE=...` 赋值现在只作为 `source` 来源标识，不创建文件。

```bash
bash scripts/view_logs.sh list                  # 列出所有来源及记录数
bash scripts/view_logs.sh view reminder_daemon  # 查看最近 50 条
bash scripts/view_logs.sh tail web_access       # 实时跟踪（轮询库）
bash scripts/view_logs.sh error                 # 最近错误
bash scripts/view_logs.sh states                # 统计
```

日志按 `LOG_RETENTION_DAYS`（默认 15 天）由 Web 定时任务与 `annual_scheduler.sh`
删除过期记录；也可在 Web「运行日志」页按记录筛选 / 分页 / 展开详情，列表的「地址」列直接显示 `GET /api/xxx?...` 请求地址。清空请用 `view_logs.sh clean` 或贾维斯 `manage_logs` 工具。「接口访问日志（历史）」
展示的是同一来源里更早的一批记录，不再是归档文件。

> AI 运行追踪写 `hp_ai_run_traces`；`api_responses/*` 是 `hp_external_batch` / `hp_external_item` 里的外部抓取批次，不属于日志。

**数据** 全部以 MySQL 业务表为唯一真源，由 Web 领域模块与 shell 脚本直连读写，运行时零文件依赖。通用通道是 `scripts/cache_db.sh` 的 `db_query`（只读 SELECT，输出平表行 JSON 数组）与 `db_exec`（事务内执行一组参数化写语句）；模板配置由三张 `hp_template*` 表合成、审批单落 `hp_ai_approvals`、看护节流与油价对比落 `hp_runtime_state`，通用状态 KV 表、模板元数据表与 `/api/cache` 通道均已下线。已下线的 11 张 `hp_cache_res_*` 分类表、`.cache/` 目录、按缓存键展开 JSON 的适配层，以及「缓存数据管理」页（`/cache-admin`）都不要再引用。

| 业务表 | 内容 |
|--------|------|
| `hp_daily_data` | 每日预获取数据（按 `date`，预取后仅保留当天） |
| `hp_custom_rules` / `hp_rule_webhooks` | 自定义规则与 Webhook 关联 |
| `hp_greetings` / `hp_reminder_quotes` | 祝福语与提醒寄语 |
| `hp_message_templates` / `hp_template_styles` / `hp_template_names` | 消息模板三张表 |
| `hp_cache_amap_geocode` / `hp_cache_dailyword_library` | 高德坐标与每日一词沉淀库 |
| `hp_holiday_data` / `hp_month_config` / `hp_daemon_sent_state` | 节假日 / 月度配置（前两张按 `year` 多年份共存，读写都带年份）/ 发送标记 |
| `hp_webhooks` / `hp_ai_model_configs` | 机器人配置与 AI 模型配置 |
| `hp_ai_conversations` / `hp_ai_messages` / `hp_ai_memory_items` | AI 会话与长期记忆 |