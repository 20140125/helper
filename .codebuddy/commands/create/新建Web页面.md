---
description: "🌐 新建 Web 页面 - 按 helper 五层架构创建完整前后端页面并同步数据配置"
argument-hint: "[页面名称或功能描述]"
---

# 🌐 新建 Web 页面

在 `helper/web/` 下按五层架构新建完整前后端页面，并在 Web 管理页或 `sql/` 种子同步数据库数据配置。

## 📋 执行流程

| 步骤 | 操作 | 说明 | 必须 |
|-----|------|------|-----|
| 1️⃣ | **读 skill** | 直读 `.codebuddy/skills/helper-web-spec/SKILL.md`，每次必读 `references/06-common-pitfalls-checklist.md` | ✅ |
| 2️⃣ | **需求确认** | 页面名称 / 功能 / 是否需后端 API / 是否跨页共享 / 是否含代码编辑器 | ✅ |
| 3️⃣ | **建后端**（有 API 时） | `types/ → utils/<模块>/ → routes/utils.ts barrel → routes/<模块>.ts → server.ts 注册` | 有 API |
| 4️⃣ | **建前端** | `types/ → services/ → models/ → constants/(如有) → views/ → router/`（i18n 文案在 `hp_i18n_messages` 管理页维护）；其中 model/service 推荐用 `/生成Vue组件 <name> -t model\|service` 起脚手架 | ✅ |
| 5️⃣ | **按需拆组件** | View 预计 >200 行 → 拆 `components/<模块>/`；**优先调用 `/生成Vue组件 <name> -t basic\|card\|drawer`** 生成合规脚手架，再填业务字段 | 酌情 |
| 6️⃣ | **同步数据配置** | 按 `references/07-cache-json-sync.md` 在 Web 管理页或 `sql/` 种子登记 `hp_permissions` / `hp_role_permissions` / `hp_api_categories` / `hp_api_items` / `hp_api_permissions` / `hp_nav_items` | ✅ |
| 7️⃣ | **自检 + 规范审查** | 按 07 清单核对数据表登记 + `/审查Web规范` | ✅ |

### 详细说明

#### 1️⃣ 读 skill
直接读取 `.codebuddy/skills/helper-web-spec/SKILL.md` 内容并按指令执行——**不要调用 `use_skill` 工具**。骨架代码参考 `references/01-architecture-overview.md`《最小骨架》。

#### 6️⃣ 同步数据配置（最易漏）
`web/` 的管理页（权限 / 角色 / 接口 / 导航管理）全部以 MySQL 结构化业务表为唯一真源，不会扫描代码，也不再读 `.cache/*.json`（该目录、按缓存键整文件覆写的适配层与 `hp_kv_state` 通用状态表均已下线）。**新增权限码或后端路由但没在库里登记 = 功能用户看不到；页面没登记 `hp_nav_items` = 侧边栏无入口**。按 `references/07-cache-json-sync.md` 在 Web 管理页或 `sql/` 种子登记 `hp_permissions` / `hp_role_permissions` / `hp_api_categories` / `hp_api_items` / `hp_api_permissions` / `hp_nav_items`；种子用 `INSERT IGNORE` 只补缺失项，不会覆盖管理页改过的配置。

## 🎯 按类型选读 references

| 页面类型 | 重点 references |
|----------|-----------------|
| 基础列表页 | 01 / 02 / 03 |
| 配置表单页 | + 06 校验时机 |
| 含代码编辑器 | + 06 编辑器双值 |
| 跨页共享状态 | 02 Store 章节 |
| 纯后端接口 | 01 / 04 |
| **任何新增页面 / 新增 API** | **必读 07 数据配置清单** |

---

## 🎯 关键规则

### ✅ 必须执行
- 读取并遵循 `helper-web-spec` skill 完整内容
- Model 继承 `BaseModel`，Service 继承 `BaseService`
- i18n 文案在 `hp_i18n_messages` 管理页维护（zh / en 两条），手工补 `sql/i18n/35_i18n_messages.sql` 种子并跑 `npm run i18n:types`；UI 不出现硬编码中文
- 后端工具通过 `routes/utils.ts` barrel 重导出
- **每个新权限码 → 登记 `hp_permissions` 并在 `hp_role_permissions` 授权**
- **每条新后端路由 → 登记 `hp_api_items` 与 `hp_api_permissions`**（必要时新增 `hp_api_categories`）
- **每个新页面 → 登记 `hp_nav_items`**（侧边栏与路由守卫规则由 `/api/navigation` 下发）
- 权限 / 接口 / 导航等配置改动同步到对应的 `sql/` 种子

### ❌ 严格禁止
- 只在库里改数据却不回写 `sql/` 种子（全库初始化会丢失这些配置）
- 再引用 `.cache/*.json`、`hp_kv_state` 或按缓存键整文件覆写的旧流程
- 把权限码写回路由 `meta`（权限真源在数据库）
- 跳过第 6️⃣ 步数据配置同步，以为"代码写完就是完成"
- Model 不继承基类 / View 承载业务逻辑
- 为 1 条 API 单独新建 `api_categories` 分类（优先复用）

### 额外补充说明
$1  !!IMPORTANT

---

**开始新建 Web 页面...**
