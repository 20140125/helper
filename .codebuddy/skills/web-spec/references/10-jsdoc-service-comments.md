# 10. Service 文件注释规范（JSDoc 统一格式）

> 适用范围：项目 Service 类文件（路径由目标项目指定，通常为 `services/*.ts`）。**项目基准文件由目标项目指定**，改注释前先读基准文件；如无指定，以本文模板/规则为准。
>
> ⚠️ 不适用：底层 HTTP 客户端文件（axios 实例 + 拦截器，使用行内 `//` 解释拦截逻辑，不是 Service 类）；基类文件（作为铁律对齐对象但不强制 `@example`）。文件名由目标项目指定。

## 目录

- [为什么要统一](#为什么要统一)
- [五层硬规则](#五层硬规则)
  - [规则 1：类描述 = 标题 + `@description`](#规则-1类描述--标题--description)
  - [规则 2：方法注释 = 标题 + `@param {类型}` + `@returns {Promise<T>}` + `@description` + 可选 `@example`](#规则-2方法注释--标题--param-类型--returns-promiset--description--可选-example)
  - [规则 3：复杂 object 类型的 `@param` 用内联类型而不是 `{object}`](#规则-3复杂-object-类型的-param-用内联类型而不是-object)
  - [规则 4：分节标题 = 三行中文格式](#规则-4分节标题--三行中文格式)
  - [规则 5：工厂函数 + 默认导出 = 双注释固定模板](#规则-5工厂函数--默认导出--双注释固定模板)
- [自检清单（改完 Service 跑一遍）](#自检清单改完-service-跑一遍)
- [重构时的常见陷阱](#重构时的常见陷阱)（5 个典型陷阱）
- [何时不必死磕](#何时不必死磕)

## 为什么要统一

Service 文件是「前端 ↔ HTTP 后端」的唯一边界。多个 Service 文件混用「单行 JSDoc」「`@returns` 仅类型不带描述」「工厂函数只有四字注释」「`@param` 缺 `{类型}`」，会让 IDE 悬浮提示参差不齐，新增接口时「抄哪个」都没标准。统一成一种 JSDoc 形态后，hover 出来的提示长得一样，方法定位也快。

## 五层硬规则

### 规则 1：类描述 = 标题 + `@description`

类必须有「Service 类作用 + 一句话职责说明」：

```typescript
/**
 * 示例服务管理类
 * @description 封装示例模块的 API 接口，提供列表查询与增删改能力
 */
export class XxxService extends BaseService {
```

❌ 反例（仅一行标题，无 description）：

```typescript
/**
 * 示例服务
 */
export class XxxService extends BaseService {
```

### 规则 2：方法注释 = 标题 + `@param {类型}` + `@returns {Promise<T>}` + `@description` + 可选 `@example`

```typescript
/**
 * 获取记录详情
 * @returns {Promise<XxxResponse>} 记录详情响应
 * @description 从服务端获取指定记录的详情与关联信息
 * @example
 * const service = new XxxService();
 * const result = await service.fetchDetail('id');
 * console.log('记录详情:', result);
 */
fetchDetail = async (id: string): Promise<XxxResponse> => {
  return this.get<XxxResponse>(`/xxx/${id}`);
};
```

- `@param` **三段式**：`{类型} 参数名 - 描述`，禁止 `@param 参数名 - 描述`（缺类型）
- `@returns` **必带类型 + 描述**：`@returns {Promise<XxxResponse>} 描述`，**禁止只写 `@returns {Promise<XxxResponse>}` 而无描述**
- `@description` 用一句话概括「这个接口在干什么 / 服务端做了什么副作用」，不要复述方法标题
- `@example` 仅在「调用方第一次接触会困惑」时给出（如复杂传参、特殊 URL 编码）；简单的 CRUD 可省略，只要 `@description` 写得清就行

❌ 反例（缺 `@returns` 描述）：

```typescript
/**
 * 获取列表数据
 * @returns {Promise<XxxListResponse>}
 */
fetchList = async (): Promise<XxxListResponse> => { ... };
```

❌ 反例（`@param` 缺类型）：

```typescript
/**
 * 修改条目
 * @param id - 条目 ID
 * @param payload - 更新内容
 */
updateItem = async (id: string, payload: Partial<XxxItem>) => { ... };
```

### 规则 3：复杂 object 类型的 `@param` 用内联类型而不是 `{object}`

```typescript
// ✅ 推荐
/**
 * @param {{ name?: string; description?: string; enabled?: boolean }} payload - 更新内容
 */

// ❌ 反例：完全丢失结构信息
/**
 * @param {object} payload - 更新内容
 */
```

> 例外：内联类型超过一行（>120 字符）时可退化为 `{Partial<XxxItem>}` 或 `{XxxUpdatePayload}` 命名类型；不要硬塞超长 `{}`。

### 规则 4：分节标题 = 三行中文格式

Service 类内部按业务领域切分时，使用三行中文注释：

```typescript
  // ==============================
  // 查询接口
  // ==============================

  // ==============================
  // 增删改接口
  // ==============================

  // ==============================
  // 业务操作
  // ==============================
```

工厂函数 + 默认导出**始终**用一个统一标题包裹：

```typescript
// ==============================
// 工厂函数和默认导出
// ==============================
```

> 单一职责的小 Service 类内部不需要分节，**只在工厂函数前保留这个标题**即可，不要为凑数硬切。

### 规则 5：工厂函数 + 默认导出 = 双注释固定模板

```typescript
/**
 * 创建示例服务实例的工厂函数
 * @description 提供 XxxService 类的实例，确保服务实例的一致性
 * @returns {XxxService} 示例服务实例
 */
export const createXxxService = (): XxxService => new XxxService();

/**
 * 默认导出的示例服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createXxxService 工厂函数
 */
export default createXxxService();
```

**逐字一致**（方便 grep 检查）。区分：
- 工厂函数：`@description 提供 XxxService 类的实例，确保服务实例的一致性` + `@returns {XxxService} 描述`
- 默认导出：`@description 为向后兼容性保留的默认导出，推荐使用 createXxxService 工厂函数`

❌ 反例（仅一行标题）：

```typescript
/** 工厂函数 */
export const createXxxService = (): XxxService => new XxxService();

/** 默认实例 */
export default createXxxService();
```

## 自检清单（改完 Service 跑一遍）

> 下列路径为占位符 `<services 目录>`，实际路径由目标项目指定。

1. **零无类型 `@param` 残留**（即 `@param 名` 后非 `{`）：
   ```bash
   rg "@param [a-zA-Z_]" <services 目录>
   ```
2. **`@returns` 都带描述**（仅类型无描述应触发审查）：
   ```bash
   rg "@returns \{[^}]+\}\s*$" <services 目录>
   ```
3. **工厂函数注释统一**（应每文件 1 个匹配）：
   ```bash
   rg -c "为向后兼容性保留的默认导出" <services 目录>
   ```
4. **类描述都有 `@description`**：
   ```bash
   rg -B1 "^export class \w+Service" <services 目录> | rg -B1 "@description"
   ```
5. **lint 通过**：调用 `read_lints` 工具——重写注释最容易把 import 顺手改没/多改没了，lint 会兜底（典型如未使用的 type import）。

## 重构时的常见陷阱

### 陷阱 1：multi_replace 整体重写时把 import 一并替换

把单行 JSDoc 升级为完整 JSDoc 时，多 Service 写法是「整体重写从 import 到默认导出的全文」。如果 `new_string` 漏掉某个 type import（如 `XxxItem`），TS 不报错（type-only import 删了无影响）但 lint 会警告。**反过来**：原文件 import 了 `XxxItem` 但全文都没用到（历史残留）——升级后还是 unused。

✅ 防御：升级完跑 `read_lints`；遇到 unused import 警告，确认是历史残留就一并清理（**这属于注释重构允许的连带修改**，与「不改业务代码」不冲突）。

### 陷阱 2：`@example` 给简单 CRUD 凑字数

```typescript
// ❌ 噪音：方法名+签名已经说清，example 是空话
/**
 * @example
 * const service = new XxxService();
 * await service.deleteItem('id');
 */
deleteItem = (id: string) => this.del(`/items/${id}`);
```

简单 CRUD 不强加 `@example`；只在「URL 编码 / 复杂参数 / 异步副作用 / 特殊 timeout」等需要解释的方法保留。典型场景：某接口是调用方首次接触的入口，或带特殊 timeout；简单 CRUD 省略。

### 陷阱 3：底层 HTTP 客户端文件不是 Service，不要套规范

底层 HTTP 客户端文件是 axios 实例 + 拦截器，注释风格是行内 `//` 解释每个拦截器为什么这么写。**不要**把它改成「类描述 + 方法 JSDoc」模板——它根本没有 Service 类。

✅ 防御：批量统一时跳过这类文件；只动 Service 类文件（基类也算，因为它定义了 `BaseService` 类）。

### 陷阱 4：`@param {object}` / `@param {any}` 走捷径

复杂 payload 写 `{object}` 等于没写。要么内联类型 `{{ a: string; b: number }}`，要么命名类型 `{Partial<XxxItem>}` / `{XxxUpdatePayload}`。优先使用命名类型，这是首选。

### 陷阱 5：把方法体改坏了还以为「只动注释」

multi_replace 时 `old_string` / `new_string` 都包含方法体，一不小心改了方法体（如 URL 拼写、timeout 数值）就破坏了业务。

✅ 防御：写 `new_string` 时**逐字复制原方法体**，先在脑子里 diff 一遍只有注释行不同；改完用 `git diff` 看实际变更，目视确认非注释行未动。

## 何时不必死磕

- **底层 HTTP 客户端文件**：见陷阱 3。
- **测试文件 `*.spec.ts`**：注释只对断言点说明即可。
- **临时实验目录**（由项目自定）：随便写。

主 Service 目录（含基类文件）一律按本规范执行。
