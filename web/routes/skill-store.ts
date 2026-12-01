/**
 * 技能库管理路由（列表 / 安装 / 卸载 / 发布 / 编辑说明 / AI 草稿 / 重载）
 * @description 技能库与 hp_ai_skill_docs 共用一份数据：未安装技能是 enabled=0 / is_system=0 的说明书行，
 *   安装 / 卸载只是切换 enabled，正文不再复制；内置说明书（is_system=1）可在「技能库」页编辑，但不能装卸。
 *   写操作完成后立即刷新贾维斯内存快照，下一次对话即生效；
 *   与 AI 工具的严格模式审批相互独立（AI 侧由 skill_store 工具自己把关）。
 */
import { Router } from 'express';
import type { Request, Response } from 'express';
import { getToolSchema, refreshToolSchemas } from '@/utils/ai-chat/tool-schemas';
import {
  returnResponse,
  ErrorCode,
  listAiSkillDocRows,
  getAiSkillDocRow,
  getAiSkillDocRevision,
  setAiSkillDocEnabled,
  updateAiSkillDocText,
  generateSkillDraft,
  refreshAiSkillDocs,
} from './utils';

const router = Router();

/** 技能名格式：小写字母 / 数字开头，仅含小写字母、数字、连字符与下划线 */
const NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{1,63}$/;

/** 说明书表不单独存版本 / 发布者，列表按来源派生这两个展示字段 */
const SKILL_VERSION = '1.0.0';
const SKILL_AUTHOR = { builtin: 'system', user: 'web-admin' } as const;

/**
 * 统一异常处理
 * @param {Response} res - Express 响应
 * @param {unknown} error - 捕获的异常
 * @returns {Response} 已写出的响应
 */
const handleError = (res: Response, error: unknown): Response => {
  const err = error as { code?: string; message?: string };
  if (err?.code === 'ER_DUP_ENTRY') {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '技能名已存在');
  }
  return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, err?.message ?? '数据库操作失败');
};

/**
 * 读取并校验请求体里的技能名
 * @param {unknown} raw - 请求体 name 字段
 * @returns {string} 规范化技能名；非法返回空串
 */
const normalizeName = (raw: unknown): string => {
  const name = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return NAME_PATTERN.test(name) ? name : '';
};

// 技能库清单：全部说明书就是全部技能，未启用的用户技能即「未安装模板」
router.get('/', async (_req: Request, res: Response) => {
  try {
    const docs = await listAiSkillDocRows();
    const items = docs.map((doc) => ({
      name: doc.name,
      description: doc.description,
      effect: doc.effect,
      tools: doc.tools,
      content: doc.content,
      parameters: getToolSchema(doc.tools[0]) ?? null,
      version: SKILL_VERSION,
      author: doc.isSystem ? SKILL_AUTHOR.builtin : SKILL_AUTHOR.user,
      isSystem: doc.isSystem,
      installed: doc.enabled,
      builtin: doc.isSystem,
    }));
    const revision = await getAiSkillDocRevision();
    return returnResponse(res, ErrorCode.SUCCESS, {
      items,
      total: items.length,
      installedCount: items.filter((item) => item.installed).length,
      revision,
    }, 'success');
  } catch (err) {
    return handleError(res, err);
  }
});

// 安装技能：启用该说明书（内置说明书不允许覆盖）
router.post('/install', async (req: Request, res: Response) => {
  const name = normalizeName(req.body?.name);
  if (!name) return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '技能名不合法');
  try {
    const doc = await getAiSkillDocRow(name);
    if (!doc) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, `技能库里没有可安装的技能「${name}」`);
    }
    if (doc.isSystem) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '该技能是内置说明书，不支持覆盖安装');
    }
    if (!doc.enabled) await setAiSkillDocEnabled(name, true);
    const total = await refreshAiSkillDocs();
    return returnResponse(res, ErrorCode.SUCCESS, { name, total }, '技能已安装并生效');
  } catch (err) {
    return handleError(res, err);
  }
});

// 卸载技能：停用该说明书，正文保留在库里可再次安装
router.post('/uninstall', async (req: Request, res: Response) => {
  const name = normalizeName(req.body?.name);
  if (!name) return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '技能名不合法');
  try {
    const doc = await getAiSkillDocRow(name);
    if (!doc) return returnResponse(res, ErrorCode.NOT_FOUND, {}, `未找到技能「${name}」`);
    if (doc.isSystem) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '内置说明书不允许卸载');
    }
    if (doc.enabled) await setAiSkillDocEnabled(name, false);
    const total = await refreshAiSkillDocs();
    return returnResponse(res, ErrorCode.SUCCESS, { name, total }, '技能已卸载');
  } catch (err) {
    return handleError(res, err);
  }
});

// 发布技能：说明书本身就是技能库条目，只做存在性确认，不再复制数据
router.post('/publish', async (req: Request, res: Response) => {
  const name = normalizeName(req.body?.name);
  if (!name) return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '技能名不合法');
  try {
    const doc = await getAiSkillDocRow(name);
    if (!doc) return returnResponse(res, ErrorCode.NOT_FOUND, {}, `未找到技能说明书「${name}」`);
    return returnResponse(res, ErrorCode.SUCCESS, { name }, '技能已在技能库中（说明书即技能库条目）');
  } catch (err) {
    return handleError(res, err);
  }
});

// AI 帮写：只生成 description / content 草稿返回给前端，不写库，人工确认后由 /update 保存
router.post('/ai-draft', async (req: Request, res: Response) => {
  const name = normalizeName(req.body?.name);
  if (!name) return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '技能名不合法');
  const description = typeof req.body?.description === 'string' ? req.body.description.slice(0, 2000) : '';
  const content = typeof req.body?.content === 'string' ? req.body.content.slice(0, 64 * 1024) : '';
  const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim().slice(0, 500) : '';
  const model = typeof req.body?.model === 'string' ? req.body.model.trim() : undefined;
  try {
    const doc = await getAiSkillDocRow(name);
    if (!doc) return returnResponse(res, ErrorCode.NOT_FOUND, {}, `未找到技能「${name}」`);
    const draft = await generateSkillDraft({
      name,
      description: description || doc.description,
      content: content || doc.content,
      tools: doc.tools,
      parameters: getToolSchema(doc.tools[0]) ?? null,
      instruction,
    }, model);
    return returnResponse(res, ErrorCode.SUCCESS, { name, draft }, '草稿已生成，确认后再保存');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI 帮写失败';
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, message);
  }
});

// 编辑技能说明：只改 description / content，不动工具定义依赖的任何字段
const MAX_EDIT_DESCRIPTION = 2000;
const MAX_EDIT_CONTENT_BYTES = 64 * 1024;
router.post('/update', async (req: Request, res: Response) => {
  const name = normalizeName(req.body?.name);
  if (!name) return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '技能名不合法');
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const content = typeof req.body?.content === 'string' ? req.body.content.replace(/\r\n/g, '\n').trim() : '';
  if (!description || !content) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '说明与说明书正文不能为空');
  }
  if (description.length > MAX_EDIT_DESCRIPTION) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, `说明不能超过 ${MAX_EDIT_DESCRIPTION} 字符`);
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_EDIT_CONTENT_BYTES) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, `说明书正文不能超过 ${MAX_EDIT_CONTENT_BYTES / 1024} KB`);
  }
  try {
    const doc = await getAiSkillDocRow(name);
    if (!doc) return returnResponse(res, ErrorCode.NOT_FOUND, {}, `未找到技能「${name}」`);
    await updateAiSkillDocText(name, description, content);
    const [total] = await Promise.all([refreshAiSkillDocs(), refreshToolSchemas()]);
    return returnResponse(res, ErrorCode.SUCCESS, { name, total }, '技能说明已更新并生效');
  } catch (err) {
    return handleError(res, err);
  }
});

// 手动重载内存快照（外部直连改库后使用）
router.post('/reload', async (_req: Request, res: Response) => {
  try {
    const total = await refreshAiSkillDocs();
    return returnResponse(res, ErrorCode.SUCCESS, { total }, '技能快照已重载');
  } catch (err) {
    return handleError(res, err);
  }
});

export default router;
