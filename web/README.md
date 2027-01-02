# Web 管理界面

基于 **Node.js + Express**（后端）和 **Vue 3 + TDesign**（前端）的可视化管理界面，提供守护进程控制、日志查看（含请求地址列）、配置管理（含全站系统背景图）、自定义规则、AI 审批、消息模板、接口管理、祝福语管理、提醒寄语、RBAC 权限管理、表单调试等能力。

---

## 技术栈

**后端**：Node.js · Express · TypeScript · ts-node · JWT · Multer · Nodemailer

**前端**：Vue 3 · Vite · TypeScript · TDesign Vue Next · Pinia · Vue Router · Axios · Tailwind CSS · CodeMirror 6 · vue-i18n

---

## 快速启动

> macOS 开发机或需要对齐生产 Linux 时，用仓库根的 Docker 环境（见 [根 README](../README.md)「用 Docker 启动」），无需在本机安装下列依赖。

### 生产模式

```bash
cd web && npm install && npx ts-node server.ts
# 访问 http://localhost:9527
```

或通过 `scripts/start_web.sh` 统一管理（推荐，会同时拉起启动器）：

```bash
bash scripts/start_web.sh start   # 同时启动 server.ts (9527) + web-launcher.ts (3001)
bash scripts/start_web.sh status
```

> **脱离 `scripts/` 运行**：Web 侧不依赖 `scripts/` 也能独立启动。
> 没有 `scripts/start_web.sh` 时，「Web 服务」页面的启停 / 重启会自动降级为直接拉起 / 结束 `server.ts` 进程，
> PID 文件落在 `web/.runtime/`（`web.pid` / `launcher.pid`）；日志统一写入 `hp_run_logs`，不落文件。
> 此时提醒类脚本（守护进程、取数脚本执行等，取数统一输出内容文本、PNG 出图已下线）不可用，属预期降级。
>
> ```bash
> cd web && npx ts-node web-launcher.ts   # 可选：单独启动 3001 启动器
> ```

### 开发模式

```bash
# 终端 1：启动后端（热加载由 ts-node 支持）
cd web
NODE_ENV=development npx ts-node server.ts

# 终端 2：启动前端 Vite dev server
cd web/frontend && npm install && npm run dev
# 访问 http://localhost:5173（API 自动代理到后端 9527）
```

### 构建前端

```bash
cd web/frontend && npm run build   # 产物输出到 web/public/
```

> 生产模式（9527）托管 `web/public/` 的构建产物，改前端源码（含 `styles/*.css`）后必须重新构建并刷新；`index.html` 缺失时 9527 会返回 404。开发模式（5173）由 Vite 热更新，无需构建。构建会重建 `assets/` 与 `index.html`。

---

## 环境变量

`web/.env` 只保留 `DB_*` 数据库连接引导配置，缺失时回退 `scripts/.env`（由 `project_config.sh` 解析）。
运行时配置的唯一真源是 `hp_env_config`，由 Web「系统配置」页维护：服务启动时把配置注入进程环境变量，
调度类键每轮循环从库热更新，配置页保存后立即生效，不再回写 `.env`。
`DB_*` 属于引导连接，不允许通过配置页修改。Web 服务相关：

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `WEB_PORT` | `9527` | 后端监听端口 |
| `VITE_PORT` | `5173` | Vite dev server 端口 |
| `NODE_ENV` | — | 设为 `development` 启用开发模式（代理到 Vite） |
| `JWT_SECRET` | — | JWT 签名密钥（登录鉴权用） |
| `MAIL_*` | — | 登录验证码邮件配置（`MAIL_HOST` / `MAIL_PORT` / `MAIL_USERNAME` / `MAIL_PASSWORD` / `MAIL_ENCRYPTION` / `MAIL_FROM_ADDRESS` / `MAIL_FROM_NAME`） |
| `AUTH_CODE_MAIL_*` / `AUTH_CODE_TTL_MINUTES` | — | 登录验证码邮件的主题、标题 / 副标题、提示语、颜色与有效期，系统配置页「登录验证码邮件」分区可编辑并实时预览，保存后下一封信即刻生效 |

---

## 目录结构

```
web/
├── server.ts              # Express 后端入口（JWT 鉴权 + 路由注册）
├── web-launcher.ts        # Web 启动器（端口 3001，供 scripts/start_web.sh 远程拉起 / 重启 server.ts）
├── package.json           # 后端依赖
├── tsconfig.json          # 后端 TS 配置
│
├── routes/                # 后端路由模块（每个模块一个文件）
├── types/                 # 后端类型定义
├── utils/                 # 后端工具（auth / database / ai-chat / logger / rbac / access-log / …）
│
├── public/                # 前端构建产物 + favicon（生产环境静态托管）
│   ├── index.html
│   ├── favicon.svg
│   └── assets/
│
└── frontend/              # 前端子项目（Vue 3 + Vite）
    ├── vite.config.ts
    ├── tailwind.config.cjs
    └── src/
        ├── app.vue            # 根组件
        ├── main.ts            # 入口
        ├── views/             # 页面组件（模板）
        ├── models/            # 页面逻辑层（BaseModel 继承体系）
        ├── stores/            # Pinia 全局状态（auth/permission/status/tab-bar/theme/viewport/…）
        ├── services/          # HTTP 请求封装（BaseService 继承体系）
        ├── components/        # 公共组件 + 按业务分组（common/layout/rbac/…）
        ├── router/            # 路由配置（带权限元数据）
        ├── types/             # 前端类型定义（locale.ts 由数据库导出）
        ├── constants/         # 常量（access-log/auth/rules/…）
        ├── data/              # 静态初始数据（initiate-data.ts；行政区划数据已入库 hp_city_areas）
        ├── styles/            # 公共样式（common / panel-layout / scrollbar / style.css / app-background.css / responsive.css 全局移动端适配层）
        └── utils/             # 工具函数（format/ · handler-registry/ · rbac/ · greetings/ · …）
```

---

## 功能页面

按菜单分组列出：侧边栏菜单的唯一真源是 MySQL `hp_nav_items` / `hp_nav_groups`（经 `/api/navigation` 下发），`router/index.ts` 只定义前端路由与 `meta.label` 等展示元数据，不再决定菜单分组与可见性。

> **菜单收起页的入口约定**：页面是否进侧边栏由 `hp_nav_items.in_menu` 控制；`in_menu=0` 只是收起菜单入口，代码、路由、视图、导航项与 i18n 菜单文案仍然有效，不是废弃页。贾维斯 `query_pages` 工具从 `hp_nav_items` 读 `enabled=1` 的条目给出直连路径，并带 `covered_by_tools` 说明哪些操作已有工具代劳；仪表盘快捷入口也能直达。另有 `/share/:token`（会话分享）与 `/unauthorized`（无权限兜底）两个路由级入口。下表只列常用页面，完整清单以库内 `hp_nav_items` 为准。

### 概览
| 路径 | 页面 | 功能 |
|------|------|------|
| `/dashboard` | 仪表盘 | 守护进程状态、运行时长、最近日志、快捷操作 |

### 功能管理
| 路径 | 页面 | 功能 |
|------|------|------|
| `/config` | 系统配置 | 读写 `hp_env_config` 运行时配置（保存立即生效），Webhook 管理 |
| `/rules` | 自定义规则 | 只读详情、启停、拖拽排序与测试触发；新增 / 编辑已下线，由贾维斯工具承接 |
| `/message-templates` | 消息模板 | 只编辑单一 `default` 风格正文 + 实时预览，无新增 / 删除 / 风格切换 |
| `/interface-management` | 接口管理 | API 条目 CRUD、执行调试 |
| `/interface-categories` | 接口分类 | 分类管理 |
| `/greetings` | 祝福语管理 | 节日祝福语分组展示、Markdown 预览与删除；新增/编辑由数据库与 AI 工具维护，页面不提供表单入口 |
| `/reminder-quotes` | 提醒寄语 | 早安/午餐/下班等寄语库的展示、筛选与删除；新增/编辑由数据库与 AI 工具维护 |
| `/knowledge` | 知识库管理 | 只读查看知识文档、检索测试与重建索引；文档内容的新建/编辑由贾维斯 `manage_knowledge` 工具承接（菜单入口收起） |
| `/approvals` | AI 审批 | 贾维斯增删改审批单：通过执行 / 驳回 / 删除失败单（仅超级管理员可决策） |
| `/skill-store` | 技能库 | 唯一技能入口（`hp_ai_skill_docs`）：卡片式展示每个技能，安装 = 启用、卸载 = 停用（不删数据），可编辑说明书正文、AI 帮写草稿、查看详情与刷新快照，保存后即时生效 |
| `/ai-persona` | 贾维斯人设 | Markdown 编辑贾维斯完整 system prompt（人设 / 职责 / 风格 / 安全边界 / 工具规则），正文唯一真源是 `hp_env_config.AI_PERSONA`（代码里无内置默认），保存后下一次对话生效 |

### 系统运维
| 路径 | 页面 | 功能 |
|------|------|------|
| `/logs` | 运行日志 | 按记录查看 `hp_run_logs`：筛选、分页、展开详情，列表直接显示请求地址 |
| `/navigation-admin` | 导航数据管理 | 只读查看侧边栏分组、页面入口与贾维斯页面注册表的完整详情（`hp_nav_groups` / `hp_nav_items`）；新增 / 修改 / 删除由贾维斯 `manage_navigation` 工具经审批完成 |
| `/amap-geocode` | 高德地理编码缓存 | 地址与经纬度的缓存映射 |
| `/database` | 数据库管理 | 连接状态、库表结构与数据预览、SQL 控制台、建表脚本查看、全库备份下载与初始化（仅超级管理员；备份流式下载，服务器不落备份文件） |

### 开发工具
| 路径 | 页面 | 功能 |
|------|------|------|
| `/auto-form-playground` | AutoForm 调试 | AutoForm 组件在线调试（带模板库） |

### 权限管理（RBAC）
| 路径 | 页面 | 功能 |
|------|------|------|
| `/rbac/roles` | 角色管理 | 角色 CRUD + 权限分配 |
| `/rbac/users` | 用户管理 | 用户角色分配 |
| `/rbac/permissions` | 权限管理 | 权限元数据 |
| `/rbac/requests` | 权限申请 | 申请/审批流程 |

### 其他
| 路径 | 页面 | 功能 |
|------|------|------|
| `/unauthorized` | 403 | 无权限兜底页面 |

---

## 鉴权与权限

- **登录方式**：邮箱 + 验证码（验证码通过 `MAIL_*` 配置的邮箱发出；邮件文案与有效期由 `hp_env_config` 的 `AUTH_CODE_MAIL_*` / `AUTH_CODE_TTL_MINUTES` 控制）
- **JWT 鉴权**：除 `/api/auth/*` 外所有 `/api/*` 路径强制校验 `Authorization: Bearer <token>`
- **RBAC 权限**：`server.ts` 通过 `withPermission(router)` 挂接统一中间件，按请求地址查 `hp_api_permissions` 得到所需权限码，再与查库得到的用户权限比对；路由内部按需追加细粒度校验，未登记映射的接口拒绝放行。「仅超管」由接口层身份兜底：`ai-models:*` / `database:*` 对应导航项 `super_admin_only=1`，`withPermission` 除权限码外额外要求 `hp_users.is_admin`；前端路由守卫的权限/超管规则由 `hp_nav_items` 随 `/api/navigation` 下发，不再写在路由 `meta` 上
- **Access Log**：所有 API 请求记录用户、方法、路径、状态码、响应体；可在仪表盘查看

---

## API 接口

> 详细定义见 `routes/` 下各文件；所有接口统一返回 `{ code, data, message }`。

| 路径前缀 | 说明 | 权限（读 / 写） |
|----------|------|-----------------|
| `/api/auth/*` | 登录、登出、发送验证码、刷新 token | — |
| `/api/system` | 系统状态（仪表盘） | `DASHBOARD_VIEW` |
| `/api/config` | 读写 `hp_env_config` 运行时配置（读库失败才回退 `web/.env`） | `CONFIG_VIEW` / `CONFIG_EDIT` |
| `/api/app-background` | 系统背景图读取 / 上传 / 设置 / 清除（GET 公开，写需 CONFIG_EDIT） | — / `CONFIG_EDIT` |
| `/api/user-appearance` | 按用户读写背景图遮挡层不透明度（登录后即可，无需额外权限） | — |
| `/api/navigation` | 侧边栏分组 / 页面注册表读取（GET 公开）；分组与页面的增删改 | — / `CONFIG_EDIT` |
| `/api/webhooks` | 企业微信机器人管理 | `CONFIG_VIEW` / `WEBHOOK_EDIT` |
| `/api/logs` | 日志来源列表、记录分页检索 / 单条详情 / 清空（`hp_run_logs`）；列表行含 `message` / `context`，前端据此解析请求地址 | `LOGS_VIEW` / `LOGS_EDIT` |
| `/api/daemon` | 守护进程 start / stop / restart | — / `DAEMON_EDIT` |
| `/api/amap-geocode` | 高德地理编码缓存独立页的地址坐标列表、新增 / 编辑 / 删除 | `CACHE_VIEW` / `CACHE_EDIT` |
| `/api/rules` | 自定义规则 CRUD / 测试 | `RULES_VIEW` / `RULES_EDIT` |
| `/api/templates` | 消息模板 CRUD / 预览 | `TEMPLATES_VIEW` / `TEMPLATES_EDIT` |
| `/api/api-management/categories` | 接口分类 CRUD | `API_CATEGORY_VIEW` / `API_CATEGORY_EDIT` |
| `/api/api-management/items` | API 条目 CRUD / execute | `API_MANAGEMENT_VIEW` / `API_MANAGEMENT_EDIT` |
| `/api/greetings` | 祝福语管理 CRUD | `GREETINGS_VIEW` / `GREETINGS_EDIT` |
| `/api/greetings/ai-draft` | AI 编写祝福语草稿（只返回不写库，独立鉴权） | `GREETINGS_AI_WRITE` |
| `/api/reminder-quotes` | 提醒寄语管理 | `REMINDER_QUOTES_VIEW` / `REMINDER_QUOTES_EDIT` |
| `/api/skill-map/amap-config` | 高德地图选点配置（供配置页 / 地理编码页地图选点）；端点由 `app.use('/api/skill-map', ...)` 挂载，依赖 `/api/skill-map` 前缀权限映射 | `SKILL_MAP_VIEW` |
| `/api/ai-skill-docs` | 技能说明书查询 / 表单选项 / 保存 / 快照重载（列表、装卸、正文编辑与 AI 帮写见 `/api/skill-store`） | `AI_SKILL_DOCS_VIEW` / `AI_SKILL_DOCS_EDIT` |
| `/api/skill-store` | 技能库列表 / 安装 / 卸载 / 发布 / AI 帮写草稿 / 正文更新 / 快照重载 | `AI_SKILL_DOCS_VIEW` / `AI_SKILL_DOCS_EDIT` |
| `/api/playground` | AutoForm 调试 / 模板 | `PLAYGROUND_VIEW` / `PLAYGROUND_EDIT` |
| `/api/upload` | 文件上传 | — / `UPLOAD_EDIT` |
| `/api/launcher` | web-launcher 状态 / 控制 | `WEB_SERVICE_VIEW` / `WEB_SERVICE_EDIT` |
| `/api/web-service` | Web 服务自身状态 | `WEB_SERVICE_VIEW` / `WEB_SERVICE_EDIT` |
| `/api/rbac/roles` | 角色 CRUD + 权限绑定 | `RBAC_ROLES_VIEW` / `RBAC_ROLES_EDIT` |
| `/api/rbac/users` | 用户角色分配 | `RBAC_USERS_VIEW` / `RBAC_USERS_EDIT` |
| `/api/rbac/permissions` | 权限元数据 | `RBAC_PERMISSIONS_VIEW` / `RBAC_PERMISSIONS_EDIT` |
| `/api/permission-apply` | 权限申请 / 审批 | 路由内细粒度判权 |
| `/api/database` | 数据库状态、库表结构/数据、SQL 执行、库内备份脚本查看、全库备份下载、建表脚本初始化 | `DATABASE_VIEW` / `DATABASE_EDIT`（仅超级管理员） |

静态资源：

- `/uploads/*` → `web/public/uploads/`（文件上传结果）
- `/skill-images/*` → `web/public/skill-images/`（历史技能地图卡片 PNG 兼容地址，无鉴权；卡片出图已下线，现由 `/card-images/<文件名>?v=<md5>` 承载库内图片）

---

## 前端架构

五层分层（详见 [Web 全栈开发规范](../.codebuddy/skills/helper-web-spec/SKILL.md)）：

```
View (views/*.vue)
  ↓ 使用
Model (models/*-model.ts)       继承 BaseModel，承担页面逻辑与响应式状态
  ↓ 调用
Service (services/*-service.ts) 继承 BaseService，封装 HTTP 请求
  ↓ 请求
Backend API (/api/*)

Store (stores/*.ts)             Pinia 全局状态（auth / permission / status / 主题 / 标签页 / …）
Type (types/*.ts)               TypeScript 类型定义（interface 归此处）
```

公共约定：

- **布局组件**：`page-layout` / `card-panel` / `form-drawer` / `auto-form`
- **常量归口**：全部放 `constants/`
- **类型归口**：interface 全部放 `types/`
- **utils 拆分阈值**：单文件 > 200 行拆子目录
- **i18n**：文案统一维护在 MySQL `hp_i18n_messages`（管理页 `/i18n-messages`）；日常修改在管理页按 key 中英对照编辑，一次保存写 zh / en 两条，不要只改一种语言；新增 key 先写 zh / en 两条、手工补 `sql/i18n/35_i18n_messages.sql` 种子，再 `cd web && npm run i18n:types` 生成 `types/locale.ts`（生成文件，勿手改）；前端启动读库并用 localStorage 缓存兜底；后端运行时语言包由 `utils/query-cache` 缓存 5 分钟，管理页保存文案后失效 `i18n:` 前缀立即生效
- **权限码与接口鉴权**：`hp_permissions` 是权限码真源，`hp_api_permissions` 是「接口地址 → 所需权限码」映射真源。`withPermission(router)` 不再接收读写配置，按 `req.baseUrl` + HTTP 方法查映射得到所需权限码，再与查库得到的 `req.userPermissions` 比对；未登记映射或映射加载失败一律拒绝放行（fail-closed），避免漏配越权。新增接口只需在 `hp_api_permissions` 登记一条映射，无需改代码。建表与初始播种只由 `sql/rbac/07_api_permissions.sql` 负责（全库初始化由 `helper_database.sql` SOURCE，存量库升级手工 SOURCE 一次），运行时代码不建表、不写种子，只加载内存快照。映射按最长路径前缀匹配，快照 60 秒自动刷新，种子 / 管理页改完无需重启。前后端 `types/permission.ts` 只导出 `Permission = string`；导航管理页权限码下拉读 `GET /api/navigation/permission-codes`（登录即可，直接查库）
- **脚本执行**：可触发脚本清单与可执行路径白名单在 `hp_trigger_scripts`（种子 `sql/trigger/43_trigger_scripts.sql`），所有脚本执行（含卡片技能 / 技能地图 / 规则测试 / 服务管理 / AI 工具）的完整 stdout/stderr 写 `hp_trigger_runs`（`sql/trigger/44_trigger_runs.sql`），触发来源分 `manual / ai / system`；贾维斯 `list_scripts` / `annual_update` 工具直接查库
- **五级行政区划**：省 / 市 / 区县 / 乡镇街道 / 村居社区以 `hp_city_areas`（`code` + `level` + `parent_code`）为唯一真源，建表见 `sql/config/52_city_areas.sql`（全库初始化自动 SOURCE，不 DROP 本表）。全量约 66 万行不进仓库，由 `cd web && npx ts-node -r tsconfig-paths/register scripts/import-city-areas.ts` 从公开行政区划数据源导入，重复执行只补缺失行；`GET /api/city-areas` 按 `parent` 懒加载子级或按 `maxLevel` 一次返回前三级；服务端走 `cachedQuery('city-areas:...')` 的 60 秒 TTL 进程内缓存（外部直连改库由 TTL 兜底，也可用 `invalidateQueryCache('city-areas:')` 主动失效），前端把前三级存 `localStorage` 的 `helper-city-areas-initial-v1`（6 小时，过期后台静默刷新），四五级只在内存按父级懒加载；`GET /api/city-areas/search?keyword=xxx` 按地名模糊匹配并返回省级到自身的完整链路，供天气服务的「天气城市」搜索框直接定位：输入任意级地名后选中即写 `WEATHER_CITY_AREA_PATH`（完整五级名称路径）与 `WEATHER_CITY_AREA_CODE`（选中节点代码），`WEATHER_CITY_NAME` 仍存规范化二级城市名供聚合天气使用；`scripts/fetch_real_weather.sh` 在有 `AMAP_KEY` 且代码含区县位时，用前 6 位 adcode 优先抓高德区县天气（天气数据源最细到区县），配置页不再渲染五级下拉
- **卡片图片**：`hp_card_images` 现在只承载 AI 聊天皮肤背景 / 系统背景上传（`LONGBLOB` + MD5 + 按文件头探测的 MIME），对外地址 `/card-images/<文件名>?v=<md5>`，旧 `/skill-images` 链接兼容；贾维斯的 `trigger_script` 已改为纯文本取数，不再生成 / 入库卡片 PNG。定时规则推送仍可走 `CARD_OUTPUT_DIR` 契约
  - 有上游地址的脚本（如必应壁纸）同时把 `source_url / copyright / source_date` 作为元数据入库：脚本 stdout 输出 `SOURCE_URL=` 等三行，末行仍保持图片路径；这些字段只作留档，页面展示用同源 `/card-images`，不依赖外链有效期与可达性
- **AI 聊天皮肤背景**：`hp_ai_chat_skins.background_url` 只存 `/card-images/<asset>?v=<md5>` 短地址，图片本体同样在 `hp_card_images`；上传接口用 `memoryStorage` 拿到 buffer 后直接写库并返回短地址，启动时把历史 base64 data URL 自动迁移，前端同时保留历史值的兼容逻辑
- **双向绑定**：Vue 3.4+ `defineModel` 优先，消除 `computed` 桥接

---

### 技能库（数据库唯一真源）

贾维斯通过 `load_skill` 按需加载的操作说明书，正文与 frontmatter 元数据全部存 `hp_ai_skill_docs`；Web「技能库」页（`/skill-store`）一个技能一张卡片，只读详情 + 安装 / 卸载（只切换 `enabled`，卸载不删数据），改说明 / 正文由贾维斯工具走审批。

- **在贾维斯中维护**：新建与改说明 / 正文统一由 `manage_skill_docs`（`action=create|update`），都走人工审批（字段白名单 + 超管在「AI 审批」页通过后写库），用法见各自说明书；Web 页只保留查看详情、启用 / 停用（即安装 / 卸载）与刷新，写入成功后后端立即刷新技能与工具快照，下一次对话即生效，不用改代码、重启或发版
- **运行时零文件依赖**：仓库里不再保留 `SKILL.md` 副本，初始化数据由 `sql/ai/48_ai_skill_docs.sql` 种子导入；服务启动时从库载入，并用 10 秒轮询兜底外部直连改库（页面点「刷新」即可）
- **字段即分发控制**：`effect`（read / action / mutation）决定巡检与群消息能否注入，`tools` 支持「工具 → 技能」反查，因此这些元数据单独成列而不是塞进正文
- **下拉选项分两处维护**：`GET /api/ai-skill-docs` 与 `GET /api/ai-skill-docs/options` 都返回副作用等级（`hp_ai_skill_dict`，库内可改）与贾维斯工具清单（代码注册表 `web/utils/ai-chat/tools`）；列表接口随数据一并返回，避免编辑表单依赖第二次请求导致下拉为空。写入校验同样按这两处比对，工具名需在代码注册表中已注册
- **技能与说明书共用本表**：全部技能由 48 号种子播种，安装 = 启用该行、卸载 = 停用该行，正文始终只有一份；专题卡、多步套路与单工具别名模板等重复说明书全部删除，现在 53 个底层工具各一份说明书、全部可装卸
- **通用能力机制已下线**：4 个方向通用入口（`data_read` / `data_write` / `project_read` / `action_run`）、`_capability-runner.ts` 与所有 capability 配置块、能力目录行全部删除；53 个底层工具各对应一份独立说明书入库，默认已安装、可卸载，正文只声明工具与参数
- **AI 帮写接口保留**：`POST /api/skill-store/ai-draft` 仍可让 LLM 依据参数 Schema 生成说明与正文草稿（只返回不写库），前端编辑抽屉已下线
- **改正文的约束**：`manage_skill_docs` 的 `action=update` 只放开 `description` / `content` 两列，复用 `validateAiSkillDocBody` 校验并刷新技能与工具快照，工具名、参数 Schema、权限码与启用状态不变；`POST /api/skill-store/update` 接口与权限码保留供其他调用方
- **技能说明完整可读**：每份说明书的 `description` 即完整工具描述（列已改 TEXT，不再截断），正文包含参数语义表与调用步骤；详情页头部与说明书正文都展示完整内容
- **工具参数真源在库里**：`hp_ai_skill_docs` 每行自带 `parameters`（function calling 入参 Schema）与 `required_permissions`（工具权限码），由 48 号种子播种，启动时由 `tool-schemas.ts` 载入内存快照并 10 秒轮询；`hp_ai_tools` 表已下线，代码里的 `*-tool.ts` 只剩 `invoke`，技能库详情页的「参数」区由结构化数据渲染
- **种子幂等**：48 号脚本用 `CREATE TABLE IF NOT EXISTS` + `INSERT IGNORE`，全库重建不删表，也不会覆盖页面里已改过的技能
- **脚本执行 / 取数唯一入口**：`trigger_script` 是唯一脚本执行工具，按脚本名执行 `scripts/` / `scripts/tools/` 下的 `.sh`；工具脚本注入 `CARD_OUTPUT_MODE=data`，只回显内容文本供贾维斯作答，不渲染 PNG、不入库、不生成新图片地址（库里已有的 `image_url` 会随文本返回，按人设图片规则用 Markdown 展示）；`card_skill` 已退役不再注册，md 技能说明书只讲「业务怎么查、怎么用」，不负责执行或出图

## 详细文档

完整的架构说明、接口详解、开发规范请参阅 [Web 全栈开发规范](../.codebuddy/skills/helper-web-spec/SKILL.md)。