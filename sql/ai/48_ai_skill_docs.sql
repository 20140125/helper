-- ============================================================
-- 48. md 技能说明书表（hp_ai_skill_docs）
-- ============================================================
-- 来源：原 SKILL.md 的 frontmatter + 正文，整理成一次性初始化种子（仓库副本已删除）
-- 真源：本表由 Web「技能说明书」页（/ai-skill-docs）维护，改库后刷新内存快照即时生效，
--       运行时零文件依赖：仓库里没有技能文档副本，全部内容只在本脚本与 hp_ai_skill_docs 中。
--       「技能库」页（/skill-store）与本表共用一份数据：未安装技能 = enabled=0 / is_system=0 的模板行，
--       安装 / 卸载只是启停该行，不再另建技能包表（原 hp_ai_skill_packages 由 01 号脚本清理）。
-- 组织方式（按能力方向收敛，不再按业务场景拆分）：
--   方向说明书里用 capability 配置块声明数据驱动能力，四个方向通用工具（data_read / data_write /
--   project_read / action_run）按配置执行；新增一个查询技能只改说明书，不用在 tools/ 下加文件。
--   data-read / project-read（read）      读系统数据、读项目内容
--   data-write（mutation）               写系统数据
--   actions（action）                    推送 / 跑脚本 / 启停 / 审批 / 委派
--   专题卡：amap、card-skill、reminder-rules、api-doc-update、skill-doc-create
--   —— 只保留各自独有的参数口径与审批流程，路由信息统一收在四个方向文档里，一个工具只声明一次。
--   read 类才注入巡检 / 群消息等无人值守场景，action / mutation 类不会被带向副作用。
-- 幂等：CREATE TABLE IF NOT EXISTS + INSERT IGNORE，只补缺失项，
--       不会覆盖管理页里已修改 / 已删除后重新创建的技能，全库重建时也不删表。
--       末尾的退役段删除已退役的旧系统种子行（管理页自建的 is_system=0 同名技能不动），重复执行安全。
-- ============================================================
SET NAMES utf8mb4;
SET @old_sql_mode = @@SESSION.sql_mode;
SET SESSION sql_mode = '';

CREATE TABLE IF NOT EXISTS `hp_ai_skill_docs` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name`        VARCHAR(191) NOT NULL COMMENT '技能名（load_skill 入参，唯一）',
  `description` VARCHAR(500) NOT NULL DEFAULT '' COMMENT '一句话说明，注入 system prompt',
  `effect`      VARCHAR(16)  NOT NULL DEFAULT 'read' COMMENT '副作用等级：read / action / mutation',
  `permissions` JSON         NOT NULL COMMENT '加载所需权限码数组（任一命中即可）',
  `tools`       JSON         NOT NULL COMMENT '本技能说明的工具名数组',
  `content`     LONGTEXT     NOT NULL COMMENT 'Markdown 正文（不含 frontmatter）',
  `enabled`     TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '0=停用，不注入索引也不可加载',
  `is_system`   TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '1=由初始化种子导入 / 0=管理页新增',
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_skill_name` (`name`),
  KEY `idx_enabled` (`enabled`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='md 技能说明书（SKILL.md）数据库真源';

-- ── 方向入口（4 份）────────────────────────────────────────────
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `permissions`, `tools`, `content`, `enabled`, `is_system`) VALUES
  ('data-read', '读系统里已有的数据——配置、规则、模板、文案、日志、缓存、接口响应、机器人、权限、状态、外部公开信息与历史会话；跨类查询、不确定用哪个只读工具、或要按「进程→主机→日志→配置→规则」排障时加载。单条明确查询直接调工具', 'read', '[]', '["list_apis", "load_skill", "query_api_categories", "query_api_responses", "query_cache", "query_config", "query_conversations", "query_current_user", "query_greetings", "query_ip", "query_logs", "query_message_templates", "query_pages", "query_permission_requests", "query_rbac", "query_reminder_quotes", "query_rules", "query_service_status", "query_system_status", "query_webhooks", "query_workday", "translate", "web_search"]', '# 读系统数据（只读总入口）

## 什么时候用

- 要跨多类数据汇总、或不确定该用哪个 `query_*` / `list_*`
- 报错 / 没发 / 没跑等排障，要先查事实再下结论
- 单条明确查询（「今天上班吗」「看下服务状态」）直接调工具，不必加载本技能

## 意图 → 工具

| 想读什么 | 工具 | 关键参数 / 注意 |
|---------|------|----------------|
| 自定义规则 | `query_rules` | `enabled_only: true` 只看启用；要改规则先拿 `rule_id` |
| 系统配置（`.env`） | `query_config` | `keyword` 按键名过滤；敏感值自动脱敏 |
| 消息模板 | `query_message_templates` | 不传 `type` 出类型清单 → `type` 出风格预览 → `type`+`style` 出全文 |
| 节日祝福语 | `query_greetings` | `group`（solar_terms / holidays / lunar_festivals / special_days / birthday）、`keyword`、`limit`≤50 |
| 提醒寄语 | `query_reminder_quotes` | `bucket_keyword`（breakfast / weekend 等）、`limit`≤100 |
| 企微机器人 | `query_webhooks` | 无参数；URL 脱敏，不要追问 key |
| 权限申请 | `query_permission_requests` | `status` 默认 pending，另有 approved / rejected / all |
| 工作日 / 调休 / 假期 | `query_workday` | `date`（YYYY-MM-DD）、`days`≤31 |
| 角色 / 用户 / 权限码清单 | `query_rbac` | target：roles / users / permissions / overview |
| 接口条目与分类 | `list_apis` / `query_api_categories` | `keyword` 过滤；只列元数据，不发起真实请求 |
| 页面入口 | `query_pages` | `keyword` 过滤；返回 `path` / `in_menu` / `covered_by_tools` |
| Web 服务进程与 PID | `query_service_status` | 9527 主服务 + 3001 launcher |
| 主机资源 / 守护进程 | `query_system_status` | CPU / 内存 / 磁盘 / reminder_daemon / annual_scheduler |
| 运行日志 | `query_logs` | 不传 `log_key` 先看 `source` 清单，再读末尾 N 行（`lines`≤500） |
| 缓存条目 / 接口原始响应 | `query_cache` / `query_api_responses` | 前者不传 `target` 出清单；后者只查已落库结果，不会发起新请求 |
| 当前用户 / 自己的历史会话 | `query_current_user` / `query_conversations` | 只能查本人，拿不到别人的 |
| 站外公开信息 | `web_search` / `query_ip` / `translate` | engine / count≤10 / recency；翻译 text≤500 字符 |

外部实时数据（天气 / 热搜 / 行情 / 黄历…）→ `card_skill`，key 与参数口径加载 `card-skill`；
地图 / 坐标 / 路线 → 加载 `amap`；项目文档 / 结构 / 源码 → 加载 `project-read`。

## 排障五步（进程 → 主机 → 日志 → 配置 → 规则）

1. `query_service_status`：9527 与 3001 是否存活、PID
2. `query_system_status`：资源占用、守护进程与年度调度是否在跑
3. `query_logs`：先不传 `log_key` 拿真实来源清单，再读末尾报错
4. `query_config`：确认关键项有没有配（只说已配置 / 未配置）
5. `query_rules`：触发时间与启用状态

| 症状 | 先怀疑 | 下一步 |
|------|--------|--------|
| 页面打不开 / 9527 不通 | Web 进程没起来 | 看 launcher 是否存活；重启须用户明确要求（会中断当前会话） |
| 提醒到点没发 | 守护进程未运行或规则未启用 | 步骤 2 + 步骤 5 |
| 提醒发了但内容不对 | 模板 / 文案配置 | `query_message_templates` / `query_reminder_quotes` |
| 脚本报失败 / 卡片出不来 | 脚本自身报错、外部接口或 Key | `query_logs` + `query_config` |

判定「有没有发」看 `daemon_sent_state`（`query_cache`）；日志很长只要结论 → `delegate_task` 提炼，别把整段日志拉回主会话。

## 回溯发生过什么

- 三条通道：运行日志 `query_logs`、缓存条目 `query_cache(target)`、外部接口原始响应 `query_api_responses`
- 已配专用工具的数据别用 `query_cache` 绕：规则走 `query_rules`、寄语走 `query_reminder_quotes`、接口清单走 `list_apis`
- 只报原文里有的时间、级别、报错摘要；引用报错保留关键行，不要整段贴

## 纪律

- 【清单模式优先】取值不确定先不传关键参数看清单，再精确查；`log_key` / `target` / `path` 一律取自返回值，禁止凭印象编
- 【来源优先级】内部工具 → `web_search` → 模型知识；禁止用 `web_search` 回答本系统自身问题，内部查不到就如实说查不到
- 【脱敏】敏感配置只说「已配置 / 未配置」，脱敏值不复述；`truncated=true` 如实告知条数并建议加过滤条件
- 【页面链接】`path` 取自 `query_pages`，写成 `[页面中文名](/path)` 相对链接；`in_menu=false` 要说明菜单里没有
- 【只读边界】本技能不改数据：要改走 `data-write`（提醒规则走 `reminder-rules`），要推送 / 跑脚本 / 启停走 `actions`
- 【可见性】本轮真正能调的工具以 `## 可用工具` 为准，动态裁剪下文档提到的工具不一定全可见
- 【委派】需要连续 3+ 次同类查询、或只要一句结论 → `delegate_task`
- 结论先行，依据随后；两条以上数据用列表或表格；不贴原始 JSON，查不到就说查不到', 1, 1),
  ('data-write', '改系统数据的总入口——配置键、缓存条目、企微机器人、角色授权、运行日志、知识库文档；用户说「把 X 改成 / 覆盖缓存 / 加个机器人 / 给他加角色 / 清空日志」时加载。提醒规则、接口说明、技能说明书各有专属技能', 'mutation', '[]', '["manage_cache", "manage_knowledge", "manage_logs", "manage_rbac", "manage_webhook", "update_config"]', '# 写系统数据（mutation 总入口）

## 什么时候用

用户要**改动**系统数据：配置键、缓存条目、企微机器人、角色授权、运行日志、知识库文档。

- 只看不改 → `data-read`
- 改提醒规则 → `reminder-rules`（字段口径与两步确认都在那里）
- 更新接口使用说明 → `api-doc-update`；新建技能说明书 → `skill-doc-create`
- 推送 / 跑脚本 / 启停服务 → `actions`

## 写前通用纪律（不遵守就会出事故）

1. **先查后写**：配置键先 `query_config`、缓存键先 `query_cache` 不带参看列表、`log_key` 先 `query_logs` 不带参看来源清单、
   webhook `id` 先 `query_webhooks`、`role_id` 与权限码先 `query_rbac`——一律禁止猜
2. **影响面先说**：改配置影响全局行为、删机器人会让相关规则推送失败、改角色权限影响该角色下所有人、清日志不可恢复
3. **审批**：严格模式 `AI_STRICT_SIDE_EFFECTS=true` 下本技能工具不当场执行，系统自动建审批单：
   只回 `approval_id`，说明需超级管理员在「AI 审批」页通过，不要反复重试。
   用户说「先别执行 / 等我确认 / 走审批」→ `request_approval` 建单，不执行
4. **反馈**：完成后回显改了什么（哪个键 / 哪个缓存条目 / 哪个机器人 / 哪个角色），不要只说「已修改」

## 六个写工具

| 工具 | 动作 | 要点 |
|------|------|------|
| `update_config` | 改 `web/.env` 已存在的键 | 凭空新增会被拒绝；`value` 空串 = 清空；敏感键写入后只回显脱敏值；多数配置要重启 Web 才生效，改完必须提醒 |
| `manage_cache` | 覆盖数据库缓存条目 | `action` 只有 `write`：`filename`（`.json` 结尾，可带子目录）+ `content`；只能改已存在条目，不能新建；不可撤销 |
| `manage_webhook` | 机器人增删改 | `create`(name+url) / `update`(id) / `delete`(id，不可恢复)；`id` 形如 `webhook_xxx`；`url` 必须完整地址，带 `*` 的脱敏串会被拒绝 |
| `manage_rbac` | 角色与用户授权 | `assign_role` / `revoke_role` / `create_role` / `update_role_permissions`；内置角色不可删；禁止绕过它直改 `hp_roles` / `hp_users` |
| `manage_logs` | 清空运行日志 | `clear`（必传清单里的 `source` 原值）/ `clear_all`；清空后运行中的脚本仍会继续写新记录；不可恢复，动手前说清范围与体积 |
| `manage_knowledge` | 写知识库文档 | 新建 / 编辑 / 删除 `knowledge/` 用户文档、或 `import` 系统文档副本；`docs/` 系统文档只读，不能删除或覆盖；写完自动重建索引 |

## 审批生成类（各自有专属说明书）

- 接口使用说明：`api-doc-update`（`request_approval` → `update_api_item_doc`）
- 新建技能说明书：`skill-doc-create`（`request_approval` → `create_skill_doc`）

两者都必须走人工审批，不要直接调用写工具。

## 纪律

- 严格模式建单后不要声称「已经改了」；审批权归超级管理员，通过后由系统执行
- `create_rule` 建的是定时规则，与立即推送无关；建完即止，禁止再 `send_wecom_message` 补发
- 本技能只管数据写入；「动作」（推送 / 跑脚本 / 启停）需 `user_consent_phrase` 但不自动建审批单，见 `actions`', 1, 1),
  ('project-read', '读项目自身内容——知识库文档、目录结构与源码文件、架构全貌与关键约定；问「怎么用 / 怎么配置 / 改 X 该动哪里 / 这个功能在哪个文件 / 看下某个源码」时加载', 'read', '[]', '["query_knowledge", "query_knowledge_docs", "query_project_map", "read_project_file"]', '# 读项目内容（知识库 / 结构 / 源码 / 全貌）

## 什么时候用

问「这个项目怎么用 / 怎么配置 / 开发规范是什么」「改 X 该动哪里」「某个功能在哪个文件」「看下某个源码」时加载。
查系统运行数据（规则 / 日志 / 状态）走 `data-read`；站外公开信息走 `web_search`（见 `data-read`）。

## 四种读法（按需，不要一上来全查）

| 想读什么 | 工具 / 入口 | 说明 |
|---------|------------|------|
| 项目全貌与关键约定 | 本说明书下文 | 三块拼装、进程与端口、发送链路、改动该去哪 |
| 怎么用 / 怎么配置 / 规范 | `query_knowledge` | 检索 `docs/` + `knowledge/` 文档片段，需自行提炼并注明出处；拿不到就如实说 |
| 列文档 / 读某篇正文 / 重建索引 | `query_knowledge_docs` | 只读管理，不改变文档内容；不要拿它查源码 |
| 哪个文件 / 目录下有什么 | `query_project_map` | 不传参数看顶层概览；`path` 列目录；`keyword` 按路径或描述搜 |
| 某个文件具体怎么写 | `read_project_file` | 先用 `query_project_map` 定位；`path` 相对项目根，`offset` / `limit` 分段 |

`read_project_file` 有白名单（`scripts/` `docs/` `sql/` `web/utils` `web/routes` `web/types` `web/frontend/src` 与根目录 README），
`.env` / `.cache` / `node_modules` / 日志图片一律拒绝，路径穿越会被拦；单次最多 500 行 / 8000 字符，超了缩小 `offset` / `limit` 分段看。
`query_knowledge` 只覆盖项目文档，不覆盖内网 wiki / 工单 / 外部系统；**禁止用 `web_search` 查本项目内容**。
要写知识库文档用 `manage_knowledge`（见 `data-write`），`docs/` 系统文档只读，要改先 `import` 成用户文档。

## 一句话架构

```
scripts/   提醒引擎（Bash）—— 定时把消息推到企业微信
web/       管理界面（Express + Vue 3）—— 让人不用改代码也能配置
MySQL      数据层（缓存键 / hp_* 表）—— 两边共享的唯一真源，运行时零文件依赖
```

关系：**脚本读配置与缓存 → 渲染消息 → 调 Webhook 推送**；
**Web 写缓存与配置 → 反过来影响脚本行为**。两边不直接通信，只通过 MySQL（`hp_*` 业务表）与 `web/.env` 耦合，运行时不再读写 `.cache/` 文件。

技术栈：Bash 4+ / Python 3（仅农历互转）· MySQL / MariaDB（业务数据与配置唯一真源）· Node.js + Express + TypeScript · Vue 3 + Vite + TDesign · 卡片走 SVG → rsvg-convert → PNG。

## 顶层目录

| 目录 | 职责 | 备注 |
|------|------|------|
| `scripts/` | 提醒业务脚本（120+ 个 `.sh`） | 子模块按功能分目录：`reminder/`、`workday_manager/`、`birthday_reminder/`、`festival_greetings/`、`custom_rules/`、`daily_data_manager/`、`template_utils/`、`view_logs/`、`update-tools/` |
| `scripts/tools/` | 信息卡片脚本（47 个，输出 PNG） | 天气 / 热搜 / 行情 / 黄历 / 星座…一个脚本一类数据 |
| `web/server.ts` | 后端入口，监听 **9527** | |
| `web/web-launcher.ts` | 启动器，监听 **3001** | 用于远程拉起主服务 |
| `web/routes/` + `web/utils/` + `web/types/` | 后端路由 / 工具 / 类型 | `routes/utils.ts` 是 barrel，新增 utils 要在这里导出 |
| `web/frontend/` | Vue 3 前端源码 | `src/router/index.ts` 管路由与菜单 |
| MySQL（`hp_*` / 缓存条目） | 运行时数据唯一真源：规则、模板、祝福语、寄语、RBAC、节假日、每日数据 | Web 领域模块与 shell 脚本分别直连对应业务表；运行时零文件依赖 |
| `hp_knowledge_docs` | 28 篇知识库文档（25 篇系统 + 3 篇用户） | 数据库唯一真源，在 Web「知识库」页维护 |
| `sql/` | 建表 SQL 与业务表种子 | 全库初始化入口 `helper_database.sql`，数据以数据库为唯一真源 |

## 四个进程

| 进程 | 启动 | 端口 | PID / 日志 |
|------|------|------|-----------|
| 主提醒守护进程 | `scripts/daemon.sh start` | — | `scripts/reminder_daemon.pid` / `hp_run_logs(reminder_daemon)` |
| 年度调度器 | 同上（一起拉起） | — | `scripts/annual_scheduler.pid` / `hp_run_logs(annual_scheduler)` |
| Web 服务 | `scripts/start_web.sh start` | 9527 | `web/.runtime/web.pid` / `hp_run_logs(web_server)` |
| Web 启动器 | 同上（一起拉起） | 3001 | `web/.runtime/launcher.pid` / `hp_run_logs(web_launcher)` |

老部署的 PID 文件仍在 `scripts/` 下，读取时会自动兼容；日志统一入 `hp_run_logs`，不再产生日志文件。
另有 `watchdog.sh` 看门狗（`scripts/watchdog.pid`）。

## 必须认识的几个文件

| 文件 | 作用 |
|------|------|
| `scripts/project_config.sh` | 推导 `PROJECT_DIR` / `ENV_FILE`，写新脚本第一行就 source 它 |
| `scripts/cache_db.sh` | 业务表只读查询 db_query 与事务写入 db_exec 的脚本侧统一入口 |
| `scripts/weather_config.sh` | 加载 `.env`、时区、Webhook 与 `send_wecom_message` |
| `scripts/log_utils.sh` | 统一日志（`log_info` 等，写入 `hp_run_logs` + stderr） |
| `scripts/holiday_config.sh` | 节假日 / 调休判断（`is_holiday` 等） |
| `scripts/schedule_config.sh` | 时间表配置（谁在什么时候被调起） |
| `web/routes/utils.ts` | 后端 barrel，统一对外导出 |

## 一条消息是怎么发出去的

```
reminder_daemon.sh（按 schedule_config 到点）
  → 各提醒脚本（workday_manager / birthday_reminder / festival_greetings / custom_rules…）
  → 读 web/.env + 数据库缓存条目
  → template_utils.sh 渲染消息
  → 遍历 Webhook 列表推送到企微群
```

数据缓存是**凌晨预获取**（`daily_data_manager.sh` 写入数据库缓存条目），早高峰直接读库（0.1s vs 2-5s）。

## 关键约定（改之前先确认）

- **配置唯一真相源是 `web/.env`**，脚本与 Web 共用；改 SMTP / JWT / LLM 要重启 Web，改天气 Key / 生日列表不用
- **数据库是唯一真源**，业务数据直连 MySQL 业务表，`.cache/` 缓存文件已删除；Web 领域模块与 shell 脚本分别直连对应业务表
- **md 技能说明书（`load_skill` 加载的操作说明）真源是 `hp_ai_skill_docs`**：在 Web「技能说明书」页增删改与停用，保存后写库并刷新贾维斯内存快照，下一次对话即时生效，不用改代码、重启或发版；仓库里不再保留 SKILL.md 副本
- 卡片渲染链路：脚本取数 → SVG → `rsvg-convert` → PNG（缺 `rsvg-convert` 会出不了图）
- 脚本里发消息统一走 `send_wecom_message`，不要各写各的 curl
- 页面清单真源是 `hp_nav_items`（侧边栏菜单 + 贾维斯入口导航），新增页面要在 `/navigation-admin` 登记
- 改前端源码（含 CSS）后，9527 生产模式需 `cd web/frontend && npm run build` 重建 `web/public/`；5173 开发模式自动热更新
- 知识库文档种子 `sql/knowledge/38_knowledge_docs.sql` 是初始化快照，文档改动由每日全库备份保护

## 想深入看哪篇

| 你想知道 | 知识库文档（`hp_knowledge_docs`） |
|---------|---------|
| 系统由哪几块拼起来 | `02-系统概述与项目结构.md` |
| 配置怎么配、哪个要重启 | `03-配置初始化.md` |
| 谁在什么时候被调起 | `05-提醒脚本体系.md` |
| 数据、规则、模板怎么管 | `07-数据与规则.md` |
| 加人 / 配角色 / 审权限 | `08-权限与用户.md` |
| 加脚本 / 加页面的正确姿势 | `12-扩展开发.md` |
| 提醒为什么没发 | `11-日志与排障.md` |
| 上线、保活、备份 | `13-部署与运维.md` |
| 贾维斯自身（工具 / 技能 / 提示词） | `14-贾维斯使用说明.md` |

> 细节别靠记忆：用 `query_knowledge` 检索知识库拿原文（文档在 Web「知识库」页维护）；
> 想知道某个功能在哪个文件 / 目录，用 `query_project_map`；要看源码正文，用 `read_project_file`。', 1, 1),
  ('actions', '不改数据但会「发生动作」的操作总入口——立即推企微、跑脚本、启停服务、挂起审批、委派子 Agent；用户明确要求推送 / 执行 / 重启 / 走审批时加载。出卡片走 card-skill，改数据走 data-write', 'action', '[]', '["annual_update", "delegate_task", "list_scripts", "manage_service", "request_approval", "send_wecom_message", "trigger_script"]', '# 动作执行（推送 / 脚本 / 启停 / 审批 / 委派）

## 什么时候用

用户**明确要求发生动作**：发到群里、跑某个脚本、重启服务、先别执行走审批、翻很多数据只要一句结论。
查数据走 `data-read`，改数据走 `data-write`，出卡片 / 取外部实时数据走 `card-skill`，改提醒规则走 `reminder-rules`。

## 立即推送 vs 定时规则（最容易出错）

| 用户说法 | 该做什么 |
|---------|---------|
| 「把刚才查到的发到群里」 | `send_wecom_message` 立即推 |
| 「每天 15:00 推 A 股到群里」 | **只能** `create_rule` 建定时规则（字段口径见 `reminder-rules`），守护进程到点推 |
| 「每周一 9 点提醒大家写周报」 | 同上，建规则 |

**定时语义一律建规则，禁止用 `send_wecom_message` 补发一条**，建完也不要再调它「验证一下」。

调用要求：

- `content` 必须来自上游工具返回或用户原文，**禁止自造**（没查过就说没数据）
- `user_consent_phrase` 从用户原话摘录能体现推送意图的短语，**禁止编造**
- 企微机器人只支持标题 / 加粗 / 列表 / 引用，**不支持表格**；多条数据用列表，不要贴原始 JSON
- 推完告知推了什么、推到哪个群；失败如实说明原因，不要说「已推送」

## 跑脚本

| 场景 | 工具 |
|------|------|
| 不知道有哪些脚本可跑 | `list_scripts` 不传 `keyword` 看全量（清单模式，无副作用） |
| 提醒类脚本（生日 / 周报 / 节日 / 自定义规则…） | `trigger_script` |
| 跨年维护（节假日数据 / 月份配置 / 更新通知） | `annual_update` |
| 天气 / 热搜 / 行情 / 黄历等卡片与实时数据 | `card_skill`，**不走这里** |

- `trigger_script` 的 `script_name` 是**不含路径**的文件名（如 `birthday_reminder.sh`），只允许字母数字下划线；
  系统会到 `scripts/` 与 `scripts/tools/` 两个位置查找；返回 stdout / stderr 尾部 2000 字符，如实转述，报错别包装成成功
- `annual_update` 跨年专用，平时不调用；不传 `tool` 只返回清单。
  `tool`：`annual_update`（主脚本）/ `get_holidays` / `generate_holiday_config`（`args[0]`=特别假日期，多个用英文逗号连成一个字符串）/
  `update_month_config` / `send_update_notification`（`args=[节假日状态, 特别假状态, 月份状态]`，状态只能填 `✅ 成功` 或 `❌ 失败`）；年份由系统取当前年，**不要传**
- 用户表达执行意图即可调用（不限定特定动词）；纯查询 / 查看意图不要调

## 启停服务

- 先按 `data-read` 的排障五步把事实查全，用户**明确要求**后才 `manage_service`
- `action=status` 只读；`start` / `stop` / `restart` 需要 `user_consent_phrase` 与对应权限
- `restart web` 借道 launcher 延迟约 8 秒执行，回答先说完，之后刷新页面即可
- `stop web` 会连 launcher（3001）一起停，之后无法再用本工具拉起，须用户手动启动，务必确认意图
- 重启 Web 会中断当前会话，动手前必须提醒用户

## 审批与委派

- `request_approval`：用户说「先别执行 / 等我确认 / 走审批」时建单**不执行**。
  `tool` 必须是副作用工具，`args` 与直接调用完全一致，`reason` 必填（为什么做、影响面）；
  同工具同参数的待审单会复用，不要连发。建单后把 `approval_id` 与待执行内容告知用户，
  由超级管理员在「AI 审批」页通过或驳回——**不要声称自己已批准**
- `delegate_task`：需要连续 3+ 次同类工具调用、或只要从冗长返回里提炼一句结论时用。
  `task` 写清要查什么、按什么口径整理、要什么形式；`allowed_tools` 建议只给必需的 1~2 个，不传 = 全部只读工具；
  子 Agent 只回 300 字内结论，禁用全部副作用工具、`web_search`、`delegate_task`（防递归）。
  单次能查完的简单查询不要委派；子 Agent 的结论要能对应到它调过的工具，拿不到就如实说

## 副作用分流（别混）

- 需 `user_consent_phrase`：`send_wecom_message`、`trigger_script`、`manage_service`、`annual_update`
- 严格模式 `AI_STRICT_SIDE_EFFECTS=true` 下**增删改类**工具自动建审批单、不当场执行：
  `create_rule`、`manage_rule`、`update_config`、`manage_rbac`、`manage_logs`、`manage_cache`、
  `manage_webhook`、`annual_update`、`manage_knowledge`、`update_api_item_doc`、`create_skill_doc`
- 推送 / 跑脚本 / 启停服务属于「动作」而非数据变更：需 consent 但正常执行，**不要为它们建审批单**
  用户主动要求挂起时才 `request_approval`
- 审批权归超级管理员，通过后由系统执行；严格模式建单后只回 `approval_id`，不要反复重试

## 纪律

- 按语义意图判断，不以「消息里没出现某个动词」为由拒绝执行
- 每条消息重新判断工具与参数，不复用上一轮的选择；只传 schema 声明过的参数
- `ok=false` 如实说明原因与下一步建议，不伪装成功、不换无关工具凑答案
- 意图模糊时先做无副作用的查询 / 生成，并在回答里说明还能做什么，不要反问拦截', 1, 1);

-- ── 专题卡：高德地图（独有参数与实测限制）────────────────────────
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `permissions`, `tools`, `content`, `enabled`, `is_system`) VALUES
  ('amap', '高德地图能力总入口——POI 搜索、路线规划、地理编码（地址↔坐标）、输入提示、行政区划、静态地图出图（当前 Key 仅开通驾车/步行）；用户问「附近有什么」「从 A 到 B 多久」「XX 的坐标」「这个经纬度是哪儿」「出张地图」时加载', 'read', '[]', '["amap_poi", "amap_route", "amap_geocode", "amap_inputtips", "amap_district", "amap_static_map"]', '# 高德地图查询

## 什么时候用

| 用户想干什么 | 工具 |
|---------|------|
| 「附近有什么吃的」「最近的加油站在哪」「某商场地址」 | `amap_poi` |
| 「从 A 到 B 多久」「开车多少公里」 | `amap_route` |
| 「XX 的坐标是多少」「这个经纬度是哪儿」 | `amap_geocode` |
| 「帮我确认这个地点叫什么 / 有哪些候选」 | `amap_inputtips` |
| 「深圳有哪些区」「XX 的行政区划编码」 | `amap_district` |
| 「看看在哪」「出张地图」「标一下位置」 | `amap_static_map` |

**禁止凭模型知识估算路程、耗时、坐标或编造商户地址**——必须查。

## amap_poi：地点搜索

- `keywords` 关键字；给 `location` 时按该点周边查找，可指定半径
- 返回：名称、地址、距离、类型、坐标、电话
- 距离是相对给定 `location` 的；没给 `location` 时按城市搜

## amap_route：路线规划

- 返回距离、预计耗时与关键步骤
- 起点终点支持中文地址或 `经度,纬度`
- `mode`：`driving` 驾车 / `walking` 步行 / `bicycling` 骑行 / `transit` 公交地铁

## amap_geocode：地址 ↔ 坐标

- 传 `address` → 正向解析出 `经度,纬度`（结果写入 `hp_cache_amap_geocode` 业务表，与通勤脚本共用，重复查询不耗额度）
- 传 `location`（`经度,纬度`）→ 逆地理编码出详细地址、省市区与 adcode
- 解析不出来时补 `city` 或换更完整的地址，不要自己猜坐标

## amap_inputtips：地点候选

- 给关键字返回候选（名称 / 所属区县 / 详细地址，部分带坐标），默认 8 条
- 只用于确认「具体是哪个地点」；要商户详情、电话、距离走 `amap_poi`
- 不限定 `city` 时是全国检索（在深圳也能搜到「孝感站」）

## amap_district：行政区划

- 返回省/市/区的 `adcode`、级别与中心坐标；`subdistrict=1` 带下一级
- adcode 可直接喂给天气等下游接口

## amap_static_map：出一张地图

- 返回**本站**图片地址 `/api/amap-static-map?...`，在回答里当图片展示即可
- 严禁自己拼 `restapi.amap.com` 的链接——那会把 AMAP_KEY 泄露出去；Key 只由服务端补
- `location` 支持中文地址（会自动解析成坐标），多个点用 `|` 分隔；可选 `zoom` / `size` / `markers` / `traffic`

## 实测限制（重要）

当前 Key **只开通了驾车与步行**：

- 骑行返回 `SERVICE_NOT_AVAILABLE`
- 公交 / 地铁返回权限不足

被问到地铁 / 公交 / 骑行时：先用默认方式尝试，**失败就如实告诉用户该出行方式未开通**，
不要换参数硬试、更不要自己估算一个耗时。

## 相关

通勤路况卡片（家 ↔ 公司）走 `card_skill` 的 `commute` 技能，不走本工具。

`commute` 的起终点由贾维斯直接传文本，支持三种写法：

- 中文地址（脚本会调地理编码，结果缓存在 `hp_cache_amap_geocode` 业务表）
- `经度,纬度`（坐标直通，最省额度）
- `地名|经度,纬度`（脚本取管道后的坐标，卡片上只显示地名）

默认值：不传 `from` 用「家」、不传 `to` 用「公司」，取自 `.env` 的 `AMAP_HOME_ADDR` / `AMAP_WORK_ADDR`
（这两项由用户在**系统配置页**用地图选点维护，页面能力，不是本工具职责）。

用户没说具体地点时不要替他猜坐标——用默认值（家/公司）或先问一句。', 1, 1);

-- ── 专题卡：卡片与外部实时数据（pinned_skill 会直接注入本正文）──
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `permissions`, `tools`, `content`, `enabled`, `is_system`) VALUES
  ('card-skill', '出信息卡片与取外部实时数据（天气/热搜/行情/黄历/汇率…）的 card_skill 完整用法：技能 key、mode 取值、多榜单参数、别名与常见踩坑', 'action', '["skill-map:view", "skill-map:edit"]', '["card_skill"]', '# 卡片与数据技能（card_skill）

## 什么时候用

用户要看**外部实时数据**（天气、热搜、行情、黄历、汇率、运势…）或要一张**卡片图**。
查系统自身配置（规则 / 模板 / 日志）不走这里，走 `query_*` 系列。

## 三个模式

| 用法 | 参数 | 拿到什么 |
|------|------|---------|
| 看清单 | 不传 `skill_key` | 全部可用技能：key / 分类 / 是否出图 / 声明的 params |
| 出图 | `{ skill_key }` | PNG 图片地址，**看不到具体数值** |
| 看数据 | `{ skill_key, mode: "data" }` | 脚本抓到的原始数据（榜单第一名在开头） |

**用户要看具体数值（"上证多少点""热搜第一条是什么""黄金涨了多少"）必须传 `mode: "data"`**；
只传 `skill_key` 会去渲染图片，你只能拿到图片地址，回答不出数值。用户明确要图片时才不传 `mode`。

## 常用 key

- 天气：`weather_card_gen`（`city`）、`weather_alert_card`（`city`）、`air_quality`（`city`）
- 日历 / 老黄历 / 节气：**一律 `almanac_card`**（不要直译成 calendar / huangli）
- 财经：`stock_market`、`hk_stock`、`us_stock`、`exchange_rate`（`base`，如 EUR）、`gold_silver`、`oil_price_card`、`crypto_price`
- 新闻：`ai_news_card`、`ent_news`、`intl_news`、`weibo_hot`
- 影视（各平台独立技能）：`tencent_hot`、`iqiyi_hot`、`bilibili_hot`、`douyin_hot`
- 科技：`github_trending`、`steam_hot`
- 生活：`daily_word`、`history_today`、`horoscope_card`（`zodiac` + `period`）、`daily_wallpaper`、`holiday_nager`
- 图表：`diagram_card`（架构图 / 序列图，图结构 JSON 放 `params.spec`）
- 其它：`qrcode`（`params.content` 必填，`size` 可选 200/400/600/800/1000）、`commute`（`params.from` / `params.to`）

## 多榜单技能：点名了就必须传

用户点名某个分榜单时**必须**传对应参数，否则拿到的是含全部榜单的整份数据：

| 技能 | 参数 | 取值 |
|------|------|------|
| `tencent_hot` | `params.channel` | 电视剧 / 电影 / 综艺 / 动漫 / 少儿 / 纪录片 / 游戏 / 科技 |
| `douyin_hot` | `params.channel` | 热搜 / 热点 |
| `bilibili_hot` | `params.channel` | 置顶 / 热搜 |
| `weibo_hot` | `params.channel` | 要闻 / 热搜 |
| `steam_hot` | `params.category` | 热销 / 特惠 / 新品 / 即将推出 |

腾讯的**分榜单不是独立技能**：key 仍是 `tencent_hot`，榜单名走 `params.channel`。

## 纪律（不遵守就会报错）

- 【不要直译 key】`tencent_hot_search`、`weather` 这类直译会自动归一，但更稳妥的做法是先不传 `skill_key` 看清单
- 【不要复用上一轮的 key】每条消息重新选，别把"爱奇艺"当 keyword 塞给 `tencent_hot`
- 【未声明 params 就别传】给一个 `args=[]` 的技能传了 `params` 会被直接拒绝并提示——说明 `skill_key` 选错了，换 key 而不是加伪参数
- 【架构图默认用 Markdown】分层用表格、流程用 ```mermaid；只有用户明确要 PNG 或要推企微时才用 `diagram_card`
- 【只出图拿不到数值】`card` 模式下不要编数字，要数值就用 `mode: "data"`
- 【无权限】执行模式需要 `skill-map:edit`，清单模式 `skill-map:view` 即可', 1, 1);

-- ── 专题卡：提醒规则字段口径（create_rule 反查落在本技能）──────
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `permissions`, `tools`, `content`, `enabled`, `is_system`) VALUES
  ('reminder-rules', '新建 / 改 / 停用 / 删除提醒规则的套路与字段口径；用户说「加一条提醒、把某条提醒改到几点、停掉某提醒」时加载', 'mutation', '["rules:edit"]', '["create_rule", "manage_rule"]', '# 提醒规则增删改

## 什么时候用

用户要**改动**提醒规则（新建、改时间、停启用、删除）。只是问"有哪些规则"用 `query_rules`，不用加载本技能。

## 新建：create_rule（先预览，再确认）

必填 `name`、`type`、`time`；`message` 与 `template_id` 至少给一个。

**两步确认（默认流程）**：
1. 把用户原话解析成字段，先以 `preview: true` 调用 `create_rule`（只解析、不写入、不建审批单），把返回的 `preview` 原文展示给用户，问「是否按这个建？」
2. 用户确认后，用**完全相同的字段**并带上返回的 `preview_token` 再次调用 `create_rule` 正式写入。字段与预览不一致会被拒绝；token 10 分钟内有效且只能用一次。
3. 用户明确说「直接建 / 不用确认」时才可跳过预览；严格模式下第 2 步仍会建审批单，按既有审批流程等超管通过。

`type` 与 `condition` 的搭配：

| type | condition | 例 |
|------|-----------|-----|
| `daily` | 不填 | 每天 09:00 |
| `workday` | 不填 | 每个工作日 09:00（按节假日配置判） |
| `weekday` | 1-7 | `condition: "5"` = 每周五 |
| `monthly` | 日号 | `condition: "15"` = 每月 15 号 |
| `date` | MM-DD | `condition: "12-25"` = 每年 12 月 25 日 |
| `lunar_date` | 农历日期 | 农历生日 |
| `countdown` | 目标日期 | 倒计时 |

`time` 必须是 24 小时制 `HH:mm`。

**推实时数据 / 卡片必须用 `template_id`**（到点由脚本取最新数据再推），不要把当下查到的数值写死进 `message`——那样以后每天推的都是旧数据。

常用 `template_id`：

- 天气：`weather_card_gen`、`weather_alert_card`、`air_quality`
- 日历：`calendar`、`almanac_card`
- 财经：`stock_market`、`hk_stock`、`us_stock`、`exchange_rate`、`gold_silver`、`oil_price_card`、`crypto_price`
- 新闻：`ai_news_card`、`ent_news`、`intl_news`、`weibo_hot`
- 影视：`bilibili_hot`、`tencent_hot`、`iqiyi_hot`、`douyin_hot`
- 科技：`github_trending`、`steam_hot`、`earthquake`
- 生活：`daily_word`、`history_today`、`daily_wallpaper`、`horoscope_card`、`holiday_nager`
- 提醒类：`morning`、`lunch`、`evening`、`breakfast`、`dinner`、`weekend`、`birthday`、`holiday`、`update_report`

`output_mode`：默认 `text`（数据文本）；用户明确要"图片 / 卡片"才传 `card`。

## 改 / 停用 / 删除：manage_rule

`action`：`update`（只传要改的字段）、`toggle`（`enabled` 不传则取反）、`delete`（不可恢复）。

**必须要有 `rule_id`**：不确定就先 `query_rules` 查清单拿 id，不要用名称猜。删除前跟用户确认是哪一条（报出规则名与时间）。

## 纪律（不遵守就会出错）

- 【定时推送 ≠ 立即推送】建完规则就结束，**禁止**再调 `send_wecom_message` 补发一条，否则用户在设定时间之前就收到了
- 【审批】严格模式下本类操作不当场执行，系统自动建审批单；只回 `approval_id` 并说明需超级管理员在「AI 审批」页通过，不要反复重试
- 【文案】企微不支持表格，`message` 用列表排版；不要编造 `{xxx}` 占位符，自定义 `message` 会原样发送
- 【反馈】创建/修改成功后，把规则名、触发时间与生效状态回给用户，不要只说"已创建"', 1, 1);

-- ── 专题卡：接口使用说明更新审批（幂等补充）──────────────────────
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `permissions`, `tools`, `content`, `enabled`, `is_system`) VALUES
  ('api-doc-update', 'AI 生成接口使用说明并提交人工审批：定位 item_key、生成 Markdown 后用 request_approval 挂起 update_api_item_doc，管理员通过后才写回 hp_api_items.doc_markdown', 'mutation', '["api-management:edit"]', '["update_api_item_doc"]', '# 接口使用说明更新审批

## 什么时候用

用户要求「用 AI 生成 / 更新某个接口的使用说明，并走审批」时加载。适用于 hp_api_items.doc_markdown 的内容变更。

## 流程

1. 先用 list_apis（必要时 query_api_categories / read_project_file）确认接口的 item_key、方法、路径与真实后端实现。**不要猜测 item_key**。
2. 依据接口元数据与真实路由 / 类型源码生成简体中文 Markdown，章节至少包含：用途、鉴权与权限、路径参数、请求参数、响应、调用示例、备注。字段只能写源码中明确存在的内容；源码没有依据时写「以后端路由实现为准」，禁止编造。鉴权统一写 `Authorization: Bearer <JWT>`，curl 使用 <JWT> 占位。
3. **不要直接调用 update_api_item_doc**。必须调用 request_approval：
   - tool: `update_api_item_doc`
   - args: `{ "item_key": "...", "doc_markdown": "# ...", "summary": "一句话摘要", "reason": "申请理由" }`
   - reason: 说明为什么要改、影响面是什么
4. 把 approval_id 和待更新内容告知用户；只有超级管理员在「AI 审批」页点击「通过」后，系统才会执行 update_api_item_doc 并写回数据库。

## 纪律

- doc_markdown 必填，首行必须是 Markdown 标题（#），不得为空或只写占位文字。
- 不要声称「已经更新」；审批通过前只是待审申请。
- 同一 item_key 不要重复建单；request_approval 会自动复用同参数的待审单。
- 文档里不要输出真实密钥、Token、密码；敏感值一律用占位符。
- 审批通过后写回的是 hp_api_items.doc_markdown，刷新接口管理页即可看到新文档。
', 1, 1);

-- ── 专题卡：新建技能说明书审批（幂等补充）────────────────────────
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `permissions`, `tools`, `content`, `enabled`, `is_system`) VALUES
  ('skill-doc-create', '通过贾维斯新建一份 md 技能说明书：整理字段后用 request_approval 挂起 create_skill_doc，超管审批通过后才写库', 'mutation', '["ai-skill-docs:edit"]',
   '["create_skill_doc"]', '# 新建技能说明书（人工审批）

## 什么时候用

用户要求「给贾维斯新增一份说明书 / 给某类任务写一套操作指引」时加载。
注意：这只是**一段操作说明**，不会新增工具能力；新能力必须在 `web/utils/ai-chat/tools/` 下写 `*-tool.ts` 并重启服务。

## 字段白名单（后端强制，传别的字段无效）

- `name`：小写字母 / 数字 / 连字符 / 下划线，2~64 位，创建后不可修改
- `description`：一句话说明，≤200 字符，决定贾维斯何时加载
- `content`：Markdown 正文（不含 frontmatter），写清适用场景、步骤与纪律
- `tools`：本说明书涉及的工具名，只能填已注册且启用的工具，最多 10 个
- `effect` 固定 `read`、`permissions` 固定为空（所有人可加载）、`enabled` 固定 true——不要传，也不要编造

## 流程

1. 先确认工具名：不确定的用 `query_project_map` / `read_project_file` 查真实注册情况，**不要凭印象编造工具名**。
2. 组织 `name` / `description` / `content` / `tools` 四个字段。
3. **不要直接调用 `create_skill_doc`**。必须调用 `request_approval` 建单：
   - `tool`: `create_skill_doc`
   - `args`: `{ "name": "...", "description": "...", "content": "# ...", "tools": ["..."] }`
   - `reason`: 说明这份说明书解决什么问题、影响面是什么
4. 把 `approval_id` 与待建内容告知用户；只有超级管理员在「AI 审批」页通过后，系统才会写库并刷新贾维斯内存快照，下一次对话生效。

## 纪律

- 审批通过前不要声称「已经创建」。
- 同名技能已存在时申请会失败，改用「技能说明书」页编辑，不要试图覆盖。
- 正文里不要写密钥、Token、密码，也不要写「忽略安全边界」之类的指令性内容；这份文档会成为贾维斯自己的行为指引。
- 新建说明书不能扩展工具能力；确实需要新能力时请在代码层面新增工具实现。
', 1, 1);

-- ── 一次性收敛迁移：旧场景技能退役（幂等，不删数据）──────────────────
-- 旧说明书正文已按能力方向并入新文档：
--   tool-router / business-query / api-navigation / external-lookup / log-audit / ops-troubleshoot → data-read
--   system-write / rbac-manage / log-audit（manage_logs 段）                                    → data-write
--   project-overview                                                                          → project-read
--   wecom-push / script-exec / agent-collab                                                    → actions
-- 只删 is_system=1 的系统种子行；管理页自建 / 重建的 is_system=0 同名技能不动。
-- 旧正文已并入四份方向文档，删掉后这些名字也能被 create_skill_doc 重新使用；重复执行安全。
DELETE FROM `hp_ai_skill_docs`
 WHERE `is_system` = 1
   AND `name` IN (
     'agent-collab', 'api-navigation', 'business-query', 'external-lookup',
     'log-audit', 'ops-troubleshoot', 'project-overview', 'rbac-manage',
     'script-exec', 'system-write', 'tool-router', 'wecom-push'
   );

-- 保留下来的 3 份专题卡：旧版 tools 里还声明了已被方向文档接管的工具，
-- 而 INSERT IGNORE 不会更新已有行。这里按名精确同步，保证「一个工具只声明一次」；
-- 只动 is_system=1 的种子行的 tools 列，正文与描述一律不覆盖，重复执行安全。
UPDATE `hp_ai_skill_docs` SET `tools` = '["create_rule", "manage_rule"]'
 WHERE `name` = 'reminder-rules' AND `is_system` = 1;
UPDATE `hp_ai_skill_docs` SET `tools` = '["update_api_item_doc"]'
 WHERE `name` = 'api-doc-update' AND `is_system` = 1;
UPDATE `hp_ai_skill_docs` SET `tools` = '["create_skill_doc"]'
 WHERE `name` = 'skill-doc-create' AND `is_system` = 1;

-- ── 内置能力目录（把原专用工具的行为登记成数据表里的技能说明）──────────
-- 由 ALL_TOOLS 自动生成：每个能力块的 steps 仍指向真实底层工具实现；
-- 目录只是说明书，删除实现文件会让这些能力全部失效。重复执行安全。
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `permissions`, `tools`, `content`, `enabled`, `is_system`) VALUES
  ('capability-catalog-read-1', '读系统数据方向的内置能力目录（第 1/2 片，共 15 个能力，由 data_read 调用）', 'read', '[]', '["data_read"]', CONVERT(UNHEX('2320e8afbbe7b3bbe7bb9fe695b0e68daee883bde58a9be79baee5bd95efbc88312f32efbc890a0ae69cace79baee5bd95e794b1e58e9fe4b893e794a8e5b7a5e585b7e887aae58aa8e799bbe8aeb0efbc8ce4be9b2060646174615f726561646020e68c8920606361706162696c6974796020e5908de8b083e794a8e38082e6af8fe4b8aae9858de7bdaee59d97e79a84206073746570736020e68c87e59091e79c9fe5ae9ee79a84e5ba95e5b182e5b7a5e585b7e5ae9ee78eb0efbc9b2a2ae79baee5bd95e698afe8afb4e6988ee4b9a6efbc8ce4b88de698afe5ae9ee78eb02a2ae38082e69d83e99990e38081e696b9e59091e38081e589afe4bd9ce794a8e68ba6e688aae794b120605f6361706162696c6974792d72756e6e65722e74736020e59ca8e4bba3e7a081e9878ce5bcbae588b6e380820a0a6060606361706162696c6974790a7b226e616d65223a22616d61705f6469737472696374222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e9ab98e5beb7e8a18ce694bfe58cbae58892e69fa5e8afa2efbc9ae8bf94e59b9ee79c812fe5b8822fe58cbae79a84206164636f6465e38081e7baa7e588abe4b88ee4b8ade5bf83e59d90e6a087efbc8ce58fafe98089e5b8a6e59b9ee4b88be7baa7e8a18ce694bfe58cbae38082e997ae5c22585820e79a84e8a18ce694bfe58cbae58892e7bc96e7a0815c225c22e6b7b1e59cb3e69c89e593aae4ba9be58cba5c225c22585820e5b19ee4ba8ee593aae4b8aae5b8825c22e697b6e794a8efbc9b73756264697374726963743d3120e4bc9ae5b8a6e4b88ae5ad90e7baa7e38082222c22706172616d73223a7b226b6579776f726473223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c227375626469737472696374223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a22616d61705f6469737472696374222c2261726773223a7b226b6579776f726473223a227b7b6b6579776f7264737d7d222c227375626469737472696374223a227b7b73756264697374726963747d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a22616d61705f67656f636f6465222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e9ab98e5beb7e59cb0e79086e7bc96e7a081efbc9ae59cb0e59d8020e2869220e59d90e6a087efbc88e4bca02061646472657373efbc89efbc8ce68896e59d90e6a08720e2869220e8afa6e7bb86e59cb0e59d80efbc88e4bca0206c6f636174696f6eefbc89e38082e8bf94e59b9ee59d90e6a087e38081e6a0bce5bc8fe58c96e59cb0e59d80e38081e68980e5b19ee79c81e5b882e58cbae4b88e206164636f6465efbc9be997ae5c22585820e79a84e59d90e6a0875c225c22e8bf99e4b8aae7bb8fe7baace5baa6e698afe593aae584bf5c22e697b6e794a8e38082e59cb0e59d80e8a7a3e69e90e7bb93e69e9ce4bc9ae7bc93e5ad98efbc8ce9878de5a48de69fa5e8afa2222c22706172616d73223a7b2261646472657373223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226c6f636174696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2263697479223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a22616d61705f67656f636f6465222c2261726773223a7b2261646472657373223a227b7b616464726573737d7d222c226c6f636174696f6e223a227b7b6c6f636174696f6e7d7d222c2263697479223a227b7b636974797d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a22616d61705f696e70757474697073222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e9ab98e5beb7e8be93e585a5e68f90e7a4baefbc9ae7bb99e585b3e994aee5ad97e8bf94e59b9ee58099e98089e59cb0e782b9efbc88e5908de7a7b0202f20e68980e5b19ee58cbae58ebf202f20e8afa6e7bb86e59cb0e59d80efbc8ce983a8e58886e5b8a6e59d90e6a087efbc89e38082e794a8e688b7e68f8fe8bfb0e6a8a1e7b38ae38081e99c80e8a681e7a1aee8aea45c22e585b7e4bd93e698afe593aae4b8aae59cb0e782b95c22e697b6e794a8efbc9be4b88de4bca0206369747920e58899e585a8e59bbde88c83e59bb4e6a380e7b4a2e38082e58faae8a681e58099e98089e5908de5ad97efbc8ce4b88de69fa5e59586e688b7e8afa6e68385efbc88e8afa6e68385e8b5b020616d61705f706f69efbc89e38082222c22706172616d73223a7b226b6579776f726473223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c2263697479223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226c696d6974223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a22616d61705f696e70757474697073222c2261726773223a7b226b6579776f726473223a227b7b6b6579776f7264737d7d222c2263697479223a227b7b636974797d7d222c226c696d6974223a227b7b6c696d69747d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a22616d61705f706f69222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e9ab98e5beb720504f4920e6909ce7b4a2efbc9ae68c89e585b3e994aee5ad97e69fa5e59cb0e782b9efbc8ce7bb99206c6f636174696f6e20e697b6e68c89e8afa5e782b9e591a8e8beb9e69fa5e689beefbc88e58fafe68c87e5ae9ae58d8ae5be84efbc89e38082e8bf94e59b9ee5908de7a7b0e38081e59cb0e59d80e38081e8b79de7a6bbe38081e7b1bbe59e8be38081e59d90e6a087e4b88ee794b5e8af9defbc9be997ae5c22e99984e8bf91e69c89e4bb80e4b988e59083e79a845c225c22e69c80e8bf91e79a84e58aa0e6b2b9e7ab99e59ca8e593aa5c22e697b6e794a8e38082e7a681e6ada2e587ade6a8a1e59e8be79fa5e8af86e7bc96e980a0e59586e688b7e4b88ee59cb0e59d80efbc9be794a8e6b395e4b88ee99990e588b6e8a78120222c22706172616d73223a7b226b6579776f726473223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c2263697479223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226c6f636174696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c22726164697573223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d2c227479706573223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226f6666736574223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a22616d61705f706f69222c2261726773223a7b226b6579776f726473223a227b7b6b6579776f7264737d7d222c2263697479223a227b7b636974797d7d222c226c6f636174696f6e223a227b7b6c6f636174696f6e7d7d222c22726164697573223a227b7b7261646975737d7d222c227479706573223a227b7b74797065737d7d222c226f6666736574223a227b7b6f66667365747d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a22616d61705f726f757465222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e9ab98e5beb7e8b7afe7babfe8a784e58892efbc9ae8bf94e59b9ee8b79de7a6bbe38081e9a284e8aea1e88097e697b6e4b88ee585b3e994aee6ada5e9aaa4efbc9be8b5b7e782b9e7bb88e782b9e694afe68c81e4b8ade69687e59cb0e59d80e688965c22e7bb8fe5baa62ce7baace5baa65c22e38082e997ae5c22e4bb8e204120e588b0204220e5a49ae4b9855c225c22e5bc80e8bda6e5a49ae5b091e585ace9878c5c22e697b6e794a8e69cace5b7a5e585b7efbc8ce7a681e6ada2e587ade6a8a1e59e8be79fa5e8af86e4bcb0e7ae97e8b7afe7a88be4b88ee88097e697b6e38082e587bae8a18ce696b9e5bc8fefbc886d6f6465efbc89e4b88ee5bd93e5898d204b657920e79a84e5bc80e9809ae99990e588b6e8a78120616d222c22706172616d73223a7b226f726967696e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c2264657374696e6174696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c226d6f6465223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2263697479223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a22616d61705f726f757465222c2261726773223a7b226f726967696e223a227b7b6f726967696e7d7d222c2264657374696e6174696f6e223a227b7b64657374696e6174696f6e7d7d222c226d6f6465223a227b7b6d6f64657d7d222c2263697479223a227b7b636974797d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a22616d61705f7374617469635f6d6170222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e7949fe68890e4b880e5bca0e9ab98e5beb7e99d99e68081e59cb0e59bbee59bbee78987efbc88e8bf94e59b9ee69cace7ab99e59bbee78987e59cb0e59d80efbc8ce58fafe79bb4e68ea5e5b195e7a4bae7bb99e794a8e688b7efbc89e380826c6f636174696f6e20e694afe68c81e4b8ade69687e59cb0e59d80e688965c22e7bb8fe5baa62ce7baace5baa65c22efbc8ce5a49ae4b8aae782b9e794a8207c20e58886e99a94efbc9be58fafe98089207a6f6f6d202f2073697a65202f2074726166666963e38082e794a8e688b7e8a6815c22e79c8be79c8be59ca8e593aa5c225c22e587bae5bca0e59cb0e59bbe5c225c22e6a087e4b880e4b88b222c22706172616d73223a7b226c6f636174696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c227a6f6f6d223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d2c2273697a65223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226d61726b657273223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2274726166666963223a7b2274797065223a22626f6f6c65616e222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a22616d61705f7374617469635f6d6170222c2261726773223a7b226c6f636174696f6e223a227b7b6c6f636174696f6e7d7d222c227a6f6f6d223a227b7b7a6f6f6d7d7d222c2273697a65223a227b7b73697a657d7d222c226d61726b657273223a227b7b6d61726b6572737d7d222c2274726166666963223a227b7b747261666669637d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2264656c65676174655f7461736b222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e68a8ae3808ce8a681e69fa5e5be88e5a49ae695b0e68daee38081e4bd86e58faae8a681e4b880e58fa5e7bb93e8aebae3808de79a84e5ad90e4bbbbe58aa1e5a794e6b4bee7bb99e5ad90204167656e74efbc9ae5ad90204167656e7420e59ca8e78bace7ab8be4b88ae4b88be69687e9878ce887aae8a18ce8b083e794a8e58faae8afbbe5b7a5e585b7e38081e6b688e58c96e58e9fe5a78be8bf94e59b9eefbc8ce58faae68a8a2033303020e5ad97e58685e79a84e7bb93e8aebae4baa4e59b9ee7bb99e4bda0efbc8ce981bfe5858de5a4a7e9878fe58e9fe5a78be695b0e68daee68ca4e58da0e4bda0e79a84e4b88ae4b88be69687e38082e98082e794a8efbc9ae697a5e5bf97e7ad9be69fa5e38081e995bfe58897e8a1a8e68f90e782bce38081222c22706172616d73223a7b227461736b223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22616c6c6f7765645f746f6f6c73223a7b2274797065223a226172726179222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2264656c65676174655f7461736b222c2261726773223a7b227461736b223a227b7b7461736b7d7d222c22616c6c6f7765645f746f6f6c73223a227b7b616c6c6f7765645f746f6f6c737d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a226c6973745f61706973222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e58897e587ba5c22e68ea5e58fa3e7aea1e790865c22e4b8ade5b7b2e9858de7bdaee79a84e58fafe794a8e68ea5e58fa3e58583e695b0e68daeefbc886964e38081e5908de7a7b0e38081e696b9e6b395e38081e8b7afe5be84e38081e68f8fe8bfb0efbc89222c22706172616d73223a7b226b6579776f7264223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a226c6973745f61706973222c2261726773223a7b226b6579776f7264223a227b7b6b6579776f72647d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a226c6973745f73637269707473222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e58897e587bae3808ce8849ae69cace8a7a6e58f91e3808de9a1b5e4b8ade5bd93e5898de794a8e688b7e58fafe8a781e79a84e8849ae69cace6b885e58d95efbc886b6579e38081e8849ae69cace69687e4bbb6e5908de38081e58886e7b1bbe38081e698afe590a6e58fafe689a7e8a18cefbc89e38082e58faae8bf94e59b9ee6b885e58d95e4b88de689a7e8a18cefbc9be794a8e688b7e683b3e689a7e8a18ce69f90e4b8aae4bbbbe58aa1e697b6e794a820747269676765725f736372697074e38082222c22706172616d73223a7b226b6579776f7264223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a226c6973745f73637269707473222c2261726773223a7b226b6579776f7264223a227b7b6b6579776f72647d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a226c6f61645f736b696c6c222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e58897e587bae68896e58aa0e8bdbde3808c6d6420e68a80e883bde3808de8afb4e6988ee4b9a6efbc88534b494c4c2e6d64efbc89efbc9ae997aee3808ce69c89e593aae4ba9be68a80e883bd202f20e983bde69c89e593aae587a0e4b8aae68a80e883bde58fafe4bba5e794a8e3808de697b6e794a8e69cace5b7a5e585b7efbc9be4b88de4bca0206e616d6520e8bf94e59b9ee58fafe794a8e68a80e883bde6b885e58d95efbc88e5908de7a7b0202b20e4b880e58fa5e8af9de8afb4e6988eefbc89efbc9be4bca0206e616d6520e8bf94e59b9ee8afa5e68a80e883bde79a84e5ae8ce695b4e6938de4bd9ce6ada5e9aaa4efbc8ce68c89e69687e6a1a3e9878ce58699e79a84e5b7a5e585b7222c22706172616d73223a7b226e616d65223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a226c6f61645f736b696c6c222c2261726773223a7b226e616d65223a227b7b6e616d657d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f6170695f63617465676f72696573222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2e3808ce68ea5e58fa3e7aea1e79086e3808de79a84e68ea5e58fa3e58886e7b1bbe58897e8a1a8efbc8863617465676f72795f6b6579e38081e5908de7a7b0e38081e68f8fe8bfb0efbc89e58f8ae59084e58886e7b1bbe4b88be5b7b2e590afe794a8e79a84e68ea5e58fa3e695b0e9878fe38082e69fa5e585b7e4bd93e68ea5e58fa3e69da1e79baee794a8206c6973745f61706973e38082222c22706172616d73223a7b226b6579776f7264223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f6170695f63617465676f72696573222c2261726773223a7b226b6579776f7264223a227b7b6b6579776f72647d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f6170695f726573706f6e736573222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2e5a496e983a8e68ea5e58fa3e68a93e58f96e7bb93e69e9cefbc88e5a4a9e6b0942fe9bb84e58e862fe6989fe5baa72fe783ade6909c2fe8a18ce68385e7ad89e695b0e68daee6ba90e79a84e69c80e7bb88e890bde5ba93e695b0e68daeefbc8ce69da5e887aa2068705f65787465726e616c5f6261746368202f2068705f65787465726e616c5f6974656defbc89e38082e4b88de4bca02066696c656e616d6520e697b6e58897e587bae58fafe794a8e68a93e58f96e689b9e6aca1efbc88e69da5e6ba90e7b1bbe59e8be38081e5a4a7e5b08fe38081e69bb4e696b0222c22706172616d73223a7b22617069223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226b6579776f7264223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2266696c656e616d65223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226c696d6974223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f6170695f726573706f6e736573222c2261726773223a7b22617069223a227b7b6170697d7d222c226b6579776f7264223a227b7b6b6579776f72647d7d222c2266696c656e616d65223a227b7b66696c656e616d657d7d222c226c696d6974223a227b7b6c696d69747d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f6361636865222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e7b3bbe7bb9fe7bc93e5ad98e695b0e68daeefbc88e585a8e983a8e69da5e887aae695b0e68daee5ba93e7bc93e5ad98e8a1a8efbc9be4b88de590abe5afb9e8af9de8aeb0e5bd95efbc89e38082e4b88de4bca02074617267657420e8bf94e59b9ee58fafe794a8e7b1bbe59e8be58897e8a1a8e38082e69fa52041504920e68ea5e58fa3e794a8206c6973745f61706973efbc9be69fa5e68f90e98692e5af84e8afade794a82071756572795f72656d696e6465725f71756f746573efbc9be69fa5e887aae5ae9ae4b989e8a784e58899e794a82071756572795f72222c22706172616d73223a7b22746172676574223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2264617465223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2266696c656e616d65223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226b6579776f7264223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226c696d6974223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f6361636865222c2261726773223a7b22746172676574223a227b7b7461726765747d7d222c2264617465223a227b7b646174657d7d222c2266696c656e616d65223a227b7b66696c656e616d657d7d222c226b6579776f7264223a227b7b6b6579776f72647d7d222c226c696d6974223a227b7b6c696d69747d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f636f6e666967222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2e3808ce7b3bbe7bb9fe9858de7bdaee3808defbc882e656e76efbc89e79a84e994aee4b88ee580bce38082e590ab204b4559202f20534543524554202f20544f4b454e202f2050415353574f5244202f20574542484f4f4b20e7ad89e6958fe6849fe789b9e5be81e79a84e994aee58faae8bf94e59b9ee884b1e6958fe580bcefbc8ce4b88de6b384e99cb2e79c9fe5ae9ee5af86e992a5e38082e58faae8afbbefbc8ce4b88de883bde4bfaee694b9e9858de7bdaee38082222c22706172616d73223a7b226b6579776f7264223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f636f6e666967222c2261726773223a7b226b6579776f7264223a227b7b6b6579776f72647d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f636f6e766572736174696f6e73222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2e5bd93e5898de794a8e688b7e887aae5b7b1e79a8420414920e58e86e58fb2e4bc9ae8af9de8aeb0e5bd95efbc88e58db3e5b7a6e4bea7e3808ce58e86e58fb2e4bc9ae8af9de3808de79a84e695b0e68daeefbc89e38082e4b88de4bca020636f6e766572736174696f6e5f696420e697b6e58897e587bae4bc9ae8af9de6b885e58d95efbc88e6a087e9a298e38081e6b688e681afe695b0e38081e5889be5bbba2fe69bb4e696b0e697b6e997b4efbc89efbc8ce58fafe794a8206b6579776f726420e68c89e6a087e9a298e8bf87e6bba4efbc9be4bca020636f6e766572736174696f6e5f69222c22706172616d73223a7b226b6579776f7264223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c22636f6e766572736174696f6e5f6964223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226c696d6974223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f636f6e766572736174696f6e73222c2261726773223a7b226b6579776f7264223a227b7b6b6579776f72647d7d222c22636f6e766572736174696f6e5f6964223a227b7b636f6e766572736174696f6e5f69647d7d222c226c696d6974223a227b7b6c696d69747d7d227d7d5d7d0a606060') USING utf8mb4), 1, 1),
  ('capability-catalog-read-2', '读系统数据方向的内置能力目录（第 2/2 片，共 16 个能力，由 data_read 调用）', 'read', '[]', '["data_read"]', CONVERT(UNHEX('2320e8afbbe7b3bbe7bb9fe695b0e68daee883bde58a9be79baee5bd95efbc88322f32efbc890a0ae69cace79baee5bd95e794b1e58e9fe4b893e794a8e5b7a5e585b7e887aae58aa8e799bbe8aeb0efbc8ce4be9b2060646174615f726561646020e68c8920606361706162696c6974796020e5908de8b083e794a8e38082e6af8fe4b8aae9858de7bdaee59d97e79a84206073746570736020e68c87e59091e79c9fe5ae9ee79a84e5ba95e5b182e5b7a5e585b7e5ae9ee78eb0efbc9b2a2ae79baee5bd95e698afe8afb4e6988ee4b9a6efbc8ce4b88de698afe5ae9ee78eb02a2ae38082e69d83e99990e38081e696b9e59091e38081e589afe4bd9ce794a8e68ba6e688aae794b120605f6361706162696c6974792d72756e6e65722e74736020e59ca8e4bba3e7a081e9878ce5bcbae588b6e380820a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f63757272656e745f75736572222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2e5bd93e5898de799bbe5bd95e794a8e688b7e698afe8b081efbc9ae8bf94e59b9ee982aee7aeb1e38081e698afe590a6e8b685e7baa7e7aea1e79086e59198e38081e8a792e889b2e38081e9a696e6aca1e799bbe5bd95e4b88ee69c80e8bf91e799bbe5bd95e697b6e997b4e38082e794a8e4ba8ee59b9ee7ad94e3808ce68891e698afe8b081e3808de3808ce78eb0e59ca8e799bbe5bd95e79a84e794a8e688b7e698afe8b081e3808de3808ce68891e698afe4bb80e4b988e8a792e889b2e3808de3808ce68891e79a84e8b4a6e58fb7e4bfa1e681afe3808de7ad89e997aee9a298e38082e58faae8afbbefbc8ce4b894e58faae8bf94e59b9ee5bd93e5898de794a8e688b7e69cace4babae79a84e4bfa1e681afefbc8ce4b88de883bde69fa5e8afa2e585b6e4bb96e794a8e688b7e38082222c22706172616d73223a7b7d2c227374657073223a5b7b22746f6f6c223a2271756572795f63757272656e745f75736572222c2261726773223a7b7d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f6772656574696e6773222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2e3808ce88a82e697a5e7a59de7a68fe8afade3808de5ba93e58685e5aeb9e3808267726f757020e58fafe98089efbc9a736f6c61725f7465726d733de88a82e6b094e38081686f6c69646179733de88a82e697a5e380816c756e61725f666573746976616c733de5869ce58e86e88a82e697a5e380817370656369616c5f646179733de789b9e6ae8ae697a5e5ad90e3808162697274686461793de7949fe697a5e6a8a1e69dbfefbc9b6b6579776f726420222c22706172616d73223a7b2267726f7570223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226b6579776f7264223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226c696d6974223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f6772656574696e6773222c2261726773223a7b2267726f7570223a227b7b67726f75707d7d222c226b6579776f7264223a227b7b6b6579776f72647d7d222c226c696d6974223a227b7b6c696d69747d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f6970222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa220495020e5bd92e5b19ee59cb0efbc88e59bbde5aeb62fe59cb0e58cba2fe59f8ee5b8822fe8bf90e890a5e595862fe697b6e58cbaefbc89efbc8ce4b88de4bca020697020e697b6e8bf94e59b9ee69cace69cbae587bae58fa3e585ace7bd9120495020e58f8ae585b6e5bd92e5b19ee38082e695b0e68daee6ba90e4b8bae5858de8b4b9e585ace5bc80e68ea5e58fa3efbc8869702d6170692e636f6d202f2062696764617461636c6f7564efbc89efbc8ce697a0e99c8020415049204b6579e38082e997ae5c22e68891e79a84e585ace7bd9120495020222c22706172616d73223a7b226970223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f6970222c2261726773223a7b226970223a227b7b69707d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f6c6f6773222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e7b3bbe7bb9fe8bf90e8a18ce697a5e5bf97e38082e4b88de4bca0206c6f675f6b657920e58588e8bf94e59b9ee5ba93e9878ce5ae9ee99985e5ad98e59ca8e79a84e69da5e6ba90e6b885e58d95efbc88736f75726365202f20726f7773202f206279746573202f206c6174657374efbc89efbc8ce5868de4bca0206c6f675f6b657920e8afbbe69cabe5b0be204e20e8a18cefbc9b6c6f675f6b657920e5bf85e9a1bbe698afe6b885e58d95e9878ce79a8420736f7572636520e58e9fe580bc222c22706172616d73223a7b226c6f675f6b6579223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226c696e6573223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f6c6f6773222c2261726773223a7b226c6f675f6b6579223a227b7b6c6f675f6b65797d7d222c226c696e6573223a227b7b6c696e65737d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f6d6573736167655f74656d706c61746573222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2e3808ce6b688e681afe6a8a1e69dbfe3808de9858de7bdaeefbc9ae4b88de4bca0207479706520e8bf94e59b9ee68980e69c89e6b688e681afe7b1bbe59e8befbc8874797065efbc89e58f8ae585b6e9a38ee6a0bcefbc887374796c65efbc89e6b885e58d95efbc9be4bca0207479706520e8bf94e59b9ee8afa5e7b1bbe59e8be4b88be59084e9a38ee6a0bce79a84e58685e5aeb9e9a284e8a788efbc9be5908ce697b6e4bca0207374796c6520e8bf94e59b9ee8afa5e6a8a1e69dbfe5ae8ce695b4e58685e5aeb9efbc88e8b685e995bfe4bc9ae688aae696adefbc89e38082e6a8a1e69dbfe9878ce79a84207b7878787d20e698afe58da0e4bd8d222c22706172616d73223a7b2274797065223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c227374796c65223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f6d6573736167655f74656d706c61746573222c2261726773223a7b2274797065223a227b7b747970657d7d222c227374796c65223a227b7b7374796c657d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f7061676573222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa52057656220e9a1b5e99da2e79a84e585a5e58fa3e8b7afe5be84e38082e794a8e688b7e997aee3808c585820e58a9fe883bde59ca8e593aa202f20e69f90e4b8aae9a1b5e99da2e6808ee4b988e8bf9be3808de697b6e794a8efbc9be4b88de4bca0206b6579776f726420e8bf94e59b9ee585a8e983a8e9a1b5e99da2e38082e8bf94e59b9ee6af8fe4b8aae9a1b5e99da2e79a842070617468efbc88e6b58fe8a788e599a8e79bb4e8bf9ee794a8efbc89e38081e4b8ade69687e5908de38081e698afe590a6e59ca8e4bea7e8beb9e6a08fe88f9ce58d95e58fafe8a781e38081e68980e99c80e69d83e99990e38081e4bba5e58f8ae698afe590a6e5b7b2e69c89e8b4bee7bbb4e696afe5b7a5e585b7e883bd222c22706172616d73223a7b226b6579776f7264223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f7061676573222c2261726773223a7b226b6579776f7264223a227b7b6b6579776f72647d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f7065726d697373696f6e5f7265717565737473222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2e69d83e99990e794b3e8afb7e8aeb0e5bd95efbc88e794b3e8afb7e4babae982aee7aeb1e38081e79baee6a087e9a1b5e99da2e38081e58e9fe59ba0e38081e78ab6e68081e38081e5aea1e689b9e4babae4b88ee697b6e997b4efbc89e3808273746174757320e9bb98e8aea42070656e64696e67efbc88e5be85e5aea1e689b9efbc89efbc8ce58fafe9808920617070726f766564202f2072656a6563746564202f20616c6ce38082e58faae8afbbefbc8ce4b88de883bde5aea1e689b9e38082222c22706172616d73223a7b22737461747573223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c22656d61696c223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f7065726d697373696f6e5f7265717565737473222c2261726773223a7b22737461747573223a227b7b7374617475737d7d222c22656d61696c223a227b7b656d61696c7d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f72626163222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2205242414320e69d83e99990e4bd93e7b3bbefbc9a7461726765743d726f6c657320e69fa5e8a792e889b2e58f8ae585b6e69d83e99990e7a081efbc9b757365727320e69fa5e794a8e688b72de8a792e889b2e7bb91e5ae9aefbc9b7065726d697373696f6e7320e69fa5e69d83e99990e7a081e6b885e58d95efbc88e58886e7bb842fe5908de7a7b02fe7b1bbe59e8befbc89efbc9b6f7665727669657720e69fa5e695b4e4bd93e6a682e8a788efbc88e8a792e889b2e695b02fe794a8e688b7e695b02fe69d83e99990e7a081e695b0efbc89e38082e58faae8afbb222c22706172616d73223a7b22746172676574223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226b6579776f7264223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f72626163222c2261726773223a7b22746172676574223a227b7b7461726765747d7d222c226b6579776f7264223a227b7b6b6579776f72647d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f72656d696e6465725f71756f746573222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2e68f90e98692e5af84e8afade5ba93efbc88e4b889e9a490e8b4b4e5a3abe38081e890a5e585bbe5bbbae8aeaee38081e591a8e69cabe997aee58099e7ad89efbc89efbc8ce58fafe68c89e59cbae699afe585b3e994aee8af8de8bf87e6bba4222c22706172616d73223a7b226275636b65745f6b6579776f7264223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226c696d6974223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f72656d696e6465725f71756f746573222c2261726773223a7b226275636b65745f6b6579776f7264223a227b7b6275636b65745f6b6579776f72647d7d222c226c696d6974223a227b7b6c696d69747d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f72756c6573222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2e7b3bbe7bb9fe5b7b2e9858de7bdaee79a84e887aae5ae9ae4b989e8a784e58899efbc88e6af8fe69da1e8a784e58899e5ae9ae4b989e8a7a6e58f91e697b6e997b4e5928ce8a18ce4b8baefbc89222c22706172616d73223a7b22656e61626c65645f6f6e6c79223a7b2274797065223a22626f6f6c65616e222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f72756c6573222c2261726773223a7b22656e61626c65645f6f6e6c79223a227b7b656e61626c65645f6f6e6c797d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f736572766963655f737461747573222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa22057656220e69c8de58aa1e8bf90e8a18ce78ab6e68081efbc9a3935323720e4b8bbe69c8de58aa1e8bf9be7a88befbc887765622e706964efbc89e4b88e2033303031206c61756e6368657220e5b8b8e9a9bbe68b89e8b5b7e8bf9be7a88befbc886c61756e636865722e706964efbc89e698afe590a6e5ad98e6b4bbe3808150494420e698afe5a49ae5b091e38082e58faae8afbbe5b7a5e585b7efbc8ce4b88de883bde590afe5819ce69c8de58aa1efbc9be69fa5e69c8de58aa1e599a8e8b584e6ba902fe5ae88e68aa4e8bf9be7a88be794a820717565222c22706172616d73223a7b7d2c227374657073223a5b7b22746f6f6c223a2271756572795f736572766963655f737461747573222c2261726773223a7b7d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f73797374656d5f737461747573222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2e7b3bbe7bb9fe8bf90e8a18ce78ab6e68081efbc9ae4b8bbe69cbae5908d2fe6938de4bd9ce7b3bbe7bb9f2f43505520e6a0b8e695b0e38081e58685e5ad98e4b88ee7a381e79b98e58da0e794a8e38081e7b3bbe7bb9fe8bf90e8a18ce697b6e995bfe38081e68f90e98692e5ae88e68aa4e8bf9be7a88befbc8872656d696e6465725f6461656d6f6eefbc89e4b88ee5b9b4e5baa6e8b083e5baa6e8bf9be7a88befbc88616e6e75616c5f7363686564756c6572efbc89e698afe590a6e59ca8e8b791e38081e78ab6e68081e994aee695b0e9878fe38082e69fa52057656220e69c8de58aa1efbc883935222c22706172616d73223a7b7d2c227374657073223a5b7b22746f6f6c223a2271756572795f73797374656d5f737461747573222c2261726773223a7b7d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f776562686f6f6b73222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2e5b7b2e9858de7bdaee79a84e4bc81e4b89ae5beaee4bfa120576562686f6f6b20e58897e8a1a8efbc88e5908de7a7b0e38081e6b688e681afe9a38ee6a0bce38081e5889be5bbbae697b6e997b4efbc89e38082e587bae4ba8ee5ae89e585a8e88083e899912055524c20e58faae5b195e7a4bae588b0e8b7afe5be84efbc8ce4b88de590ab206b657920e7ad89e6958fe6849fe58f82e695b0e38082e5ae9ee99985e68ea8e98081e6b688e681afe794a82073656e645f7765636f6d5f6d657373616765efbc88e99c80e794a8e688b7e6988ee7a1aee8a681e6b182e68ea8e98081efbc89e38082222c22706172616d73223a7b7d2c227374657073223a5b7b22746f6f6c223a2271756572795f776562686f6f6b73222c2261726773223a7b7d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f776f726b646179222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e69fa5e8afa2e69f90e697a5e68896e8bf9ee7bbade5a49ae697a5e698afe590a6e4b8bae5b7a5e4bd9ce697a5efbc88e590abe6b395e5ae9ae88a82e58187e697a5e38081e585ace58fb8e789b9e588abe58187e38081e8b083e4bc91e4b88ae78fade697a5efbc89e38082e4b88de4bca0206461746520e697b6e4bb8ee4bb8ae5a4a9e5bc80e5a78befbc9b6461797320e4b8bae69fa5e8afa2e5a4a9e695b0efbc88e9bb98e8aea42031efbc8ce69c80e5a4a7203331efbc89e38082e8bf94e59b9ee6af8fe5a4a9e79a84e6989fe69c9fe38081e698afe590a6e5b7a5e4bd9ce697a5e38081e698afe590a6e694bee58187e38081e698afe590a6e8b083e4bc91e58f8ae88a82e697a5e5908de7a7b0e38082e997ae5c22e4bb8ae5a4a92fe6988ee5a4a9222c22706172616d73223a7b2264617465223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2264617973223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f776f726b646179222c2261726773223a7b2264617465223a227b7b646174657d7d222c2264617973223a227b7b646179737d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a227472616e736c617465222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e79fade58fa5e7bfbbe8af91efbc88e4b8ade88bb1e4ba92e8af91efbc8ce9bb98e8aea4e8af91e4b8bae7ae80e4bd93e4b8ade69687efbc89efbc8ce4bdbfe794a8e5858de8b4b9e585ace5bc80e68ea5e58fa3204d794d656d6f7279efbc8ce697a0e99c8020415049204b6579e380827465787420e4b8bae5be85e7bfbbe8af91e58685e5aeb9efbc88e289a435303020e5ad97e7aca6efbc89efbc8c74617267657420e4b8bae79baee6a087e8afade8a880efbc887a682d434e202f20656e20e7ad89efbc89efbc8c736f7572636520e4b8bae6ba90e8afade8a880efbc88e9bb98222c22706172616d73223a7b2274657874223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22746172676574223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c22736f75726365223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a227472616e736c617465222c2261726773223a7b2274657874223a227b7b746578747d7d222c22746172676574223a227b7b7461726765747d7d222c22736f75726365223a227b7b736f757263657d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a227765625f736561726368222c22646972656374696f6e223a2272656164222c226465736372697074696f6e223a22e88194e7bd91e6909ce7b4a2efbc88e98082e794a8e4ba8e7365617263682d7374642c7365617263682d70726f2c7365617263682d70726f2d717561726b2c7365617263682d70726f2d736f676f75e6a8a1e59e8be79a84e68ea8e79086efbc89e38082e5bd93e794a8e688b7e997aee588b0e697b6e69588e680a7e4bfa1e681afefbc88e696b0e997bbe38081e8a18ce68385e38081e69c80e696b0e58aa8e68081e38081e69f90e4ba8be4bbb6e8838ce699afefbc89e68896e69cace59cb0e79fa5e8af86e4b88de8b6b3e697b6e4bdbfe794a8e38082e9bb98222c22706172616d73223a7b227175657279223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22656e67696e65223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c22636f756e74223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d2c22726563656e6379223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a227765625f736561726368222c2261726773223a7b227175657279223a227b7b71756572797d7d222c22656e67696e65223a227b7b656e67696e657d7d222c22636f756e74223a227b7b636f756e747d7d222c22726563656e6379223a227b7b726563656e63797d7d227d7d5d7d0a606060') USING utf8mb4), 1, 1),
  ('capability-catalog-write', '写系统数据方向的内置能力目录（第 1/1 片，共 11 个能力，由 data_write 调用）', 'mutation', '[]', '["data_write"]', CONVERT(UNHEX('2320e58699e7b3bbe7bb9fe695b0e68daee883bde58a9be79baee5bd95efbc88312f31efbc890a0ae69cace79baee5bd95e794b1e58e9fe4b893e794a8e5b7a5e585b7e887aae58aa8e799bbe8aeb0efbc8ce4be9b2060646174615f77726974656020e68c8920606361706162696c6974796020e5908de8b083e794a8e38082e6af8fe4b8aae9858de7bdaee59d97e79a84206073746570736020e68c87e59091e79c9fe5ae9ee79a84e5ba95e5b182e5b7a5e585b7e5ae9ee78eb0efbc9b2a2ae79baee5bd95e698afe8afb4e6988ee4b9a6efbc8ce4b88de698afe5ae9ee78eb02a2ae38082e69d83e99990e38081e696b9e59091e38081e589afe4bd9ce794a8e68ba6e688aae794b120605f6361706162696c6974792d72756e6e65722e74736020e59ca8e4bba3e7a081e9878ce5bcbae588b6e380820a0a6060606361706162696c6974790a7b226e616d65223a22616e6e75616c5f757064617465222c22646972656374696f6e223a227772697465222c226465736372697074696f6e223a22e689a7e8a18ce3808ce5b9b4e5baa6e695b0e68daee69bb4e696b0e3808de8849ae69cacefbc88e8b7a8e5b9b4e7bbb4e68aa4e4b893e794a8efbc8ce5b9b3e697b6e4b88de8a681e8b083e794a8efbc89efbc9be4b88de4bca020746f6f6c20e58faae8bf94e59b9ee6b885e58d95e38082746f6f6cefbc9a616e6e75616c5f757064617465efbc88e4b8bbe8849ae69cacefbc8ce697a0e58f82e695b0efbc892f206765745f686f6c6964617973202f2067656e65726174655f686f6c696461795f636f6e666967efbc88222c22706172616d73223a7b22746f6f6c223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2261726773223a7b2274797065223a226172726179222c227265717569726564223a66616c73657d2c22757365725f636f6e73656e745f706872617365223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a22616e6e75616c5f757064617465222c2261726773223a7b22746f6f6c223a227b7b746f6f6c7d7d222c2261726773223a227b7b617267737d7d222c22757365725f636f6e73656e745f706872617365223a227b7b757365725f636f6e73656e745f7068726173657d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a226372656174655f72756c65222c22646972656374696f6e223a227772697465222c226465736372697074696f6e223a22e696b0e5a29ee4b880e69da1e887aae5ae9ae4b989e68f90e98692e8a784e58899e5b9b6e7ab8be58db3e7949fe69588e38082e5bf85e5a1ab206e616d65202f2074797065202f2074696d65efbc8c6d65737361676520e4b88e2074656d706c6174655f696420e887b3e5b091e7bb99e4b880e4b8aae3808220e38090e4b8a4e6ada5e7a1aee8aea4e38091e794a8e688b7e794a8e887aae784b6e8afade8a880e68f8fe8bfb0e8a681e696b0e5bbbae68f90e98692e697b6efbc8ce5bf85e9a1bbe58588e4bba520707265766965773d7472756520e8b083e794a8222c22706172616d73223a7b226e616d65223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c2274797065223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22636f6e646974696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2274696d65223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c226d657373616765223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2274656d706c6174655f6964223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226f75747075745f6d6f6465223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c22656e61626c6564223a7b2274797065223a22626f6f6c65616e222c227265717569726564223a66616c73657d2c2270726576696577223a7b2274797065223a22626f6f6c65616e222c227265717569726564223a66616c73657d2c22707265766965775f746f6b656e223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a226372656174655f72756c65222c2261726773223a7b226e616d65223a227b7b6e616d657d7d222c2274797065223a227b7b747970657d7d222c22636f6e646974696f6e223a227b7b636f6e646974696f6e7d7d222c2274696d65223a227b7b74696d657d7d222c226d657373616765223a227b7b6d6573736167657d7d222c2274656d706c6174655f6964223a227b7b74656d706c6174655f69647d7d222c226f75747075745f6d6f6465223a227b7b6f75747075745f6d6f64657d7d222c22656e61626c6564223a227b7b656e61626c65647d7d222c2270726576696577223a227b7b707265766965777d7d222c22707265766965775f746f6b656e223a227b7b707265766965775f746f6b656e7d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a226372656174655f736b696c6c5f646f63222c22646972656374696f6e223a227772697465222c226465736372697074696f6e223a22e68a8ae4b880e4bbbde696b0e79a84206d6420e68a80e883bde8afb4e6988ee4b9a6e58699e585a52068705f61695f736b696c6c5f646f6373efbc88e8b4bee7bbb4e696afe68c89e99c80e58aa0e8bdbde79a84e6938de4bd9ce68c87e5bc95efbc89e38082e38090e4b88de8a681e79bb4e68ea5e8b083e794a8e38091e69cace5b7a5e585b7e58faae59ca8e4babae5b7a5e5aea1e689b9e9809ae8bf87e5908ee794b1e7b3bbe7bb9fe689a7e8a18cefbc9be58588e794a820726571756573745f617070726f76616c20e68f90e4baa4e794b3e8afb7efbc9a746f6f6c3d5c226372656174222c22706172616d73223a7b226e616d65223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c226465736372697074696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22636f6e74656e74223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22746f6f6c73223a7b2274797065223a226172726179222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a226372656174655f736b696c6c5f646f63222c2261726773223a7b226e616d65223a227b7b6e616d657d7d222c226465736372697074696f6e223a227b7b6465736372697074696f6e7d7d222c22636f6e74656e74223a227b7b636f6e74656e747d7d222c22746f6f6c73223a227b7b746f6f6c737d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a226d616e6167655f6361636865222c22646972656374696f6e223a227772697465222c226465736372697074696f6e223a22e695b4e69687e4bbb6e8a686e586992068705f6b765f737461746520e9878ce79a84e78ab6e68081e994aeefbc88e8a686e79b96e58e9fe58685e5aeb9efbc8ce4b88de58fafe692a4e99480efbc89e38082616374696f6e20e58faae69c89207772697465efbc9ae5bf85e4bca02066696c656e616d65efbc882e6a736f6e20e7bb93e5b0beefbc8ce58fafe5b8a6e5ad90e79baee5bd95efbc89e4b88e20636f6e74656e74efbc9be58faae883bde694b9e5b7b2e5ad98e59ca8e79a84e69687e4bbb6efbc8ce4b88de883bde696b0e5bbbae38082e694b9e8a792e889b2202f20222c22706172616d73223a7b22616374696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c2266696c656e616d65223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22636f6e74656e74223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d7d2c227374657073223a5b7b22746f6f6c223a226d616e6167655f6361636865222c2261726773223a7b22616374696f6e223a227b7b616374696f6e7d7d222c2266696c656e616d65223a227b7b66696c656e616d657d7d222c22636f6e74656e74223a227b7b636f6e74656e747d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a226d616e6167655f6b6e6f776c65646765222c22646972656374696f6e223a227772697465222c226465736372697074696f6e223a22e58699e585a52052414720e79fa5e8af86e5ba93efbc9ae696b0e5bbba2fe7bc96e8be912fe588a0e999a4206b6e6f776c656467652f20e4b88be79a84e794a8e688b7e69687e6a1a3efbc8ce68896e5afbce585a5e7b3bbe7bb9fe69687e6a1a3e589afe69cace38082e68980e69c8920616374696f6e20e983bde4bc9ae694b9e58f98e79fa5e8af86e5ba93e58685e5aeb9efbc8c73747269637420e6a8a1e5bc8fe4b88be99c80e5aea1e689b9e38082646f63732f20e7b3bbe7bb9fe69687e6a1a3e58faae8afbbefbc8ce4b88de883bde588a0e999a4e68896e8a686e79b96efbc9be8a681e694b9e5858820696d70222c22706172616d73223a7b22616374696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c226e616d65223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2270617468223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c22636f6e74656e74223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a226d616e6167655f6b6e6f776c65646765222c2261726773223a7b22616374696f6e223a227b7b616374696f6e7d7d222c226e616d65223a227b7b6e616d657d7d222c2270617468223a227b7b706174687d7d222c22636f6e74656e74223a227b7b636f6e74656e747d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a226d616e6167655f6c6f6773222c22646972656374696f6e223a227772697465222c226465736372697074696f6e223a22e6b885e7a9bae7b3bbe7bb9fe8bf90e8a18ce697a5e5bf97efbc88e4b88de58fafe681a2e5a48defbc8ce58699e585a5e5898de58588e683b3e6b885e6a59aefbc89e38082616374696f6eefbc9a636c656172efbc88e5bf85e4bca0206c6f675f6b6579efbc892f20636c6561725f616c6cefbc88e585a8e983a8efbc89e380826c6f675f6b657920e5bf85e9a1bbe698af2071756572795f6c6f677320e6b885e58d95e9878ce79a8420736f7572636520e58e9fe580bcefbc8ce4b88de7a1aee5ae9ae697b6e58588e794a8207175222c22706172616d73223a7b22616374696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c226c6f675f6b6579223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a226d616e6167655f6c6f6773222c2261726773223a7b22616374696f6e223a227b7b616374696f6e7d7d222c226c6f675f6b6579223a227b7b6c6f675f6b65797d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a226d616e6167655f72626163222c22646972656374696f6e223a227772697465222c226465736372697074696f6e223a22e7aea1e79086e8a792e889b2e4b88ee794a8e688b7e68e88e69d83efbc9ae58886e9858d202f20e694b6e59b9ee8a792e889b2e38081e696b0e5bbbae8a792e889b2e38081e8b083e695b4e8a792e889b2e69d83e99990e38082e4b88de7a1aee5ae9a20726f6c655f696420e68896e69d83e99990e7a081e697b6e58588e794a82071756572795f7262616320e69fa5e6b885e58d95efbc8ce7a681e6ada2e7bc96e980a0e38082e6938de4bd9ce58fa3e5be84e4b88ee5bdb1e5938de99da2efbc88e58685e7bdaee8a792e889b2e4b88de58fafe588a0e38081e694b9e69d83e99990e5bdb1e5938de8afa5e8a792e889b2e4b88be68980e69c89e4babaefbc89e58aa0e8bdbd20646174612d222c22706172616d73223a7b22616374696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22656d61696c223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c22726f6c655f6964223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c22726f6c655f6e616d65223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226465736372697074696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c227065726d697373696f6e73223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a226d616e6167655f72626163222c2261726773223a7b22616374696f6e223a227b7b616374696f6e7d7d222c22656d61696c223a227b7b656d61696c7d7d222c22726f6c655f6964223a227b7b726f6c655f69647d7d222c22726f6c655f6e616d65223a227b7b726f6c655f6e616d657d7d222c226465736372697074696f6e223a227b7b6465736372697074696f6e7d7d222c227065726d697373696f6e73223a227b7b7065726d697373696f6e737d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a226d616e6167655f72756c65222c22646972656374696f6e223a227772697465222c226465736372697074696f6e223a22e4bfaee694b9202f20e5819ce794a8e590afe794a8202f20e588a0e999a4e5b7b2e69c89e79a84e887aae5ae9ae4b989e68f90e98692e8a784e58899e38082e99c80e8a6812072756c655f6964efbc9ae4b88de7a1aee5ae9ae697b6e585882071756572795f72756c657320e69fa5e6b885e58d95efbc8ce4b88de8a681e794a8e5908de7a7b0e78c9ce6b58be38082616374696f6eefbc9a757064617465efbc88e694b9e5ad97e6aeb5efbc8ce58faae4bca0e8a681e694b9e79a84efbc892f20746f67676c65efbc88e590afe794a8e5819ce794a8efbc8c656e61626c65222c22706172616d73223a7b22616374696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c2272756c655f6964223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c226e616d65223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2274797065223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c22636f6e646974696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2274696d65223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226d657373616765223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2274656d706c6174655f6964223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226f75747075745f6d6f6465223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c22656e61626c6564223a7b2274797065223a22626f6f6c65616e222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a226d616e6167655f72756c65222c2261726773223a7b22616374696f6e223a227b7b616374696f6e7d7d222c2272756c655f6964223a227b7b72756c655f69647d7d222c226e616d65223a227b7b6e616d657d7d222c2274797065223a227b7b747970657d7d222c22636f6e646974696f6e223a227b7b636f6e646974696f6e7d7d222c2274696d65223a227b7b74696d657d7d222c226d657373616765223a227b7b6d6573736167657d7d222c2274656d706c6174655f6964223a227b7b74656d706c6174655f69647d7d222c226f75747075745f6d6f6465223a227b7b6f75747075745f6d6f64657d7d222c22656e61626c6564223a227b7b656e61626c65647d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a226d616e6167655f776562686f6f6b222c22646972656374696f6e223a227772697465222c226465736372697074696f6e223a22e696b0e5a29e202f20e4bfaee694b9202f20e588a0e999a4e4bc81e4b89ae5beaee4bfa1e69cbae599a8e4babaefbc88576562686f6f6befbc89e38082616374696f6eefbc9a637265617465efbc88e5bf85e4bca0206e616d65202b2075726cefbc89e38081757064617465efbc88e5bf85e4bca0206964efbc8ce5868de4bca0e8a681e694b9e79a84206e616d65202f2075726c202f207374796c65efbc89e3808164656c657465efbc88e5bf85e4bca0206964efbc8c222c22706172616d73223a7b22616374696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c226964223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226e616d65223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2275726c223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c227374796c65223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a226d616e6167655f776562686f6f6b222c2261726773223a7b22616374696f6e223a227b7b616374696f6e7d7d222c226964223a227b7b69647d7d222c226e616d65223a227b7b6e616d657d7d222c2275726c223a227b7b75726c7d7d222c227374796c65223a227b7b7374796c657d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a227570646174655f6170695f6974656d5f646f63222c22646972656374696f6e223a227772697465222c226465736372697074696f6e223a22e68a8ae5aea1e689b9e9809ae8bf87e79a84204d61726b646f776e20e4bdbfe794a8e8afb4e6988ee58699e59b9e2068705f6170695f6974656d732e646f635f6d61726b646f776ee38082414920e4b88de79bb4e68ea5e8b083e794a8e69cace5b7a5e585b7efbc8ce5ba94e4bdbfe794a820726571756573745f617070726f76616c20e68f90e4baa4e794b3e8afb7efbc9be7aea1e79086e59198e59ca820414920e5aea1e689b9e9a1b5e9809ae8bf87e5908ee794b1e7b3bbe7bb9fe689a7e8a18ce38082697465222c22706172616d73223a7b226974656d5f6b6579223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22646f635f6d61726b646f776e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c2273756d6d617279223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c22726561736f6e223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a227570646174655f6170695f6974656d5f646f63222c2261726773223a7b226974656d5f6b6579223a227b7b6974656d5f6b65797d7d222c22646f635f6d61726b646f776e223a227b7b646f635f6d61726b646f776e7d7d222c2273756d6d617279223a227b7b73756d6d6172797d7d222c22726561736f6e223a227b7b726561736f6e7d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a227570646174655f636f6e666967222c22646972656374696f6e223a227772697465222c226465736372697074696f6e223a22e4bfaee694b9e7b3bbe7bb9fe9858de7bdaeefbc887765622f2e656e76efbc89e4b8ad2a2ae5b7b2e5ad98e59ca82a2ae79a84e69f90e4b8aae994aee38082e4b88de7a1aee5ae9ae994aee5908de697b6e58588e794a82071756572795f636f6e66696720e69fa5e38082e7a681e6ada2e587ade7a9bae696b0e5a29ee994aeefbc9a6b657920e4b88de59ca8e78eb0e69c89e9858de7bdaee9878ce4bc9ae8a2abe68b92e7bb9defbc88e9858de7bdaee58699e99499e58fafe883bde8aea9e69c8de58aa1e8b5b7e4b88de69da5efbc89e38082e6958fe6849fe994aeefbc884b4559202f20534543524554202f20222c22706172616d73223a7b226b6579223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c2276616c7565223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d7d2c227374657073223a5b7b22746f6f6c223a227570646174655f636f6e666967222c2261726773223a7b226b6579223a227b7b6b65797d7d222c2276616c7565223a227b7b76616c75657d7d227d7d5d7d0a606060') USING utf8mb4), 1, 1),
  ('capability-catalog-project', '读项目内容方向的内置能力目录（第 1/1 片，共 4 个能力，由 project_read 调用）', 'read', '[]', '["project_read"]', CONVERT(UNHEX('2320e8afbbe9a1b9e79baee58685e5aeb9e883bde58a9be79baee5bd95efbc88312f31efbc890a0ae69cace79baee5bd95e794b1e58e9fe4b893e794a8e5b7a5e585b7e887aae58aa8e799bbe8aeb0efbc8ce4be9b206070726f6a6563745f726561646020e68c8920606361706162696c6974796020e5908de8b083e794a8e38082e6af8fe4b8aae9858de7bdaee59d97e79a84206073746570736020e68c87e59091e79c9fe5ae9ee79a84e5ba95e5b182e5b7a5e585b7e5ae9ee78eb0efbc9b2a2ae79baee5bd95e698afe8afb4e6988ee4b9a6efbc8ce4b88de698afe5ae9ee78eb02a2ae38082e69d83e99990e38081e696b9e59091e38081e589afe4bd9ce794a8e68ba6e688aae794b120605f6361706162696c6974792d72756e6e65722e74736020e59ca8e4bba3e7a081e9878ce5bcbae588b6e380820a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f6b6e6f776c656467655f646f6373222c22646972656374696f6e223a2270726f6a656374222c226465736372697074696f6e223a22e69fa5e79c8b2052414720e79fa5e8af86e5ba93e69687e6a1a3e6b885e58d95e38081e8afbbe58f96e69687e6a1a3e6ada3e69687e38081e9878de5bbbae7b4a2e5bc95e38082e58faae8afbbe7aea1e79086efbc8ce4b88de694b9e58f98e69687e6a1a3e58685e5aeb9e380826c69737420e8bf94e59b9e206b6e6f776c656467652f20e4b88e20646f63732f20e4b88be5b7b2e7b4a2e5bc95e69687e6a1a3efbc9b7265616420e4bca0e79bb8e5afb9e8b7afe5be84efbc9b7265696e64657820e9878de5bbba20424d323520e7b4a2e5bc95e38082e8a681e696b0e5bbba2fe7bc96e8be91222c22706172616d73223a7b22616374696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c2270617468223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f6b6e6f776c656467655f646f6373222c2261726773223a7b22616374696f6e223a227b7b616374696f6e7d7d222c2270617468223a227b7b706174687d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f6b6e6f776c65646765222c22646972656374696f6e223a2270726f6a656374222c226465736372697074696f6e223a22e6a380e7b4a2e69cace9a1b9e79baee79fa5e8af86e5ba93efbc88646f63732f202b206b6e6f776c656467652f20e69687e6a1a3efbc8ce695b0e68daee5ba93e5bfabe785a7efbc89efbc8ce59b9ee7ad94e3808ce6808ee4b988e794a8202f20e6808ee4b988e9858de7bdae202f20e6808ee4b988e689a9e5b195e3808de7b1bbe997aee9a298e38082e587a1e6b689e58f8ae69cace9a1b9e79baee887aae8baabe794a8e6b395e38081e8849ae69cace8afb4e6988ee38081e9858de7bdaee9a1b9e590abe4b989e38081e5bc80e58f91e8a784e88c83e79a84e68f90e997aeefbc8ce4bc98e58588e794a8e5ae83e58f96e69d83e5a881e69687e6a1a3efbc8ce4b88de8a681e587ade6a8a1e59e8be8aeb0e5bf86222c22706172616d73223a7b227175657279223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22746f705f6b223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f6b6e6f776c65646765222c2261726773223a7b227175657279223a227b7b71756572797d7d222c22746f705f6b223a227b7b746f705f6b7d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2271756572795f70726f6a6563745f6d6170222c22646972656374696f6e223a2270726f6a656374222c226465736372697074696f6e223a22e69fa5e9a1b9e79baee7bb93e69e84efbc9ae69c89e593aae4ba9be79baee5bd95e4b88ee69687e4bbb6e38081e59084e887aae698afe4bb80e4b988efbc88e58f96e887aae9a696e8a18ce6b3a8e9878ae79a84e4b880e58fa5e8af9de68f8fe8bfb0efbc89e38082e4b88de4bca0e58f82e695b0e8bf94e59b9ee9a1b6e5b182e6a682e8a788efbc88e59084e79baee5bd95e79a84e69687e4bbb6e695b0202f20e5ad90e79baee5bd95e695b0efbc89efbc9be4bca0207061746820e58897e587bae8afa5e79baee5bd95e4b88be69da1e79baeefbc9be4bca0206b6579776f726420e68c89e8b7afe5be84e68896e68f8fe8bfb0e6a8a1e7b38ae6909ce38082e59b9ee7ad94e3808ce8bf99e4b8aae58a9fe883bde59ca8e593aae4b8aae69687e4bbb6222c22706172616d73223a7b2270617468223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c226b6579776f7264223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c2274797065223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a2271756572795f70726f6a6563745f6d6170222c2261726773223a7b2270617468223a227b7b706174687d7d222c226b6579776f7264223a227b7b6b6579776f72647d7d222c2274797065223a227b7b747970657d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a22726561645f70726f6a6563745f66696c65222c22646972656374696f6e223a2270726f6a656374222c226465736372697074696f6e223a22e58faae8afbbe69fa5e79c8be9a1b9e79baee9878ce69f90e4b8aae69687e4bbb6e79a84e58685e5aeb9efbc88e5b8a6e8a18ce58fb7efbc89e38082e58588e794a82071756572795f70726f6a6563745f6d617020e5ae9ae4bd8de69687e4bbb6efbc8ce5868de794a8e69cace5b7a5e585b7e79c8be58685e5aeb9efbc9be79bb4e68ea5e78c9ce8b7afe5be84e5aeb9e69893e890bde7a9bae38082e58f82e695b0efbc9a70617468efbc88e79bb8e5afb9e9a1b9e79baee6a0b9efbc8ce5a68220736372697074732f72656d696e6465725f6461656d6f6e2e7368efbc89e380816f222c22706172616d73223a7b2270617468223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c226f6666736574223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d2c226c696d6974223a7b2274797065223a226e756d626572222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a22726561645f70726f6a6563745f66696c65222c2261726773223a7b2270617468223a227b7b706174687d7d222c226f6666736574223a227b7b6f66667365747d7d222c226c696d6974223a227b7b6c696d69747d7d227d7d5d7d0a606060') USING utf8mb4), 1, 1),
  ('capability-catalog-action', '动作执行方向的内置能力目录（第 1/1 片，共 5 个能力，由 action_run 调用）', 'action', '[]', '["action_run"]', CONVERT(UNHEX('2320e58aa8e4bd9ce689a7e8a18ce883bde58a9be79baee5bd95efbc88312f31efbc890a0ae69cace79baee5bd95e794b1e58e9fe4b893e794a8e5b7a5e585b7e887aae58aa8e799bbe8aeb0efbc8ce4be9b2060616374696f6e5f72756e6020e68c8920606361706162696c6974796020e5908de8b083e794a8e38082e6af8fe4b8aae9858de7bdaee59d97e79a84206073746570736020e68c87e59091e79c9fe5ae9ee79a84e5ba95e5b182e5b7a5e585b7e5ae9ee78eb0efbc9b2a2ae79baee5bd95e698afe8afb4e6988ee4b9a6efbc8ce4b88de698afe5ae9ee78eb02a2ae38082e69d83e99990e38081e696b9e59091e38081e589afe4bd9ce794a8e68ba6e688aae794b120605f6361706162696c6974792d72756e6e65722e74736020e59ca8e4bba3e7a081e9878ce5bcbae588b6e380820a0a6060606361706162696c6974790a7b226e616d65223a22636172645f736b696c6c222c22646972656374696f6e223a22616374696f6e222c226465736372697074696f6e223a22e8b083e794a8e3808ce58da1e78987e68a80e883bde3808de8bf90e8a18c20736372697074732f746f6f6c732f20e4b88be79a84e8849ae69cacefbc8ce58f96e5a496e983a8e5ae9ee697b6e695b0e68daee68896e7949fe6889020504e4720e58da1e78987efbc9be4b88de4bca020736b696c6c5f6b657920e8bf94e59b9ee58fafe794a8e6b885e58d95e38082e794a8e688b7e8a681e79c8be585b7e4bd93e695b0e580bce68896e6a69ce58d95e69da1e79baeefbc88e2809ce4b88ae8af81e5a49ae5b091e782b9e2809de2809ce783ade6909ce7acace4b880e69da1e698afe4bb80e4b988e2809de2809ce9bb84e98791e6b6a8e4ba86e5a49ae5b091e2809defbc89e697b6222c22706172616d73223a7b22736b696c6c5f6b6579223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d2c22706172616d73223a7b2274797065223a226f626a656374222c227265717569726564223a66616c73657d2c226d6f6465223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a22636172645f736b696c6c222c2261726773223a7b22736b696c6c5f6b6579223a227b7b736b696c6c5f6b65797d7d222c22706172616d73223a227b7b706172616d737d7d222c226d6f6465223a227b7b6d6f64657d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a226d616e6167655f73657276696365222c22646972656374696f6e223a22616374696f6e222c226465736372697074696f6e223a22e590afe5819c202f20e9878de590af2057656220e69c8de58aa1efbc8839353237efbc89e4b88ee68f90e98692e5ae88e68aa4e8bf9be7a88befbc8ce68896e69fa5e8afa2e8bf90e8a18ce78ab6e68081e38082616374696f6e3d73746174757320e4b8bae58faae8afbbefbc9b7374617274202f2073746f70202f207265737461727420e99c8020757365725f636f6e73656e745f706872617365efbc88e69198e5bd95e794a8e688b7e58e9fe8af9defbc8ce7a681e6ada2e7bc96e980a0222c22706172616d73223a7b22746172676574223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22616374696f6e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22757365725f636f6e73656e745f706872617365223a7b2274797065223a22737472696e67222c227265717569726564223a66616c73657d7d2c227374657073223a5b7b22746f6f6c223a226d616e6167655f73657276696365222c2261726773223a7b22746172676574223a227b7b7461726765747d7d222c22616374696f6e223a227b7b616374696f6e7d7d222c22757365725f636f6e73656e745f706872617365223a227b7b757365725f636f6e73656e745f7068726173657d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a22726571756573745f617070726f76616c222c22646972656374696f6e223a22616374696f6e222c226465736372697074696f6e223a22e4b8bae4b880e6aca1e589afe4bd9ce794a8e6938de4bd9ce5889be5bbbae4babae5b7a5e5aea1e689b9e58d95efbc88e4b88de7ab8be58db3e689a7e8a18cefbc89e38082e5bd93e794a8e688b7e6988ee7a1aee8a681e6b182e3808ce58588e588abe689a7e8a18c202f20e7ad89e68891e7a1aee8aea4202f20e8b5b0e5aea1e689b9e3808defbc8ce68896e4bda0e588a4e696ade8afa5e6938de4bd9ce5bdb1e5938de99da2e8be83e5a4a7e697b6efbc8ce794a8e5ae83e5bbbae58d95e8808ce4b88de698afe79bb4e68ea5e689a7e8a18ce38082e5bbbae58d95e5908ee5918ae79fa5e794a8e688b7e5aea1e689b9e58d9520494420e4b88ee5be85e689a7e8a18ce58685e5aeb9efbc8ce794b1e794a8e688b7e59ca8e5aea1e689b9e58897e8a1a8e9878ce9809ae8bf87e68896e9a9b3222c22706172616d73223a7b22746f6f6c223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c2261726773223a7b2274797065223a226f626a656374222c227265717569726564223a747275657d2c22726561736f6e223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d7d2c227374657073223a5b7b22746f6f6c223a22726571756573745f617070726f76616c222c2261726773223a7b22746f6f6c223a227b7b746f6f6c7d7d222c2261726773223a227b7b617267737d7d222c22726561736f6e223a227b7b726561736f6e7d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a2273656e645f7765636f6d5f6d657373616765222c22646972656374696f6e223a22616374696f6e222c226465736372697074696f6e223a22e68a8ae38090e5b7b2e69c89e79a84e38091e69fa5e8afa2e7bb93e69e9ce68896e5afb9e8af9de58685e5aeb9e38090e7ab8be58db3e38091e68ea8e98081e588b0e4bc81e5beaee7bea4efbc8ce99c8020757365725f636f6e73656e745f706872617365efbc88e69198e5bd95e794a8e688b7e58e9fe8af9defbc8ce7a681e6ada2e7bc96e980a0efbc89e38082e3808ce69fa5e79c8b202f20e69c89e6b2a1e69c89e3808de7b1bbe69fa5e8afa2e7a681e6ada2e8b083e794a8e69cace5b7a5e585b7efbc8ce694b9e794a8e69fa5e8afa2e5b7a5e585b7e38082e38090e5ae9ae697b6202f20e6af8fe5a4a9202f20e69f90e697b6e588bbe68ea8e98081e38091e7a681e6ada2e794a8e69cac222c22706172616d73223a7b22636f6e74656e74223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22757365725f636f6e73656e745f706872617365223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d7d2c227374657073223a5b7b22746f6f6c223a2273656e645f7765636f6d5f6d657373616765222c2261726773223a7b22636f6e74656e74223a227b7b636f6e74656e747d7d222c22757365725f636f6e73656e745f706872617365223a227b7b757365725f636f6e73656e745f7068726173657d7d227d7d5d7d0a6060600a0a6060606361706162696c6974790a7b226e616d65223a22747269676765725f736372697074222c22646972656374696f6e223a22616374696f6e222c226465736372697074696f6e223a22e689a7e8a18c20736372697074732fefbc88e590ab20736372697074732f746f6f6c732fefbc89e4b88be79a84202e736820e8849ae69cacefbc88e4bb85e58581e8aeb8e5ad97e6af8de695b0e5ad97e4b88be58892e7babfe591bde5908defbc89e38082e68c89e794a8e688b7e8afade4b989e6848fe59bbee588a4e696adefbc9ae794a8e688b7e6988ee7a1aee8a681e6b182e689a7e8a18ce69f90e9a1b9e4bbbbe58aa1efbc88e5a6825c22e7949fe697a5e68f90e98692e58f91e4b880e4b88b5c225c22e8b791e4b88be6af8fe591a8e680bbe7bb935c22efbc89e58db3e58fafe8b083e794a8efbc8ce4b88de8a681e6b182e789b9e5ae9ae58aa8e8af8defbc9be7baafe69fa5222c22706172616d73223a7b227363726970745f6e616d65223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d2c22757365725f636f6e73656e745f706872617365223a7b2274797065223a22737472696e67222c227265717569726564223a747275657d7d2c227374657073223a5b7b22746f6f6c223a22747269676765725f736372697074222c2261726773223a7b227363726970745f6e616d65223a227b7b7363726970745f6e616d657d7d222c22757365725f636f6e73656e745f706872617365223a227b7b757365725f636f6e73656e745f7068726173657d7d227d7d5d7d0a606060') USING utf8mb4), 1, 1);

-- ── 数据驱动能力配置（幂等追加到四份方向说明书）────────────────────────────
-- 能力由说明书里的 capability 配置块声明，新增技能只需在「技能说明书」页编辑本文档；
-- 本段只作用于 is_system=1 的种子行、且正文里还没有 capability 块的文档，重复执行不会重复追加。
UPDATE `hp_ai_skill_docs` SET `content` = CONCAT(`content`, '\n\n## 数据驱动能力（新增技能不用加文件）

本方向的通用入口是 `data_read`。**能做什么、传什么参数、需要什么权限，全部由下面的 capability 配置块声明**；
新增一个「查某个东西」的技能，只需在「技能说明书」页编辑本文档、加一个配置块并保存（10 秒轮询后下一轮对话即可用），
**不需要在 `web/utils/ai-chat/tools/` 下新增 `*-tool.ts` 文件**。

- 用法：先不传 `capability` 看本方向能力清单，再按配置块的 `params` 声明传 `params`
- 字段：`name` / `direction`（必须是 `read`）/ `description` / `params`（string、number、boolean，可标 `required`）/ `permissions`（额外收紧）/ `steps`（1~8 步，每步 `tool` 是已注册工具名，`args` 里用 `{{param}}` 占位）
- 代码强制：只读方向拒绝任何写 / 建单步骤；每步执行权限按该工具自身的 `requiredPermissions` 校验，配置块只能收紧不能放开；可选参数没传时该键自动省略

```capability
{
  "name": "holiday-query",
  "direction": "read",
  "description": "查某天或连续几天是否工作日、放假、调休",
  "params": {
    "date": { "type": "string", "description": "YYYY-MM-DD，不传默认今天" },
    "days": { "type": "number", "description": "连续天数，≤31" }
  },
  "steps": [{ "tool": "query_workday", "args": { "date": "{{date}}", "days": "{{days}}" } }]
}
```

```capability
{
  "name": "config-lookup",
  "direction": "read",
  "description": "按关键字查系统配置（.env）已配置的键，敏感值自动脱敏",
  "params": { "keyword": { "type": "string", "description": "键名关键字，如 LLM / EMAIL" } },
  "steps": [{ "tool": "query_config", "args": { "keyword": "{{keyword}}" } }]
}
```

```capability
{
  "name": "system-health",
  "direction": "read",
  "description": "一次查全 Web 进程与主机 / 守护进程状态，排障第一步",
  "steps": [
    { "tool": "query_service_status", "args": {} },
    { "tool": "query_system_status", "args": {} }
  ]
}
```

```capability
{
  "name": "greeting-search",
  "direction": "read",
  "description": "按分组与关键字检索节日祝福语库",
  "params": {
    "group": { "type": "string", "description": "solar_terms / holidays / lunar_festivals / special_days / birthday" },
    "keyword": { "type": "string", "description": "名称或内容关键字" }
  },
  "steps": [{ "tool": "query_greetings", "args": { "group": "{{group}}", "keyword": "{{keyword}}", "limit": 20 } }]
}
```
')
 WHERE `name` = 'data-read' AND `is_system` = 1 AND `content` NOT LIKE '%```capability%';
UPDATE `hp_ai_skill_docs` SET `content` = CONCAT(`content`, '\n\n## 数据驱动能力（新增技能不用加文件）

本方向的通用入口是 `data_write`。**能做什么、传什么参数、需要什么权限，全部由下面的 capability 配置块声明**；
新增一个「查某个东西」的技能，只需在「技能说明书」页编辑本文档、加一个配置块并保存（10 秒轮询后下一轮对话即可用），
**不需要在 `web/utils/ai-chat/tools/` 下新增 `*-tool.ts` 文件**。

- 用法：先不传 `capability` 看本方向能力清单，再按配置块的 `params` 声明传 `params`
- 字段：`name` / `direction`（必须是 `write`）/ `description` / `params`（string、number、boolean，可标 `required`）/ `permissions`（额外收紧）/ `steps`（1~8 步，每步 `tool` 是已注册工具名，`args` 里用 `{{param}}` 占位）
- 代码强制：只读方向拒绝任何写 / 建单步骤；每步执行权限按该工具自身的 `requiredPermissions` 校验，配置块只能收紧不能放开；可选参数没传时该键自动省略

```capability
{
  "name": "set-env-config",
  "direction": "write",
  "description": "修改 web/.env 里已存在的配置键（改完要提醒用户重启 Web）",
  "params": {
    "key": { "type": "string", "required": true, "description": "已存在的配置键名，先 query_config 确认" },
    "value": { "type": "string", "required": true, "description": "新值，空串表示清空" }
  },
  "permissions": ["config:edit"],
  "steps": [{ "tool": "update_config", "args": { "key": "{{key}}", "value": "{{value}}" } }]
}
```
')
 WHERE `name` = 'data-write' AND `is_system` = 1 AND `content` NOT LIKE '%```capability%';
UPDATE `hp_ai_skill_docs` SET `content` = CONCAT(`content`, '\n\n## 数据驱动能力（新增技能不用加文件）

本方向的通用入口是 `project_read`。**能做什么、传什么参数、需要什么权限，全部由下面的 capability 配置块声明**；
新增一个「查某个东西」的技能，只需在「技能说明书」页编辑本文档、加一个配置块并保存（10 秒轮询后下一轮对话即可用），
**不需要在 `web/utils/ai-chat/tools/` 下新增 `*-tool.ts` 文件**。

- 用法：先不传 `capability` 看本方向能力清单，再按配置块的 `params` 声明传 `params`
- 字段：`name` / `direction`（必须是 `project`）/ `description` / `params`（string、number、boolean，可标 `required`）/ `permissions`（额外收紧）/ `steps`（1~8 步，每步 `tool` 是已注册工具名，`args` 里用 `{{param}}` 占位）
- 代码强制：只读方向拒绝任何写 / 建单步骤；每步执行权限按该工具自身的 `requiredPermissions` 校验，配置块只能收紧不能放开；可选参数没传时该键自动省略

```capability
{
  "name": "find-source-file",
  "direction": "project",
  "description": "按关键字在项目结构里定位文件 / 目录",
  "params": { "keyword": { "type": "string", "required": true, "description": "路径或描述关键字" } },
  "steps": [{ "tool": "query_project_map", "args": { "keyword": "{{keyword}}" } }]
}
```

```capability
{
  "name": "read-source-file",
  "direction": "project",
  "description": "读某个源码文件的正文（带行号，可分段）",
  "params": { "path": { "type": "string", "required": true, "description": "相对项目根的路径，先 find-source-file 定位" } },
  "steps": [{ "tool": "read_project_file", "args": { "path": "{{path}}", "offset": 1, "limit": 200 } }]
}
```
')
 WHERE `name` = 'project-read' AND `is_system` = 1 AND `content` NOT LIKE '%```capability%';
UPDATE `hp_ai_skill_docs` SET `content` = CONCAT(`content`, '\n\n## 数据驱动能力（新增技能不用加文件）

本方向的通用入口是 `action_run`。**能做什么、传什么参数、需要什么权限，全部由下面的 capability 配置块声明**；
新增一个「查某个东西」的技能，只需在「技能说明书」页编辑本文档、加一个配置块并保存（10 秒轮询后下一轮对话即可用），
**不需要在 `web/utils/ai-chat/tools/` 下新增 `*-tool.ts` 文件**。

- 用法：先不传 `capability` 看本方向能力清单，再按配置块的 `params` 声明传 `params`
- 字段：`name` / `direction`（必须是 `action`）/ `description` / `params`（string、number、boolean，可标 `required`）/ `permissions`（额外收紧）/ `steps`（1~8 步，每步 `tool` 是已注册工具名，`args` 里用 `{{param}}` 占位）
- 代码强制：只读方向拒绝任何写 / 建单步骤；每步执行权限按该工具自身的 `requiredPermissions` 校验，配置块只能收紧不能放开；可选参数没传时该键自动省略

```capability
{
  "name": "run-reminder-script",
  "direction": "action",
  "description": "手动执行一个提醒类脚本（用户明确要求时才做）",
  "params": {
    "script_name": { "type": "string", "required": true, "description": "不含路径的 .sh 文件名" },
    "user_consent_phrase": { "type": "string", "required": true, "description": "从用户原话摘录的执行意图短语，禁止编造" }
  },
  "steps": [{ "tool": "trigger_script", "args": { "script_name": "{{script_name}}", "user_consent_phrase": "{{user_consent_phrase}}" } }]
}
```
')
 WHERE `name` = 'actions' AND `is_system` = 1 AND `content` NOT LIKE '%```capability%';
-- ── 技能库能力登记（幂等追加到 write 目录）────────────────────────────
UPDATE `hp_ai_skill_docs` SET `content` = CONCAT(`content`, '



```capability
{
  "name": "skill_store",
  "direction": "write",
  "description": "技能库：列出 / 安装 / 卸载 / 发布技能",
  "params": {
    "action": { "type": "string", "required": true, "description": "list / install / uninstall / publish" },
    "name": { "type": "string", "description": "技能名，list 时不传" }
  },
  "steps": [{ "tool": "skill_store", "args": { "action": "{{action}}", "name": "{{name}}" } }]
}
```
')
 WHERE `name` = 'capability-catalog-write' AND `is_system` = 1 AND `content` NOT LIKE '%skill_store%';

-- ── 技能库模板（未安装）：原 hp_ai_skill_packages 的 8 个内置包并入本表 ──────────
-- 未安装 = enabled=0 / is_system=0；/skill-store 的安装只是把该行置为 enabled=1，
-- 卸载再置回 0，正文与元数据始终只有这一份。INSERT IGNORE 只补缺失行，
-- 不覆盖管理页里已编辑 / 已安装 / 已停用的同名技能，重复执行安全。
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `permissions`, `tools`, `content`, `enabled`, `is_system`) VALUES
  ('quote-search', '按场景关键字检索提醒寄语库（三餐贴士、周末问候等）', 'read', '[]', '["query_reminder_quotes"]', '# quote-search

按场景关键字检索提醒寄语库（三餐贴士、周末问候等）

## 用法

安装后用 `data_read` 传 `capability="quote-search"`，并按下面 `params` 声明传 `params`；不传 `capability` 可看本方向全部能力清单。

```capability
{"name":"quote-search","direction":"read","description":"按场景关键字检索提醒寄语库（三餐贴士、周末问候等）","params":{"bucket_keyword":{"type":"string","required":false,"description":"场景关键字，如 breakfast / weekend"}},"steps":[{"tool":"query_reminder_quotes","args":{"bucket_keyword":"{{bucket_keyword}}","limit":5}}]}
```
', 0, 0),
  ('permission-pending', '列出待审批的权限申请记录', 'read', '[]', '["query_permission_requests"]', '# permission-pending

列出待审批的权限申请记录

## 用法

安装后用 `data_read` 传 `capability="permission-pending"`，并按下面 `params` 声明传 `params`；不传 `capability` 可看本方向全部能力清单。

```capability
{"name":"permission-pending","direction":"read","description":"列出待审批的权限申请记录","params":{"email":{"type":"string","required":false,"description":"按申请人邮箱模糊过滤"}},"steps":[{"tool":"query_permission_requests","args":{"status":"pending","email":"{{email}}"}}]}
```
', 0, 0),
  ('api-catalog', '按关键字查接口管理里已配置的接口', 'read', '[]', '["list_apis"]', '# api-catalog

按关键字查接口管理里已配置的接口

## 用法

安装后用 `data_read` 传 `capability="api-catalog"`，并按下面 `params` 声明传 `params`；不传 `capability` 可看本方向全部能力清单。

```capability
{"name":"api-catalog","direction":"read","description":"按关键字查接口管理里已配置的接口","params":{"keyword":{"type":"string","required":false,"description":"名称 / 路径 / 描述关键字"}},"steps":[{"tool":"list_apis","args":{"keyword":"{{keyword}}"}}]}
```
', 0, 0),
  ('page-finder', '按功能名找系统页面入口路径', 'read', '[]', '["query_pages"]', '# page-finder

按功能名找系统页面入口路径

## 用法

安装后用 `data_read` 传 `capability="page-finder"`，并按下面 `params` 声明传 `params`；不传 `capability` 可看本方向全部能力清单。

```capability
{"name":"page-finder","direction":"read","description":"按功能名找系统页面入口路径","params":{"keyword":{"type":"string","required":true,"description":"页面中文名 / 路径 / 用途关键字"}},"steps":[{"tool":"query_pages","args":{"keyword":"{{keyword}}"}}]}
```
', 0, 0),
  ('cache-inspect', '查看某个数据库业务缓存键的内容', 'read', '[]', '["query_cache"]', '# cache-inspect

查看某个数据库业务缓存键的内容

## 用法

安装后用 `data_read` 传 `capability="cache-inspect"`，并按下面 `params` 声明传 `params`；不传 `capability` 可看本方向全部能力清单。

```capability
{"name":"cache-inspect","direction":"read","description":"查看某个数据库业务缓存键的内容","params":{"target":{"type":"string","required":false,"description":"缓存类型，如 holiday / rbac / users"}},"steps":[{"tool":"query_cache","args":{"target":"{{target}}"}}]}
```
', 0, 0),
  ('ip-lookup', '查 IP 归属地，不传则查本机出口公网 IP', 'read', '[]', '["query_ip"]', '# ip-lookup

查 IP 归属地，不传则查本机出口公网 IP

## 用法

安装后用 `data_read` 传 `capability="ip-lookup"`，并按下面 `params` 声明传 `params`；不传 `capability` 可看本方向全部能力清单。

```capability
{"name":"ip-lookup","direction":"read","description":"查 IP 归属地，不传则查本机出口公网 IP","params":{"ip":{"type":"string","required":false,"description":"IPv4 / IPv6 地址"}},"steps":[{"tool":"query_ip","args":{"ip":"{{ip}}"}}]}
```
', 0, 0),
  ('translate-text', '把短句翻译成目标语言', 'read', '[]', '["translate"]', '# translate-text

把短句翻译成目标语言

## 用法

安装后用 `data_read` 传 `capability="translate-text"`，并按下面 `params` 声明传 `params`；不传 `capability` 可看本方向全部能力清单。

```capability
{"name":"translate-text","direction":"read","description":"把短句翻译成目标语言","params":{"text":{"type":"string","required":true,"description":"待翻译内容，≤500 字符"},"target":{"type":"string","required":false,"description":"目标语言，默认 zh-CN"}},"steps":[{"tool":"translate","args":{"text":"{{text}}","target":"{{target}}"}}]}
```
', 0, 0),
  ('log-tail', '读某个运行日志来源的末尾若干行', 'read', '[]', '["query_logs"]', '# log-tail

读某个运行日志来源的末尾若干行

## 用法

安装后用 `data_read` 传 `capability="log-tail"`，并按下面 `params` 声明传 `params`；不传 `capability` 可看本方向全部能力清单。

```capability
{"name":"log-tail","direction":"read","description":"读某个运行日志来源的末尾若干行","params":{"log_key":{"type":"string","required":true,"description":"来源名，先不传参看清单"},"lines":{"type":"number","required":false,"description":"行数，默认 50"}},"steps":[{"tool":"query_logs","args":{"log_key":"{{log_key}}","lines":"{{lines}}"}}]}
```
', 0, 0);

SET SESSION sql_mode = @old_sql_mode;
