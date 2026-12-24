import { Router } from 'express';
import type { Request, Response } from 'express';
import {
  returnResponse,
  ErrorCode,
  listKnowledgeDocs,
  readDocRecord,
  readDocByPath,
  importSystemDoc,
  writeKnowledgeDoc,
  deleteKnowledgeDoc,
  normalizeDocName,
  getDocContentBytes,
  searchKnowledge,
  buildKnowledgeIndex,
  resetKnowledgeIndex,
  refreshKnowledgeDocs,
} from './utils';
import { KNOWLEDGE_MAX_DOC_BYTES, KNOWLEDGE_USER_DIR } from '@/types/knowledge';
import type {
  CreateKnowledgeDocBody,
  UpdateKnowledgeDocBody,
  SearchKnowledgeBody,
} from '@/types/knowledge';

const router = Router();

/** 把数据库异常转成 500 响应 */
const dbErrorResponse = (res: Response, error: unknown, fallback: string) =>
  returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, error instanceof Error ? error.message : fallback);

/**
 * 获取知识库概览（全部知识文档列表）
 * @route GET /
 */
router.get('/', async (_req: Request, res: Response) => {
  try {
    const docs = await listKnowledgeDocs();
    return returnResponse(res, ErrorCode.SUCCESS, { docs } as Record<string, unknown>, '');
  } catch (error) {
    return dbErrorResponse(res, error, '读取知识库概览失败');
  }
});

/**
 * 读取知识文档正文（系统文档与用户文档均可读）
 * @route GET /docs/:docPath
 */
router.get('/docs/:docPath', async (req: Request, res: Response) => {
  try {
    const content = await readDocByPath(req.params.docPath ?? '');
    if (content === null) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '文档不存在或路径不合法');
    }
    return returnResponse(res, ErrorCode.SUCCESS, { content } as Record<string, unknown>, '');
  } catch (error) {
    return dbErrorResponse(res, error, '读取知识文档失败');
  }
});

/**
 * 导入系统文档：原地改为可编辑状态
 * @route POST /docs/:docPath/import
 * @description 只更新 is_system 标志，不复制正文、不新增记录，重复导入不会产生重复数据
 */
router.post('/docs/:docPath/import', async (req: Request, res: Response) => {
  try {
    const doc = await importSystemDoc(req.params.docPath ?? '');
    if (!doc) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '导入失败：文档不存在或已是可编辑状态');
    }
    resetKnowledgeIndex();
    return returnResponse(res, ErrorCode.SUCCESS, { doc } as Record<string, unknown>, '已改为可编辑状态');
  } catch (error) {
    return dbErrorResponse(res, error, '导入知识文档失败');
  }
});

/**
 * 新建知识文档
 * @route POST /docs
 * @body {CreateKnowledgeDocBody}
 */
router.post('/docs', async (req: Request, res: Response) => {
  const { name, content } = (req.body ?? {}) as CreateKnowledgeDocBody;
  const safeName = normalizeDocName(name ?? '');
  if (!safeName) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '文档名不合法：仅支持中文、字母、数字、下划线与横线，不超过 80 字符');
  }
  if (typeof content !== 'string' || !content.trim()) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '文档内容不能为空');
  }
  if (getDocContentBytes(content) > KNOWLEDGE_MAX_DOC_BYTES) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '文档内容超过 2MB 限制');
  }
  try {
    const docPath = `${KNOWLEDGE_USER_DIR}/${safeName}.md`;
    if (readDocRecord(docPath) !== null) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, `文档已存在：${safeName}.md`);
    }

    await writeKnowledgeDoc(docPath, content);
    resetKnowledgeIndex();
    const doc = (await listKnowledgeDocs()).find((item) => item.path === docPath);
    return returnResponse(res, ErrorCode.SUCCESS, { doc } as Record<string, unknown>, '创建成功');
  } catch (error) {
    return dbErrorResponse(res, error, '创建知识文档失败');
  }
});

/**
 * 更新可编辑知识文档（只读系统文档拒绝修改）
 * @route PUT /docs/:docPath
 * @body {UpdateKnowledgeDocBody}
 */
router.put('/docs/:docPath', async (req: Request, res: Response) => {
  const docPath = req.params.docPath ?? '';
  const record = readDocRecord(docPath);
  if (record?.is_system === 1) {
    return returnResponse(res, ErrorCode.FORBIDDEN, {}, '系统文档为只读，请先导入改为可编辑状态再编辑');
  }
  const { content } = (req.body ?? {}) as UpdateKnowledgeDocBody;
  if (typeof content !== 'string' || !content.trim()) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '文档内容不能为空');
  }
  if (getDocContentBytes(content) > KNOWLEDGE_MAX_DOC_BYTES) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '文档内容超过 2MB 限制');
  }
  try {
    if (!record) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '文档不存在');
    }

    await writeKnowledgeDoc(docPath, content);
    resetKnowledgeIndex();
    const doc = (await listKnowledgeDocs()).find((item) => item.path === docPath);
    return returnResponse(res, ErrorCode.SUCCESS, { doc } as Record<string, unknown>, '更新成功');
  } catch (error) {
    return dbErrorResponse(res, error, '更新知识文档失败');
  }
});

/**
 * 删除可编辑知识文档（只读系统文档拒绝删除）
 * @route DELETE /docs/:docPath
 */
router.delete('/docs/:docPath', async (req: Request, res: Response) => {
  const docPath = req.params.docPath ?? '';
  if (readDocRecord(docPath)?.is_system === 1) {
    return returnResponse(res, ErrorCode.FORBIDDEN, {}, '系统文档为只读，不可删除');
  }
  try {
    if (!(await deleteKnowledgeDoc(docPath))) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '文档不存在');
    }
    resetKnowledgeIndex();
    return returnResponse(res, ErrorCode.SUCCESS, {} as Record<string, unknown>, '删除成功');
  } catch (error) {
    return dbErrorResponse(res, error, '删除知识文档失败');
  }
});

/**
 * 重建知识索引（刷新数据库快照并全量重建内存索引）
 * @route POST /reindex
 */
router.post('/reindex', async (_req: Request, res: Response) => {
  try {
    await refreshKnowledgeDocs();
    resetKnowledgeIndex();
    const chunks = await buildKnowledgeIndex();
    return returnResponse(
      res,
      ErrorCode.SUCCESS,
      { chunkCount: chunks.length, sources: new Set(chunks.map((c) => c.source)).size } as Record<string, unknown>,
      '索引已重建',
    );
  } catch (error) {
    return dbErrorResponse(res, error, '重建知识索引失败');
  }
});

/**
 * 检索测试（与贾维斯 query_knowledge 工具使用同一检索函数）
 * @route POST /search
 * @body {SearchKnowledgeBody}
 */
router.post('/search', async (req: Request, res: Response) => {
  const { query, top_k } = (req.body ?? {}) as SearchKnowledgeBody;
  if (typeof query !== 'string' || !query.trim()) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '检索关键词不能为空');
  }
  const rawTopK = Number(top_k);
  const topK = Number.isFinite(rawTopK) ? Math.min(Math.max(Math.floor(rawTopK), 1), 10) : 3;
  try {
    const hits = await searchKnowledge(query.trim(), topK);
    return returnResponse(res, ErrorCode.SUCCESS, { hits } as Record<string, unknown>, '');
  } catch (error) {
    return dbErrorResponse(res, error, '检索知识库失败');
  }
});

export default router;
