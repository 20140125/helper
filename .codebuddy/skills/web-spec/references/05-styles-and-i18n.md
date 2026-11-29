# 5. 代码风格与样式组织

> 本文中的样式文件、类名与接口路径均为通用模板，实际路径由目标项目指定，以本文规则为准。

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

样式重复是前端可维护性的头号杀手——同一段样式写多遍，改一处忘其余。看到相同样式在第二个文件出现就该提取。

### 公共样式文件

写新样式前先查项目的公共样式目录，已有的类直接用。下面按**用途分类**，具体文件名由目标项目指定：

| 用途 | 说明 | 典型类名 |
|------|------|----------|
| 全局基础样式 | 全局重置、CSS 框架引入、主题过渡 | 由项目自定 |
| 布局样式 | 左右双栏面板、页面骨架 | 由项目自定 |
| 通用样式 | 空状态、纯文本、Markdown、筛选栏 | 由项目自定 |
| 滚动条样式 | 自定义滚动条（多档宽度） | 由项目自定 |
| 背景样式 | 全站背景图与遮挡层 | 由项目自定 |

### 引用方式

```css
<style scoped>
@import "@/styles/example.css";
/* 页面独有样式写这里 */
</style>
```

### 样式归属

| 场景 | 放哪里 | 原因 |
|------|--------|------|
| ≥2 文件出现的样式块 | 公共样式目录 | 改一处全局生效 |
| 页面独有布局/配色 | 页面 `<style scoped>` | 隔离不污染 |
| 组件内部样式 | 组件 `<style scoped>` | 跟组件走 |
| 全局主题/过渡/动画 | 全局样式文件 | 全局生效 |
| 全站背景图与遮挡层 | 独立背景样式文件 | 与全局底色互相覆盖，需单独维护 |

### 覆盖写死的全局背景

全局样式用 `background: var(--bg-primary) !important` 简写设底色时，**简写带出的 `background-size` / `background-attachment` 等长属性同样是 `!important`**。覆盖时所有 `background` 长属性都要加 `!important`，否则 `background-size` 被压回 `auto`，背景图按原始像素渲染、只露局部。背景只在 `body` 绘制一次、布局容器保持透明；图片层用 `cover` 铺满视口（`contain` 会留边）。改完 CSS 后生产模式必须重新构建，开发模式才自动热更新（具体命令与端口由目标项目指定）。细则见 `06-common-pitfalls-checklist.md`。

---

## 注释规范

**JSDoc**：Class、公共方法、属性加 JSDoc。

```typescript
/**
 * 加载列表
 * @param silent - 静默加载
 */
loadItems = async (silent = false): Promise<void> => { ... };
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
import { useXxxModel } from '@/models/xxx-model';
const { list } = useXxxModel();
</script>
```

### Model 中直接用 axios

```typescript
// ❌ 绕过 Service 会丢失统一拦截器
import axios from 'axios';
const data = await axios.get('/api/items');

// ✅
const service = new XxxService();
const data = await service.fetchItems();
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
  res.json({ ok: true, data: JSON.parse(content) });
});

// ✅
import { readItems, returnResponse, ErrorCode } from './utils';
router.get('/', (_req, res) => {
  return returnResponse(res, ErrorCode.SUCCESS, { items: readItems() } as Record<string, unknown>, '');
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

### 表单用项目统一容器而非裸组件

- ❌ 在页面里直接用 UI 库的裸 Dialog / Form 拼装表单
- ✅ 使用项目统一封装的表单容器与字段组件（标签名、属性名由项目定义），保证交互与校验时机一致

---

## i18n 文案维护

文案唯一真源是数据库中的 `i18n_messages` 表（**表名前缀由项目自定**），由项目提供的 i18n 管理页维护（路径由目标项目指定），不维护静态语言包文件。新增 key 的流程：

1. zh / en 各写一条记录到 `i18n_messages`（含层级路径、命名空间、排序字段，字段名以项目表结构为准）。
2. 在项目种子数据中补对应记录；静态类型由项目自身维护，不要手改生成文件。
3. 前端用 `useLocaleStore().t.xxx` 读取文案。

**修改已有文案一律在 i18n 管理页中英对照编辑**：管理页按 key 把 zh / en 并排展示，一次保存写两条，缺失的语言自动补齐，不要只改一种语言；插值函数类条目只读。接口路径与兼容策略由目标项目指定。

种子数据手工维护：重复初始化靠 `ON DUPLICATE KEY UPDATE` 只补结构列，不覆盖管理页编辑过的文案（具体写法以项目脚本为准）。数据保护走项目约定的备份机制，不用全量回灌覆盖管理页编辑内容。
