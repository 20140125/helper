# Helper — 智能提醒系统

基于企业微信机器人的自动化提醒系统，提供工作日提醒、节假日祝福、生日提醒、自定义规则等功能，附带 Web 管理界面。

---

## 新手从这里开始

完整「从 0 到 1」教程（14 章 + AI Agent 开发系列 11 篇 + 贾维斯使用说明）已全量入库 `hp_knowledge_docs`，在 Web 管理界面「知识库管理」页查看，或直接问贾维斯；项目根不再保留 `docs/` / `knowledge/` Markdown 镜像。

> 全库初始化由 `sql/knowledge/38_knowledge_docs.sql` 导入（一个文档一条 INSERT）；该种子是初始化快照。服务器落盘备份默认不执行，如需自动备份请在「系统配置 → 定时任务调度」设置服务器落盘备份时间；也可在「数据库管理」页点「备份数据库」直接下载全库备份（不落盘）。

> 架构设计、脚本模块清单、目录结构与 Agent 开发系列均在知识库对应文档（02 系统概述与项目结构、05 提醒脚本体系、09-x Agent 开发系列、09-10 评测与测试）；根目录与 README 不再维护架构图 / 目录结构图，也不再生成或托管提醒卡片 PNG（取数脚本统一输出内容文本，PNG 出图与图片推送已下线）。README 只保留使用说明，贡献与开发规范见 [CONTRIBUTING.md](CONTRIBUTING.md)。

---

## 快速开始

> 两种运行方式二选一：Linux 生产机按下面 1→3 步；容器方式看「用 Docker 启动」。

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

### 用 Docker 启动

**1. 准备**：Docker Desktop / Engine 已启动，9527、3001 端口空闲（宿主机已跑 Web 时先 `bash scripts/start_web.sh stop`）。配置唯一入口 `docker/runtime.env`（首次需自建，已 gitignore）：`DB_*` 沿用 `web/.env` 凭据但 `DB_HOST=mysql`，再补 `MYSQL_DATABASE` / `MYSQL_USER` / `MYSQL_PASSWORD` / `MYSQL_ROOT_PASSWORD` 与 `WEB_PORT` / `VITE_PORT`；可选 `DEV_ADMIN_CODE`（登录验证码）、`APP_REBUILD_FRONTEND`、`ENABLE_WECOM_PUSH`。

**2. 启动**

```bash
docker compose up -d --build       # 首次会建镜像、导入 helper_database.sql 种子、容器内 npm ci
docker compose ps                  # 等 mysql / app 都变成 healthy
```

**3. 验证与登录**：访问 http://localhost:9527，登录验证码取 `docker/runtime.env` 的 `DEV_ADMIN_CODE`（超管邮箱由 `hp_env_config.MAIL_USERNAME` 对齐 `hp_users.is_admin`）；未设置 `DEV_ADMIN_CODE` 时走邮件验证码。

```bash
docker compose exec app bash scripts/watchdog.sh status   # 守护进程 / 年度调度器 / Web 状态
docker compose logs -f app                                # 启动引导 + watchdog；业务日志见 Web「运行日志」
```

**4. 日常操作**

| 要做的事 | 怎么做 |
|---|---|
| 改前端源码 | `npm run build` 产物是 `web/public`，刷新浏览器即可生效；要在容器内重建，把 `APP_REBUILD_FRONTEND=1` 写入 `docker/runtime.env` 后 `docker compose restart app` |
| 改后台 TS | 配好 Webhook 会自动重启；否则 `docker compose restart app` |
| 改 compose / Dockerfile | `docker compose up -d --build` |
| 连库执行 SQL | `docker compose exec -T mysql mysql ...`；依赖 `mysql` / `mysqldump` 的脚本在 `app` 容器内执行 |
| 停止 / 重置 | `docker compose down`（数据卷保留）／`docker compose down -v`（删数据卷回到初始种子，先用 `backups/` 备份） |

**遇到问题**

- 卡在启动：用 `docker compose ps` 看 `mysql` 是否 healthy，再看 `docker compose logs -f app`；`docker/init-db.sh` 仅在 `mysql-data` 为空时导入种子。
- 默认屏蔽种子里的企微 webhook，不会向真实群推送；要对齐生产把 `ENABLE_WECOM_PUSH=1` 写进 `docker/runtime.env` 并重建数据卷。
- 运行时配置唯一真源是 `hp_env_config`，不是 env 文件。镜像版本默认官方 `mysql:8.0`；可选的 8.4 加固镜像见 `docker/mysql-patched.Dockerfile`（8.0 → 8.4 不可逆，先备份）。

### 用本机域名访问（可选）

仅本机生效：反代容器 `gateway` 只监听 `127.0.0.1:80`，域名由脚本幂等写入 `/etc/hosts`，并在 macOS 开启系统代理时把 `helper.com` / `*.helper.com` 加入代理绕过列表（否则浏览器会把域名交给代理、绕过 hosts），不需要 DNS、证书或公网配置。

**1. 启动反代并写入 hosts**

```bash
bash docker/setup-domain.sh apply     # 自动提权写 /etc/hosts，可重复执行；IDE 沙箱禁止提权时改用自己终端执行
docker compose up -d gateway          # 按依赖拉起 mysql / app / gateway
bash docker/setup-domain.sh status    # 查看域名解析与各服务可达性
```

**2. 域名分工**

| 域名 | 指向 | 用途 |
|---|---|---|
| `www.helper.com` | `app:9527` | 主域名，Web 管理界面（正式入口） |
| `helper.com` | 301 → `www.helper.com` | 裸域归一，保留路径与查询参数 |
| `dev.helper.com` | `app:3001` | Web 启动器 API，如 `/api/launcher/status` |
| `panel.helper.com` | `127.0.0.1:3552` | 中文管理面板，需先 `docker compose -f docker/manage.compose up -d` |
| `db.helper.com` | `127.0.0.1:3306` | MySQL 客户端直连别名，不走 HTTP 反代 |

**3. 状态与回滚**

```bash
bash docker/setup-domain.sh status   # 解析 / HTTP 状态 / 容器状态一次性给出
bash docker/setup-domain.sh remove   # 移除 hosts 块，恢复原状
```

> `helper.com` 是公网真实域名，hosts 条目会让它在本机只解析到 `127.0.0.1`；想重新访问真实站点就执行 `remove`（或统一改用 `helper.local` / `helper.test`，同步改 `docker/domain.conf` 与 `docker/setup-domain.sh` 的 `DOMAINS`）。未登记的 Host 一律返回 404，避免 IP 直连误入；`9527` / `3001` 已收敛为只绑 `127.0.0.1`，`http://localhost:9527` 照常可用。

### 中文管理面板（可选）

Docker Desktop 无官方中文界面，需要中文看容器 / 镜像 / 日志时用独立面板，不改 Docker Desktop 本体。

**1. 准备**：首次自建 `docker/manage.env`（已 gitignore），包含 `ARCANE_DEFAULT_ADMIN_PASSWORD` 与 `ARCANE_ENCRYPTION_KEY`；后者丢失后已存密钥无法解密，别删。命令从仓库根目录执行，路径可用 `HELPER_REPO_DIR=<仓库绝对路径>` 覆盖。

**2. 启动 / 查看 / 停止**

```bash
docker compose -f docker/manage.compose up -d     # 启动 Arcane
docker compose -f docker/manage.compose ps        # 状态
docker compose -f docker/manage.compose down      # 停止（面板数据卷保留）
```

**3. 使用**：访问 http://panel.helper.com（或 http://localhost:3552），账号 `arcane`，密码取 `docker/manage.env` 的 `ARCANE_DEFAULT_ADMIN_PASSWORD`；首次登录在「账户 → 偏好设置 → 语言与区域」选简体中文（语言偏好跟随账号，不跟随浏览器）。「项目」页可中文查看 / 编辑 compose、服务日志，并执行启动 / 停止 / 重新部署；Colima 等无 GUI 引擎用 `DOCKER_SOCKET` 指向其 socket。项目执行 `docker compose down -v` 不会删掉面板。面板的 `ARCANE_APP_URL` 指向 `http://panel.helper.com`，内部生成的绝对链接（如 Webhook 地址）统一到域名；`docker/auto-restart.sh` 仍走 `127.0.0.1:3552` 触发，不受影响。

> 面板挂了 `docker.sock` 且对仓库目录有读写权限，只监听 `127.0.0.1`，不要改成公网端口。只想看不想改，把仓库挂载加 `:ro`（面板内将无法保存配置或执行部署）。

### 提交 / 构建后自动重启（可选）

面板「系统 → Webhook」的入站 Webhook 只接收、不监听事件；触发端是 `docker/auto-restart.sh`，由 `.git/hooks/post-commit`（不纳入版本库，clone 后需自建）和 `web/frontend/package.json` 的 `postbuild` 调用。

- 首次在面板创建 Webhook 后，把 token 写进 `docker/webhook.env`（已 gitignore，创建时一次性展示）；未配置 / CI / 面板未运行时静默跳过，不会阻塞提交与构建，10 秒节流避免重复触发。
- 触发返回 202 只代表已接受，结果在面板「活动中心」查看；project/restart 会重启 `mysql` + `app`。compose / Dockerfile 改动仍需 `docker compose up -d --build`。

### 提交前 / 构建前规范巡检（阻断）

`docker/code-spec-inspect.sh` 依次跑 ESLint、前端类型检查（`vue-tsc --noEmit`）与 `.codebuddy/skills/helper-web-spec/scripts/` 下 7 个 `check-*.ts`（走 `web/package.json` 的 `lint:*` / `typecheck` 别名：`lint:style` / `lint:unused` / `lint:timer` / `lint:route` / `lint:import-order` / `lint:model-service` / `lint:a11y`），共 9 项；失败项若支持 `--fix` 会先自动修一次并复检，仍有残留才阻止 `git commit` / `npm run build`，提交前约 15 秒（含 `typecheck` 约 10 秒），CI 跑 `lint:unused` 全量时约 2 分钟：

```bash
bash docker/install-git-hooks.sh          # clone 后执行一次，仓库级 core.hooksPath → .githooks/
bash docker/code-spec-inspect.sh manual  # 手动自检
```

- 触发点：`.githooks/pre-commit`（版本库内，安装脚本会保留平台已有钩子）、`web/frontend/package.json` 的 `prebuild`，以及 CI `web:build` 阶段显式补的同一组检查；钩子在 CI 中自动跳过，避免重复执行。
- 进度可见：只有一条总进度条按任务推进（`[██████░░░░░░░░░░░░░░] 33%  3/9 ✅ lint:timer（1s）`），每项任务完成只落定一条（9 项等权，11% → 100%），同一任务不会重复出现；文件级进度事件由巡检脚本吞掉，不用 `\r` 原地刷新（IDE 内置终端会折叠刷新帧），终端与 CI 表现一致，各巡检脚本只报结果与告警。
- 最耗时的 `lint:unused`（TypeScript AST）在提交前 / 构建前走 `lint:unused:changed`，只查 `web/` 下变更的 `.ts` / `.tsx` / `.vue`（含未跟踪文件）；变更清单用 `-z` NUL 分隔 + `core.quotePath=false`，中文 / 空格路径同样覆盖；CI 仍跑全量，避免增量漏检。
- `npm run lint` 的 ESLint 检查按文件内容哈希缓存（`--cache --cache-strategy content`，缓存在 `web/node_modules/.cache/eslint`），只重查内容有变的文件，并带 `--max-warnings 0`（`@typescript-eslint/no-unused-vars` 等 warning 也阻断）；`lint:fix` 不走缓存。前端类型错误由 `typecheck`（`vue-tsc --noEmit`）单独把关，`npm run build` 的 `tsc --noEmit` 只覆盖后端。
- 失败时日志给出「第 i/9 项」并提示「剩余问题见上方 文件:行」；手工修复命令：`lint` → `npm run lint:fix`，`lint:style` → `npm run auto-fix`（先 `--dry-run` 预览），`lint:import-order` / `lint:route` / `lint:unused`（含 `lint:unused:changed`）→ 先 `-- --dry-run` 再 `-- --fix`；`lint:timer` / `lint:model-service` / `lint:a11y` 只做检查，按 `references/12-scripts-cli-reference.md` 手工修正；`typecheck` 按 `vue-tsc` 报错在 `web/frontend/src` 手工修正后跑 `cd web && npm run typecheck` 复验，无自动修复。依赖未装（缺 `web/node_modules` 或 `web/frontend/node_modules/.bin/vue-tsc`）时巡检报错并阻断。
- 自动修复：`lint:import-order` / `lint:route` / `lint:unused`（含 `lint:unused:changed`）失败后会先自动跑一次 `--fix` 再复检，复检通过就继续、仍有残留才阻断并给出上面的命令；`pre-commit` 下自动修复的文件会重新暂存（避免提交旧内容），CI 来源只校验不改写。

---

## Web 管理界面

基于 Express + Vue 3 的可视化管理界面。详见 [web/README.md](web/README.md)。

| 页面 | 功能 |
|------|------|
| 仪表盘 | 守护进程状态监控、快速控制 |
| 系统配置 | 维护 `hp_env_config` 运行时配置（保存立即生效）；上传全站系统背景图 |
| 运行日志 | 按记录查看 `hp_run_logs`：来源类型 / 级别 / 关键词筛选、分页、展开详情；列表直接显示请求地址 |
| 定时提醒 | 规则只读查看、启停、拖拽排序与测试触发；新增 / 编辑已下线，由贾维斯工具承接 |
| AI 审批 | 贾维斯增删改审批单：通过执行 / 驳回 / 删除失败单（仅超级管理员） |
| 技能库 | 贾维斯技能唯一入口（`hp_ai_skill_docs`）：安装 / 卸载、编辑说明书正文与 AI 帮写 |
| AI 回话分析 | 按运行查看步骤分析、会话内容、工具汇总与本次消耗 |
| 贾维斯人设 | 编辑贾维斯完整 system prompt（正文存 `hp_env_config.AI_PERSONA`），保存后下一次对话生效 |
| 导航数据管理 | 维护侧边栏分组、页面入口与贾维斯页面注册表（数据库唯一真源） |
| 数据库管理 | MySQL 连接状态、库表结构与数据预览、SQL 执行、建表脚本初始化（仅超级管理员） |

顶栏主题菜单可调整系统背景图开启时的「背景遮挡不透明度」（20–100，按用户保存），数值越低背景图越清楚。

> **菜单收起页的入口约定**：侧边栏菜单的唯一真源是 `hp_nav_items`，`in_menu=0` 只表示不在侧边栏展示，不代表页面废弃。这些页面仍由贾维斯 `query_pages` 工具给出直连路径（清单带 `covered_by_tools` 说明哪些能力已有工具代劳），也可从仪表盘快捷入口直达；`/share/:token` 与 `/unauthorized` 分别是会话分享与无权限兜底入口。路由、视图、导航项与 i18n 菜单文案都需保留，详见 [web/README.md](web/README.md)「功能页面」。

---

## 环境要求

| 依赖 | 版本 | 用途 |
|------|------|------|
| Bash | ≥ 4.0 | 脚本运行 |
| Python 3 | ≥ 3.6 | 农历转换、JSON 处理 |
| Node.js | ≥ 16 | Web 管理界面 |
| curl | 任意 | API 请求 |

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
| `BACKUP_RETENTION_DAYS` | 服务器落盘备份保留天数（默认 7 天，系统配置页维护） |
| `WEB_PORT` | Web 界面端口（默认：9527） |

> **Webhook 配置**已迁移到 Web 管理界面，启动后在「系统配置」页面添加机器人即可。
