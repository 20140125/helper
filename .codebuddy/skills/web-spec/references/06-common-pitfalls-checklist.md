# 6. 常见踩坑与项目经验

> 写新代码或 Review 时对照本清单，可规避大部分返工。本文中的路径、类名与接口名为通用模板，实际由目标项目指定。

---

## 6.1 i18n：文案走 `useLocaleStore().t.xxx`

硬编码中文/英文无法切换语言，所有文案统一走 i18n。

| 场景 | 写法 |
|------|------|
| `<template>` | 通过 Model 暴露的 `t` |
| Model 类 | `this.localeStore.t.xxx` |
| utils/constants | `useLocaleStore().t.xxx` |

```typescript
// ❌
MessagePlugin.warning('请填写 URL');
// ✅
MessagePlugin.warning(this.localeStore.t.xxx.required);
```

路由 `meta.label` 也用 i18n key（如 `'menu.xxx'`）。新增文案同时补中英记录。

---

## 6.2 常量/枚举/UI 映射：放 `constants/`

命中以下任一即拆到 `constants/<模块>.ts`，放 Model 会让 Model 膨胀且难以复用：
1. 值不随运行时变化
2. 可能被多处共用
3. 与 UI 映射有关（图标/主题色）

```typescript
// ❌ 写在 Model 里
HTTP_METHODS = ['GET', 'POST'] as const;

// ✅ constants/<模块>.ts
export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const;
export const METHOD_THEME: Record<string, string> = { GET: 'success', POST: 'primary' };
```

---

## 6.3 路由 `meta` 遵循 `RouteMeta`

```typescript
meta: {
  label: 'menu.xxx',                 // i18n key
  icon: 'xxx',
  inMenu: true,
  menuGroup: 'features',
  permissions: [Permission.XXX_VIEW],
} satisfies RouteMeta,
```

`permissions` 首个 VIEW 权限供 `BaseModel.canEdit()` 推导 EDIT 权限。

---

## 6.4 代码编辑器"双值模式"

代码编辑器组件的 `content` prop 变化会重建编辑器实例（光标回跳）。拆两个 ref 避免此问题：

| ref | 说明 | 写入时机 |
|-----|------|---------|
| `xxxBody`（热值） | `@change` 回写 | 用户输入时 |
| `xxxBodyInitial`（冷值） | `:content` 绑定 | 仅打开/清空/切换时 |

```typescript
xxxBody: Ref<string> = ref('');
xxxBodyInitial: Ref<string> = ref('');

openDrawer = () => { this.xxxBody.value = ''; this.xxxBodyInitial.value = ''; };
handleChange = (v: string) => { this.xxxBody.value = v; };
```

不要把 `:content` 和 `@change` 绑同一个 ref——每次输入都会触发 content 变化重建编辑器。

---

## 6.5 表单校验：仅提交时触发

- 校验在 `submitXxxForm()` / `handleConfirm` 内调用
- 不在 `watch(formData)` 整表校验——输入过程中弹校验体验差
- 字段即时提示用 `trigger: 'blur'`，不要用 `trigger: 'change'` 做必填校验

---

## 6.6 utils 目录组织

前后端 `utils/` 散文件超过 200 行或有多个独立职责时拆为子目录：

```
utils/<模块>/
├── index.ts        ← barrel 重导出外部使用的符号
├── <职责-a>.ts
└── <职责-b>.ts
```

- 目录内每个文件 < 200 行
- 外部 import 路径不变（`from '@/utils/format'` 解析到 `format/index.ts`）
- 前端按功能分组：格式化、校验、权限等（目录名由目标项目指定）
- 不直接引用子文件（绕过 barrel 会导致依赖分散）
- **utils 只放函数**：interface/type 放 `types/`，大写常量放 `constants/`

```typescript
// ✅
import { formatXxx } from '@/utils/format';
import type { XxxFormData } from '@/types/xxx'; // interface 在 types/
// ❌
import { formatXxx } from '@/utils/format/common'; // 绕过 barrel
import type { XxxFormData } from '@/utils/xxx'; // interface 不应在 utils
```

---

## 6.7 新建页面·权限与接口元数据配置（最高频漏点）

**写完代码 ≠ 接入完成**。页面功能依赖以下运行时数据配置，任何一个漏配都会让用户看不到/用不上新功能。**权限与接口元数据以数据库为唯一真源**（表名前缀由项目自定），不维护任何本地缓存 JSON，运行时也不读写缓存文件。

| 数据（通用表名） | 漏配后果 |
|------|----------|
| `permissions` | 权限管理页看不到新权限，无法分配 |
| `roles` / `role_permissions` | 相关角色用户菜单缺入口（超级管理员自愈策略由项目自定） |
| `api_categories` | 接口管理页分类缺失；能复用就复用，不要为 1 条 API 单开 |
| `api_items` | **每条**新后端 API 都要登记，否则接口管理页查不到 |
| `api_permissions` | 走 `withPermission` 的路由挂载前缀未登记映射会拒绝放行 |

**一句话**：新增权限标识 → 按项目约定登记权限与角色关联；新增后端路由 → 按项目约定登记接口元数据。表名、字段与维护入口由项目定义。

---

## 6.8 覆盖写死的全局背景：`!important` 简写要逐项覆盖

全局样式里用 `background: var(--bg-primary) !important` 简写设底色时，**简写带出的 `background-size` / `background-attachment` 等长属性同样是 `!important`**。只给 `background-image` 加 `!important` 而漏掉 `background-size`，会被简写压回 `auto`，背景图按原始像素绘制，用户只看得到中间一小块。

```css
/* ✅ 所有 background 长属性都加 !important，且只在 body 上绘制一次 */
body {
  background-color: var(--bg-primary) !important;
  background-image: var(--app-bg-image, none) !important;
  background-size: cover !important;
  background-position: center !important;
  background-repeat: no-repeat !important;
  background-attachment: fixed !important;
}
/* 布局容器保持透明（选择器由项目自定） */
.layout-root, .layout-main, .page-container {
  background-color: transparent !important;
  background-image: none !important;
}
```

要点：背景只在 `body` 画一次（多层容器各画一份会互相裁切、叠加变暗）；图片层用 `cover` 铺满视口不留黑边，`contain` 会留主题色边；改完 CSS 后生产模式必须重新构建，开发模式才自动热更新（具体命令与端口由目标项目指定）。
