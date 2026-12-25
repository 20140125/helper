import { Router, type Request, type Response } from 'express';
import { ErrorCode, listCityAreas, searchCityAreas, returnResponse } from './utils';
import type { CityAreaQuery } from '@/types/city-area';

const router = Router();

// ==============================
// GET /api/city-areas
// 查询五级行政区划数据（只读）
// ==============================

/**
 * GET /
 * @description 按 parent 返回直接子级，或按 maxLevel 返回前三级全量；两者同时存在时优先 maxLevel
 * @query {{ parent?: string; maxLevel?: number }} parent 为上级 code，maxLevel 仅支持 1~3
 * @returns {{ code: 0, data: { items: CityArea[] }, message: string }} 节点列表
 * @returns {{ code: 400, data: {}, message: string }} 参数不合法
 * @returns {{ code: 500, data: {}, message: string }} 查询失败
 */
router.get('/', async (req: Request, res: Response) => {
  const parent = typeof req.query.parent === 'string' ? req.query.parent : '';
  const rawMaxLevel = typeof req.query.maxLevel === 'string' ? Number(req.query.maxLevel) : undefined;
  if (!/^[0-9]{0,12}$/.test(parent)) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, 'parent 必须是数字行政区划代码');
  }
  if (rawMaxLevel !== undefined && (!Number.isInteger(rawMaxLevel) || rawMaxLevel < 1 || rawMaxLevel > 3)) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, 'maxLevel 必须是 1~3 的整数');
  }
  const query: CityAreaQuery = rawMaxLevel === undefined ? { parent } : { maxLevel: rawMaxLevel };
  try {
    const items = await listCityAreas(query);
    return returnResponse(res, ErrorCode.SUCCESS, { items }, 'success');
  } catch (err) {
    return returnResponse(
      res,
      ErrorCode.INTERNAL_SERVER_ERROR,
      {},
      err instanceof Error ? err.message : '查询行政区划数据失败',
    );
  }
});

// ==============================
// GET /api/city-areas/search
// 按地名模糊搜索并补全五级链路（只读）
// ==============================

/**
 * GET /search
 * @description 输入省 / 市 / 区县 / 乡镇街道 / 村居社区名称片段，返回最多 30 条匹配节点及其祖先链
 * @query {{ keyword: string }} 地名关键字（1~32 字符）
 * @returns {{ code: 0, data: { items: CityAreaSearchItem[] }, message: string }} 搜索结果
 * @returns {{ code: 400, data: {}, message: string }} 关键字为空或过长
 * @returns {{ code: 500, data: {}, message: string }} 查询失败
 */
router.get('/search', async (req: Request, res: Response) => {
  const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim() : '';
  if (!keyword || keyword.length > 32) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, 'keyword 必须是 1~32 字符的地名');
  }
  try {
    const items = await searchCityAreas(keyword);
    return returnResponse(res, ErrorCode.SUCCESS, { items }, 'success');
  } catch (err) {
    return returnResponse(
      res,
      ErrorCode.INTERNAL_SERVER_ERROR,
      {},
      err instanceof Error ? err.message : '搜索行政区划数据失败',
    );
  }
});

export default router;
