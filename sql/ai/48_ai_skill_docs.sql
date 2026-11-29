-- ============================================================
-- 48. md 技能说明书表（hp_ai_skill_docs）
-- ============================================================
-- 来源：原 SKILL.md 的 frontmatter + 正文，整理成一次性初始化种子（仓库副本已删除）
-- 真源：本表由 Web「技能说明书」页（/ai-skill-docs）维护，改库后刷新内存快照即时生效，
--       运行时零文件依赖：仓库里没有技能文档副本，全部内容只在本脚本与 hp_ai_skill_docs 中。
-- 组织方式（按能力方向收敛，不再按业务场景拆分）：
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

SET SESSION sql_mode = @old_sql_mode;
