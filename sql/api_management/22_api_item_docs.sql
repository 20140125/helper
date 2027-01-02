-- ============================================================
-- 22.1 API 条目使用说明（Markdown 全文）
-- ============================================================
-- 与 hp_api_items.doc_markdown 配套：按 item_key 幂等灌入初始文档。
-- 仅填充空文档（NULL 或空串），不覆盖已有正文；「接口管理」页已收敛为只读详情，
-- 改说明由贾维斯 `update_api_item_doc` 工具经审批写回库内，存量措辞靠文末幂等 UPDATE 同步。
-- 文档内容依据 web/routes/*.ts 的参数校验、web/types/*.ts 类型定义
-- 与运行时 hp_api_permissions 权限映射整理。
-- ============================================================
SET NAMES utf8mb4;

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取会话列表

`GET /api/ai-chat/conversations`

- 接口标识：`api_ai_chat_conversations_list`
- 分类：`cat_ai_chat`

## 用途

获取当前用户的全部 AI 聊天会话摘要（id/标题/消息数/时间戳）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { conversations }：当前用户会话摘要列表 ChatConversationSummary（id / title / message_count / created_at / updated_at）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-chat/conversations\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 按 req.userEmail 隔离；未识别用户返回 401；/send 与 /conversations 系列在 server.ts 统一按 view 权限鉴权
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_conversations_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取会话详情

`GET /api/ai-chat/conversations/:id`

- 接口标识：`api_ai_chat_conversation_detail`
- 分类：`cat_ai_chat`

## 用途

获取指定会话的完整消息列表（含 user/assistant/tool 消息）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:id` | 会话 ID（req.params.id） |

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `before` | `number` | 否 | 向上翻页游标：本次返回的最早消息 seq，须 >= 0；不传返回最近一页 |
| `limit` | `number` | 否 | 每页消息条数，默认 CHAT_HISTORY_PAGE_SIZE=30，最大 100，最小 1 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { conversation, has_more, next_before }：本页会话消息、是否还有更早消息、下一页游标

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-chat/conversations/<id>?before=<before>&limit=<limit>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 聊天抽屉向上翻历史；页边界对齐到 user 消息，避免拆散同一轮的 assistant + tool 结果；会话不存在返回 404
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_conversation_detail' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 创建会话

`POST /api/ai-chat/conversations`

- 接口标识：`api_ai_chat_conversation_create`
- 分类：`cat_ai_chat`

## 用途

为当前用户创建空会话，可选传入初始标题；若已存在 0 条消息的空白对话，直接复用并返回该会话，不再新建

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `title` | `string` | 否 | 会话标题（CreateConversationBody.title），不填后端用「新对话」 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { conversation }：新建或复用的会话对象

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-chat/conversations\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "title": "<title>" }\'
```

## 备注

- 按 req.userEmail 创建；未识别用户返回 401
- 已有空白对话（message_count = 0）时直接复用并返回，不新建；该会话被并发删除时回退新建
- 复用只在「新建会话」入口生效；`/send` 不带会话 ID 与 fork 分支仍各自创建会话
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_conversation_create' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除会话

`DELETE /api/ai-chat/conversations/:id`

- 接口标识：`api_ai_chat_conversation_delete`
- 分类：`cat_ai_chat`

## 用途

删除当前用户的指定会话及其全部消息记录

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:id` | 会话 ID |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = {}（空对象），消息 删除成功；会话不存在返回 404

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/ai-chat/conversations/<id>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 按当前用户隔离删除
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_conversation_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# AI 配置健康检查

`GET /api/ai-chat/health`

- 接口标识：`api_ai_chat_health`
- 分类：`cat_ai_chat`

## 用途

检查 LLM_API_KEY 等大模型相关配置是否正常，前端用于决定是否禁用 AI 入口

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { healthy, message }：LLM 配置是否可用及配置异常说明

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-chat/health\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 前端用于判断 LLM 是否已配置
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_health' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取可用模型列表

`GET /api/ai-chat/models`

- 接口标识：`api_ai_chat_models`
- 分类：`cat_ai_chat`

## 用途

获取前端模型选择器使用的可选模型列表及默认模型标识

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { models, default }：可用模型列表 LlmModelOption[]（id / label / vision / streamable 等）与默认模型 ID

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-chat/models\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 前端输入框模型选择器使用
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_models' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 流式发送消息

`POST /api/ai-chat/send`

- 接口标识：`api_ai_chat_send`
- 分类：`cat_ai_chat`

## 用途

以 Server-Sent Events 流式输出大模型回复，支持工具调用、联网搜索（需 AI_WEB_SEARCH_VIEW）及文生图/视频生成模型

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `conversation_id` | `string` | 否 | 会话 ID（SendMessageBody.conversation_id），不填后端自动创建 |
| `message` | `string` | 是 | 用户输入文本；允许「只发图片不打字」，此时 message 可为空但必须带 images，否则返回 400 |
| `enable_tools` | `boolean` | 否 | 是否启用工具调用，默认 true |
| `enable_web_search` | `boolean` | 否 | 是否允许 LLM 调用 web_search 联网搜索工具，默认 false |
| `enable_planning` | `boolean` | 否 | 是否启用 L3 规划 + 反思能力，默认 false |
| `pinned_skill` | `string` | 否 | 用户在输入框显式选择的技能 key，或 tool:<name> 前缀指定工具；默认空串由 AI 自行判断 |
| `model` | `string` | 否 | 本次请求使用的模型 ID，不传使用后端默认 |
| `images` | `string[]` | 否 | 随消息上传的图片，元素须为 data:image/...;base64 形式的 Data URL；最多保留 4 张（MAX_IMAGES_PER_MESSAGE），单张最多 8,000,000 字符 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：SSE 流式响应（text/event-stream），非 JSON data：事件含 meta（conversation_id / title / available_tools / tool_scope / pinned_skill）、delta、reasoning、tool_start、tool_args、tool_executing、tool_result、iteration_end、iteration_usage、plan_start、plan_step、reflection、notice、trace、error、done

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-chat/send\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "conversation_id": "<conversation_id>", "message": "<message>", "enable_tools": "<enable_tools>", "enable_web_search": "<enable_web_search>", "enable_planning": "<enable_planning>", "pinned_skill": "<pinned_skill>" }\'
```

## 备注

- SSE 流式响应；server.ts 单独把 /api/ai-chat/send 的 express.json 上限放宽到 AI_CHAT_SEND_BODY_LIMIT=32mb（必须放在全局 100kb parser 之前）；只接受 data:image/...;base64 图片，外链一律丢弃防 SSRF；上传图片但当前模型不支持看图时自动切换视觉模型并下发 notice；文生图/文生视频模型走 handleGenerativeModel 专用流程；server.ts 注释说明 /send 视为只读操作；落库 Trace 与长期记忆沉淀
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_send' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取AI运行统计

`GET /api/ai-chat/stats`

- 接口标识：`api_ai_chat_stats`
- 分类：`cat_ai_chat`

## 用途

按天/模型/工具聚合统计 AI 运行次数、Token 成本、响应延迟与工具失败率

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `days` | `number` | 否 | 统计天数，默认 7，最大 90 |
| `scope` | `string` | 否 | me \\\\| all，默认 me；scope=all 需含 rbac:view 或 rbac:edit 权限，否则静默降级为 me |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { scope, days, summary }：TraceSummary 运行统计（runs / prompt_tokens / completion_tokens / total_tokens / cost_cny / avg_duration_ms / p95_duration_ms / tool_calls / tool_failure_rate / by_day / by_model / by_tool）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-chat/stats?days=<days>&scope=<scope>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 数据源为 hp_ai_run_traces（每次 /send 落一条记录）；普通用户只能看自己，避免探测他人用量
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_stats' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 触发系统巡检

`POST /api/ai-chat/inspect`

- 接口标识：`api_ai_chat_inspect`
- 分类：`cat_ai_chat`

## 用途

手动触发一次 AI 系统健康巡检（只读工具），可选把简报推送到企微群

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `push` | `boolean` | 否 | 是否把巡检简报推送到企微群，默认 false；为 true 时需 webhook:edit 权限 |
| `focus` | `string` | 否 | 巡检重点，默认空串 |
| `model` | `string` | 否 | 指定模型 ID |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { started }：巡检已在后台启动

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-chat/inspect\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "push": "<push>", "focus": "<focus>", "model": "<model>" }\'
```

## 备注

- 只「点火」后立即返回，调用方轮询 GET /api/ai-chat/inspect/status（running=false 时取 lastResult）；一轮巡检耗时几十秒到几分钟；与定时任务共用一把锁；push=true 无 webhook:edit 返回 403
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_inspect' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 外部渠道消息入口

`POST /api/ai-chat/webhook`

- 接口标识：`api_ai_chat_webhook`
- 分类：`cat_ai_chat`

## 用途

外部渠道（群机器人回调转发）消息入口：跑一次 Agent 并把回答推回群，需 X-AI-Webhook-Token

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `text` | `string` | 是 | 外部渠道消息正文（群内 @机器人 的文本），不能为空 |
| `sender` | `string` | 否 | 发送者标识，仅用于日志与 Trace 归因 |
| `reply` | `boolean` | 否 | 是否把回答推回群，默认 true |
| `model` | `string` | 否 | 指定模型 ID，不传走默认 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { result }：IncomingMessageResult（ok / reply / error / run_id / total_tokens / replied）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-chat/webhook\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "text": "<text>", "sender": "<sender>", "reply": "<reply>", "model": "<model>" }\'
```

## 备注

- 免登录 webhook：server.ts 对精确路径 /ai-chat/webhook 放行 JWT，且 aiWebhookRouter 注册在带 withPermission 的 aiChatRouter 之前；须在请求头 X-AI-Webhook-Token 携带与环境变量 AI_CHAT_WEBHOOK_TOKEN 一致的令牌（未配置 env 时入口关闭）；text 为空返回 400；只加载只读类技能说明书，副作用工具需 AI_CHAT_WEBHOOK_ALLOW_SIDE_EFFECTS=true
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_webhook' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 分支会话

`POST /api/ai-chat/conversations/:id/fork`

- 接口标识：`api_ai_chat_conversation_fork`
- 分类：`cat_ai_chat`

## 用途

从指定消息位置 fork 出新会话（保留上文、丢弃后续走向）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:id` | 原会话 ID |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `at` | `number` | 否 | 复制原会话前 at 条可见消息（排除 system 与 tool，与前端 UI 消息一一对应），默认全部 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { conversation }：分支出的新会话（标题追加「（分支）」）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-chat/conversations/<id>/fork\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "at": "<at>" }\'
```

## 备注

- 用于「从这里换个问法试试」，保留上文丢弃后续走向；原会话不存在返回 404
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_conversation_fork' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 审批单列表

`GET /api/ai-chat/approvals`

- 接口标识：`api_ai_chat_approvals_list`
- 分类：`cat_ai_chat`

## 用途

查看副作用操作审批单（可按 status=pending 过滤）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `status` | `string` | 否 | 按审批单状态过滤（pending / approved / rejected / executed / failed 等），不传返回全部 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { approvals }：副作用操作审批单列表 ApprovalRequest[]（id / user / conversation_id / tool / args / reason / status 等）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-chat/approvals?status=<status>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 路由内要求 ai-approvals:view 权限，否则 403
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_approvals_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 通过并执行审批单

`POST /api/ai-chat/approvals/:id/approve`

- 接口标识：`api_ai_chat_approval_approve`
- 分类：`cat_ai_chat`

## 用途

以审批人身份执行审批单中的副作用工具

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:id` | 审批单 ID |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { approval }：更新后的审批单（status 为 executed 或 failed，含 result）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-chat/approvals/<id>/approve\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ ... }\'
```

## 备注

- 通过并执行一张审批单：执行身份取审批人（谁批准谁负责），权限也按审批人算；需 ai-approvals:edit 权限且仅超级管理员可审批（isAdminEmail），否则 403；审批单不存在返回 404
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_approval_approve' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 驳回审批单

`POST /api/ai-chat/approvals/:id/reject`

- 接口标识：`api_ai_chat_approval_reject`
- 分类：`cat_ai_chat`

## 用途

驳回一张待审批的副作用操作单

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:id` | 审批单 ID |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { approval }：更新后的审批单（status=rejected，含 decided_by / decided_at）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-chat/approvals/<id>/reject\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ ... }\'
```

## 备注

- 需 ai-approvals:edit 权限且仅超级管理员可审批，否则 403；结果会回写发起人会话；审批单不存在返回 404
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_approval_reject' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 查看长期记忆

`GET /api/ai-chat/memory`

- 接口标识：`api_ai_chat_memory_get`
- 分类：`cat_ai_chat`

## 用途

查看 AI 沉淀的当前用户长期记忆

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { memory }：当前用户长期记忆 UserMemory（user / items MemoryItem[] / updated_at）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-chat/memory\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 记忆由每轮对话结束自动沉淀，此接口用于审计；按 req.userEmail 隔离
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_memory_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 清空长期记忆

`DELETE /api/ai-chat/memory`

- 接口标识：`api_ai_chat_memory_delete`
- 分类：`cat_ai_chat`

## 用途

清空当前用户的 AI 长期记忆

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = {}（空对象），消息 已清空

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/ai-chat/memory\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 清空当前用户的长期记忆；按 req.userEmail 隔离
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_memory_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 生成高德静态地图图片

`GET /api/amap-static-map`

- 接口标识：`api_amap_static_map`
- 分类：`cat_ai_chat`

## 用途

服务端代理高德静态地图：由服务端补 AMAP_KEY，返回带标注的地图 PNG，供 AI 对话出图（不暴露密钥）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/amap-static-map` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `location` | `string` | 是 | 中心点或标注点「经度,纬度」，多个用 \\\\| 分隔；buildParams 白名单参数，为空或格式不符返回 400 |
| `zoom` | `number` | 否 | 缩放级别，Number 转换后截断并夹紧到 1~20，默认 12 |
| `size` | `string` | 否 | 图片尺寸「宽*高」，需匹配 /^(\\d{1,4})\\*(\\d{1,4})$/，默认 600*400，宽高各上限 1024 |
| `markers` | `string` | 否 | 标注串（格式见高德文档），可选，服务端截断为前 300 字符 |
| `scale` | `string` | 否 | 仅值为 \'2\' 时传高清 scale=2，否则为 \'1\' |
| `traffic` | `string` | 否 | 仅值为 \'1\' 时传 traffic=1 显示路况 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：成功时直接返回高德静态地图 PNG 图片二进制（Content-Type 取上游 image 类型，Cache-Control public max-age=600），不是统一 JSON 包装；失败时返回 { code, data:{}, message }

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/amap-static-map?location=<location>&zoom=<zoom>&size=<size>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 挂载前缀为 /api/amap-static-map（非 /api/amap）。参数白名单收口，只接受上述 6 个 query，不允许前端透传 key/sig 等任意参数，AMAP_KEY 由服务端补齐，避免密钥泄露；需登录态且经 withPermission 校验权限映射；上游超时 8s 返回 504，未配置 AMAP_KEY 返回 500
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_amap_static_map' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 查询 AI 运行列表

`GET /api/ai-chat-admin/runs`

- 接口标识：`api_ai_chat_admin_runs_get`
- 分类：`cat_ai_chat`

## 用途

分页查询 AI 运行记录（用量、耗时、工具调用数、失败数与成本），管理员可看全量

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat-admin` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `days` | `number` | 否 | 查询最近天数，clampInt 夹紧到 1~90，默认 30 |
| `scope` | `string` | 否 | me\\\\|all，默认 me；仅当值为 \'all\' 且用户具备 rbac:view / rbac:edit 之一时生效，普通用户静默降级为 me |
| `keyword` | `string` | 否 | 搜索关键字，非字符串时为空，字符串 trim 后截断至 100 字符 |
| `page` | `number` | 否 | 页码，clampInt 夹紧到 1~10000，默认 1 |
| `pageSize` | `number` | 否 | 每页条数，clampInt 夹紧到 1~100，默认 15 |
| `onlyWithMessages` | `string` | 否 | 默认 true 只返回有落盘回话的运行；仅值为 \'false\' 时关闭，用于排障查看全部 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ items（运行列表，不含 steps 明细）, total, page, pageSize, scope, days, onlyWithMessages }

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-chat-admin/runs?days=<days>&scope=<scope>&keyword=<keyword>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 需识别用户身份（req.userEmail），否则 401「未识别到用户身份」；普通用户只能看自己发起的运行，管理员（有 rbac:view/edit）可看全量；经 withPermission 校验权限
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_admin_runs_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 查询 AI 运行详情

`GET /api/ai-chat-admin/runs/:runId`

- 接口标识：`api_ai_chat_admin_run_detail_get`
- 分类：`cat_ai_chat`

## 用途

读取单次运行的逐轮 token 用量、工具调用明细与会话消息正文

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat-admin` → `ai-chat:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:runId` | 运行 ID，取 req.params.runId.trim().slice(0, 128)，为空返回 400「运行 ID 无效」 |

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `messageScope` | `string` | 否 | 仅值为 \'conversation\' 时按会话范围取消息，否则默认 \'run\' |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ trace, conversation, messages }（逐轮用量 / 工具调用 / 回话内容）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-chat-admin/runs/<runId>?messageScope=<messageScope>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 非管理员只能读取自己发起的运行，记录不存在或不属于本人返回 404「运行记录不存在」；需登录态并经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_admin_run_detail_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 读取长期记忆

`GET /api/ai-memory`

- 接口标识：`api_ai_memory_list`
- 分类：`cat_ai_chat`

## 用途

读取当前用户（或管理员指定用户）的全部长期记忆

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-memory` → `ai-memory:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `user` | `string` | 否 | 目标用户邮箱；不传或为本人直接放行，指定他人需具备 ai-memory:edit，否则 403「无权查看其他用户的记忆」；query.user 优先于 body.user |

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `user` | `string` | 否 | 目标用户邮箱（resolveTarget 也会读取 req.body.user，仅当 query.user 不是字符串时生效） |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ memory } 目标用户的全部长期记忆

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-memory?user=<user>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 默认只操作当前登录用户自己的记忆；查看与召回验证按 view 权限，删除/清空按 edit 权限；记忆由对话自动沉淀，本路由不提供新增/改写正文接口
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_memory_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 记忆用户列表

`GET /api/ai-memory/users`

- 接口标识：`api_ai_memory_users`
- 分类：`cat_ai_chat`

## 用途

列出已有长期记忆的用户邮箱，仅 AI_MEMORY_EDIT 可用

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-memory` → `ai-memory:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ users } 已有长期记忆的用户列表（listMemoryUsers 结果）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-memory/users\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 仅具备 ai-memory:edit 权限的用户可用，否则 403「无权查看用户列表」；需识别用户身份（req.userEmail），否则 401
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_memory_users' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除记忆

`DELETE /api/ai-memory/:id`

- 接口标识：`api_ai_memory_delete`
- 分类：`cat_ai_chat`

## 用途

删除指定的单条长期记忆

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-memory` → `ai-memory:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:id` | 记忆条目 ID（req.params.id），传给 removeMemoryItem |

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `user` | `string` | 否 | 目标用户邮箱，指定他人需 ai-memory:edit；query.user 优先于 body.user |

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `user` | `string` | 否 | 目标用户邮箱（resolveTarget 也会读取 req.body.user，query.user 优先） |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：成功返回空 data {}，message「已删除」；记忆不存在返回 404「记忆不存在」

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/ai-memory/<id>?user=<user>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 只删除单条记忆，不影响 AI 自动沉淀的其它条目；删除按 edit 权限；需识别用户身份
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_memory_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 清空记忆

`DELETE /api/ai-memory`

- 接口标识：`api_ai_memory_clear`
- 分类：`cat_ai_chat`

## 用途

清空目标用户的全部长期记忆，不可撤销

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-memory` → `ai-memory:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `user` | `string` | 否 | 目标用户邮箱，指定他人需 ai-memory:edit；query.user 优先于 body.user |

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `user` | `string` | 否 | 目标用户邮箱（resolveTarget 也会读取 req.body.user，query.user 优先） |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：成功返回空 data {}，message「已清空」

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/ai-memory?user=<user>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 清空目标用户的全部长期记忆；按 edit 权限；需识别用户身份
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_memory_clear' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 召回验证

`POST /api/ai-memory/recall`

- 接口标识：`api_ai_memory_recall`
- 分类：`cat_ai_chat`

## 用途

预演本轮提问会召回哪些记忆，只读、不递增命中次数

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-memory` → `ai-memory:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `user` | `string` | 否 | 目标用户邮箱，指定他人需 ai-memory:edit；query.user 优先于 body.user |

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `query` | `string` | 是 | 模拟本轮用户提问，必须是字符串且 trim 后非空，否则 400「提问不能为空」 |
| `user` | `string` | 否 | 目标用户邮箱（RecallMemoryBody）；仅管理员可指定他人，resolveTarget 中 query.user 优先于此字段 |
| `limit` | `number` | 否 | 最多返回条数，Number 转换后夹紧到 1~20，默认 10 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ hits } 预演本轮提问会召回的记忆命中列表

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-memory/recall?user=<user>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "query": "<query>", "user": "<user>", "limit": "<limit>" }\'
```

## 备注

- 只读预演，不递增命中次数；按 view 权限放行
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_memory_recall' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取接口分类列表

`GET /api/api-management/categories`

- 接口标识：`api_api_categories_list`
- 分类：`cat_api_management`

## 用途

获取所有接口分类

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/api-management/categories` → `api-category:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ categories: ApiCategory[] } 接口分类列表，每条含 category_key、name、description、created_at、updated_at

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/api-management/categories\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 挂载前缀为 /api/api-management/categories；经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_api_categories_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 创建接口分类

`POST /api/api-management/categories`

- 接口标识：`api_api_categories_create`
- 分类：`cat_api_management`

## 用途

创建新的接口分类

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/api-management/categories` → `api-category:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 分类名称，trim 后不能为空，缺失返回 400「缺少必填字段：name」 |
| `category_key` | `string` | 否 | 分类标识；需匹配 /^cat_[a-z][a-z0-9_]*$/ 且长度不超过 64，否则 400；不传则自动生成 cat_<Date.now()>；重复返回 400「category_key 已存在」 |
| `description` | `string` | 否 | 分类说明，默认空串 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ category: ApiCategory } 新建的分类（含 created_at / updated_at）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/api-management/categories\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "name": "<name>", "category_key": "<category_key>", "description": "<description>" }\'
```

## 备注

- 经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_api_categories_create' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 更新接口分类

`PUT /api/api-management/categories/:item_key`

- 接口标识：`api_api_categories_update`
- 分类：`cat_api_management`

## 用途

更新指定 item_key 的接口分类

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/api-management/categories` → `api-category:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 否 | 分类名称，传入时 trim 后覆盖 |
| `description` | `string` | 否 | 分类说明 |
| `category_key` | `string` | 否 | 类型文件 UpdateApiCategoryBody 中声明了该字段，但路由只解构 name、description，传入不会改变分类 key |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ category: ApiCategory } 更新后的分类（updated_at 自动刷新）

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/api-management/categories/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "name": "<name>", "description": "<description>", "category_key": "<category_key>" }\'
```

## 备注

- 仅 name、description 生效（均 !== undefined 时才更新）；经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_api_categories_update' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除接口分类

`DELETE /api/api-management/categories/:item_key`

- 接口标识：`api_api_categories_delete`
- 分类：`cat_api_management`

## 用途

删除指定 item_key 的接口分类，同步删除该分类下所有 API 条目

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/api-management/categories` → `api-category:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：成功返回空 data {}，message「删除成功」

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/api-management/categories/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 级联删除：同步过滤删除该分类下的所有 API 条目（item.category_id === id）；经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_api_categories_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取 API 条目列表

`GET /api/api-management/items`

- 接口标识：`api_api_items_list`
- 分类：`cat_api_management`

## 用途

获取所有 API 条目，可按 category_id 过滤

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/api-management/items` → `api-management:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `category_id` | `string` | 否 | 可选，按分类过滤（保留 item.category_id === category_id 的条目） |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ items: ApiItem[] } API 条目列表，每条含 item_key、category_id、name、method、path、description、enabled、created_at、updated_at

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/api-management/items?category_id=<category_id>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 挂载前缀为 /api/api-management/items；经 withPermission 校验（server.ts 注释：/execute 视为只读操作）
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_api_items_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 创建 API 条目

`POST /api/api-management/items`

- 接口标识：`api_api_items_create`
- 分类：`cat_api_management`

## 用途

创建新的 API 条目

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/api-management/items` → `api-management:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `category_id` | `string` | 是 | 所属分类的 category_key，必须在分类列表中存在，否则 400「指定的分类不存在」 |
| `name` | `string` | 是 | 条目名称，trim 后不能为空 |
| `method` | `string` | 是 | HTTP 方法，类型限定 \'GET\'\\\\|\'POST\'\\\\|\'PUT\'\\\\|\'DELETE\'\\\\|\'PATCH\' |
| `path` | `string` | 是 | 接口路径（解构为 path: apiPath），trim 后不能为空 |
| `description` | `string` | 否 | 条目说明，默认空串 |
| `enabled` | `boolean` | 否 | 是否启用，默认 true |
| `item_key` | `string` | 是 | 条目唯一标识 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ item: ApiItem } 新建的 API 条目（含 created_at / updated_at）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/api-management/items\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "category_id": "<category_id>", "name": "<name>", "method": "<method>", "path": "<path>", "description": "<description>", "enabled": "<enabled>" }\'
```

## 备注

- 必填校验：category_id、name、method、path、item_key 任一缺失返回 400「缺少必填字段：category_id、name、method、path、item_key」；经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_api_items_create' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 更新 API 条目

`PUT /api/api-management/items/:item_key`

- 接口标识：`api_api_items_update`
- 分类：`cat_api_management`

## 用途

更新指定 item_key 的 API 条目

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/api-management/items` → `api-management:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `category_id` | `string` | 否 | 分类 category_key；传入时校验分类必须存在，否则 400「指定的分类不存在」 |
| `name` | `string` | 否 | 条目名称，传入时 trim 后覆盖 |
| `method` | `string` | 否 | HTTP 方法，类型限定 ApiItem[\'method\'] |
| `path` | `string` | 否 | 接口路径（解构为 path: apiPath），传入时 trim 后覆盖 |
| `description` | `string` | 否 | 条目说明 |
| `enabled` | `boolean` | 否 | 是否启用 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ item: ApiItem } 更新后的条目（updated_at 自动刷新）

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/api-management/items/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "category_id": "<category_id>", "name": "<name>", "method": "<method>", "path": "<path>", "description": "<description>", "enabled": "<enabled>" }\'
```

## 备注

- UpdateApiItemBody 全部字段可选，仅 ! == undefined 的字段生效；经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_api_items_update' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除 API 条目

`DELETE /api/api-management/items/:item_key`

- 接口标识：`api_api_items_delete`
- 分类：`cat_api_management`

## 用途

删除指定 item_key 的 API 条目

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/api-management/items` → `api-management:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：成功返回空 data {}，message「删除成功」

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/api-management/items/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_api_items_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 执行 API 请求

`POST /api/api-management/items/execute`

- 接口标识：`api_api_items_execute`
- 分类：`cat_api_management`

## 用途

服务端代理执行用户指定的 HTTP 请求，返回响应状态码、响应头和响应体

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/api-management/items` → `api-management:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `url` | `string` | 是 | 目标请求 URL（ExecuteApiBody），url?.trim() 为空返回 400「缺少必填字段：url」；格式不正确返回 400「URL 格式不正确」 |
| `method` | `string` | 是 | 目标请求的 HTTP 方法，executeProxyRequest 中调用 method.toUpperCase()（类型定义中为必填 string） |
| `headers` | `Record<string, string>` | 否 | 目标请求头，默认 {}；有 body 且未设置 Content-Type 时自动补 application/json，并补 Content-Length |
| `params` | `Record<string, string>` | 否 | 附加到目标 URL 的 query 参数（逐项 searchParams.set） |
| `body` | `string` | 否 | 目标请求体字符串，按 UTF-8 转 Buffer 发送 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ status, statusText, headers, body, duration }（ExecuteApiResult）目标响应的状态码、状态文本、响应头、响应体与耗时；失败时返回错误 message

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/api-management/items/execute\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "url": "<url>", "method": "<method>", "headers": "<headers>", "params": "<params>", "body": "<body>" }\'
```

## 备注

- 服务端代理执行用户指定的 HTTP 请求（按协议选 http/https），超时 PROXY_TIMEOUT_MS = 30000ms；server.ts 注释：/execute 视为只读操作，按 view 权限放行；URL 格式不正确返回 400，其余代理失败返回 500
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_api_items_execute' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 发送验证码

`POST /api/auth/send-code`

- 接口标识：`api_auth_send_code`
- 分类：`cat_auth`

## 用途

生成6位验证码并通过 SMTP 发送到用户邮箱，验证码5分钟内有效

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `email` | `string` | 是 | 接收验证码的邮箱地址，为空或空白返回 400「请输入邮箱地址」 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：成功返回空 data {}，message「验证码已发送」或「已启用系统默认验证码，无需发送邮件」

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/auth/send-code\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "email": "<email>" }\'
```

## 备注

- 免登录：server.ts 对 /api/auth/* 全部跳过 JWT 鉴权；生成 6 位验证码并落库、5 分钟有效，经 SMTP 发送；系统配置了默认验证码且目标邮箱为超管时跳过邮件
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_auth_send_code' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 邮箱验证码登录

`POST /api/auth/login`

- 接口标识：`api_auth_login`
- 分类：`cat_auth`

## 用途

校验邮箱验证码，验证通过后签发 JWT Token

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `email` | `string` | 是 | 邮箱地址，为空或空白返回 400「请输入邮箱地址」 |
| `code` | `string` | 是 | 用户输入的验证码，为空返回 400「请输入验证码」；过期/错误/不存在分别返回对应 400 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ token, isAdmin, permissions, roleId }

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/auth/login\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "email": "<email>", "code": "<code>" }\'
```

## 备注

- 登记的 `/api/auth/login` 已下线，登录实际由 `POST /api/auth/verify-code` 完成
- 免登录；验证通过后签发 JWT、写入 hp_users 登录记录、读取权限与角色，并同步下发 Cookie；超管邮箱可用系统配置的默认验证码直接登录（无需先发邮件）；验证成功后消费验证码
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_auth_login' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 验证 Token

`POST /api/auth/verify-token`

- 接口标识：`api_auth_verify_token`
- 分类：`cat_auth`

## 用途

验证客户端携带的 JWT Token 是否有效，用于页面初始化时恢复登录状态

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `token` | `string` | 是 | JWT Token 字符串，为空返回 401「Token 不存在」，无效或过期返回 401 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ email, isAdmin, permissions, roleId }

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/auth/verify-token\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "token": "<token>" }\'
```

## 备注

- 免登录；用于页面初始化恢复登录状态，验证通过同时刷新 Cookie（便于地址栏直访接口）；仅接受 POST，GET 该路径会落到 /api 兜底 404
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_auth_verify_token' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取管理员联系邮箱

`GET /api/auth/admin-contact`

- 接口标识：`api_auth_admin_contact`
- 分类：`cat_auth`

## 用途

返回超级管理员的邮箱地址，供无权限页面展示联系方式（公开接口，无需鉴权）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ email, defaultAuthCode }，email 取 process.env.MAIL_USERNAME；defaultAuthCode 仅 NODE_ENV=development 时返回，生产环境为空串

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/auth/admin-contact\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 免登录公开接口；生产环境不回显默认验证码，避免公开接口泄露通用验证码
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_auth_admin_contact' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

-- 已下线：`/api/cache` 读取 / 写入 / 列出状态键三组接口文档已随路由一并清理

UPDATE `hp_api_items` SET `doc_markdown` = '# 地址坐标列表

`GET /api/amap-geocode`

- 接口标识：`api_amap_geocode_list`
- 分类：`cat_cache`

## 用途

按地址关键字列出 hp_cache_amap_geocode 的扁平行

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/amap-geocode` → `cache:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `keyword` | `string` | 否 | 按地址关键字模糊匹配（SQL LIKE %keyword%），非字符串时按空串处理，即返回全部 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ items: AmapGeocodeEntry[] }，每条含 address（地址）、coordinates（「经度,纬度」）、updatedAt（毫秒时间戳），按地址排序

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/amap-geocode?keyword=<keyword>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 只返回扁平行（row_key 为空串）的记录；只读由 CACHE_VIEW 保护，经 withPermission 按 hp_api_permissions 映射校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_amap_geocode_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 新增或更新地址坐标

`PUT /api/amap-geocode`

- 接口标识：`api_amap_geocode_put`
- 分类：`cat_cache`

## 用途

写入一条地址坐标；地址变更时在事务内删除旧行，避免主键残留

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/amap-geocode` → `cache:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `address` | `string` | 是 | 地址文本（AmapGeocodeWriteBody），去空格后不能为空，最长 64 字符 |
| `coordinates` | `string` | 是 | 坐标「经度,纬度」，需匹配 /^-?\\d+(?:\\.\\d+)?,-?\\d+(?:\\.\\d+)?$/ |
| `originalAddress` | `string` | 否 | 编辑时的原地址；与新 address 不同时执行重命名（事务内删旧行再插入，目标地址已存在则报错） |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：成功返回空 data {}，message「保存成功」

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/amap-geocode\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "address": "<address>", "coordinates": "<coordinates>", "originalAddress": "<originalAddress>" }\'
```

## 备注

- 写入由 CACHE_EDIT 保护；validateAmapGeocodeWrite 校验地址长度与坐标格式；同名地址已存在时不允许覆盖（重命名场景）
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_amap_geocode_put' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除地址坐标

`DELETE /api/amap-geocode`

- 接口标识：`api_amap_geocode_delete`
- 分类：`cat_cache`

## 用途

按地址删除一条地理编码缓存记录

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/amap-geocode` → `cache:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `address` | `string` | 是 | 要删除的地址文本，取 String(req.query.address ?? \'\')，为空返回 400「缺少地址」 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：成功返回空 data {}，message「删除成功」；地址不存在返回 404「地址不存在」

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/amap-geocode?address=<address>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 删除由 CACHE_EDIT 保护；按 section=address 且 row_key 为空串删除
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_amap_geocode_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取配置

`GET /api/config`

- 接口标识：`api_config_get`
- 分类：`cat_config`

## 用途

读取 `hp_env_config` 运行时配置项，并附加 PROJECT_DIR

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/config` → `config:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ config: { ...dbConfig, PROJECT_DIR } }，直接返回 `hp_env_config` 的运行时配置项并附加项目根目录；`hp_env_config` 是唯一真源，`web/.env` 只保留 `DB_*` 数据库连接引导配置

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/config\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- LLM_* 旧键、DB_* 引导连接 / 进程级变量与 JWT_SECRET 一律剔除，避免密钥明文出现在响应里；读 hp_env_config 失败时回退 web/.env 并按同一口径过滤；经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_config_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 更新配置

`POST /api/config`

- 接口标识：`api_config_update`
- 分类：`cat_config`

## 用途

更新 `hp_env_config` 里的运行时配置项（保存后立即生效），禁止修改系统环境变量

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/config` → `config:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `updates` | `Record<string, string>` | 是 | 需要更新的键值对（UpdateConfigBody），缺失或非对象返回 400「参数错误：需要 updates 对象」；键名由 `hp_env_config` 的配置项清单决定，代码未限定具体键 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：成功返回空 data {}，message「配置已保存到数据库，立即生效」

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/config\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "updates": "<updates>" }\'
```

## 备注

- 禁止修改 FORBIDDEN_KEYS = [\'PATH\',\'HOME\',\'USER\',\'SHELL\']，命中返回 403「不允许修改系统环境变量」；LLM_ 前缀键被忽略；所有键一律写 `hp_env_config` 并立即生效，不再回写 `web/.env`、无需重启 Web；`AI_PERSONA` 为空会被拒绝且保存后刷新内存快照让下一次对话生效；经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_config_update' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取自定义模型配置

`GET /api/ai-model-configs`

- 接口标识：`api_ai_model_configs_list`
- 分类：`cat_config`

## 用途

读取自定义 AI 模型配置组列表（同一接口与 Key 下多个模型，API Key 已脱敏）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-model-configs` → `ai-models:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ groups: AiModelGroup[] }，API Key 已脱敏（形如 ****后四位）的配置组列表

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-model-configs\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- server.ts 注释：ai-models:* 只绑给 super_admin 角色，由权限配置限定访问；经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_model_configs_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 新增自定义模型配置

`POST /api/ai-model-configs`

- 接口标识：`api_ai_model_configs_create`
- 分类：`cat_config`

## 用途

新增一组自定义 AI 模型配置（配置名称、端点、API Key 与多个模型名称），保存后立即可在 AI 对话中选择

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-model-configs` → `ai-models:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 配置组名称（AiModelGroupBody 中声明为可选，但 validateAiModelGroupBody 校验非空） |
| `baseUrl` | `string` | 是 | OpenAI 兼容端点 Base URL，校验非空 |
| `apiKey` | `string` | 是 | Bearer Token；新增时必填且不能包含 * （脱敏串仅编辑时表示保持原值） |
| `maxTokens` | `number \\\\| string` | 否 | 单次响应最大 token 数，Number 转换后需为 100-999999 整数，缺省用 DEFAULT_MAX_TOKENS |
| `models` | `AiModelEntry[]` | 是 | 该组下的模型列表，至少一个且模型 ID 不得重复/与其它组冲突；元素字段见类型文件 AiModelEntry：id、label、description、streamable、vision，可选 free、isDefault、hidden、testResult |
| `memoryEnabled` | `boolean` | 否 | 该组模型是否参与长期记忆沉淀（旧数据缺省回退全局 .env） |
| `pricing` | `AiModelPricing \\\\| string` | 否 | 自定义单价表（元/百万 token，按模型 ID 索引，含 prompt/completion），允许直接传 JSON 字符串由后端归一化 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ group: AiModelGroup } 新建的配置组（API Key 已脱敏）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-model-configs\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "name": "<name>", "baseUrl": "<baseUrl>", "apiKey": "<apiKey>", "maxTokens": "<maxTokens>", "models": "<models>", "memoryEnabled": "<memoryEnabled>" }\'
```

## 备注

- 需 super_admin（ai-models:*）；写入后 ensureSingleDefaultModel 保证全局最多一个默认模型；模型 ID 仅允许字母、数字、点、下划线、冒号、连字符
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_model_configs_create' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 更新自定义模型配置

`PUT /api/ai-model-configs/:id`

- 接口标识：`api_ai_model_configs_update`
- 分类：`cat_config`

## 用途

更新指定模型配置组；API Key 传脱敏串或留空时保持原值

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-model-configs` → `ai-models:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:id` | 配置组 ID（req.params.id），按 id 查找，不存在返回 404「模型配置组不存在」 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 配置组名称，校验非空 |
| `baseUrl` | `string` | 是 | OpenAI 兼容端点 Base URL，校验非空 |
| `apiKey` | `string` | 否 | Bearer Token；传含 * 的脱敏串或留空表示保持原值不变 |
| `maxTokens` | `number \\\\| string` | 否 | 单次响应最大 token 数，100-999999 |
| `models` | `AiModelEntry[]` | 是 | 该组下的模型列表，至少一个；元素字段见 AiModelEntry（id、label、description、streamable、vision 及可选 free、isDefault、hidden、testResult） |
| `memoryEnabled` | `boolean` | 否 | 该组是否启用长期记忆沉淀 |
| `pricing` | `AiModelPricing \\\\| string` | 否 | 自定义单价表，可传 JSON 字符串；留空时沿用原值 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ group: AiModelGroup } 更新后的配置组（API Key 已脱敏）

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/ai-model-configs/<id>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "name": "<name>", "baseUrl": "<baseUrl>", "apiKey": "<apiKey>", "maxTokens": "<maxTokens>", "models": "<models>", "memoryEnabled": "<memoryEnabled>" }\'
```

## 备注

- 需 super_admin；校验重复模型 ID 时排除自身配置组；写入后 ensureSingleDefaultModel 保证唯一默认模型
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_model_configs_update' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除自定义模型配置

`DELETE /api/ai-model-configs/:id`

- 接口标识：`api_ai_model_configs_delete`
- 分类：`cat_config`

## 用途

删除指定模型配置组

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-model-configs` → `ai-models:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:id` | 配置组 ID（req.params.id），不存在返回 404「模型配置组不存在」 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：成功返回空 data {}，message「模型配置组已删除」

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/ai-model-configs/<id>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 需 super_admin（ai-models:*）；经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_model_configs_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 拉取接口可用模型

`POST /api/ai-model-configs/fetch-models`

- 接口标识：`api_ai_model_configs_fetch_models`
- 分类：`cat_config`

## 用途

按接口地址与 API Key 调用 OpenAI 兼容的 /models 接口，返回可勾选导入的模型列表

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-model-configs` → `ai-models:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `baseUrl` | `string` | 否 | OpenAI 兼容端点 Base URL；留空时按 groupId 取已保存配置 |
| `apiKey` | `string` | 否 | API Key；留空或为含 * 的脱敏串时，按 groupId 从服务端取回真实 Key |
| `groupId` | `string` | 否 | 编辑中的配置组 ID，用于取回未脱敏的 API Key |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ models: RemoteModelOption[], baseUrl, endpoint } 可勾选导入的模型候选列表

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-model-configs/fetch-models\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "baseUrl": "<baseUrl>", "apiKey": "<apiKey>", "groupId": "<groupId>" }\'
```

## 备注

- 调用 OpenAI 兼容 /models 接口（多个候选地址逐个尝试）；仅返回候选列表，导入后才会出现在聊天里；server.ts 注释：/test-model 一类只做连通性探测、不修改配置的按只读权限放行
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_model_configs_fetch_models' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 测试模型可用性

`POST /api/ai-model-configs/test-model`

- 接口标识：`api_ai_model_configs_test_model`
- 分类：`cat_config`

## 用途

对指定模型发一次最小 chat/completions 探测，返回是否可用、耗时与失败原因；不修改配置

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-model-configs` → `ai-models:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `modelId` | `string` | 是 | 待测试的模型 ID，trim 后不能为空 |
| `baseUrl` | `string` | 否 | 新增配置时表单里的接口地址，缺省用已保存配置 |
| `apiKey` | `string` | 否 | 新增配置时表单里的 API Key；脱敏串或留空表示复用已保存 Key |
| `groupId` | `string` | 否 | 编辑中的配置组 ID，用于按模型 ID 反查取回未脱敏的 API Key |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ ok, latencyMs, message, reply? }（AiModelTestResult 展开为普通对象）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-model-configs/test-model\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "modelId": "<modelId>", "baseUrl": "<baseUrl>", "apiKey": "<apiKey>", "groupId": "<groupId>" }\'
```

## 备注

- 只发一次非流式、max_tokens=16 的最小 chat/completions 探测，不写入任何配置；按只读权限放行（server.ts 注释）
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_model_configs_test_model' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 读取系统背景

`GET /api/app-background`

- 接口标识：`api_app_background_get`
- 分类：`cat_config`

## 用途

读取当前系统背景图地址（登录页与首屏公开）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ result: AppBackgroundConfig }，即 { url } 背景图短地址；未登录、无配置或地址不安全时 url 为空串（使用默认主题）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/app-background\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 免登录：server.ts 的 JWT 中间件仅对精确 GET /app-background 放行，供登录页与首屏调用；按 req.userEmail 隔离读取 hp_user_appearance.background_url
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_app_background_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 上传系统背景图

`POST /api/app-background/upload`

- 接口标识：`api_app_background_upload`
- 分类：`cat_config`

## 用途

上传 JPG / PNG / WEBP / GIF 图片（最大 5MB），返回站内相对地址

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `file` | `file (multipart/form-data)` | 是 | 背景图文件，multer single(\'file\') 要求字段名必须为 file；未收到文件时返回 400「未收到文件，请确认字段名为 file」 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ url, name }，url 为 /card-images/app-bg-<md5(email)>.<ext>?v=<md5(image)> 短地址，name 为原文件名

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/app-background/upload\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "file": "<file>" }\'
```

## 备注

- 文件上传（multer 内存暂存）：仅允许 JPG/JPEG/PNG/WEBP/GIF 扩展名与对应 MIME，最大 5MB，超限返回 400；图片本体写入 hp_card_images，前端需再调用 PUT / 把短地址写进外观偏好；写操作只需登录态（全局 JWT 保证），不额外要求权限码；GET 精确路径免登录，POST/PUT/DELETE 仍需 JWT
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_app_background_upload' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 设置系统背景

`PUT /api/app-background`

- 接口标识：`api_app_background_set`
- 分类：`cat_config`

## 用途

把上传得到的站内地址写入 hp_env_config（config:edit）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `url` | `string` | 是 | 背景图短地址，必须匹配 APP_BACKGROUND_URL_PATTERN（/^\\/card-images\\/app-bg-[a-f0-9]{32}\\.(?:png\\\\|jpe?g\\\\|webp\\\\|gif)\\?v=[a-f0-9]{32}$/i），否则 400「非法的背景图地址」 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ url } 已保存的短地址，message「保存成功」

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/app-background\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "url": "<url>" }\'
```

## 备注

- 把短地址写入当前用户自己的 hp_user_appearance.background_url；需登录态（req.userEmail），未识别返回 401；不接受外链，防止 CSS 注入
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_app_background_set' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 清除系统背景

`DELETE /api/app-background`

- 接口标识：`api_app_background_clear`
- 分类：`cat_config`

## 用途

清空背景配置，恢复默认主题（config:edit）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：成功返回空 data {}，message「已恢复默认背景」

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/app-background\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 清除当前用户自己的背景，只清空 background_url，保留同表其它外观偏好；需登录态
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_app_background_clear' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 读取导航分组与页面

`GET /api/navigation`

- 接口标识：`api_navigation_get`
- 分类：`cat_config`

## 用途

前端侧边栏菜单与贾维斯 query_pages 共用的分组 / 页面注册表

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/navigation` 已登记，但读方法取 read_permission_code为 `NULL`：不额外校验权限码，仅全局 JWT。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { groups, items }：按当前用户权限裁剪后的分组与页面列表；管理页维护者返回全量（含停用项）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/navigation\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- GET 精确路径在 server.ts JWT 白名单中放行（登录页与首屏都要用）；仍经 withPermission 权限映射；写操作需 CONFIG_EDIT
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_navigation_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 新增 / 更新页面入口

`POST /api/navigation/items`

- 接口标识：`api_navigation_items_post`
- 分类：`cat_config`

## 用途

维护页面注册表的路径、中文名、分组、显隐、图标、排序与权限码

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/navigation` → `config:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = {}（空对象），消息 保存成功；页面参数不合法返回 400

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/navigation/items\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ ... }\'
```

## 备注

- body 整体交给 normalizeNavItem(req.body) 校验，路由内无字段解构/类型声明；工具函数中可见字段 routeName / path（须以 / 开头）/ labelKey（必填）、labelZh / icon / groupKey / inMenu / sortOrder / permissionCode / superAdminOnly / description / coveredByTools / enabled（可选）。写操作需 CONFIG_EDIT
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_navigation_items_post' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 新增 / 更新菜单分组

`PUT /api/navigation/groups/:groupKey`

- 接口标识：`api_navigation_groups_put`
- 分类：`cat_config`

## 用途

维护侧边栏分组的 i18n key、图标、顺序与启用状态

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/navigation` → `config:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:groupKey` | 分组标识，路由用它强制覆盖 body 中的同名值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = {}（空对象），消息 保存成功；分组参数不合法返回 400

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/navigation/groups/<groupKey>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ ... }\'
```

## 备注

- body 整体交给 normalizeNavGroup({ ...req.body, groupKey: req.params.groupKey }) 校验，工具函数中可见字段 labelKey（必填且非空）、icon / sortOrder / enabled（可选）；写操作需 CONFIG_EDIT
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_navigation_groups_put' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 连接状态

`GET /api/database/status`

- 接口标识：`api_database_status`
- 分类：`cat_database`

## 用途

探测 MySQL 连接配置、连通性与版本信息

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/database` → `database:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ status } 数据库连接状态（DatabaseStatus：configured、connected、host、port、database、version、error）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/database/status\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- server.ts 注释：database:* 只绑给 super_admin 角色、导航项 super_admin_only=1（可执行任意 SQL、初始化会重建全表）；经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_database_status' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 库表清单

`GET /api/database/tables`

- 接口标识：`api_database_tables`
- 分类：`cat_database`

## 用途

列出当前库的表与视图及其行数、引擎、注释

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/database` → `database:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ tables } 表与视图清单（DatabaseTable：name、type、engine、rows、collation、comment、dataSize、indexSize）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/database/tables\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 需 database 相关权限（super_admin 角色）；表清单最多 500 条
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_database_tables' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 表结构

`GET /api/database/tables/:name`

- 接口标识：`api_database_table_schema`
- 分类：`cat_database`

## 用途

读取字段、索引与建表语句

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/database` → `database:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:name` | 表名（req.params.name ?? \'\'），传给 describeTable |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ schema } 表结构（DatabaseTableSchema：name、columns 字段列表、indexes 索引列表、createSql 建表语句）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/database/tables/<name>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 需 database 相关权限（super_admin 角色）
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_database_table_schema' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 数据预览

`GET /api/database/tables/:name/rows`

- 接口标识：`api_database_table_rows`
- 分类：`cat_database`

## 用途

按 LIMIT/OFFSET 分页预览表数据

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/database` → `database:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:name` | 表名（req.params.name ?? \'\'），传给 previewTableRows |

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `limit` | `number` | 否 | 预览行数，Number(req.query.limit) \\\\|\\\\| DATABASE_ROWS_LIMIT，默认 100 |
| `offset` | `number` | 否 | 偏移行数，Number(req.query.offset) \\\\|\\\\| 0，默认 0 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ result } 表数据预览结果

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/database/tables/<name>/rows?limit=<limit>&offset=<offset>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 只读预览；需 database 相关权限（super_admin 角色）
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_database_table_rows' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 建表脚本清单

`GET /api/database/scripts`

- 接口标识：`api_database_scripts`
- 分类：`cat_database`

## 用途

列出入口聚合器 helper_database.sql、sql/ 下的建表脚本与 hp_database_backup_scripts 里的库内备份脚本

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/database` → `database:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ scripts } SQL 脚本清单（DatabaseScriptFile：path、module、size）；入口聚合器 helper_database.sql 排在最前，其后是 `sql/` 下的建表脚本，最后追加 `hp_database_backup_scripts` 的库内备份脚本（path 形如 `db://backup_mysql`）。库内脚本清单读取失败时只返回文件脚本

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/database/scripts\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 需 database 相关权限（super_admin 角色）；脚本来自入口聚合器、项目 sql/ 目录与 `hp_database_backup_scripts` 表，`db://` 前缀的库内脚本仅超管可在「数据库管理」页查看
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_database_scripts' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 读取建表脚本

`GET /api/database/script`

- 接口标识：`api_database_script`
- 分类：`cat_database`

## 用途

读取白名单内单个文件脚本正文，或超管读取库内备份脚本正文

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/database` → `database:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `path` | `string` | 是 | 文件脚本相对项目根的路径，或 `db://<script_key>` 形式的库内备份脚本路径（如 `db://backup_mysql`）；取 String(req.query.path ?? \'\')；`db://` 前缀仅超管可读，空串会被白名单校验拒绝 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ path, content } 脚本相对路径与文本内容

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/database/script?path=<path>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- `db://` 前缀走 readBackupScript 读 `hp_database_backup_scripts`，仅超管可读（否则 403）；其余路径由 resolveSqlFile 白名单校验，只允许 DATABASE_INIT_ENTRY（helper_database.sql）或以 \'sql/\' 开头的路径，且解析后必须位于项目目录内、扩展名为 .sql，否则返回 400「只允许访问 helper_database.sql 与 sql/ 目录下的脚本」/「SQL 脚本路径不合法」；文件不存在返回 404；需 database 相关权限
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_database_script' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 下载全库备份

`GET /api/database/backup`

- 接口标识：`api_database_backup`
- 分类：`cat_database`

## 用途

仅超管：执行库内备份脚本，mysqldump 导出全库并 gzip 流式下载（服务器不落备份文件）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/database` → `database:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验，路由内另按 `req.userIsAdmin` 硬校验仅超管。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

成功不走 `returnResponse` 包装，直接返回二进制流：`Content-Type: application/gzip`、`Content-Disposition: attachment; filename="<库名>_<时间戳>.sql.gz"`。准备阶段失败时返回统一 `{ code, data, message }` 错误响应（如备份脚本停用 / 正文不合法 / mysqldump 失败），已开始下载后失败则断开连接并记录日志。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/database/backup\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -o helper_backup.sql.gz
```

## 备注

- 脚本正文唯一真源是 `hp_database_backup_scripts` 的 `db://backup_mysql`，脚本标识由后端固定、不接受前端传入；服务器只产生 600 权限的临时脚本文件并立即清理，不生成任何备份文件
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_database_backup' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 只读查询

`POST /api/database/query`

- 接口标识：`api_database_query`
- 分类：`cat_database`

## 用途

执行 SELECT/SHOW/DESCRIBE/EXPLAIN/WITH 查询

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/database` → `database:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `sql` | `string` | 是 | 只读 SQL 语句（DatabaseSqlBody），取 sql ?? \'\'，交给 runReadOnlyQuery |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ result } SQL 执行结果（SqlExecution：columns、rows、affectedRows、insertId、elapsedMs、truncated）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/database/query\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "sql": "<sql>" }\'
```

## 备注

- server.ts 注释：/query 是只读 SQL 查询，按 view 权限放行；database:* 只绑给 super_admin 角色；单条 SQL 最大 64KB、结果最多 500 行
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_database_query' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 执行 SQL

`POST /api/database/execute`

- 接口标识：`api_database_execute`
- 分类：`cat_database`

## 用途

执行单条 DDL/DML，仅超级管理员可用

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/database` → `database:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `sql` | `string` | 是 | 写 SQL 语句（DatabaseSqlBody），取 sql ?? \'\'，交给 runWriteQuery |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ result } 写 SQL 执行结果（SqlExecution）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/database/execute\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "sql": "<sql>" }\'
```

## 备注

- server.ts 注释：/execute 按 edit 权限校验，需超级管理员；可执行任意写 SQL
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_database_execute' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 初始化数据库

`POST /api/database/init`

- 接口标识：`api_database_init`
- 分类：`cat_database`

## 用途

按 helper_database.sql 重建全库，需输入库名二次确认

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/database` → `database:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `confirmName` | `string` | 是 | 二次确认输入的库名（InitDatabaseBody），取 confirmName ?? \'\'，必须与 DB_NAME 完全一致 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ result } 数据库初始化结果（DatabaseInitResult：entry、files、elapsedMs），message「数据库初始化完成」

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/database/init\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "confirmName": "<confirmName>" }\'
```

## 备注

- 执行 helper_database.sql 初始化（递归展开 SOURCE 聚合脚本），会重建全表；需库名二次确认与 edit 权限（super_admin）；展开后脚本上限 4MB；按 edit 权限校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_database_init' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 读取语言包

`GET /api/i18n/translations/:lang`

- 接口标识：`api_i18n_translations_get`
- 分类：`cat_database`

## 用途

读取指定语言的完整文案（公开接口，登录页与首屏使用）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:lang` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { translations }：前端运行时语言包，一次返回 zh / en 两份扁平记录（path / value / valueType）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/i18n/translations/<lang>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 登记路径含 `:lang`，实际路由为 `GET /api/i18n/translations`（语言通过 query 传入）
- 免登录公开：server.ts 对精确路径 /i18n/translations 放行 JWT（登录弹框与首屏都要用）；其余 i18n 接口仍需登录态
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_i18n_translations_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 读取中英对照文案

`GET /api/i18n/pairs`

- 接口标识：`api_i18n_pairs_get`
- 分类：`cat_database`

## 用途

按 key 把 zh / en 合并成一行，支持命名空间 / 关键字筛选与分页

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `namespace` | `string` | 否 | 命名空间 |
| `keyword` | `string` | 否 | 键路径 / 中文 / 英文关键字 |
| `limit` | `number` | 否 | 每页条数 |
| `offset` | `number` | 否 | 偏移量 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { result }：中英对照列表结果 I18nPairList（items：keyPath / namespace / zh / en / hasFunction / sortOrder，total，namespaces）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/i18n/pairs?namespace=<namespace>&keyword=<keyword>&limit=<limit>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 所有登录用户可查看
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_i18n_pairs_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 一次保存中英文文案

`PUT /api/i18n/pairs/:keyPath`

- 接口标识：`api_i18n_pairs_put`
- 分类：`cat_database`

## 用途

一次写 zh / en 两条记录，缺失语言自动补齐；需 database:edit

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:keyPath` | 点号拼接的键路径（req.params.keyPath） |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `zh` | `string` | 是 | 中文文案（UpdateI18nPairBody.zh），必须是字符串 |
| `en` | `string` | 是 | 英文文案（UpdateI18nPairBody.en），必须是字符串 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { keyPath }：保存的键路径

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/i18n/pairs/<keyPath>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "zh": "<zh>", "en": "<en>" }\'
```

## 备注

- 路由内 requirePermission(\'database:edit\')；一次保存同一 key 的 zh / en 两条文案；任一非字符串返回 400
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_i18n_pairs_put' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 外部数据批次列表

`GET /api/external-data/batches`

- 接口标识：`api_external_data_batches`
- 分类：`cat_external_data`

## 用途

按数据源 / 榜单 / 时间槽日期 / 关键字分页检索抓取批次，返回来源与榜单下拉选项

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/external-data` → `cache:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `source` | `string` | 否 | 数据源精确筛选，空表示全部 |
| `channel` | `string` | 否 | 榜单 / 子分类精确筛选，空表示全部 |
| `slotDate` | `string` | 否 | 时间槽日期（YYYY-MM-DD），前缀匹配当日 YYYY-MM-DD 与 YYYY-MM-DDTHH 小时槽 |
| `keyword` | `string` | 否 | 模糊匹配 source / channel / slot |
| `limit` | `number` | 否 | 每页条数，Number(limit) \\\\|\\\\| undefined |
| `offset` | `number` | 否 | 偏移量，Number(offset) \\\\|\\\\| undefined |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { items, total, sources, channels }：批次列表（source / channel / slot / fetched_at / item_count）、过滤后总数、去重后的数据源与榜单下拉选项

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/external-data/batches?source=<source>&channel=<channel>&slotDate=2026-12-25&keyword=<keyword>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 只读接口由 CACHE_VIEW 保护（server.ts 经 withPermission 按 hp_api_permissions 映射）
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_external_data_batches' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 外部数据条目列表

`GET /api/external-data/items`

- 接口标识：`api_external_data_items`
- 分类：`cat_external_data`

## 用途

按 source + channel + slot 分页查看某批次的最终条目与原生字段

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/external-data` → `cache:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `source` | `string` | 是 | 数据源，必填且非空（validateExternalBatchKey 校验，最长 64） |
| `channel` | `string` | 是 | 榜单 / 子分类，必填（无子分类传空串，最长 64） |
| `slot` | `string` | 是 | 抓取时间槽，必填且非空（最长 32） |
| `keyword` | `string` | 否 | 模糊匹配 title / subtitle |
| `limit` | `number` | 否 | 每页条数 |
| `offset` | `number` | 否 | 偏移量 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { items, total }：hp_external_item 条目列表（含 rank_no / title / subtitle / value_text / value_num / trend / extra_json 等）与总数

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/external-data/items?source=<source>&channel=<channel>&slot=<slot>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- source / channel / slot 缺失或超长返回 400；只读由 CACHE_VIEW 保护
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_external_data_items' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除外部数据批次

`DELETE /api/external-data/batch`

- 接口标识：`api_external_data_batch_delete`
- 分类：`cat_external_data`

## 用途

事务内删除指定批次的全部条目与批次记录

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/external-data` → `cache:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `source` | `string` | 是 | 数据源，必填且非空 |
| `channel` | `string` | 是 | 榜单 / 子分类，必填（可为空串） |
| `slot` | `string` | 是 | 抓取时间槽，必填且非空 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { affectedRows }：事务内两次 DELETE 影响行数之和（条目行数 + 批次行数）

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/external-data/batch?source=<source>&channel=<channel>&slot=<slot>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 删除整个批次的条目与批次记录；由 CACHE_EDIT 保护；三键缺失返回 400
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_external_data_batch_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取节日祝福语列表

`GET /api/greetings`

- 接口标识：`api_greetings_list`
- 分类：`cat_greetings`

## 用途

获取所有节日祝福语条目（扁平化，按分组展开）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/greetings` → `greetings:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { items }：扁平化后的全部祝福语条目（id / group / name / content）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/greetings\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 需 JWT 登录；server.ts 挂载 /api/greetings 并经 withPermission 权限映射
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_greetings_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 创建节日祝福语

`POST /api/greetings`

- 接口标识：`api_greetings_create`
- 分类：`cat_greetings`

## 用途

创建新的节日祝福语条目，支持 solar_terms/holitem_keyays/lunar_festivals/special_days/birthday 五个分组

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/greetings` → `greetings:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `group` | `string` | 是 | 分组（CreateGreetingBody.group），须为 solar_terms / holidays / lunar_festivals / special_days / birthday 之一 |
| `name` | `string` | 否 | 条目名称，默认空串；非 birthday 分组必填且不能为空，命名型分组不允许重名 |
| `content` | `string` | 是 | 祝福语内容（支持 Markdown），不能为空 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { item }：新建条目（id / group / name / content）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/greetings\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "group": "<group>", "name": "<name>", "content": "<content>" }\'
```

## 备注

- 分组非法、内容为空、名称为空、同名条目已存在均返回 400；birthday 分组忽略 name 并追加内容到模板池，id 由 Date.now + 随机串生成
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_greetings_create' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 更新节日祝福语

`PUT /api/greetings/:item_key`

- 接口标识：`api_greetings_update`
- 分类：`cat_greetings`

## 用途

更新指定 item_key 的节日祝福语条目

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/greetings` → `greetings:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `group` | `string` | 否 | 新分组（UpdateGreetingBody.group），不传沿用原值；须为合法分组 |
| `name` | `string` | 否 | 新名称，不传沿用原值；非 birthday 分组不能为空 |
| `content` | `string` | 否 | 新内容，不传沿用原值 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { item }：更新后的条目（group / name / content）

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/greetings/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "group": "<group>", "name": "<name>", "content": "<content>" }\'
```

## 备注

- 支持改名 / 改组；采用先剔除旧条目再写入的方式重建文件；条目不存在返回 404
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_greetings_update' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除节日祝福语

`DELETE /api/greetings/:item_key`

- 接口标识：`api_greetings_delete`
- 分类：`cat_greetings`

## 用途

删除指定 item_key 的节日祝福语条目

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/greetings` → `greetings:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = {}（空对象），消息 删除成功；条目不存在返回 404

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/greetings/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_greetings_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 知识库概览

`GET /api/knowledge`

- 接口标识：`api_knowledge_base_overview`
- 分类：`cat_knowledge_base`

## 用途

获取全部知识文档列表

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/knowledge` → `knowledge-base:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { docs }：知识文档列表 KnowledgeDoc[]（name / path / source_dir / readonly / size / updated_at）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/knowledge\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 文档真源为数据库 hp_knowledge_docs；需 JWT 并经 withPermission 权限映射
- 管理页列表点击行打开只读详情抽屉，正文由 `GET /api/knowledge/docs/:name` 按文档路径读取后渲染 Markdown
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_knowledge_base_overview' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 读取文档正文

`GET /api/knowledge/docs/:name`

- 接口标识：`api_knowledge_base_get_doc`
- 分类：`cat_knowledge_base`

## 用途

读取指定知识文档的 Markdown 正文

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/knowledge` → `knowledge-base:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:name` | 文档相对路径（如 `docs/00-导航.md`），调用时整体 URL 编码 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { content }：文档 Markdown 正文字符串

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/knowledge/docs/<name>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 文档不存在或路径不合法返回 404
- `:name` 实际是文档相对路径（如 `docs/00-导航.md`），前端整体 encodeURIComponent 后传入；系统文档与可编辑文档均可读，详情抽屉用它取全文
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_knowledge_base_get_doc' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 新建文档

`POST /api/knowledge/docs`

- 接口标识：`api_knowledge_base_create_doc`
- 分类：`cat_knowledge_base`

## 用途

在 hp_knowledge_docs 的 knowledge 分组新建文档并触发索引失效

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/knowledge` → `knowledge-base:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 文档名（CreateKnowledgeDocBody.name），可省略 .md；仅支持中文、字母、数字、下划线与横线，不超过 80 字符 |
| `content` | `string` | 是 | Markdown 正文，不能为空且不超过 2MB（KNOWLEDGE_MAX_DOC_BYTES） |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { doc }：新建文档元信息

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/knowledge/docs\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "name": "<name>", "content": "<content>" }\'
```

## 备注

- 文档名不合法 / 内容为空 / 超过 2MB / 同名文档已存在均返回 400；成功后重置知识索引
- 知识库管理页已移除新建表单，正文新建由贾维斯 `manage_knowledge` 的 `action=create` 承接（严格模式走审批）；接口仍保留
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_knowledge_base_create_doc' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 更新文档

`PUT /api/knowledge/docs/:name`

- 接口标识：`api_knowledge_base_update_doc`
- 分类：`cat_knowledge_base`

## 用途

覆盖更新指定知识文档并触发索引失效

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/knowledge` → `knowledge-base:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:name` | 文档相对路径（如 `docs/00-导航.md`），调用时整体 URL 编码 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `content` | `string` | 是 | Markdown 正文（UpdateKnowledgeDocBody.content），不能为空且不超过 2MB |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { doc }：更新后的文档元信息

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/knowledge/docs/<name>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "content": "<content>" }\'
```

## 备注

- 仅 is_system=0 的可编辑文档能更新；系统文档只读返回 403，提示先导入改为可编辑状态；文档不存在返回 404
- 管理页不再提供编辑抽屉，正文修改由贾维斯 `manage_knowledge` 的 `action=update` 承接（严格模式走审批）；接口仍保留
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_knowledge_base_update_doc' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除文档

`DELETE /api/knowledge/docs/:name`

- 接口标识：`api_knowledge_base_delete_doc`
- 分类：`cat_knowledge_base`

## 用途

删除指定知识文档并触发索引失效

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/knowledge` → `knowledge-base:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:name` | 文档相对路径（如 `docs/00-导航.md`），调用时整体 URL 编码 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = {}（空对象），消息 删除成功

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/knowledge/docs/<name>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 系统文档只读，不可删除返回 403；文档不存在返回 404
- 管理页仅对可编辑文档显示删除按钮（按 knowledge-base:edit 权限显隐）
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_knowledge_base_delete_doc' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 重建索引

`POST /api/knowledge/reindex`

- 接口标识：`api_knowledge_base_reindex`
- 分类：`cat_knowledge_base`

## 用途

刷新数据库快照并全量重建内存索引

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/knowledge` → `knowledge-base:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { chunkCount, sources }：重建后的索引片段数与来源文档数

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/knowledge/reindex\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ ... }\'
```

## 备注

- 刷新数据库快照、清空内存缓存并全量重建索引；文档维护与索引重建按 edit 权限校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_knowledge_base_reindex' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 检索测试

`POST /api/knowledge/search`

- 接口标识：`api_knowledge_base_search`
- 分类：`cat_knowledge_base`

## 用途

用与贾维斯相同的检索函数验证知识召回效果

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/knowledge` → `knowledge-base:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `query` | `string` | 是 | 检索关键词（SearchKnowledgeBody.query），不能为空 |
| `top_k` | `number` | 否 | 返回片段数（top_k），限制在 1~10，默认 3 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { hits }：检索命中的知识片段列表

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/knowledge/search\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "query": "<query>", "top_k": "<top_k>" }\'
```

## 备注

- 检索测试只是读操作，按 view 权限放行；与贾维斯 query_knowledge 工具使用同一检索函数
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_knowledge_base_search' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 导入系统文档

`POST /api/knowledge/docs/:docPath/import`

- 接口标识：`api_knowledge_base_import_doc`
- 分类：`cat_knowledge_base`

## 用途

把系统文档原地改为可编辑状态，不复制正文、不新增记录

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/knowledge` → `knowledge-base:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:docPath` | 待导入的系统文档路径 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { doc }：状态变更后的文档元信息

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/knowledge/docs/<docPath>/import\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ ... }\'
```

## 备注

- 只把 is_system 置 0，原地转为可编辑、不新增记录；成功后 resetKnowledgeIndex；文档不存在或已是可编辑状态返回 400
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_knowledge_base_import_doc' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取运行日志记录

`GET /api/logs/rows`

- 接口标识：`api_logs_rows`
- 分类：`cat_logs`

## 用途

运行日志表格分页查询：按来源/级别/关键词筛选，默认每页 15 条

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/logs` → `logs:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `page` | `number` | 否 | 页码，默认 1（parseInt，最小 1） |
| `pageSize` | `number` | 否 | 每页条数，默认 DEFAULT_LOG_PAGE_SIZE（15），最大 100 |
| `source` | `string` | 否 | 按日志来源筛选，trim 后最长 64 字符 |
| `sourceType` | `string` | 否 | 按来源类型筛选，trim 后最长 24 字符 |
| `level` | `string` | 否 | 按日志级别筛选，trim 后最长 32 字符 |
| `keyword` | `string` | 否 | 关键字筛选，trim 后最长 100 字符 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { items, total, page, pageSize }：当前页运行日志记录、总条数与分页信息

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/logs/rows?page=<page>&pageSize=<pageSize>&source=<source>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 数据源为 hp_run_logs
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_logs_rows' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取日志详情

`GET /api/logs/rows/:id`

- 接口标识：`api_logs_row_detail`
- 分类：`cat_logs`

## 用途

按 ID 读取单条运行日志详情（含上下文、链路 ID、关联用户）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/logs` → `logs:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:id` | 日志记录 ID，须为正整数 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { row }：含链路 ID、关联用户的完整日志记录

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/logs/rows/<id>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 日志 ID 无效返回 400，记录不存在返回 404
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_logs_row_detail' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取模板列表

`GET /api/playground`

- 接口标识：`api_playground_list`
- 分类：`cat_playground`

## 用途

获取 hp_playground_templates 中的全部模板列表

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/playground` → `playground:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { data }：hp_playground_templates 中的全部模板列表（按 sort_order 升序；id / label / fields / category）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/playground\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 需 JWT 并经 withPermission 权限映射
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_playground_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 创建模板

`POST /api/playground`

- 接口标识：`api_playground_create`
- 分类：`cat_playground`

## 用途

向模板列表末尾追加一个新模板

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/playground` → `playground:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `template` | `object` | 是 | 要新增的模板对象（req.body.template），必须含 label（字符串）与 fields（数组） |
| `template.label` | `string` | 是 | 模板展示名称（PlaygroundTemplateInput.label） |
| `template.fields` | `array` | 是 | 表单 schema 数组（PlaygroundTemplateInput.fields） |
| `template.id` | `string` | 否 | 自定义 id（PlaygroundTemplateInput.id），冲突时自动生成 |
| `template.category` | `string` | 否 | 分组（PlaygroundTemplateInput.category），非字符串忽略 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { id }：新增模板的 id

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/playground\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "template": "<template>", "template.label": "<template.label>", "template.fields": "<template.fields>", "template.id": "<template.id>", "template.category": "<template.category>" }\'
```

## 备注

- 追加到模板列表末尾；template 缺 label 或 fields 不是数组返回 400
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_playground_create' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 更新模板

`PUT /api/playground/:item_key`

- 接口标识：`api_playground_update`
- 分类：`cat_playground`

## 用途

更新指定 item_key 的模板

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/playground` → `playground:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `fields` | `string` | 是 | 合法的 JSON 数组字符串（req.body.fields），由 parseAndValidateFields 校验：必须是能 JSON.parse 成数组的字符串 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = {}（空对象），消息 保存成功；模板不存在返回 400

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/playground/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "fields": "<fields>" }\'
```

## 备注

- 仅更新编辑后的 fields，不修改 label / category
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_playground_update' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除模板

`DELETE /api/playground/:item_key`

- 接口标识：`api_playground_delete`
- 分类：`cat_playground`

## 用途

删除指定 item_key 的模板

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/playground` → `playground:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = {}（空对象），消息 删除成功

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/playground/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 未找到返回 400
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_playground_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取角色列表

`GET /api/rbac/roles`

- 接口标识：`api_rbac_roles_list`
- 分类：`cat_rbac`

## 用途

获取角色列表、用户列表、权限元信息及全量权限码

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rbac/roles` → `rbac:roles:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：roles（角色列表 RoleConfig[]）、users（用户列表，附加 isSuperAdmin 与 roleId）、permissionMetas（权限元信息列表）、allPermissions（全量权限码 string[]）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/rbac/roles\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 无请求参数
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rbac_roles_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 新增角色

`POST /api/rbac/roles`

- 接口标识：`api_rbac_roles_create`
- 分类：`cat_rbac`

## 用途

新增 RBAC 角色

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rbac/roles` → `rbac:roles:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 角色名称，trim 后不可为空，且不能与已有角色重名 |
| `description` | `string` | 否 | 角色描述，trim，默认空串 |
| `permissions` | `string[]` | 否 | 权限码列表，默认 []，写入时转为 Permission[] |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：role（新建的角色对象 RoleConfig）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/rbac/roles\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "name": "<name>", "description": "<description>", "permissions": "<permissions>" }\'
```

## 备注

- 角色 id 由服务端生成 role_${Date.now()}，builtin=false，created_at/updated_at 由服务端填充
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rbac_roles_create' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 更新角色

`PUT /api/rbac/roles/:item_key`

- 接口标识：`api_rbac_roles_update`
- 分类：`cat_rbac`

## 用途

更新指定角色的名称、描述或权限列表

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rbac/roles` → `rbac:roles:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 否 | 新角色名称，trim 后非空才更新，不能与其他角色重名 |
| `description` | `string` | 否 | 角色描述，传入即 trim 更新 |
| `permissions` | `string[]` | 否 | 权限码列表，传入才更新 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：role（更新后的角色对象）

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/rbac/roles/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "name": "<name>", "description": "<description>", "permissions": "<permissions>" }\'
```

## 备注

- id=\'super_admin\' 时禁止修改（返回 403 超级管理员角色不可修改）
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rbac_roles_update' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除角色

`DELETE /api/rbac/roles/:item_key`

- 接口标识：`api_rbac_roles_delete`
- 分类：`cat_rbac`

## 用途

删除指定角色

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rbac/roles` → `rbac:roles:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：空对象 {}（成功消息含被降级的用户数）

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/rbac/roles/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 内置角色（builtin=true）不可删除；删除后把使用该角色的用户降级为 viewer
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rbac_roles_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取用户列表

`GET /api/rbac/users`

- 接口标识：`api_rbac_users_list`
- 分类：`cat_rbac`

## 用途

获取用户列表及其角色信息

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rbac/users` → `rbac:users:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：users（用户列表，附加 isSuperAdmin 与 roleId）、roles（角色列表 RoleConfig[]）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/rbac/users\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 无请求参数
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rbac_users_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 修改用户角色

`PUT /api/rbac/users/:email/role`

- 接口标识：`api_rbac_users_update_role`
- 分类：`cat_rbac`

## 用途

修改指定用户的角色

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rbac/users` → `rbac:users:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:email` | 用户邮箱，需 URL 编码，服务端 decodeURIComponent 解码 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `roleId` | `string` | 是 | 要分配的角色 ID，不能为空且角色须存在 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：空对象 {}（消息：用户角色已更新为「角色名」）

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/rbac/users/<email>/role\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "roleId": "<roleId>" }\'
```

## 备注

- 超级管理员邮箱的角色不可修改；roleId=\'super_admin\' 不可手动分配给其他用户
- 角色写入与客服坐席同事务对账：设成 `support_agent` 会复用空席位或新建 K### 坐席，改成其它角色 / 收回角色会解绑停用其席位（坐席不手工指定账号）
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rbac_users_update_role' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取权限元信息列表

`GET /api/rbac/permissions`

- 接口标识：`api_rbac_permissions_list`
- 分类：`cat_rbac`

## 用途

获取所有权限元信息列表

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rbac/permissions` → `rbac:permissions:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：permissionMetas（权限元信息列表 PermissionMeta[]）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/rbac/permissions\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 无请求参数
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rbac_permissions_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 新增权限元信息

`POST /api/rbac/permissions`

- 接口标识：`api_rbac_permissions_create`
- 分类：`cat_rbac`

## 用途

新增一条权限元信息

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rbac/permissions` → `rbac:permissions:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `code` | `string` | 是 | 权限码，trim 后不能为空 |
| `group_id` | `string` | 是 | 分组标识，trim 后不能为空 |
| `group_name` | `string` | 是 | 分组显示名称，trim 后不能为空 |
| `label` | `string` | 是 | 权限显示名称，trim 后不能为空 |
| `description` | `string` | 否 | 权限描述，trim，默认空串 |
| `type` | `string` | 是 | 权限类型 PermissionType，必须是 \'view\' 或 \'edit\' |
| `route` | `string` | 否 | 导航栏路由地址；type=\'view\' 时必填并写入，type=\'edit\' 时不写入 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：permission（新建的权限元信息对象）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/rbac/permissions\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "code": "<code>", "group_id": "<group_id>", "group_name": "<group_name>", "label": "<label>", "description": "<description>", "type": "<type>" }\'
```

## 备注

- validatePermissionFields 校验 group_id/group_name/label/type 非空、type 枚举、view 类型须有 route；code 另做非空校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rbac_permissions_create' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 更新权限元信息

`PUT /api/rbac/permissions/:code`

- 接口标识：`api_rbac_permissions_update`
- 分类：`cat_rbac`

## 用途

更新指定权限码的元信息

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rbac/permissions` → `rbac:permissions:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:code` | 权限码，需 URL 编码，服务端 decodeURIComponent 解码；权限码不可修改 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `group_id` | `string` | 是 | 分组标识，trim 后不能为空 |
| `group_name` | `string` | 是 | 分组显示名称，trim 后不能为空 |
| `label` | `string` | 是 | 权限显示名称，trim 后不能为空 |
| `description` | `string` | 否 | 权限描述，trim，默认空串 |
| `type` | `string` | 是 | 权限类型，必须是 \'view\' 或 \'edit\' |
| `route` | `string` | 否 | 路由地址；type=\'view\' 时必填并写入，type=\'edit\' 时置为 undefined |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：permission（更新后的权限元信息对象）

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/rbac/permissions/<code>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "group_id": "<group_id>", "group_name": "<group_name>", "label": "<label>", "description": "<description>", "type": "<type>", "route": "<route>" }\'
```

## 备注

- body 同样 cast 为 PermissionBody，但 code 取自路径参数、不从 body 读取；调用 validatePermissionFields 做同上校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rbac_permissions_update' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 申请权限

`POST /api/permission-apply/apply`

- 接口标识：`api_permission_apply`
- 分类：`cat_rbac`

## 用途

用户提交权限申请，发送审批邮件给管理员

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `fromPath` | `string` | 是 | 申请人希望访问的页面路径（ApplyPermissionBody.fromPath），不能为空 |
| `reason` | `string` | 否 | 申请原因（ApplyPermissionBody.reason），可为空 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { requestId }：新建或已存在的待处理申请单 ID

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/permission-apply/apply\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "fromPath": "<fromPath>", "reason": "<reason>" }\'
```

## 备注

- 需 JWT 登录（申请人取 req.userEmail，未识别返回 401）；路由内 requirePermission(\'dashboard:view\')；fromPath 为空返回 400；同一邮箱 + 路径已有 pending 申请时去重；向管理员发送企微通知，批准链接带 id 与 APPROVE_TOKEN
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_permission_apply' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取审批信息

`GET /api/permission-apply/approve`

- 接口标识：`api_permission_approve_get`
- 分类：`cat_rbac`

## 用途

通过 token 获取待审批的权限申请信息（无需登录）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 是 | 申请单 ID（request_id），缺失返回 400 HTML |
| `token` | `string` | 否 | 批准令牌；配置环境变量 APPROVE_TOKEN 后必须与之相等，否则 403 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：直接返回 HTML 页面（批准成功页 / 已处理页 / 错误页），不是统一 JSON data

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/permission-apply/approve?id=<id>&token=<token>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 管理员点击企微通知中的批准链接；需 JWT 登录（server.ts 白名单不含此路径）；可选 APPROVE_TOKEN 二次校验；批准成功后发邮件并推送企微通知
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_permission_approve_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 拒绝申请

`POST /api/permission-apply/reject`

- 接口标识：`api_permission_reject`
- 分类：`cat_rbac`

## 用途

管理员拒绝权限申请

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 是 | 申请单 ID（RejectPermissionBody.id），不能为空 |
| `rejectReason` | `string` | 否 | 拒绝原因，写入前会 trim；缺省为空串 |
| `resolvedBy` | `string` | 否 | 操作人，默认 admin |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { id }：被拒绝的申请单 ID

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/permission-apply/reject\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "id": "<id>", "rejectReason": "<rejectReason>", "resolvedBy": "<resolvedBy>" }\'
```

## 备注

- 路由内 requirePermission(\'rbac:requests:edit\')；发送拒绝邮件
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_permission_reject' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取申请列表

`GET /api/permission-apply/list`

- 接口标识：`api_permission_list`
- 分类：`cat_rbac`

## 用途

获取所有权限申请记录列表（需管理员权限）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `status` | `string` | 否 | 按状态筛选：pending / approved / rejected / all，默认 all |
| `page` | `number` | 否 | 页码，默认 1 |
| `pageSize` | `number` | 否 | 每页条数，默认 20，最大 100 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { items, total, page, pageSize, pendingCount }：申请列表（最新在前）、总数、分页信息与待处理数量

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/permission-apply/list?status=<status>&page=<page>&pageSize=<pageSize>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 路由内 requirePermission(\'rbac:requests:view\')；server.ts 挂载 /api/permission-apply 时未包裹 withPermission，鉴权级别在路由内逐接口配置
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_permission_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取提醒寄语列表

`GET /api/reminder-quotes`

- 接口标识：`api_reminder_quotes_list`
- 分类：`cat_reminder_quotes`

## 用途

获取所有提醒寄语条目（扁平化，按 bucket 展开）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/reminder-quotes` → `reminder-quotes:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：items（扁平化寄语条目 ReminderQuoteItem[]：id/bucket/content）、buckets（REMINDER_QUOTES_BUCKETS 常量）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/reminder-quotes\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 无请求参数
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_reminder_quotes_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 创建提醒寄语

`POST /api/reminder-quotes`

- 接口标识：`api_reminder_quotes_create`
- 分类：`cat_reminder_quotes`

## 用途

向指定 bucket 添加新的提醒寄语条目

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/reminder-quotes` → `reminder-quotes:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `bucket` | `string` | 是 | 所属桶 ReminderQuotesBucket，须通过 isValidReminderBucket 白名单校验 |
| `content` | `string` | 是 | 寄语内容，trim 后不能为空 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：item（新建条目 { id, bucket, content }，id 由 genId 生成形如 bucket::时间戳_随机串）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/reminder-quotes\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "bucket": "<bucket>", "content": "<content>" }\'
```

## 备注

- bucket 非法返回 400 bucket 非法；content 为空返回 400 内容不能为空
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_reminder_quotes_create' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 更新提醒寄语

`PUT /api/reminder-quotes/:item_key`

- 接口标识：`api_reminder_quotes_update`
- 分类：`cat_reminder_quotes`

## 用途

更新指定 item_key 的提醒寄语条目

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/reminder-quotes` → `reminder-quotes:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `bucket` | `string` | 否 | 新桶，缺省沿用原值，须通过 isValidReminderBucket 校验 |
| `content` | `string` | 否 | 新内容，缺省沿用原值，trim 后不能为空 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：item（更新后的条目）

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/reminder-quotes/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "bucket": "<bucket>", "content": "<content>" }\'
```

## 备注

- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_reminder_quotes_update' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除提醒寄语

`DELETE /api/reminder-quotes/:item_key`

- 接口标识：`api_reminder_quotes_delete`
- 分类：`cat_reminder_quotes`

## 用途

删除指定 item_key 的提醒寄语条目

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/reminder-quotes` → `reminder-quotes:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：空对象 {}（消息：删除成功）

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/reminder-quotes/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_reminder_quotes_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取规则列表

`GET /api/rules`

- 接口标识：`api_rules_list`
- 分类：`cat_rules`

## 用途

获取所有自定义提醒规则列表

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rules` → `rules:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：rules（自定义规则列表 Rule[]）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/rules\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 无请求参数
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rules_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 创建规则

`POST /api/rules`

- 接口标识：`api_rules_create`
- 分类：`cat_rules`

## 用途

创建新的自定义提醒规则

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rules` → `rules:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 规则名称 |
| `type` | `string` | 是 | 规则类型，须在 VALID_TYPES（date/weekday/lunar_date/countdown/monthly/daily/workday）内 |
| `condition` | `string` | 否 | 触发条件；除 daily、workday 之外的类型必填 |
| `time` | `string` | 否 | 触发时间，默认 \'09:00\' |
| `message` | `string` | 否 | 自定义消息内容；custom_content===true 时必填 |
| `template_id` | `string` | 否 | 消息模板 ID；未开启自定义内容时必填 |
| `custom_content` | `boolean` | 否 | 是否自定义内容（默认 false），决定 message 与 template_id 二选一互斥 |
| `enabled` | `boolean` | 否 | 是否启用，默认 true（enabled !== false） |
| `webhookIds` | `string[]` | 否 | 关联的 Webhook ID 列表，默认 [] |
| `output_mode` | `string` | 否 | 卡片技能输出形态 text/card（VALID_OUTPUT_MODES），非法值一律回落 \'text\' |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：rule（新建的规则对象 Rule）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/rules\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "name": "<name>", "type": "<type>", "condition": "<condition>", "time": "<time>", "message": "<message>", "template_id": "<template_id>" }\'
```

## 备注

- name、type 必填；内容与模板二选一；condition 仅 daily/workday 可省；id 由服务端生成 rule_${Date.now()}，created_at/updated_at/lastTriggeredAt 由服务端填充
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rules_create' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 更新规则

`PUT /api/rules/:item_key`

- 接口标识：`api_rules_update`
- 分类：`cat_rules`

## 用途

更新指定 item_key 的自定义规则

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rules` → `rules:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 否 | Rule 字段之一，但服务端强制以路径 id 覆盖，传入无效 |
| `name` | `string` | 否 | 规则名称 |
| `type` | `string` | 否 | 规则类型 |
| `condition` | `string` | 否 | 触发条件 |
| `time` | `string` | 否 | 触发时间 |
| `message` | `string` | 否 | 自定义消息内容 |
| `template_id` | `string` | 否 | 消息模板 ID |
| `enabled` | `boolean` | 否 | 是否启用 |
| `webhookIds` | `string[]` | 否 | 关联的 Webhook ID 列表 |
| `created_at` | `string` | 否 | 创建时间 |
| `updated_at` | `string` | 否 | 更新时间，但服务端强制覆盖为 formatDate() |
| `custom_content` | `boolean` | 否 | 是否自定义内容 |
| `lastTriggeredAt` | `string` | 否 | 上次触发时间 |
| `output_mode` | `string` | 否 | 输出形态 text/card |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：rule（更新后的规则对象 Rule）

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/rules/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "id": "<id>", "name": "<name>", "type": "<type>", "condition": "<condition>", "time": "<time>", "message": "<message>" }\'
```

## 备注

- body cast 为 Partial<Rule>，可传 Rule 类型任意字段子集，服务端以原规则 spread 合并；custom_content 为真时清空 template_id、否则清空 message；id 与 updated_at 由服务端覆盖
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rules_update' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除规则

`DELETE /api/rules/:item_key`

- 接口标识：`api_rules_delete`
- 分类：`cat_rules`

## 用途

删除指定 item_key 的自定义规则

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rules` → `rules:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：空对象 {}（消息：规则已删除）

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/rules/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rules_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 规则排序

`PUT /api/rules/order`

- 接口标识：`api_rules_order`
- 分类：`cat_rules`

## 用途

批量更新自定义规则的显示顺序（拖拽排序）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rules` → `rules:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `ids` | `string[]` | 是 | 按目标顺序排列的规则 ID 列表，必须是字符串数组（每项 typeof 为 string） |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：rules（重排后的完整规则列表）

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/rules/order\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "ids": "<ids>" }\'
```

## 备注

- 必须注册在 PUT /:id 之前，否则 order 会被当作规则 ID；未出现在 ids 中的规则追加到末尾不丢弃
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rules_order' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取系统状态

`GET /api/system`

- 接口标识：`api_system_get`
- 分类：`cat_system`

## 用途

获取守护进程状态、状态键数量、服务器时间及基础硬件信息

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/system` → `dashboard:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：系统状态快照（getSystemStatus 展开字段）：projectDir、daemonRunning、daemonPid、daemonStartTime、annualPid、cacheFiles、serverTime、hostname、osRelease、kernelVersion、cpuCores、memory、disk、systemUptime、nodeVersion

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/system\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- server.ts 挂载 /api/system 并经 withPermission 权限映射；需 JWT 登录
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_system_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 启动守护进程

`POST /api/daemon/start`

- 接口标识：`api_daemon_start`
- 分类：`cat_system`

## 用途

启动 reminder_daemon 守护进程

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/daemon` → `daemon:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ stdout, stderr } 脚本输出，message「守护进程已启动」

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/daemon/start\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ ... }\'
```

## 备注

- 固定脚本白名单：仅执行 scripts/daemon.sh（DAEMON_SCRIPT 常量），action 由路径固定为 start，不接受请求传入的任意脚本或参数；ACTION_TIMEOUT.start = 15000ms；脚本不存在返回 404；经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_daemon_start' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 停止守护进程

`POST /api/daemon/stop`

- 接口标识：`api_daemon_stop`
- 分类：`cat_system`

## 用途

停止 reminder_daemon 守护进程

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/daemon` → `daemon:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ stdout, stderr } 脚本输出，message「守护进程已停止」

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/daemon/stop\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ ... }\'
```

## 备注

- 固定脚本 scripts/daemon.sh，action 固定为 stop，无请求参数；ACTION_TIMEOUT.stop = 10000ms；脚本不存在返回 404；经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_daemon_stop' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 重启守护进程

`POST /api/daemon/restart`

- 接口标识：`api_daemon_restart`
- 分类：`cat_system`

## 用途

重启 reminder_daemon 守护进程

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/daemon` → `daemon:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：{ stdout, stderr } 脚本输出，message「守护进程已重启」

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/daemon/restart\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ ... }\'
```

## 备注

- 固定脚本 scripts/daemon.sh，action 固定为 restart，无请求参数；ACTION_TIMEOUT.restart = 45000ms（需依次停/启 daemon 与 annual）；脚本不存在返回 404；经 withPermission 校验
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_daemon_restart' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取 Launcher 状态

`GET /api/launcher/status`

- 接口标识：`api_launcher_status`
- 分类：`cat_system`

## 用途

获取 Web 服务 Launcher 的运行状态及 Pitem_key

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/launcher` → `web-service:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { running, pid }：Web 服务（9527 端口）是否有进程监听及其 PID

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/launcher/status\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 通过 lsof 检查端口；需 JWT 并经 withPermission 权限映射
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_launcher_status' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 启动 Launcher

`POST /api/launcher/start`

- 接口标识：`api_launcher_start`
- 分类：`cat_system`

## 用途

启动 Web 服务 Launcher 进程

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/launcher` → `web-service:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data 由 startWebServiceByLauncher 内部写入：走 start_web.sh 时为 { stdout, stderr }，Node 方式启动成功时为 { pid }；启动脚本不存在返回 404

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/launcher/start\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ ... }\'
```

## 备注

- 启动 Web 服务；代码中未读取任何请求参数
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_launcher_start' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取首页首屏聚合数据

`GET /api/bootstrap`

- 接口标识：`api_bootstrap_get`
- 分类：`cat_system`

## 用途

合并首屏状态、规则、日志来源与跨页共享的表单字典数据，并支持按 only 拉取页面专属数据块，按权限逐块裁剪

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记该路径前缀：走全局 JWT 或路由内权限校验，具体见 `web/routes/*.ts`。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `only` | `string` | 否 | 逗号分隔的数据块白名单，仅支持 system、webService、rules、logs、config、webhooks、templates、playground、amapConfig、rbacRoles、apiCategories、apiItems；按逗号切分、trim、去重，含非法值或全空返回 400。缺省时下发首页 4 块 + 跨页共享的 playground/templates/webhooks 3 块 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：按当前用户权限裁剪的聚合数据，未授权的数据块不出现在响应中。各块沿用原接口权限码：system=dashboard:view、webService=web-service:view、rules=rules:view、logs=logs:view、config/webhooks=config:view、templates=templates:view、playground=playground:view、amapConfig=skill-map:view、rbacRoles=rbac:roles:view、apiCategories=api-category:view、apiItems=api-management:view

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/bootstrap?only=<only>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 首页首屏聚合；全局 JWT 中间件保证登录态，但不设整路由权限基线，各数据块按原接口权限码在 utils 内裁剪；only 用于状态轮询轻量复用与配置页 / 表单预览 / 接口管理等页面的按需首屏数据；单块读取失败只省略该块，由前端降级到原单接口
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_bootstrap_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取模板配置

`GET /api/templates`

- 接口标识：`api_templates_get`
- 分类：`cat_templates`

## 用途

获取所有消息模板配置对象

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/templates` → `templates:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data 为完整模板配置对象（readTemplates 结果，含 templates 映射与 placeholders 等字段）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/templates\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 需 JWT 并经 withPermission 权限映射
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_templates_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取模板原始 JSON

`GET /api/templates/raw`

- 接口标识：`api_templates_raw_get`
- 分类：`cat_templates`

## 用途

读取 message_templates.json 文件的完整原始字符串，供前端 JSON 编辑器展示

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/templates` → `templates:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { content }：message_templates.json 文件的完整原始 JSON 字符串，供前端 JSON 编辑器展示

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/templates/raw\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_templates_raw_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 保存模板原始 JSON

`PUT /api/templates/raw`

- 接口标识：`api_templates_raw_put`
- 分类：`cat_templates`

## 用途

将前端编辑器中的完整 JSON 字符串写回 message_templates.json 文件

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/templates` → `templates:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `content` | `string` | 是 | 完整的 JSON 字符串内容，不能为空 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = {}（空对象），消息 保存成功

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/templates/raw\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "content": "<content>" }\'
```

## 备注

- 内容为空返回 400；JSON 格式错误（SyntaxError）返回 400，缓存库写入失败返回 500
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_templates_raw_put' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 预览模板渲染结果

`POST /api/templates/preview`

- 接口标识：`api_templates_preview`
- 分类：`cat_templates`

## 用途

渲染指定消息类型的模板，返回预览内容

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/templates` → `templates:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `type` | `string` | 是 | 消息类型，与 style 一起定位模板；不能为空 |
| `style` | `string` | 是 | 消息风格，与 type 一起定位模板；不能为空 |
| `template` | `string` | 否 | 自定义模板内容（编辑器实时预览场景）；不传则从存储中读取 templates[type][style] |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { preview, unresolved }：渲染后的预览文本与未替换的占位符列表（无未替换时为 null）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/templates/preview\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "type": "<type>", "style": "<style>", "template": "<template>" }\'
```

## 备注

- 缺 type 或 style 返回 400；未传 template 且存储中取不到正文返回 404；自动从每日缓存读取真实数据填充占位符；只渲染 templates 里真实存在的正文，技能类模板无独立正文
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_templates_preview' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 上传文件

`POST /api/upload/file`

- 接口标识：`api_upload_file`
- 分类：`cat_upload`

## 用途

上传单个文件，保存到 public/uploads 目录，返回可访问的文件 URL

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/upload` → `upload:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：data = { url, name }：可访问的文件 URL（/uploads/<生成文件名>）与原始文件名

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/upload/file\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ ... }\'
```

## 备注

- 文件上传：请求体为 multipart/form-data，文件字段名必须为 file（handleFileUpload 内 upload.single(\'file\')），非 JSON body 字段；保存到 public/uploads 目录；单文件最大 10MB，超限返回 400；server.ts 挂载 /api/upload 并经 withPermission 权限映射
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_upload_file' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取 Web 服务状态

`GET /api/web-service/status`

- 接口标识：`api_web_service_status`
- 分类：`cat_web_service`

## 用途

获取 Web 服务的运行状态及 Pitem_key

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/web-service` → `web-service:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：WebServiceStatus 展开：running、pid、launcherPid

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/web-service/status\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 无请求参数
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_web_service_status' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 启动 Web 服务

`POST /api/web-service/start`

- 接口标识：`api_web_service_start`
- 分类：`cat_web_service`

## 用途

启动 Web 服务进程

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/web-service` → `web-service:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：start_web.sh 存在时 data 为 { stdout, stderr }；缺失时以 Node 拉起返回 { pid }

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/web-service/start\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ ... }\'
```

## 备注

- 无请求参数；启动 9527 Web 服务，委托 startWebService(res)
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_web_service_start' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 停止 Web 服务

`POST /api/web-service/stop`

- 接口标识：`api_web_service_stop`
- 分类：`cat_web_service`

## 用途

停止 Web 服务进程

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/web-service` → `web-service:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：start_web.sh 存在时 data 为 { stdout, stderr }；Node 兜底时为空对象 {}（先响应再延迟 kill）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/web-service/stop\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ ... }\'
```

## 备注

- 无请求参数；停止会杀掉 9527 自身，故先响应
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_web_service_stop' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取 Webhook 列表

`GET /api/webhooks`

- 接口标识：`api_webhooks_list`
- 分类：`cat_webhooks`

## 用途

获取所有 Webhook 列表（URL 中的 key 脱敏处理）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/webhooks` → `config:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：webhooks（脱敏后的列表，每项 id/name/url/style/created_at/updated_at；url 中 key= 的值只显示后 8 位）

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/webhooks\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 无请求参数；只输出规范字段，剔除历史残留
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_webhooks_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 创建 Webhook

`POST /api/webhooks`

- 接口标识：`api_webhooks_create`
- 分类：`cat_webhooks`

## 用途

创建新的企业微信机器人 Webhook

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/webhooks` → `webhook:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | Webhook 名称 |
| `url` | `string` | 是 | Webhook 地址 |
| `style` | `string` | 否 | 样式，默认空串 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：webhook（新建的 Webhook 对象，id=webhook_${Date.now()}，含 created_at/updated_at）

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/webhooks\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "name": "<name>", "url": "<url>", "style": "<style>" }\'
```

## 备注

- name、url 必填，否则 400 缺少必填字段：name, url
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_webhooks_create' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 更新 Webhook

`PUT /api/webhooks/:item_key`

- 接口标识：`api_webhooks_update`
- 分类：`cat_webhooks`

## 用途

更新指定 item_key 的 Webhook

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/webhooks` → `webhook:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 否 | 新名称，缺省沿用原值 |
| `url` | `string` | 否 | 新地址，缺省沿用原值；不允许含 * 的脱敏串 |
| `style` | `string` | 否 | 样式，缺省沿用原值 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：webhook（更新后的 Webhook 对象，updated_at 刷新）

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/webhooks/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{ "name": "<name>", "url": "<url>", "style": "<style>" }\'
```

## 备注

- url 含 * 时拒绝保存（防止把列表脱敏值写回）；id/created_at 沿用原值
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_webhooks_update' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除 Webhook

`DELETE /api/webhooks/:item_key`

- 接口标识：`api_webhooks_delete`
- 分类：`cat_webhooks`

## 用途

删除指定 item_key 的 Webhook

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/webhooks` → `webhook:edit`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 路径参数，调用时替换为实际值 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：空对象 {}（消息：Webhook 已删除）

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/webhooks/<item_key>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_webhooks_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

-- ── md 技能说明书系列接口（补齐 8 条空文档）──
-- 结构与上方种子一致，由 web/utils/api-management/doc-generator.ts 按接口元数据生成
UPDATE `hp_api_items` SET `doc_markdown` = '# 技能说明书列表

`GET /api/ai-skill-docs`

- 接口标识：`api_ai_skill_docs_list`
- 分类：`cat_ai_skill_docs`（技能说明书）
- 状态：已启用

## 用途

读取全部 md 技能文档（含停用项）与变更签名

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录 / 验证码 / Webhook 等公开端点除外）。
- `withPermission` 按 `hp_api_permissions` 的路径前缀映射校验，GET 方法取 `read_permission_code`。

## 路径参数

无

## 请求参数

### Query 参数

- 接口元数据未登记具体字段，如支持 query 参数请以后端路由实现为准。

### 请求体（application/json）

无（GET / DELETE 通常不发送请求体）

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": {}, "message": "" }
```

- `code`：0 表示成功，非 0 为业务错误码；`data` 为业务数据；`message` 为提示信息。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-skill-docs\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 本文档由「接口管理」页依据接口元数据自动生成；名称、方法、路径、描述、分类或启停状态变更时自动同步。
- 「接口管理」页为只读详情；改说明由贾维斯 `update_api_item_doc` 工具经审批写回，去掉自动标记后转由人工维护，后续不再随元数据自动覆盖。
- 最近同步：2026-11-29 00:00:00

<!-- api-doc:auto-generated -->
'
WHERE `item_key` = 'api_ai_skill_docs_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 技能说明书详情

`GET /api/ai-skill-docs/:name`

- 接口标识：`api_ai_skill_docs_detail`
- 分类：`cat_ai_skill_docs`（技能说明书）
- 状态：已启用

## 用途

按技能名读取单条文档全文与元数据

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录 / 验证码 / Webhook 等公开端点除外）。
- `withPermission` 按 `hp_api_permissions` 的路径前缀映射校验，GET 方法取 `read_permission_code`。

## 路径参数

| 参数 | 说明 |
| --- | --- |
| `:name` | 路径占位参数，具体含义以后端路由实现为准 |

## 请求参数

### Query 参数

- 接口元数据未登记具体字段，如支持 query 参数请以后端路由实现为准。

### 请求体（application/json）

无（GET / DELETE 通常不发送请求体）

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": {}, "message": "" }
```

- `code`：0 表示成功，非 0 为业务错误码；`data` 为业务数据；`message` 为提示信息。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-skill-docs/:name\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 本文档由「接口管理」页依据接口元数据自动生成；名称、方法、路径、描述、分类或启停状态变更时自动同步。
- 「接口管理」页为只读详情；改说明由贾维斯 `update_api_item_doc` 工具经审批写回，去掉自动标记后转由人工维护，后续不再随元数据自动覆盖。
- 最近同步：2026-11-29 00:00:00

<!-- api-doc:auto-generated -->
'
WHERE `item_key` = 'api_ai_skill_docs_detail' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 新建技能说明书

`POST /api/ai-skill-docs`

- 接口标识：`api_ai_skill_docs_create`
- 分类：`cat_ai_skill_docs`（技能说明书）
- 状态：已启用

## 用途

校验并写入新技能，保存后立即刷新贾维斯内存快照

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录 / 验证码 / Webhook 等公开端点除外）。
- `withPermission` 按 `hp_api_permissions` 的路径前缀映射校验，POST 方法取 `write_permission_code`。

## 路径参数

无

## 请求参数

### Query 参数

- 接口元数据未登记具体字段，如支持 query 参数请以后端路由实现为准。

### 请求体（application/json）

- `Content-Type: application/json`；请求字段以后端路由的参数校验为准。

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": {}, "message": "" }
```

- `code`：0 表示成功，非 0 为业务错误码；`data` 为业务数据；`message` 为提示信息。

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-skill-docs\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{}\'
```

## 备注

- 本文档由「接口管理」页依据接口元数据自动生成；名称、方法、路径、描述、分类或启停状态变更时自动同步。
- 「接口管理」页为只读详情；改说明由贾维斯 `update_api_item_doc` 工具经审批写回，去掉自动标记后转由人工维护，后续不再随元数据自动覆盖。
- 最近同步：2026-11-29 00:00:00

<!-- api-doc:auto-generated -->
'
WHERE `item_key` = 'api_ai_skill_docs_create' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 编辑技能说明书

`PUT /api/ai-skill-docs/:name`

- 接口标识：`api_ai_skill_docs_update`
- 分类：`cat_ai_skill_docs`（技能说明书）
- 状态：已启用

## 用途

按技能名覆盖正文与元数据（技能名不可改），保存后立即生效

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录 / 验证码 / Webhook 等公开端点除外）。
- `withPermission` 按 `hp_api_permissions` 的路径前缀映射校验，PUT 方法取 `write_permission_code`。

## 路径参数

| 参数 | 说明 |
| --- | --- |
| `:name` | 路径占位参数，具体含义以后端路由实现为准 |

## 请求参数

### Query 参数

- 接口元数据未登记具体字段，如支持 query 参数请以后端路由实现为准。

### 请求体（application/json）

- `Content-Type: application/json`；请求字段以后端路由的参数校验为准。

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": {}, "message": "" }
```

- `code`：0 表示成功，非 0 为业务错误码；`data` 为业务数据；`message` 为提示信息。

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/ai-skill-docs/:name\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{}\'
```

## 备注

- 本文档由「接口管理」页依据接口元数据自动生成；名称、方法、路径、描述、分类或启停状态变更时自动同步。
- 「接口管理」页为只读详情；改说明由贾维斯 `update_api_item_doc` 工具经审批写回，去掉自动标记后转由人工维护，后续不再随元数据自动覆盖。
- 最近同步：2026-11-29 00:00:00

<!-- api-doc:auto-generated -->
'
WHERE `item_key` = 'api_ai_skill_docs_update' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除技能说明书

`DELETE /api/ai-skill-docs/:name`

- 接口标识：`api_ai_skill_docs_delete`
- 分类：`cat_ai_skill_docs`（技能说明书）
- 状态：已启用

## 用途

删除指定技能并刷新内存快照

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录 / 验证码 / Webhook 等公开端点除外）。
- `withPermission` 按 `hp_api_permissions` 的路径前缀映射校验，DELETE 方法取 `write_permission_code`。

## 路径参数

| 参数 | 说明 |
| --- | --- |
| `:name` | 路径占位参数，具体含义以后端路由实现为准 |

## 请求参数

### Query 参数

- 接口元数据未登记具体字段，如支持 query 参数请以后端路由实现为准。

### 请求体（application/json）

无（GET / DELETE 通常不发送请求体）

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": {}, "message": "" }
```

- `code`：0 表示成功，非 0 为业务错误码；`data` 为业务数据；`message` 为提示信息。

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/ai-skill-docs/:name\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 本文档由「接口管理」页依据接口元数据自动生成；名称、方法、路径、描述、分类或启停状态变更时自动同步。
- 「接口管理」页为只读详情；改说明由贾维斯 `update_api_item_doc` 工具经审批写回，去掉自动标记后转由人工维护，后续不再随元数据自动覆盖。
- 最近同步：2026-11-29 00:00:00

<!-- api-doc:auto-generated -->
'
WHERE `item_key` = 'api_ai_skill_docs_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 重载技能快照

`POST /api/ai-skill-docs/reload`

- 接口标识：`api_ai_skill_docs_reload`
- 分类：`cat_ai_skill_docs`（技能说明书）
- 状态：已启用

## 用途

外部直连改库后手动重载贾维斯内存快照

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录 / 验证码 / Webhook 等公开端点除外）。
- `withPermission` 按 `hp_api_permissions` 的路径前缀映射校验，POST 方法取 `write_permission_code`。

## 路径参数

无

## 请求参数

### Query 参数

- 接口元数据未登记具体字段，如支持 query 参数请以后端路由实现为准。

### 请求体（application/json）

- `Content-Type: application/json`；请求字段以后端路由的参数校验为准。

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": {}, "message": "" }
```

- `code`：0 表示成功，非 0 为业务错误码；`data` 为业务数据；`message` 为提示信息。

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-skill-docs/reload\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{}\'
```

## 备注

- 本文档由「接口管理」页依据接口元数据自动生成；名称、方法、路径、描述、分类或启停状态变更时自动同步。
- 「接口管理」页为只读详情；改说明由贾维斯 `update_api_item_doc` 工具经审批写回，去掉自动标记后转由人工维护，后续不再随元数据自动覆盖。
- 最近同步：2026-11-29 00:00:00

<!-- api-doc:auto-generated -->
'
WHERE `item_key` = 'api_ai_skill_docs_reload' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 技能表单下拉选项

`GET /api/ai-skill-docs/options`

- 接口标识：`api_ai_skill_docs_options`
- 分类：`cat_ai_skill_docs`（技能说明书）
- 状态：已启用

## 用途

从 hp_ai_skill_dict 读取副作用等级，从代码注册表读取工具清单

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录 / 验证码 / Webhook 等公开端点除外）。
- `withPermission` 按 `hp_api_permissions` 的路径前缀映射校验，GET 方法取 `read_permission_code`。

## 路径参数

无

## 请求参数

### Query 参数

- 接口元数据未登记具体字段，如支持 query 参数请以后端路由实现为准。

### 请求体（application/json）

无（GET / DELETE 通常不发送请求体）

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": {}, "message": "" }
```

- `code`：0 表示成功，非 0 为业务错误码；`data` 为业务数据；`message` 为提示信息。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-skill-docs/options\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 本文档由「接口管理」页依据接口元数据自动生成；名称、方法、路径、描述、分类或启停状态变更时自动同步。
- 「接口管理」页为只读详情；改说明由贾维斯 `update_api_item_doc` 工具经审批写回，去掉自动标记后转由人工维护，后续不再随元数据自动覆盖。
- 最近同步：2026-11-29 00:00:00

<!-- api-doc:auto-generated -->
'
WHERE `item_key` = 'api_ai_skill_docs_options' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

-- ── AI 生成接口使用说明接口文档（幂等补充）──
UPDATE `hp_api_items` SET `doc_markdown` = '# AI 生成接口使用说明

`POST /api/api-management/items/:item_key/generate-doc`

- 接口标识：`api_api_items_generate_doc`
- 分类：`cat_api_management`（接口管理）
- 状态：已启用

## 用途

依据接口元数据与后端源码由 LLM 生成使用说明，并写回 hp_api_items.doc_markdown

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录 / 验证码 / Webhook 等公开端点除外）。
- `withPermission` 按 `hp_api_permissions` 的路径前缀映射校验，POST 方法取 `write_permission_code`。

## 路径参数

| 参数 | 说明 |
| --- | --- |
| `:item_key` | 路径占位参数，具体含义以后端路由实现为准 |

## 请求参数

### Query 参数

- 接口元数据未登记具体字段，如支持 query 参数请以后端路由实现为准。

### 请求体（application/json）

- `Content-Type: application/json`；请求字段以后端路由的参数校验为准。

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": {}, "message": "" }
```

- `code`：0 表示成功，非 0 为业务错误码；`data` 为业务数据；`message` 为提示信息。

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/api-management/items/:item_key/generate-doc\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{}\'
```

## 备注

- 本文档由「接口管理」页依据接口元数据自动生成；名称、方法、路径、描述、分类或启停状态变更时自动同步。
- 「接口管理」页为只读详情；改说明由贾维斯 `update_api_item_doc` 工具经审批写回，去掉自动标记后转由人工维护，后续不再随元数据自动覆盖。
- 最近同步：2026-11-29 00:00:00

<!-- api-doc:auto-generated -->
'
WHERE `item_key` = 'api_api_items_generate_doc' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

-- ── 节日祝福语 AI 编写接口文档（幂等补充）──
UPDATE `hp_api_items` SET `doc_markdown` = '# AI 编写节日祝福语

`POST /api/greetings/ai-draft`

- 接口标识：`api_greetings_ai_draft`
- 分类：`cat_greetings`（节日祝福语）
- 状态：已启用

## 用途

依据分组、名称、现有正文与补充要求由 LLM 生成 Markdown 祝福语草稿，只返回给前端回填编辑表单，不写库；人工确认后由 `POST /api/greetings` 或 `PUT /api/greetings/:id` 保存。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`。
- `withPermission` 按 `hp_api_permissions` 的最长路径前缀匹配；本接口单独登记 `/api/greetings/ai-draft`，读写均要求 `greetings:ai-write`（`GREETINGS_AI_WRITE`），未授权返回 403。
- 保存草稿仍受 `greetings:edit` 控制，AI 编写权限不能替代编辑权限。

## 请求参数

### 请求体（application/json）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `group` | string | 必填，分组 `solar_terms` / `holidays` / `lunar_festivals` / `special_days` / `birthday` |
| `name` | string | 节日 / 场景名称，最长 100 字符 |
| `content` | string | 现有祝福语正文，用于润色，最长 16 KB |
| `instruction` | string | 补充要求（对象、风格、字数等），最长 500 字符 |
| `model` | string | 可选模型 ID，缺省使用系统默认模型 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { "draft": { "content": "## 节标题\n\n祝福语正文" } }, "message": "草稿已生成，确认后再保存" }
```

- `code`：0 表示成功，非 0 为业务错误码；`data.draft.content` 为 Markdown 草稿正文；`message` 为提示信息。

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/greetings/ai-draft\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{"group":"holidays","name":"元旦","instruction":"语气正式一些"}\'
```

## 备注

- 需在 `hp_permissions` / `hp_role_permissions` 中登记并授予 `greetings:ai-write`，否则前端不显示按钮且后端拒绝调用。
- 本文档由「接口管理」页依据接口元数据自动生成；名称、方法、路径、描述、分类或启停状态变更时自动同步。
- 「接口管理」页为只读详情；改说明由贾维斯 `update_api_item_doc` 工具经审批写回，去掉自动标记后转由人工维护，后续不再随元数据自动覆盖。
- 最近同步：2026-12-02 00:00:00

<!-- api-doc:auto-generated -->
'
WHERE `item_key` = 'api_greetings_ai_draft' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 删除执行失败的审批单

`DELETE /api/ai-chat/approvals/:id`

- 接口标识：`api_ai_chat_approval_delete`
- 分类：`cat_ai_chat`

## 用途

删除一张执行失败的副作用操作审批单（仅超级管理员，其他状态不可删除）

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/ai-chat` → `ai-chat:view`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。
- 路由内另需 `ai-approvals:edit` 权限且 `isAdminEmail` 为真，否则 403。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:id` | 审批单 ID |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：空对象；`message` 为「已删除」

## 错误码

- 403：无 `ai-approvals:edit` 权限或非超级管理员
- 404：审批单不存在
- 400：审批单不是 `failed` 状态（仅执行失败的审批单可删除）

## 调用示例

```bash
curl -X DELETE \'http://localhost:9527/api/ai-chat/approvals/<id>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- DELETE 带 `status = failed` 条件做二次校验，防止读到删除之间状态被改；删除不回写发起人会话
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_approval_delete' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

-- ── 长期记忆召回命中明细接口说明（幂等补充）──
UPDATE `hp_api_items` SET `doc_markdown` = '# 读取记忆召回命中明细

`GET /api/ai-memory/hits`

- 接口标识：`api_ai_memory_hits`
- 分类：`cat_ai_chat`

## 用途

按 memory_id 回溯该条记忆逐轮被注入 system prompt 的记录（会话、运行追踪、提问、得分、命中词元、入选原因与时间），只读、不递增命中次数。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`。
- 前缀 `/api/ai-memory` → `ai-memory:view`（GET 取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。
- 默认只查当前登录用户的记忆，仅超级管理员可通过 `user` 指定他人。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `memory_id` | `string` | 是 | 记忆 ID，trim 后为空返回 400「memory_id 不能为空」 |
| `user` | `string` | 否 | 目标用户邮箱，指定他人需超管身份 |
| `limit` | `number` | 否 | 最多返回条数，夹紧到 1~100，默认 50 |

## 响应

统一由 `returnResponse` 包装：`{ "code": 0, "data": { "hits": [...] }, "message": "" }`。

每条 hit 含 `id`、`memory_id`、`user`、`conversation_id`、`run_id`、`query`、`score`、`matched`、`reason`（relevance / fallback / heat）、`hit_at`，按 `hit_at` 倒序。

## 备注

- 明细由 `pickMemoryForPrompt` 在注入时写入 `hp_ai_memory_hits`；写失败只告警、不阻断对话。
- `run_id` 与主会话 `hp_ai_run_traces.run_id` 一致，巡检 / 子 Agent 等未提前生成 runId 的调用留空。
- 本文档依据 `web/routes/ai-memory.ts` 与 `web/utils/ai-chat/memory-hits.ts` 整理。
'
WHERE `item_key` = 'api_ai_memory_hits' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

-- ── 接口使用说明补全（幂等补充：此前留空的 19 条登记，按 item_key 只填空文档）──
-- 与上文同口径：仅当 doc_markdown 为 NULL 或空串时写入，不覆盖管理页上人工编辑过的内容。
-- 分类为 cat_messages 的 api_support_history 由 51 号种子建条目，其说明补种在 sql/messaging/51_realtime.sql 末尾。

UPDATE `hp_api_items` SET `doc_markdown` = '# 读取皮肤配置

`GET /api/ai-chat/skin`

- 接口标识：`api_ai_chat_skin_get`
- 分类：`cat_ai_chat`

## 用途

读取当前登录用户的贾维斯皮肤配置：预设 ID 与自定义背景图短地址，按 JWT 用户隔离。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 最长前缀 `/api/ai-chat` → `ai-chat:view`（GET 取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。
- 按 `req.userEmail` 隔离；未识别用户返回 401「未识别到用户身份」。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ skin }`，含 `skinId`（预设 ID）与 `backgroundUrl`（`/card-images/...` 短地址，空串表示未设置）。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-chat/skin\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 配置存 `hp_ai_chat_skins`（一个用户一行）；无记录、预设已停用或读库异常时降级为默认皮肤 `{ skinId: "default", backgroundUrl: "" }`。
- 历史 data URL 形态的 `backgroundUrl` 仍放行读取（前端有 Blob 兼容逻辑），新写入只接受站内短地址。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_skin_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 保存皮肤配置

`PUT /api/ai-chat/skin`

- 接口标识：`api_ai_chat_skin_save`
- 分类：`cat_ai_chat`

## 用途

按当前登录用户 UPSERT 贾维斯皮肤配置；预设 ID 查库校验，背景图只写短地址（图片本体存 `hp_card_images`）。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 最长前缀 `/api/ai-chat` → `ai-chat:view`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。
- 按 `req.userEmail` 隔离；未识别用户返回 401。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `skinId` | `string` | 是 | 必须命中 `hp_ai_chat_skin_presets` 中已启用的 `skin_key`，否则 400「skinId 不在已启用的皮肤预设中」 |
| `backgroundUrl` | `string` | 是 | 站内短地址 `/card-images/<asset>?v=<md5>`，空串表示清除自定义背景；长度上限 7MB 字符，非字符串或不合规返回 400 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ skin }`（保存后的 `skinId` / `backgroundUrl`），`message` 为「success」。

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/ai-chat/skin\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{"skinId":"aurora","backgroundUrl":""}\'
```

## 备注

- `/api/ai-chat/skin` 挂了 8mb 的 `express.json` 限制，用于兼容旧版图片本体；当前配置列只存短地址。
- 写库异常返回 500「皮肤保存失败，请稍后重试」；上传图片走 `POST /api/ai-chat/skin/background`。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_skin_save' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 上传皮肤背景图

`POST /api/ai-chat/skin/background`

- 接口标识：`api_ai_chat_skin_background_upload`
- 分类：`cat_ai_chat`

## 用途

上传贾维斯自定义皮肤背景图，图片本体写入 `hp_card_images` 并返回可随皮肤配置入库的站内短地址。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 最长前缀 `/api/ai-chat` → `ai-chat:view`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `file` | `file (multipart/form-data)` | 是 | multer `single(\'file\')` 要求字段名必须为 `file`；仅 JPG / PNG / WEBP / GIF，最大 5MB |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ url, name }`：`url` 为 `/card-images/...?v=<md5>` 短地址，`name` 为原文件名。

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-chat/skin/background\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -F \'file=@/path/to/bg.png\'
```

## 备注

- 不落磁盘：multer 内存暂存后按 MIME 与扩展名校验，再以 `saveCardImageBuffer` 入库；超限返回 400「图片大小超过限制（最大 5MB）」，缺文件返回 400「未收到文件，请确认字段名为 file」。
- 上传只返回短地址，需前端再调用 `PUT /api/ai-chat/skin` 把 `backgroundUrl` 写进皮肤配置；入库失败返回 500。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_skin_background_upload' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 读取皮肤预设

`GET /api/ai-chat/skin/presets`

- 接口标识：`api_ai_chat_skin_presets_list`
- 分类：`cat_ai_chat`

## 用途

列出数据库中已启用的贾维斯皮肤预设定义，供聊天抽屉的皮肤选择面板渲染。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 最长前缀 `/api/ai-chat` → `ai-chat:view`（GET 取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ presets }`：按 `sort_order, id` 升序的预设数组，每项含 `skinKey` / `labelZh` / `labelEn` / `swatch` / `bgImage` / `vars` / `sortOrder` / `enabled`。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-chat/skin/presets\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 数据源为 `hp_ai_chat_skin_presets`，只取 `enabled = 1`；表为空或读库失败时降级返回内置种子 `AI_CHAT_SKIN_PRESET_SEEDS`。
- `vars` 是 `--xxx` 形式的 CSS 变量字典，前端用于局部覆盖抽屉样式；预设的增删改走 `PUT /api/ai-chat/skin/presets/<key>`。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_skin_presets_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 新增/更新皮肤预设

`PUT /api/ai-chat/skin/presets/<key>`

- 接口标识：`api_ai_chat_skin_preset_save`
- 分类：`cat_ai_chat`

## 用途

按 `skin_key` UPSERT 一条皮肤预设定义；`enabled=0` 可作软删除，CSS 值与变量字典均做安全校验。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 最长前缀 `/api/ai-chat` → `ai-chat:view`（写方法取 write_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:key` | 皮肤 ID（`skin_key`），只允许字母、数字、下划线与连字符且不超过 32 字符，不合法返回 400 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `labelZh` | `string` | 是 | 中文名称，1~64 字符 |
| `labelEn` | `string` | 是 | 英文名称，1~64 字符 |
| `swatch` | `string` | 是 | 选择面板缩略图的 CSS 背景值，≤512 字符且不含引号/花括号/`url()` 等危险片段 |
| `bgImage` | `string` | 是 | 聊天窗口背景的 CSS 值，≤1024 字符，同样做安全校验 |
| `vars` | `object` | 否 | CSS 变量字典，只保留 `--xxx` 键与 ≤256 字符的安全字符串值 |
| `sortOrder` | `number` | 否 | 非负整数，缺省沿用旧值或排在末尾 |
| `enabled` | `boolean` | 否 | 是否启用，缺省沿用旧值或 true |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ preset }`（落库后的完整预设对象），`message` 为「success」。

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/ai-chat/skin/presets/<key>\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{"labelZh":"极光","labelEn":"Aurora","swatch":"linear-gradient(135deg, #4c1d95, #a78bfa)","bgImage":""}\'
```

## 备注

- 以 `skin_key` 为唯一键 UPSERT；未传的 `vars` / `sortOrder` / `enabled` 会沿用同 key 的旧值，`enabled=false` 等价于软删除。
- 路由先读含停用项的全量预设找旧值，再调用 `upsertAiChatSkinPreset` 写 `hp_ai_chat_skin_presets`；写库异常返回 500「皮肤预设保存失败，请稍后重试」。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_skin_preset_save' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 读取个人外观偏好

`GET /api/user-appearance`

- 接口标识：`api_user_appearance_get`
- 分类：`cat_config`

## 用途

读取当前登录用户的系统背景图遮挡层不透明度，按 JWT 用户隔离。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记 `/api/user-appearance` 前缀：不额外校验权限码，仅全局 JWT；未识别用户返回 401。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ result }`，含 `surfaceOpacity`（百分比整数，默认 86），`message` 为「success」。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/user-appearance\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 配置存 `hp_user_appearance`，一个用户一行；读库异常返回 500 并带出异常信息。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_user_appearance_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 保存个人外观偏好

`PUT /api/user-appearance`

- 接口标识：`api_user_appearance_set`
- 分类：`cat_config`

## 用途

保存当前登录用户的系统背景图遮挡层不透明度，无需额外权限码。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- `hp_api_permissions` 未登记 `/api/user-appearance` 前缀：不额外校验权限码，仅全局 JWT；未识别用户返回 401。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `surfaceOpacity` | `number` | 是 | 遮挡层不透明度，20–100 的整数；非法返回 400「遮挡层不透明度必须是 20–100 的整数」 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ result: { surfaceOpacity } }`（归一化后的值），`message` 为「保存成功」。

## 调用示例

```bash
curl -X PUT \'http://localhost:9527/api/user-appearance\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{"surfaceOpacity":86}\'
```

## 备注

- `normalizeSurfaceOpacity` 先夹紧/校验再 `upsertUserAppearance` 写 `hp_user_appearance`；PUT 不设权限码，登录用户即可改自己的偏好。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_user_appearance_set' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 权限码下拉选项

`GET /api/navigation/permission-codes`

- 接口标识：`api_navigation_permission_codes`
- 分类：`cat_config`

## 用途

从 `hp_permissions` 读取权限码与中文说明，供导航管理页配置页面所需权限码的下拉框使用。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/navigation` 已登记，但 GET 取 `read_permission_code` 为 `NULL`：不额外校验权限码，仅全局 JWT（避免依赖需要 RBAC 权限的元数据接口）。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ permissionCodes }`：`{ code, groupName, label }` 数组，`message` 为「success」。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/navigation/permission-codes\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 数据源是 `readPermissionMetas()` 返回的权限元信息，与 `GET /api/rbac/permissions` 同源但不要求 `rbac:permissions:view`。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_navigation_permission_codes' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 技能库清单

`GET /api/skill-store`

- 接口标识：`api_skill_store_list`
- 分类：`cat_ai_skill_docs`（技能说明书）

## 用途

读取全部技能说明书及其安装状态与快照签名；技能库与 `hp_ai_skill_docs` 共用一份数据，未启用的用户技能即「未安装模板」。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/skill-store` → `ai-skill-docs:view`（GET 取 read_permission_code），复用技能说明书权限码。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ items, total, installedCount, revision }`；每个 item 含 `name` / `description` / `effect` / `tools` / `content` / `parameters`（首个工具的参数 Schema）/ `version` / `author` / `isSystem` / `installed` / `builtin`。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/skill-store\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- `installed` 取自说明书行的 `enabled`；`version` 固定 1.0.0，`author` 按 `isSystem` 派生 system / web-admin。
- `revision` 由 `getAiSkillDocRevision()` 给出，前端用于判断贾维斯内存快照是否需要刷新。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_skill_store_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 安装技能

`POST /api/skill-store/install`

- 接口标识：`api_skill_store_install`
- 分类：`cat_ai_skill_docs`（技能说明书）

## 用途

启用指定技能说明书（`enabled=1`）并立即刷新贾维斯内存快照，下一次对话即生效。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/skill-store` → `ai-skill-docs:edit`（写方法取 write_permission_code），复用技能说明书权限码。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 技能名，非法返回 400「技能名不合法」 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ name, total }`（`total` 为刷新后生效的说明篇数），`message` 为「技能已安装并生效」。

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/skill-store/install\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{"name":"query_cache"}\'
```

## 备注

- `name` 须匹配 `^[a-z0-9][a-z0-9_-]{1,63}$`（小写字母/数字开头，长度 2~64）。
- 内置说明书（`is_system=1`）返回 400「该技能是内置说明书，不支持覆盖安装」；找不到返回 404「技能库里没有可安装的技能」。
- 不复制正文、不改工具定义；与 AI 工具严格模式的审批链路相互独立。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_skill_store_install' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 卸载技能

`POST /api/skill-store/uninstall`

- 接口标识：`api_skill_store_uninstall`
- 分类：`cat_ai_skill_docs`（技能说明书）

## 用途

停用指定用户技能说明书（正文保留可再次安装）并刷新贾维斯内存快照。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/skill-store` → `ai-skill-docs:edit`（写方法取 write_permission_code），复用技能说明书权限码。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 技能名，非法返回 400「技能名不合法」 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ name, total }`，`message` 为「技能已卸载」。

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/skill-store/uninstall\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{"name":"query_cache"}\'
```

## 备注

- `name` 须匹配 `^[a-z0-9][a-z0-9_-]{1,63}$`（小写字母/数字开头，长度 2~64）。
- 内置说明书返回 400「内置说明书不允许卸载」；找不到返回 404「未找到技能」。
- 卸载只切 `enabled`，`hp_ai_skill_docs` 里的正文不删除，重新 `/install` 即可恢复。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_skill_store_uninstall' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# AI 帮写技能说明

`POST /api/skill-store/ai-draft`

- 接口标识：`api_skill_store_ai_draft`
- 分类：`cat_ai_skill_docs`（技能说明书）

## 用途

依据技能的工具参数 Schema、现有说明与正文调用 LLM 生成 `description` / `content` 草稿，只返回给前端回填表单，不写库。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/skill-store` → `ai-skill-docs:edit`（写方法取 write_permission_code），复用技能说明书权限码。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 技能名，非法返回 400「技能名不合法」，不存在返回 404 |
| `description` | `string` | 否 | 现有一句话说明，截取 2000 字符；留空用库内值 |
| `content` | `string` | 否 | 现有说明书正文，截取 64KB；留空用库内值 |
| `instruction` | `string` | 否 | 补充要求，trim 后截取 500 字符 |
| `model` | `string` | 否 | 可选模型 ID，缺省走系统默认模型 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ name, draft }`，`draft` 含 `description`（三段式说明）与 `content`（Markdown 正文）；`message` 为「草稿已生成，确认后再保存」。

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/skill-store/ai-draft\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{"name":"query_cache","instruction":"补充参数边界说明"}\'
```

## 备注

- LLM 配置由 `validateLlmConfig` 校验，单次生成 90 秒超时；模型输出必须是含 `description` / `content` 的 JSON，解析失败返回 500。
- 草稿需人工确认后由 `POST /api/skill-store/update` 保存；本接口不会改动 `hp_ai_skill_docs`。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_skill_store_ai_draft' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 编辑技能说明

`POST /api/skill-store/update`

- 接口标识：`api_skill_store_update`
- 分类：`cat_ai_skill_docs`（技能说明书）

## 用途

只更新技能说明书的 `description` 与 `content` 两列，不改动工具定义依赖字段，并刷新说明书与工具 Schema 快照。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/skill-store` → `ai-skill-docs:edit`（写方法取 write_permission_code），复用技能说明书权限码。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 技能名，非法返回 400「技能名不合法」，不存在返回 404 |
| `description` | `string` | 是 | 一句话说明，trim 后非空且 ≤2000 字符 |
| `content` | `string` | 是 | Markdown 正文，统一换行符并 trim 后非空，UTF-8 ≤64KB |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ name, total }`，`message` 为「技能说明已更新并生效」。

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/skill-store/update\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{"name":"query_cache","description":"查询缓存数据。","content":"# query_cache"}\'
```

## 备注

- `description` 或 `content` 为空返回 400「说明与说明书正文不能为空」；超限分别返回 400 对应字数提示。
- 保存后并发执行 `refreshAiSkillDocs()` 与 `refreshToolSchemas()`；改名、工具定义、参数 Schema 不在本接口能力范围。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_skill_store_update' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 重载技能快照

`POST /api/skill-store/reload`

- 接口标识：`api_skill_store_reload`
- 分类：`cat_ai_skill_docs`（技能说明书）

## 用途

外部直连改库后手动重载贾维斯内存技能快照。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/skill-store` → `ai-skill-docs:edit`（写方法取 write_permission_code），复用技能说明书权限码。
- 复用技能说明书的编辑权限码，不设独立权限。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ total }`（重载后生效的说明篇数），`message` 为「技能快照已重载」。

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/skill-store/reload\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 无请求参数；用于直接改 `hp_ai_skill_docs` 后让进程内快照与库内一致，正常经技能库页操作无需调用。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_skill_store_reload' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 查询五级行政区划

`GET /api/city-areas`

- 接口标识：`api_city_areas_list`
- 分类：`cat_config`

## 用途

按 `parent` 返回直接子级，或按 `maxLevel` 返回前三级全量，供配置页天气城市五级联动使用。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/city-areas` → `config:view`（GET 取 read_permission_code），复用配置页查看权限。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `parent` | `string` | 否 | 上级行政区划代码，须为 0~12 位数字；不传或空串返回省级 |
| `maxLevel` | `number` | 否 | 1~3 的整数，一次返回层级 ≤ 该值的所有节点；与 `parent` 同时存在时优先 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ items }`：`CityArea[]`（`code` / `name` / `level` / `parentCode`），按 `code` 升序，`message` 为「success」。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/city-areas?parent=110000\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- `parent` 非法返回 400「parent 必须是数字行政区划代码」，`maxLevel` 非法返回 400「maxLevel 必须是 1~3 的整数」。
- 数据源 `hp_city_areas`，SQL `LIMIT 5000` 防止一次拉出 60 万村级节点；结果走 60 秒 TTL 的进程内查询缓存。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_city_areas_list' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 搜索五级行政区划

`GET /api/city-areas/search`

- 接口标识：`api_city_areas_search`
- 分类：`cat_config`

## 用途

按地名关键字模糊匹配五级节点，返回匹配项及省级到自身的完整链路，供配置页快速定位。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/city-areas` → `config:view`（GET 取 read_permission_code），复用配置页查看权限。

## 路径参数

无

## 请求参数

### Query 参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `keyword` | `string` | 是 | 地名关键字，trim 后 1~32 字符，为空或超长返回 400 |

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ items }`：`CityAreaSearchItem[]`，在 `CityArea` 基础上附 `path`（从一级到当前级的祖先节点，含自身，按 level 升序）。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/city-areas/search?keyword=朝阳\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- `LIKE` 查询转义 `%` / `_` / 反斜杠，避免通配符变成全表匹配；最多返回 30 条并按层级、代码排序。
- 祖先 `code` 由匹配节点按 2/4/6/9/12 位前缀推导后一次 `IN` 查询批量补全；结果同样走 60 秒 TTL 缓存。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_city_areas_search' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 获取规则今日推送内容

`GET /api/rules/<item_key>/push-content`

- 接口标识：`api_rules_today_push`
- 分类：`cat_rules`

## 用途

读取当天该规则最近一次实际推送的 Markdown 正文与时间，供规则详情页展示。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 前缀 `/api/rules` → `rules:view`（GET 取 read_permission_code）；由 `withPermission` 按 `hp_api_permissions` 校验。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:item_key` | 规则 ID（路由内为 `req.params.id`），不存在返回 404「规则不存在」 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ content, pushedAt }`：今日最近一次推送正文与 `YYYY-MM-DD HH:mm:ss` 时间；今日无推送时两者均为空串。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/rules/<item_key>/push-content\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 留档表 `hp_rule_push_logs` 只查当天，按 `rule_id` 精确匹配优先、其次规则名精确/包含匹配，取 `id` 最大的一条。
- 旧记录未写 `rule_id` 时按规则名称兜底；正文来自实际推送而非模板预览。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_rules_today_push' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 生成会话分享快照

`POST /api/ai-chat/shares`

- 接口标识：`api_ai_chat_share_create`
- 分类：`cat_ai_chat`

## 用途

把前端导出的会话 Markdown 正文存成只读快照，返回随机 token 与站内分享链接。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 最长前缀 `/api/ai-chat/shares` → `ai-chat:view`（POST 取 write_permission_code），优先于 `/api/ai-chat`。
- 按 `req.userEmail` 记录分享人；未识别用户返回 401「未识别到用户身份」。

## 路径参数

无

## 请求参数

### Query 参数

无

### 请求体（application/json）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `content` | `string` | 是 | 导出后的 Markdown 全文，trim 后非空且 ≤20 万字符；为空返回 400「分享内容不能为空」，超限返回 400「分享内容超过 20 万字符限制」 |
| `title` | `string` | 否 | 会话标题，trim 后截取前 120 字符 |

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ token, url, expires_at }`：`token` 为 32 位小写十六进制，`url` 为 `/share/<token>`，`expires_at` 为毫秒时间戳。

## 调用示例

```bash
curl -X POST \'http://localhost:9527/api/ai-chat/shares\' \\
  -H \'Authorization: Bearer <JWT>\' \\
  -H \'Content-Type: application/json\' \\
  -d \'{"title":"每日提醒方案","content":"# 每日提醒方案"}\'
```

## 备注

- `/api/ai-chat/shares` 挂 2mb 的 `express.json` 限制；token 由 `crypto.randomBytes(16)` 生成，唯一键冲突最多重试 3 次。
- 快照写入 `hp_ai_chat_shares`，有效期 30 天且不随原会话变化；`/share/<token>` 只读页需登录态，但不受页面权限码限制。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_share_create' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

UPDATE `hp_api_items` SET `doc_markdown` = '# 读取会话分享快照

`GET /api/ai-chat/shares/<token>`

- 接口标识：`api_ai_chat_share_get`
- 分类：`cat_ai_chat`

## 用途

按 token 读取未过期的分享快照（标题、正文、分享人、时间），供只读分享页渲染。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录/验证码/Webhook 等公开端点除外）。
- 最长前缀 `/api/ai-chat/shares` 的 `read_permission_code` 为 `NULL`：读快照只需登录态，不额外校验权限码。

## 路径参数

| 占位符 | 说明 |
| --- | --- |
| `:token` | 32 位小写十六进制 token，格式不符直接返回 404 |

## 请求参数

### Query 参数

无

### 请求体（application/json）

无

## 响应

统一由 `returnResponse` 包装：

```json
{ "code": 0, "data": { ... }, "message": "" }
```

- `data`：`{ share }`：`token` / `title` / `content` / `creator` / `created_at` / `expires_at`（时间戳为毫秒）。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/ai-chat/shares/<token>\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 只查 `expires_at > 当前时间` 的行；不存在或已过期统一返回 404「分享链接不存在或已过期」，顺带异步清理其它过期行。
- 读库异常返回 500「读取分享内容失败，请稍后重试」；分享快照为只读，不提供更新/删除接口。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_ai_chat_share_get' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

-- 「新建会话」改为优先复用空白对话：只替换旧说明，不覆盖管理页人工编辑过的正文
UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(
  REPLACE(`doc_markdown`,
    '为当前用户创建一个新的空会话，可选传入初始标题',
    '为当前用户创建空会话，可选传入初始标题；若已存在 0 条消息的空白对话，直接复用并返回该会话，不再新建'),
  '- `data`：data = { conversation }：新建的会话对象',
  '- `data`：data = { conversation }：新建或复用的会话对象')
WHERE `item_key` = 'api_ai_chat_conversation_create'
  AND `doc_markdown` LIKE '%为当前用户创建一个新的空会话%';

UPDATE `hp_api_items` SET `doc_markdown` = '# 生日列表农历换算预览

`GET /api/config/birthday-preview`

- 接口标识：`api_config_birthday_preview`
- 分类：`cat_config`

## 用途

按 `hp_env_config.BIRTHDAY_LIST` 里的 `lunar:MM-DD` 条目，复用 `scripts/date_utils.py`（lunar_python）算出当年对应的公历日期与距下次生日的天数，供配置页「生日列表」浏览态显示与公历条目一致的倒计时。

## 鉴权与权限

- 全局 JWT 中间件：请求头 `Authorization: Bearer <JWT>`（登录 / 验证码 / Webhook 等公开端点除外）。
- 前缀 `/api/config` → `config:view`（读方法取 read_permission_code）；由 `withPermission` 中间件按 `hp_api_permissions` 校验。

## 请求参数

无

## 响应

统一由 `returnResponse` 包装，`data.preview` 以 `姓名|lunar:MM-DD` 为键，值为 `{ solarDate, daysLeft }`（当年公历日期与剩余天数）。无农历条目、换算失败或 Python 依赖缺失时返回空对象，界面回退「农历，每年自动换算」说明，不影响配置页。

## 调用示例

```bash
curl -X GET \'http://localhost:9527/api/config/birthday-preview\' \\
  -H \'Authorization: Bearer <JWT>\'
```

## 备注

- 结果按 5 分钟缓存（cachedQuery），不每次刷新起 Python 进程。
- 只读、不写库、不推送；与生日提醒脚本共用同一套换算口径。
- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。
'
WHERE `item_key` = 'api_config_birthday_preview' AND (`doc_markdown` IS NULL OR `doc_markdown` = '');

-- 祝福语 CRUD 请求参数表补 date_rule 字段说明：幂等追加一行，不覆盖管理页人工编辑过的正文
UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(
  `doc_markdown`,
  '| `content` | `string` | 是 | 祝福语内容（支持 Markdown），不能为空 |',
  '| `content` | `string` | 是 | 祝福语内容（支持 Markdown），不能为空 |\n| `date_rule` | `string` | 否 | 节日日期规则（CreateGreetingBody.date_rule）：special_days 用公历 MM-DD、lunar_festivals 用农历 lunar:MM-DD；空串或不传表示不设日期，其它分组忽略；格式非法返回 400 |')
WHERE `item_key` = 'api_greetings_create'
  AND `doc_markdown` LIKE '%| `content` | `string` | 是 | 祝福语内容（支持 Markdown），不能为空 |%'
  AND `doc_markdown` NOT LIKE '%| `date_rule` |%';

UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(
  `doc_markdown`,
  '| `content` | `string` | 否 | 新内容，不传沿用原值 |',
  '| `content` | `string` | 否 | 新内容，不传沿用原值 |\n| `date_rule` | `string` | 否 | 节日日期规则（UpdateGreetingBody.date_rule）：格式同创建接口，空串表示清除，不传沿用原值；改到其它分组时留空；格式非法返回 400 |')
WHERE `item_key` = 'api_greetings_update'
  AND `doc_markdown` LIKE '%| `content` | `string` | 否 | 新内容，不传沿用原值 |%'
  AND `doc_markdown` NOT LIKE '%| `date_rule` |%';

-- 知识库管理页收敛为只读详情：同步 8 份接口使用说明（只命中旧措辞，幂等）
UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(`doc_markdown`, '- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理，可在「接口管理」页的编辑抽屉中直接修改。', '- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。')
WHERE `item_key` LIKE 'api_knowledge_base_%' AND `doc_markdown` LIKE '%可在「接口管理」页的编辑抽屉中直接修改。%';

UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(`doc_markdown`, '- 文档真源为数据库 hp_knowledge_docs；需 JWT 并经 withPermission 权限映射', '- 文档真源为数据库 hp_knowledge_docs；需 JWT 并经 withPermission 权限映射
- 管理页列表点击行打开只读详情抽屉，正文由 `GET /api/knowledge/docs/:name` 按文档路径读取后渲染 Markdown')
WHERE `item_key` = 'api_knowledge_base_overview' AND `doc_markdown` LIKE '%- 文档真源为数据库 hp_knowle%' AND `doc_markdown` NOT LIKE '%ame` 按文档路径读取后渲染 Markdown%';

UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(`doc_markdown`, '| `:name` | 路径参数，调用时替换为实际值 |', '| `:name` | 文档相对路径（如 `docs/00-导航.md`），调用时整体 URL 编码 |')
WHERE `item_key` = 'api_knowledge_base_get_doc' AND `doc_markdown` LIKE '%| `:name` | 路径参数，调用时%' AND `doc_markdown` NOT LIKE '%0-导航.md`），调用时整体 URL 编码 |%';

UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(`doc_markdown`, '- 文档不存在或路径不合法返回 404', '- 文档不存在或路径不合法返回 404
- `:name` 实际是文档相对路径（如 `docs/00-导航.md`），前端整体 encodeURIComponent 后传入；系统文档与可编辑文档均可读，详情抽屉用它取全文')
WHERE `item_key` = 'api_knowledge_base_get_doc' AND `doc_markdown` LIKE '%- 文档不存在或路径不合法返回 404%' AND `doc_markdown` NOT LIKE '%；系统文档与可编辑文档均可读，详情抽屉用它取全文%';

UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(`doc_markdown`, '在 knowledge 目录新建知识文档并触发索引失效', '在 hp_knowledge_docs 的 knowledge 分组新建文档并触发索引失效')
WHERE `item_key` = 'api_knowledge_base_create_doc' AND `doc_markdown` LIKE '%在 knowledge 目录新建知识文档%' AND `doc_markdown` NOT LIKE '% knowledge 分组新建文档并触发索引失效%';

UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(`doc_markdown`, '- 文档名不合法 / 内容为空 / 超过 2MB / 同名文档已存在均返回 400；成功后重置知识索引', '- 文档名不合法 / 内容为空 / 超过 2MB / 同名文档已存在均返回 400；成功后重置知识索引
- 知识库管理页已移除新建表单，正文新建由贾维斯 `manage_knowledge` 的 `action=create` 承接（严格模式走审批）；接口仍保留')
WHERE `item_key` = 'api_knowledge_base_create_doc' AND `doc_markdown` LIKE '%- 文档名不合法 / 内容为空 / 超过%' AND `doc_markdown` NOT LIKE '%reate` 承接（严格模式走审批）；接口仍保留%';

UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(`doc_markdown`, '| `:name` | 路径参数，调用时替换为实际值 |', '| `:name` | 文档相对路径（如 `docs/00-导航.md`），调用时整体 URL 编码 |')
WHERE `item_key` = 'api_knowledge_base_update_doc' AND `doc_markdown` LIKE '%| `:name` | 路径参数，调用时%' AND `doc_markdown` NOT LIKE '%0-导航.md`），调用时整体 URL 编码 |%';

UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(`doc_markdown`, '- 仅 is_system=0 的可编辑文档能更新；系统文档只读返回 403，提示先导入改为可编辑状态；文档不存在返回 404', '- 仅 is_system=0 的可编辑文档能更新；系统文档只读返回 403，提示先导入改为可编辑状态；文档不存在返回 404
- 管理页不再提供编辑抽屉，正文修改由贾维斯 `manage_knowledge` 的 `action=update` 承接（严格模式走审批）；接口仍保留')
WHERE `item_key` = 'api_knowledge_base_update_doc' AND `doc_markdown` LIKE '%- 仅 is_system=0 的可编辑%' AND `doc_markdown` NOT LIKE '%pdate` 承接（严格模式走审批）；接口仍保留%';

UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(`doc_markdown`, '| `:name` | 路径参数，调用时替换为实际值 |', '| `:name` | 文档相对路径（如 `docs/00-导航.md`），调用时整体 URL 编码 |')
WHERE `item_key` = 'api_knowledge_base_delete_doc' AND `doc_markdown` LIKE '%| `:name` | 路径参数，调用时%' AND `doc_markdown` NOT LIKE '%0-导航.md`），调用时整体 URL 编码 |%';

UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(`doc_markdown`, '- 系统文档只读，不可删除返回 403；文档不存在返回 404', '- 系统文档只读，不可删除返回 403；文档不存在返回 404
- 管理页仅对可编辑文档显示删除按钮（按 knowledge-base:edit 权限显隐）')
WHERE `item_key` = 'api_knowledge_base_delete_doc' AND `doc_markdown` LIKE '%- 系统文档只读，不可删除返回 403；%' AND `doc_markdown` NOT LIKE '%nowledge-base:edit 权限显隐）%';

-- 「接口管理」页收敛为只读详情：全量同步旧页脚措辞（只命中旧措辞，幂等）
UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(`doc_markdown`,
  '- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理，可在「接口管理」页的编辑抽屉中直接修改。',
  '- 本文档依据 `web/routes/*.ts` 的参数校验与 `web/types/*.ts` 类型定义整理；「接口管理」页为只读详情，改说明由贾维斯 `update_api_item_doc` 工具经审批写回。')
WHERE `doc_markdown` LIKE '%可在「接口管理」页的编辑抽屉中直接修改。%';

-- 自动文档备注里的「编辑抽屉」已下线：同步 9 份带自动标记的说明（只命中旧措辞，幂等）
UPDATE `hp_api_items`
SET `doc_markdown` = REPLACE(`doc_markdown`,
  '- 若在编辑抽屉中手工修改本文档，将转由人工维护，后续不再自动覆盖。',
  '- 「接口管理」页为只读详情；改说明由贾维斯 `update_api_item_doc` 工具经审批写回，去掉自动标记后转由人工维护，后续不再随元数据自动覆盖。')
WHERE `doc_markdown` LIKE '%若在编辑抽屉中手工修改本文档%';
