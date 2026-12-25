/**
 * 外部数据管理路由
 * @description 管理端按批次浏览 hp_external_batch / hp_external_item，并删除整批数据。
 *   只读接口由 CACHE_VIEW 保护，删除由 CACHE_EDIT 保护（server.ts 统一挂载）。
 */
import { Router } from 'express';
import type { Response } from 'express';
import {
  ErrorCode,
  returnResponse,
  listExternalBatches,
  listExternalItems,
  deleteExternalBatch,
  validateExternalBatchKey,
  validateExternalSlotDate,
} from './utils';

const router = Router();

/** 把异常转换成统一响应 */
const handleError = (res: Response, err: unknown) =>
  returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, (err as Error).message);

/** @route GET /batches 按 source / channel / slotDate / keyword 分页检索抓取批次 */
router.get('/batches', async (req, res) => {
  const { source, channel, slotDate, keyword, limit, offset } = req.query;
  const slotDateError = validateExternalSlotDate(typeof slotDate === 'string' ? slotDate : undefined);
  if (slotDateError) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, slotDateError);
  }
  try {
    const data = await listExternalBatches({
      source: typeof source === 'string' ? source : undefined,
      channel: typeof channel === 'string' ? channel : undefined,
      slotDate: typeof slotDate === 'string' ? slotDate : undefined,
      keyword: typeof keyword === 'string' ? keyword : undefined,
      limit: Number(limit) || undefined,
      offset: Number(offset) || undefined,
    });
    return returnResponse(res, ErrorCode.SUCCESS, {
      items: data.items,
      total: data.total,
      sources: data.sources,
      channels: data.channels,
    }, 'success');
  } catch (err) {
    return handleError(res, err);
  }
});

/** @route GET /items 按批次主键分页检索条目（source / channel / slot 必填） */
router.get('/items', async (req, res) => {
  const source = typeof req.query.source === 'string' ? req.query.source : undefined;
  const channel = typeof req.query.channel === 'string' ? req.query.channel : undefined;
  const slot = typeof req.query.slot === 'string' ? req.query.slot : undefined;
  const validationError = validateExternalBatchKey(source, channel, slot);
  if (validationError) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, validationError);
  }
  try {
    const data = await listExternalItems({
      source: String(source),
      channel: String(channel),
      slot: String(slot),
      keyword: typeof req.query.keyword === 'string' ? req.query.keyword : undefined,
      limit: Number(req.query.limit) || undefined,
      offset: Number(req.query.offset) || undefined,
    });
    return returnResponse(res, ErrorCode.SUCCESS, {
      items: data.items,
      total: data.total,
    }, 'success');
  } catch (err) {
    return handleError(res, err);
  }
});

/** @route DELETE /batch 事务内删除一个批次的条目与批次记录 */
router.delete('/batch', async (req, res) => {
  const source = typeof req.query.source === 'string' ? req.query.source : undefined;
  const channel = typeof req.query.channel === 'string' ? req.query.channel : undefined;
  const slot = typeof req.query.slot === 'string' ? req.query.slot : undefined;
  const validationError = validateExternalBatchKey(source, channel, slot);
  if (validationError) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, validationError);
  }
  try {
    const data = await deleteExternalBatch(String(source), String(channel), String(slot));
    return returnResponse(res, ErrorCode.SUCCESS, {
      affectedRows: data.affectedRows,
    }, 'success');
  } catch (err) {
    return handleError(res, err);
  }
});

export default router;
