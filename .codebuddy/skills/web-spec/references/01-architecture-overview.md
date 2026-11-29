# 1. 分层架构与新增流程

---

## 架构总览

```
前端
├── views/          ← 只写模板，调用 model
├── models/         ← 页面全部业务逻辑（ref、computed、事件、定时器）
├── stores/         ← 跨页面共享的全局状态（Pinia）
├── services/       ← HTTP 请求封装，对应后端 API
├── types/          ← TypeScript 类型定义
├── components/     ← 可复用 UI 组件
├── router/         ← 路由配置
├── constants/      ← 常量定义
└── utils/          ← 纯工具函数（无副作用）

后端
├── routes/         ← Express 路由（参数解析 + 响应）
│   └── utils.ts    ← 统一重导出入口（barrel file）
├── utils/          ← 业务逻辑实现（按功能拆分子模块）
└── types/          ← TypeScript 类型定义
```

每一层只做自己该做的事，不越层调用——这样改动影响范围可控。具体目录根路径与基准文件由目标项目指定，以本文结构为规范模板。

---

## 新增前端页面流程

按顺序创建：`types/ → services/ → models/ → views/ → router/`（可选 `stores/`，仅跨页面共享时）

新增页面还要同步导航数据表（通用名 `nav_items`，**表名前缀由项目自定**；或经项目提供的菜单管理页维护）：路由名、路径、名称、i18n key、分组、菜单显隐、图标、排序、权限码。侧边栏菜单以这张表为准，只在 `router meta` 里写 `inMenu` 不会让页面出现在菜单中；接口不可用时的回退逻辑由目标项目自行实现。

---

## 新增后端路由流程

1. `web/types/<模块>.ts` 定义类型
2. `web/utils/<模块>.ts` 实现业务逻辑
3. `web/routes/<模块>.ts` 创建路由
4. `web/server.ts` 注册

```typescript
import exampleRouter from './routes/example';
app.use('/api/example', exampleRouter);
```

> JWT 鉴权已全局注册，自动拦截 `/api/*`，跳过 `/api/auth/*`。新增路由无需添加 `verifyToken`。

---

## 最小骨架

### Model（`frontend/src/models/<模块>-model.ts`）

```typescript
import { ref, computed, onMounted, onBeforeUnmount, type Ref } from 'vue';
import { BaseModel } from '@/models/base-model';
import { ExampleService } from '@/services/example-service';
import type { ExampleItem } from '@/types/example';

export class ExampleModel extends BaseModel {
  exampleService = new ExampleService();
  list: Ref<ExampleItem[]> = ref([]);
  get enabledCount() { return this.list.value.filter(i => i.enabled).length; }

  loadList = async () => {
    this.pageLoading.value = true;
    try {
      const res = await this.exampleService.fetchList();
      this.list.value = res.data.items;
    } finally { this.pageLoading.value = false; }
  };
  mounted = () => { this.loadList(); };
  beforeUnmount = () => {};
}

export const useExampleModel = () => {
  const m = new ExampleModel();
  onMounted(() => m.mounted());
  onBeforeUnmount(() => m.beforeUnmount());
  return {
    pageLoading: m.pageLoading,
    list: m.list,
    enabledCount: computed(() => m.enabledCount),
    loadList: m.loadList,
  };
};
```

### Service（`frontend/src/services/<模块>-service.ts`）

```typescript
import { BaseService } from './base-service';
import type { ExampleListResponse } from '@/types/example';

export class ExampleService extends BaseService {
  fetchList = async () => this.get<ExampleListResponse>('/example');
}

export const createExampleService = () => new ExampleService();
export default createExampleService();
```

### 后端路由（`web/routes/<模块>.ts`）

```typescript
import { Router } from 'express';
import { returnResponse, ErrorCode, listExamples } from './utils';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    return returnResponse(res, ErrorCode.SUCCESS, { items: await listExamples() });
  } catch (err) {
    return returnResponse(res, ErrorCode.INTERNAL_ERROR, null, (err as Error).message);
  }
});

export default router;
```
