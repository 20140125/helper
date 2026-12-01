import { Router } from 'express';
import type { Request, Response } from 'express';
import {
  returnResponse,
  ErrorCode,
  formatDate,
  readApiCategories,
  readApiItems,
  writeApiItems,
  updateApiItemDoc,
  executeProxyRequest,
  generateAiApiDoc,
  resolveDocOnCreate,
  resolveDocOnUpdate,
} from './utils';
import type {
  ApiItem,
  CreateApiItemBody,
  UpdateApiItemBody,
  GenerateApiDocBody,
  ExecuteApiBody,
} from '@/types/api-management';

const router = Router();

// ==============================
// API 条目 CRUD
// ==============================

/**
 * 获取所有 API 条目
 * @route GET /
 * @query category_id - 可选，按分类过滤
 */
router.get('/', async (req: Request, res: Response) => {
  const { category_id } = req.query as { category_id?: string };
  let items = await readApiItems();
  if (category_id) {
    items = items.filter((item) => item.category_id === category_id);
  }
  return returnResponse(res, ErrorCode.SUCCESS, { items } as Record<string, unknown>, '');
});

/**
 * AI 生成接口使用说明并写回数据库
 * @route POST /:id/generate-doc
 * @body {GenerateApiDocBody}
 * @description 依据接口元数据与后端源码由 LLM 生成 Markdown，直接更新 hp_api_items.doc_markdown
 */
router.post('/:id/generate-doc', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { overwrite = false, model } = (req.body ?? {}) as GenerateApiDocBody;
    const items = await readApiItems();
    const item = items.find((entry) => entry.item_key === id);
    if (!item) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, 'API 条目不存在');
    }
    if (item.doc_markdown.trim() && !overwrite) {
      return returnResponse(
        res,
        ErrorCode.BAD_REQUEST,
        { requiresOverwrite: true },
        '已有使用说明文档，请确认覆盖后再生成',
      );
    }
    const categories = await readApiCategories();
    const category = categories.find((c) => c.category_key === item.category_id);
    const now = formatDate();
    const doc = await generateAiApiDoc(item, category?.name ?? '', now, model);
    const updated = await updateApiItemDoc(id, doc, now);
    if (!updated) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, 'API 条目不存在');
    }
    const result: ApiItem = { ...item, doc_markdown: doc, updated_at: now };
    return returnResponse(res, ErrorCode.SUCCESS, { item: result } as Record<string, unknown>, 'AI 文档已生成并更新');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI 文档生成失败';
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, message);
  }
});

/**
 * 创建 API 条目
 * @route POST /
 * @body {CreateApiItemBody}
 */
router.post('/', async (req: Request, res: Response) => {
  const { category_id, name, method, path: apiPath, description = '', doc_markdown = '', enabled = true, item_key } = req.body as CreateApiItemBody;
  if (!category_id || !name?.trim() || !method || !apiPath?.trim() || !item_key) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '缺少必填字段：category_id、name、method、path、item_key');
  }
  const categories = await readApiCategories();
  const category = categories.find((c) => c.category_key === category_id);
  if (!category) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '指定的分类不存在');
  }
  const items = await readApiItems();
  const now = formatDate();
  const newItem: ApiItem = {
    item_key,
    category_id,
    name: name.trim(),
    method,
    path: apiPath.trim(),
    description,
    doc_markdown: '',
    enabled,
    created_at: now,
    updated_at: now,
  };
  newItem.doc_markdown = resolveDocOnCreate(doc_markdown, newItem, category.name, now);
  items.push(newItem);
  await writeApiItems(items);
  return returnResponse(res, ErrorCode.SUCCESS, { item: newItem } as Record<string, unknown>, '创建成功');
});

/**
 * 更新 API 条目
 * @route PUT /:id
 * @body {UpdateApiItemBody}
 */
router.put('/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const { category_id, name, method, path: apiPath, description, doc_markdown, enabled } = req.body as UpdateApiItemBody;
  const [categories, items] = await Promise.all([readApiCategories(), readApiItems()]);
  const index = items.findIndex((item) => item.item_key === id);
  if (index === -1) {
    return returnResponse(res, ErrorCode.NOT_FOUND, {}, 'API 条目不存在');
  }
  if (category_id !== undefined) {
    if (!categories.find((c) => c.category_key === category_id)) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '指定的分类不存在');
    }
    items[index].category_id = category_id;
  }
  if (name !== undefined) items[index].name = name.trim();
  if (method !== undefined) items[index].method = method;
  if (apiPath !== undefined) items[index].path = apiPath.trim();
  if (description !== undefined) items[index].description = description;
  if (enabled !== undefined) items[index].enabled = enabled;
  const now = formatDate();
  items[index].updated_at = now;
  // 文档随最新的接口元数据同步；人工/种子文档不会被覆盖
  const category = categories.find((c) => c.category_key === items[index].category_id);
  items[index].doc_markdown = resolveDocOnUpdate(
    items[index].doc_markdown,
    doc_markdown,
    items[index],
    category?.name ?? '',
    now,
  );
  await writeApiItems(items);
  return returnResponse(res, ErrorCode.SUCCESS, { item: items[index] } as Record<string, unknown>, '更新成功');
});

/**
 * 删除 API 条目
 * @route DELETE /:id
 */
router.delete('/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const items = await readApiItems();
  const index = items.findIndex((item) => item.item_key === id);
  if (index === -1) {
    return returnResponse(res, ErrorCode.NOT_FOUND, {}, 'API 条目不存在');
  }
  items.splice(index, 1);
  await writeApiItems(items);
  return returnResponse(res, ErrorCode.SUCCESS, {} as Record<string, unknown>, '删除成功');
});

// ==============================
// API 执行（代理请求）
// ==============================

/**
 * 执行 API 请求（服务端代理）
 * @route POST /execute
 * @body {ExecuteApiBody}
 * @description 代理执行用户指定的 HTTP 请求，返回响应状态码、响应头和响应体
 */
router.post('/execute', async (req: Request, res: Response) => {
  const payload = req.body as ExecuteApiBody;
  if (!payload.url?.trim()) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '缺少必填字段：url');
  }

  const result = await executeProxyRequest(payload);
  if ('error' in result) {
    const isBadUrl = result.error === 'URL 格式不正确';
    const code = isBadUrl ? ErrorCode.BAD_REQUEST : ErrorCode.INTERNAL_SERVER_ERROR;
    return returnResponse(res, code, {}, result.error);
  }

  return returnResponse(
    res,
    ErrorCode.SUCCESS,
    result as unknown as Record<string, unknown>,
    '',
  );
});

export default router;
