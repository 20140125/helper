# 5. 代码风格与样式组织

---

## 基础规范

| 规则 | 要求 |
|------|------|
| 缩进 | 2 空格 |
| 引号 | 单引号 |
| 分号 | 加 |
| 变量声明 | `const`/`let`（`var` 有作用域提升问题） |
| 模块导入 | ES6 `import/export`（`require` 不支持 tree-shaking） |
| 比较 | `===`/`!==`（`==` 有隐式转换陷阱） |

## 命名规范

| 场景 | 规范 | 示例 |
|------|------|------|
| 变量、函数 | camelCase | `loadList`、`isLoading` |
| 类、接口 | PascalCase | `ExampleModel`、`ExampleItem` |
| 常量 | UPPER_SNAKE_CASE | `MAX_RETRY` |
| 文件名 | kebab-case | `example-model.ts` |
| 事件处理 | `handle` 前缀 | `handleCreate` |
| 数据加载 | `load`/`fetch` 前缀 | `loadList` |

## TypeScript 规范

- 优先 `interface`（可扩展合并），联合类型等场景才用 `type`
- 断言用 `as`（与 JSX 兼容），不用 `<Type>`
- 用 `?.` optional chaining（`&&` 链可读性差）
- 基本类型依赖推断（`const count = 0`，不写 `: number`）

## Vue 规范

使用 `<script setup>`——Options API / `defineComponent` 样板代码多且类型推断弱。

---

## CSS 样式组织

样式重复是前端可维护性的头号杀手——同一滚动条写 5 遍，改一处忘四处。看到相同样式在第二个文件出现就该提取。

### 公共样式文件

写新样式前先查这些文件，已有的类直接用：

| 文件 | 用途 | 典型类名 |
|------|------|----------|
| `styles/style.css` | 全局基础 + Tailwind + 主题过渡 | `card-header-compact` |
| `styles/common.css` | 空状态、纯文本、Markdown、筛选栏 | `empty-tip` `plain-text` `markdown-body` `filter-bar` |
| `styles/scrollbar.css` | 自定义滚动条（6px / 4px 两档） | `custom-scrollbar` `custom-scrollbar-sm` |

### 引用方式（唯一写法）

SFC 的 `<style scoped>` 只写 `@import`，不写任何 CSS 规则。所有 CSS 内容按源码目录镜像收敛到 `styles/views/` 与 `styles/components/<模块>/`，一个 SFC 对应一个同名 `.css`（多个 style 块时用 `-scoped` / `-global` 后缀区分）：

```css
<style scoped>
@import "@/styles/views/skill-store.css";
</style>
```

重复样式一律抽公共类，不要在多个组件里各写一份，按粒度分三档：

| 重复粒度 | 放哪里 | 怎么用 |
|------|--------|--------|
| 单条通用属性 | `style.css` 的 Tailwind 工具类 | 模板追加 `w-full`、`flex-1 min-w-0`、`flex items-center gap-2`、`hidden` 等 |
| 单条非 Tailwind 属性 / 小类 | `shared.css` | 模板追加 `.muted-caption` 等；由 `main.ts` 全局单次引入 |
| 多行组合样式（布局/文本模式） | `patterns.css` | `main.ts` 全局引入一次，模板追加 `u-` 前缀公共类（如 `u-card-shell`、`u-selectable-row`） |

### 抽屉内长正文高度规范

抽屉里的长正文 / Markdown 主内容区一律追加 `u-drawer-content-scroll`（`patterns.css`），高度唯一真源是 `shared.css` 的 `--drawer-content-max-height`：桌面 `60vh`、≤768px `50vh`，公共类负责 `overflow: auto`，**组件 CSS 不要再写自己的 `max-height` / 移动端 `50vh` 覆盖**。容器内使用 `<markdown-preview>` 时，模块 CSS 必须补 `:deep(.markdown-preview-wrap) { height: auto; }`，否则根节点自带的 `height: 100%` 会在正文下方撑出大片空白。已统一：接口条目详情、知识文档详情、规则详情、技能库详情、运行详情内的工具说明书；嵌套的小代码块（260px 的 JSON / 命中文本预览等）不属于本规范。

`common.css` / `scrollbar.css` 含 `:deep()`，由需要的模块 CSS 在文件顶部 `@import` 引入；`patterns.css` / `shared.css` 由 `main.ts` 全局单次引入。

状态选择器（`:hover`、`:last-child`）、`@media` 内规则和 `:deep()` Override 依赖原有作用域与特异性，保留在模块 CSS 中，不强行抽公共类。

> 注意：`common.css` 与 `scrollbar.css` 内含 `:deep()`，只能通过 SFC 的 `<style scoped>` 内联引入，不能在 `main.ts` 全局引入，否则 `:deep()` 不会被编译、Markdown 与编辑器滚动条样式失效。`style.css` 的 `@layer utilities` 也不适合放自定义类——CSS 收敛后类名不再出现在 Tailwind content 扫描的 `.vue` 中，会被 purge 掉。

### 样式归属

| 场景 | 放哪里 | 原因 |
|------|--------|------|
| ≥2 文件出现的样式块 | `styles/*.css` 公共文件 | 改一处全局生效 |
| 页面独有布局/配色 | `styles/views/<name>.css`，页面 `@import` | 隔离不污染 |
| 组件内部样式 | `styles/components/<模块>/<name>.css`，组件 `@import` | 跟组件走 |
| 全局主题/过渡/动画 | `styles/style.css`（`main.ts` 引入） | 全局生效 |
| 全站背景图与遮挡层 | `styles/app-background.css` | 与 `style.css` 的写死底色互相覆盖，需单独维护 |

### 覆盖写死的全局背景

`style.css` 用 `background: var(--bg-primary) !important` 简写给 `.app-layout` / `.main-layout` / `.page-content` 设底色，**简写带出的 `background-size` / `background-attachment` 等长属性同样是 `!important`**。覆盖时所有 `background` 长属性都要加 `!important`，否则 `background-size` 被压回 `auto`，背景图按原始像素渲染、只露局部。背景只在 `body` 绘制一次、布局容器保持透明；图片层用 `cover` 铺满视口（`contain` 会留边）。改完 CSS 走 9527 生产模式必须 `npm run build`，5173 开发模式才自动热更新。细则见 `06-common-pitfalls-checklist.md` 6.8。

---

## 注释规范

**JSDoc**：Class、公共方法、属性加 JSDoc。

```typescript
/**
 * 加载规则列表
 * @param silent - 静默加载
 */
loadRules = async (silent = false): Promise<void> => { ... };
```

**分区注释**：

```typescript
// ==============================
// 状态变量
// ==============================
```

---

## 禁止事项速查

### View 中写业务逻辑

```html
<!-- ❌ -->
<script setup>
import { ref } from 'vue';
const list = ref([]);
</script>

<!-- ✅ -->
<script setup>
import { useRulesModel } from '@/models/rules-model';
const { list } = useRulesModel();
</script>
```

### Model 中直接用 axios

```typescript
// ❌ 绕过 Service 会丢失统一拦截器
import axios from 'axios';
const data = await axios.get('/api/rules');

// ✅
const service = new RuleService();
const data = await service.fetchRules();
```

### 忘记清理定时器

```typescript
beforeUnmount = (): void => {
  if (this.timer !== null) clearInterval(this.timer);
};
```

### 路由中写业务逻辑 + 裸 res.json

```typescript
// ❌ 路由内直接操作文件 + 绕过 returnResponse
router.get('/', (_req, res) => {
  const content = fs.readFileSync(filePath, 'utf-8');
  res.json({ ok: true, rules: JSON.parse(content) });
});

// ✅
import { readRules, returnResponse, ErrorCode } from './utils';
router.get('/', (_req, res) => {
  return returnResponse(res, ErrorCode.SUCCESS, { rules: readRules() } as Record<string, unknown>, '');
});
```

### getter 不包装 computed

```typescript
// ❌ 不响应式
return { enabledCount: model.enabledCount };

// ✅
return { enabledCount: computed(() => model.enabledCount) };
```

### Model 不继承 BaseModel

```typescript
// ❌ 重复实现 pageLoading 等通用能力
export class ExampleModel { pageLoading = ref(false); }

// ✅
export class ExampleModel extends BaseModel { }
```

### 用 Dialog 而非 Drawer

```html
<!-- ❌ -->
<t-dialog v-model:visible="visible"><t-form>...</t-form></t-dialog>

<!-- ✅ -->
<form-drawer v-model="visible" ...>
  <auto-form v-model="formData" :fields="fields" />
</form-drawer>
```

---

## i18n 文案维护

文案唯一真源是 MySQL `hp_i18n_messages`（管理页 `/i18n-messages`），没有 TS 语言包文件。新增 key 的流程：

1. zh / en 各写一条到 `hp_i18n_messages`（含 `path_json` 层级、`namespace`、`sort_order`）。
2. 手工补 `sql/i18n/35_i18n_messages.sql` 种子（按现有 INSERT 格式加一行），再 `cd web && npm run i18n:types` 从库生成 `frontend/src/types/locale.ts` 静态 `Locale` 接口。
3. 前端用 `useLocaleStore().t.xxx`；`locale.ts` 是生成文件，不要手改。

**修改已有文案一律在 `/i18n-messages` 中英对照编辑**：管理页按 key 把 zh / en 并排展示，一次保存写两条（`PUT /api/i18n/pairs/:keyPath`），缺失的语言会自动补齐，不要只改一种语言。插值函数条目只读。旧的 `PUT /api/i18n/messages/:id` 单条接口保留兼容，但页面不再暴露单语言编辑入口。

种子 SQL 改为手工维护：重复初始化靠 `ON DUPLICATE KEY UPDATE` 只补结构列，不覆盖管理页编辑过的文案。备份分两种：Web「数据库管理」页点「备份数据库」直接流式下载全库（服务器不落备份文件）；服务器落盘备份默认不执行，需在「系统配置 → 定时任务调度」设置 `SCHED_BACKUP_TIME`（存 `hp_env_config`）后由 `scripts/backup_mysql.sh` 每日执行。不再有 `--apply` 回灌。
