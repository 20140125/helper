# 7. 新建页面·数据配置清单（已全量迁库）

> ✅ **迁移状态（最终状态）**：权限、接口元数据、导航条目与业务数据已全量迁入 MySQL，运行时以结构化 `hp_*` 业务表为唯一真源；`.cache/` 缓存文件、按缓存键整文件覆写的适配层、`hp_kv_state` 通用状态表与 `/api/cache` 通道全部下线，运行时零文件依赖，数据库不可用时也不再降级读文件。

新建页面时最隐蔽的坑不在代码里，而在运行时数据里：代码写完、服务重启后页面能打开、接口能调通，但权限管理页看不到新权限、侧边栏不出现入口、接口管理页查不到这条 API。

**现在**：权限 / 角色 / 接口 / 导航管理页都读数据库。新增权限、API 或页面请在 Web 管理页维护，或在 `sql/` 种子里补记录；不再同步任何本地 JSON，也没有需要执行的一次性迁移/补全脚本。

## 7.1 必补的数据

| # | 表 | 触发条件 | 漏补后果 |
|---|------|----------|----------|
| 1 | `hp_permissions` | 每个新权限码 | 权限管理页看不到，无法分配 |
| 2 | `hp_roles` / `hp_role_permissions` | 每个新权限码 | `admin` / `viewer` 菜单缺入口（`super_admin` 运行时自愈为全权限） |
| 3 | `hp_api_categories` | 新模块没有合适分类时 | 接口管理页分类缺失；能复用就复用，不要为 1 条 API 单开 |
| 4 | `hp_api_items` | **每条**新后端路由 | 接口管理页查不到，无法代理调用/调试 |
| 5 | `hp_api_permissions` | **每个**走 `withPermission` 的路由挂载前缀 | 接口未登记映射会拒绝放行（见 `web/README.md` 鉴权段） |
| 6 | `hp_nav_groups` / `hp_nav_items` | 每个新增页面 | 侧边栏无入口；前端路由守卫的权限 / 超管规则由 `hp_nav_items` 随 `/api/navigation` 下发 |

改动顺序按上表 1 → 6，均在数据库 / Web 管理页完成。

> ⚠️ **改完角色权限绑定必须退出并重新登录**：侧边栏与路由守卫规则由 `hp_nav_items` 随 `/api/navigation` 下发，而 `permissionStore.permissions` 是登录时一次性从后端拉取的。旧会话里的权限数组不变，新菜单会被过滤掉——表现就是"权限都配了，页面也开发完了，但左侧菜单还是没有入口"。

## 7.2 字段规范

| 表 | 关键字段 | 规范 / 取值 |
|------|----------|-------------|
| `hp_permissions` | `code` / `enum_key` | 权限码形如 `<模块>:<动作>`；`enum_key` 为大写下划线 |
| | `group_id` / `group_name` | 同 `group_id` 聚合为权限组；`group_id` 用短横线模块名 |
| | `label` / `description` | UI 直接展示 |
| | `type` | 仅 `view` 或 `edit` |
| | `route` | 仅 `type=view` 且是页面入口时填 |
| `hp_role_permissions` | `role_id` / `permission_id` | `admin` = view+edit；`viewer` = 仅 view；`super_admin` 自愈为全权限 |
| `hp_api_categories` | `id` / `category_key` | `cat_<模块>`，下划线小写；`name` 为中文友好名 |
| `hp_api_items` | `item_key` | `api_<模块>_<动作>`，如 `api_skill_map_run` |
| | `method` / `path` | 大写方法与完整路径，与 `routes/<模块>.ts` 完全一致，含 `:id` / `:key` 占位符 |
| | `enabled` | `1` 才生效 |
| `hp_api_permissions` | `path_prefix` | 路由挂载前缀（含 `/api`），按最长前缀匹配 |
| | `read_permission_code` / `write_permission_code` | 读 / 写所需权限码，`NULL` 表示不校验 |
| | `read_paths` | 写方法但按读权限放行的相对路径 JSON 数组 |

> 建表与初始播种脚本：`sql/rbac/03_permissions.sql`、`05_role_permissions.sql`、`07_api_permissions.sql`、`sql/api_management/22_api_items.sql`；全库初始化入口为 `helper_database.sql`。种子里的 `INSERT IGNORE` 只补缺失项，管理页改过的配置不会被冲掉。

## 7.3 与「代码层」的边界

本清单只管数据层配置。新建页面的代码层同步项（`types/` / `services/` / `models/` / `views/` / `constants/` / `router/`；文案在数据库维护；后端 `routes/utils.ts` barrel + `server.ts` 注册）见 `01-architecture-overview.md`《新增页面完整流程》与 `06-common-pitfalls-checklist.md`。两者都做完，页面才真正接入完成。
