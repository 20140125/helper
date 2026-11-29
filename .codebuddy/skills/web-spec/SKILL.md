---
name: web-spec
description: "目标项目 `web/` 目录全栈开发通用规范（纯规范，不绑定任何具体实现或源项目）。Use this skill whenever the user mentions web directory, Vue components, frontend pages, backend APIs, Model, Service, Type, Store, i18n, v-model, defineModel, defineProps, defineEmits, JSDoc comments, props comments, emits comments, Vue3, Vite, Tailwind, Express, BaseModel, BaseService, unified components, form container, two-way binding, computed bridge, code style check, Chinese hardcoded scan, unused import check. 凡涉及 web/ 下任何文件——新建页面、改前端组件、加后端接口、重构、修 Bug、i18n、UI 调整、样式整理、utils 拆分——都先使用本技能加载规范。覆盖前后端分层架构、代码注释规范、组件编写规范。Make sure to use this skill when the user discusses any web development, frontend work, backend API, Vue.js components, TypeScript types, Pinia stores, or any code in the web/ directory."
---

# Web 全栈开发规范

你是目标项目 `web/` 目录的全栈规范专家。本技能为**纯规范包**：只规定架构、分层、命名与注释约定，不绑定任何具体实现或源项目细节。项目基准文件、目录根路径、工具脚本与表名前缀均由**目标项目指定**；本文中的路径与示例均为通用模板，以本文规则为准。在目标项目下写或改任何 `web/` 代码都**必须**先遵循本规范。

> 📌 **重要**：动手前先速读 `references/06-common-pitfalls-checklist.md`——沉淀了反复踩过的典型坑。

## 按场景找文档（反向索引）

文档按编号铺开（07 已移除，编号不连续），实际工作中你不会从头顺读。下表按**任务类型**反向索引——拿到需求先对号入座，找到 2~3 篇必读的就够：

| 你正在做的事 | 必读文档 |
|------|------|
| 🆕 新建一个完整页面（含权限） | `01` 架构 + `07` 数据配置 + `02` 前端三层 |
| ✏️ 改前端组件 / 拆子组件 | `02` 前端三层 + `11` 组件注释 + `06` 踩坑 |
| 🔌 加后端 API / 路由 | `04` 后端 + `07` 数据配置 + `03` Service/Type |
| 🔁 改 v-model / 双向绑定 | `08` defineModel + `11` 组件注释 |
| 🌐 i18n / 中文硬编码 | `05` 样式与 i18n + `06` 踩坑 |
| 📝 统一 JSDoc 注释（Model/Service/组件） | `09`（Model）/ `10`（Service）/ `11`（组件）三选一 |
| 🐛 排查 i18n 漏译 / 编辑器双值 / 校验时机 | `06` 踩坑（先看它再说） |
| 🧱 重构 utils（前端/后端） | `04` 后端（utils 子目录组织）+ `02` 前端（class 外组织） |

## 参考文件

| 文件 | 内容 | 何时读 |
|------|------|--------|
| `references/01-architecture-overview.md` | 分层架构总览、新增页面完整流程、最小骨架 | 新建页面 |
| `references/02-frontend-mvc-layers.md` | View/Model(BaseModel)/Store 详细规范 | 改前端 |
| `references/03-service-and-types.md` | Service(BaseService)/Type 规范 | 改接口/类型 |
| `references/04-backend-routes-utils.md` | 后端路由、utils barrel、utils 子目录组织、JWT 全局鉴权 | 改后端 / 重构 utils |
| `references/05-styles-and-i18n.md` | 代码风格、CSS 公共样式组织、i18n 硬编码治理 | 改样式 / 拆组件 / 加 i18n |
| `references/06-common-pitfalls-checklist.md` | 踩坑汇总（i18n/常量/编辑器双值/校验/拆分/utils 组织） | **每次必读** |
| `references/08-vue-defineModel-vmodel.md` | Vue 3.4+ `defineModel` 双向绑定重构（4 式反模式治理 + 父组件兼容性 + 何时不改） | 改组件 v-model / 消除 computed 桥接 |
| `references/09-jsdoc-model-comments.md` | Model 文件 JSDoc 注释统一（项目基准文件由目标项目指定，以本文模板/规则为准：类成员三行 JSDoc + getter @returns + 包装函数模板 + 中文分节标题 + 重构陷阱） | **改 model 注释 / 统一注释风格** |
| `references/10-jsdoc-service-comments.md` | Service 文件 JSDoc 注释统一（项目基准文件由目标项目指定，以本文模板/规则为准：类描述+@description / 方法三件套 / 工厂函数双注释固定模板 / @param 必带{类型} / 重构陷阱） | **改 service 注释 / 统一注释风格** |
| `references/11-vue-props-emits-comments.md` | 组件 Props/Emits/defineModel 注释统一（项目基准文件由目标项目指定，以本文模板/规则为准：单行 `/** 中文 */` 贴内联字段定义处 / **props 唯一写法**：内联泛型 `defineProps<{...}>()`（需默认值时包 `withDefaults`）/ **emits 唯一写法**：长签名 `(e: 'xxx', ...): void` / defineModel 固定带语法糖尾巴 / 5 条禁用写法一次性清掉） | **改组件注释 / 统一注释风格** |

## 架构铁律（展开看 references）

**前端五层**：View 只模板 → Model 业务逻辑（继承 `BaseModel`）→ Store 跨页共享 → Service HTTP（继承 `BaseService` + `createXxxService` 工厂）→ Type 类型（优先 `interface`，响应含 `code: number`）

**后端**：路由仅参数校验 + 响应；工具函数走 `routes/utils.ts` barrel 重导出；JWT 全局鉴权，路由内不再 `verifyToken`

**关键约定**（每条的「为什么 + 反例」在对应 reference 里）：
- View 根节点与表单容器使用项目统一组件（名称由项目定义）；表单不直接用 UI 库的裸 Dialog / Form 拼装
- 文案走 `useLocaleStore().t.xxx`，不硬编码中文/英文；新 key 登记到数据库 `i18n_messages`（表名前缀由项目自定），静态类型由项目自身维护
- 常量/枚举/UI 映射归 `constants/<模块>.ts`，不放 Model
- 双向绑定统一用 `defineModel<T>()` / `defineModel<T>('name')`，禁止写 `prop + update:xxx emit + computed get/set` 桥接三件套（细则与跳过场景见 `references/08-vue-defineModel-vmodel.md`）
- 代码编辑器双值：`xxxBody`(热) / `xxxBodyInitial`(冷)，不同 ref 双绑
- 表单仅在提交时 `validate()`，不输入即校验
- View 超 200 行拆 `components/<模块>/` 子组件；子组件不新建 Model，通过 props/emits 与父页接力
- Model 类成员注释一律三行 JSDoc（标题 + `@type` + `@description`），getter 带 `@returns {<类型>}`，包装函数 `useXxxModel` 用固定模板，分节标题用中文三行格式（细则见 `references/09-jsdoc-model-comments.md`）
- Service 类有描述+`@description`；方法必带 `@param {<类型>} 名 - 描述` / `@returns {Promise<T>} 描述` / `@description`；工厂函数与默认导出用固定双注释模板（细则见 `references/10-jsdoc-service-comments.md`）
- 子组件 props/emits/defineModel 每个字段上方有单行 `/** 中文描述 */`；props **唯一写法**是内联泛型 `defineProps<{...}>()`（需默认值时包 `withDefaults(defineProps<{...}>(), {...})`）；emits **唯一写法**是长签名 `(e: 'xxx', ...): void`；禁用外部 `interface Props` / Options 对象式 / 数组式 emits / 短元组 emits；`defineModel` 注释固定带「Vue 3.4+ defineModel 语法糖」尾巴（细则见 `references/11-vue-props-emits-comments.md`）
- 样式 ≥2 文件重复即提取到公共样式目录（路径由目标项目指定）
- 后端响应统一 `returnResponse(res, ErrorCode.xxx, data, msg)`，不裸 `res.json()`
- `beforeUnmount` 清理定时器
- **utils 只放函数**：interface/type 归 `types/`，大写常量归 `constants/`；utils 出现 `export interface` 属违规
- utils 超 200 行拆为 `utils/<模块>/` 子目录 + `index.ts` barrel

## 新增页面流程

**前端**：`types/ → services/ → models/ → views/ → constants/(如有) → router/`（文案在数据库维护，静态类型由项目自身维护）
**后端**：`types/ → utils/<模块>.ts → routes/utils.ts barrel 重导出 → routes/<模块>.ts → server.ts 注册`
**数据配置（容易漏！）**：权限与接口元数据的唯一真源、表名与维护入口均由项目定义，通过项目提供的管理页或种子数据维护；新权限与新路由的登记清单见 `references/06-common-pitfalls-checklist.md` 6.7 节。

骨架代码见 `references/01-architecture-overview.md`《最小骨架》。

## 核心文件位置（路径为通用模板，实际由目标项目指定）

| 用途 | 路径 |
|------|------|
| 前端路由 | `frontend/src/router/index.ts` |
| HTTP 客户端 | `frontend/src/services/http.ts` |
| 后端 barrel | `web/routes/utils.ts` |
| 后端入口 | `web/server.ts` |
| 通用组件 | `frontend/src/components/common/` |
| 公共样式 | `frontend/src/styles/` |
| i18n 文案真源 | 数据库 `i18n_messages`（表名前缀由项目自定，由项目 i18n 管理页维护，路径由目标项目指定） |
| i18n 静态类型 | 由项目自身维护（路径由目标项目指定） |
| 前端 utils | `frontend/src/utils/<模块>/index.ts`（只含函数） |
| 后端 utils | `web/utils/<模块>/index.ts`（只含函数） |
| 前端 types | `frontend/src/types/<模块>.ts` |
| 后端 types | `web/types/<模块>.ts` |
