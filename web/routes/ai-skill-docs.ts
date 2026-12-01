/**
 * md 技能说明书管理路由
 * @description 数据库 `hp_ai_skill_docs` 为唯一真源；任何写操作完成后立即刷新内存快照，
 *   贾维斯下一次对话就用上新内容，不需要重启服务或重新发版
 */
import { Router } from 'express';
import type { Request, Response } from 'express';
import type { AiSkillDocOptions } from '@/types/ai-skill-meta';
import {
  returnResponse,
  ErrorCode,
  listAiSkillDocRows,
  getAiSkillDocRow,
  getAiSkillDocRevision,
  insertAiSkillDocRow,
  updateAiSkillDocRow,
  deleteAiSkillDocRow,
  validateAiSkillDocBody,
  refreshAiSkillDocs,
  getAiSkillDocOptions,
} from './utils';

const router = Router();

/**
 * 统一异常处理
 * @param {Response} res - Express 响应
 * @param {unknown} error - 捕获的异常
 * @returns {Response} 已写出的响应
 * @description 技能名重复转成 400，其余按 500 返回原始错误信息
 */
const handleError = (res: Response, error: unknown): Response => {
  const err = error as { code?: string; message?: string };
  if (err?.code === 'ER_DUP_ENTRY') {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '技能名已存在，请换一个名称或直接编辑该技能');
  }
  return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, err?.message ?? '数据库操作失败');
};

/**
 * 规范化路径参数中的技能名
 * @param {string} raw - 路径参数
 * @returns {string} 小写技能名
 */
const normalizeName = (raw: string): string => (raw ?? '').trim().toLowerCase();

// 技能文档列表（含停用项，供管理页展示）
// 一并返回表单下拉选项：避免管理页依赖第二次请求，列表能打开就一定能拿到下拉数据
router.get('/', async (_req: Request, res: Response) => {
  try {
    const emptyOptions: AiSkillDocOptions = {
      effects: [], tools: [],
      stats: { effects: 0, tools: 0 },
    };
    const [items, revision, options] = await Promise.all([
      listAiSkillDocRows(),
      getAiSkillDocRevision(),
      getAiSkillDocOptions().catch((err: unknown) => {
        console.warn('[ai-skill-docs] 下拉选项读取失败，列表仍正常返回：', (err as Error).message);
        return emptyOptions;
      }),
    ]);
    return returnResponse(res, ErrorCode.SUCCESS, { items, total: items.length, revision, options }, 'success');
  } catch (err) {
    return handleError(res, err);
  }
});

// 表单下拉选项（等级字典 / 贾维斯工具）：等级来自 hp_ai_skill_dict，工具来自代码注册表
// 必须注册在 /:name 之前，否则会被当成技能名解析
router.get('/options', async (_req: Request, res: Response) => {
  try {
    const options = await getAiSkillDocOptions();
    return returnResponse(res, ErrorCode.SUCCESS, { options }, 'success');
  } catch (err) {
    return handleError(res, err);
  }
});

// 单条技能详情
router.get('/:name', async (req: Request, res: Response) => {
  try {
    const doc = await getAiSkillDocRow(normalizeName(req.params.name));
    if (!doc) return returnResponse(res, ErrorCode.NOT_FOUND, {}, '技能不存在');
    return returnResponse(res, ErrorCode.SUCCESS, { doc }, 'success');
  } catch (err) {
    return handleError(res, err);
  }
});

// 新建技能
router.post('/', async (req: Request, res: Response) => {
  const validation = await validateAiSkillDocBody(req.body, { requireName: true });
  if (!validation.ok || !validation.value) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, validation.message);
  }
  try {
    const name = validation.value.name as string;
    await insertAiSkillDocRow(name, validation.value);
    const total = await refreshAiSkillDocs();
    return returnResponse(res, ErrorCode.SUCCESS, { name, total }, '技能已创建并生效');
  } catch (err) {
    return handleError(res, err);
  }
});

// 手动重载内存快照（外部直连数据库改过技能时用）
router.post('/reload', async (_req: Request, res: Response) => {
  try {
    const total = await refreshAiSkillDocs();
    return returnResponse(res, ErrorCode.SUCCESS, { total }, '技能快照已重载');
  } catch (err) {
    return handleError(res, err);
  }
});

// 编辑技能（技能名为业务主键，不允许改名）
router.put('/:name', async (req: Request, res: Response) => {
  const name = normalizeName(req.params.name);
  const validation = await validateAiSkillDocBody(req.body);
  if (!validation.ok || !validation.value) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, validation.message);
  }
  try {
    const updated = await updateAiSkillDocRow(name, validation.value);
    if (!updated) return returnResponse(res, ErrorCode.NOT_FOUND, {}, '技能不存在');
    const total = await refreshAiSkillDocs();
    return returnResponse(res, ErrorCode.SUCCESS, { name, total }, '技能已更新并生效');
  } catch (err) {
    return handleError(res, err);
  }
});

// 删除技能
router.delete('/:name', async (req: Request, res: Response) => {
  const name = normalizeName(req.params.name);
  try {
    const deleted = await deleteAiSkillDocRow(name);
    if (!deleted) return returnResponse(res, ErrorCode.NOT_FOUND, {}, '技能不存在');
    const total = await refreshAiSkillDocs();
    return returnResponse(res, ErrorCode.SUCCESS, { name, total }, '技能已删除并生效');
  } catch (err) {
    return handleError(res, err);
  }
});

export default router;
