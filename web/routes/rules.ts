import { Router } from 'express';
import { readRules, writeRules, runScript, formatDate, returnResponse, ErrorCode } from './utils';
import { readTodayRulePush } from './utils';
import { isFeedbackVote, readRuleFeedback, saveRuleFeedback } from './utils';
import { Rule, CreateRuleBody, VALID_TYPES, VALID_OUTPUT_MODES } from '@/types/rule';

const router = Router();

/**
 * 获取所有自定义规则列表
 * @route GET /rules
 * @returns {{ ok: boolean, rules: Rule[] }} 规则列表
 */
router.get('/', async (_req, res) => {
  try {
    return returnResponse(res, ErrorCode.SUCCESS, { rules: await readRules() }, 'success');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, error instanceof Error ? error.message : '读取规则失败');
  }
});

/**
 * 创建新的自定义规则
 * @route POST /rules
 * @param {CreateRuleBody} req.body - 规则创建参数
 * @returns {{ ok: boolean, rule: Rule }} 创建成功的规则对象
 */
router.post('/', async (req, res) => {
  const {
    name,
    type,
    condition,
    time,
    message,
    template_id,
    custom_content,
    enabled,
    webhookIds,
    output_mode,
  } = req.body as CreateRuleBody;
  if (!name || !type) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '缺少必填字段：name, type');
  }
  if (!VALID_TYPES.includes(type as typeof VALID_TYPES[number])) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, `type 必须是以下之一: ${VALID_TYPES.join(', ')}`);
  }
  // 内容与模板二选一：自定义内容模式用 message；否则用 template_id
  const useCustom = custom_content === true;
  if (useCustom) {
    if (!message) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '缺少必填字段：message（已开启自定义内容）');
    }
  } else if (!template_id) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '缺少必填字段：template_id（未开启自定义内容时需选择模板）');
  }
  // daily / workday 类型无需 condition，其他类型必填
  const noConditionTypes = ['daily', 'workday'];
  if (!noConditionTypes.includes(type) && !condition) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '缺少必填字段：condition');
  }

  try {
    const rules = await readRules();
    const newRule: Rule = {
      id: `rule_${Date.now()}`,
      name,
      type,
      condition: condition ?? '',
      time: time ?? '09:00',
      message: useCustom ? (message ?? '') : '',
      template_id: useCustom ? '' : (template_id ?? ''),
      custom_content: useCustom,
      enabled: enabled !== false,
      webhookIds: webhookIds ?? [],
      created_at: formatDate(),
      updated_at: formatDate(),
      lastTriggeredAt: null,
      // 卡片技能默认发数据文本；非法值一律回落 text
      output_mode: VALID_OUTPUT_MODES.includes(output_mode as typeof VALID_OUTPUT_MODES[number])
        ? (output_mode as typeof VALID_OUTPUT_MODES[number])
        : 'text',
    };
    rules.push(newRule);
    await writeRules(rules);
    return returnResponse(res, ErrorCode.SUCCESS, { rule: newRule }, 'success');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, error instanceof Error ? error.message : '创建规则失败');
  }
});

/**
 * 批量更新规则显示顺序
 * @route PUT /rules/order
 * @param {string[]} req.body.ids - 按目标顺序排列的规则 ID 列表
 * @returns {{ ok: boolean, rules: Rule[] }} 重排后的完整规则列表
 * @description 拖拽排序后整体持久化（writeRules 按数组下标写 sort_order，读列表时按该列排序）；
 *              必须注册在 PUT /:id 之前，否则 order 会被当作规则 ID；
 *              未出现在 ids 中的规则（并发新增）追加到末尾，绝不丢弃
 */
router.put('/order', async (req, res) => {
  const { ids } = req.body as { ids?: unknown };
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, 'ids 必须是字符串数组');
  }
  try {
    const rules = await readRules();
    const remaining = new Map(rules.map((rule) => [rule.id, rule] as const));
    const ordered: Rule[] = [];
    for (const id of ids as string[]) {
      const rule = remaining.get(id);
      if (rule) {
        ordered.push(rule);
        remaining.delete(id);
      }
    }
    ordered.push(...remaining.values());
    await writeRules(ordered);
    return returnResponse(res, ErrorCode.SUCCESS, { rules: ordered }, 'success');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, error instanceof Error ? error.message : '更新规则顺序失败');
  }
});

/**
 * 更新指定规则
 * @route PUT /rules/:id
 * @param {string} req.params.id - 规则 ID
 * @param {Partial<Rule>} req.body - 需要更新的规则字段
 * @returns {{ ok: boolean, rule: Rule }} 更新后的规则对象
 */
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const rules = await readRules();
    const idx = rules.findIndex((r) => r.id === id);
    if (idx === -1) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '规则不存在');
    }
    const body = req.body as Partial<Rule>;
    if (body.type !== undefined && !VALID_TYPES.includes(body.type as typeof VALID_TYPES[number])) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, `type 必须是以下之一: ${VALID_TYPES.join(', ')}`);
    }
    // 自定义内容模式与模板互斥：开启时清空 template_id，否则清空 message
    if (body.custom_content) {
      body.template_id = '';
    } else {
      body.message = '';
    }
    const updated: Rule = {
      ...rules[idx],
      ...body,
      id,
      updated_at: formatDate(),
    };
    rules[idx] = updated;
    await writeRules(rules);
    return returnResponse(res, ErrorCode.SUCCESS, { rule: updated }, 'success');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, error instanceof Error ? error.message : '更新规则失败');
  }
});

/**
 * 删除指定规则
 * @route DELETE /rules/:id
 * @param {string} req.params.id - 规则 ID
 * @returns {{ ok: boolean, message: string }} 删除结果
 */
router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const rules = await readRules();
    const filtered = rules.filter((r) => r.id !== id);
    if (filtered.length === rules.length) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '规则不存在');
    }
    await writeRules(filtered);
    return returnResponse(res, ErrorCode.SUCCESS, {}, '规则已删除');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, error instanceof Error ? error.message : '删除规则失败');
  }
});

/**
 * 获取指定规则今日最近一次推送的正文
 * @route GET /rules/:id/push-content
 * @param {string} req.params.id - 规则 ID
 * @returns {{ code: number; data: { content: string; pushedAt: string } }} 今日推送正文与时间，无记录时均为空串
 * @description 从 hp_rule_push_logs 读当天留档；旧记录未写 rule_id 时按规则名称精确/包含匹配
 */
router.get('/:id/push-content', async (req, res) => {
  const { id } = req.params;
  try {
    const rules = await readRules();
    const rule = rules.find((r) => r.id === id);
    if (!rule) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '规则不存在');
    }
    const pushed = await readTodayRulePush(rule);
    return returnResponse(res, ErrorCode.SUCCESS, {
      content: pushed?.content ?? '',
      pushedAt: pushed?.pushedAt ?? '',
    }, 'success');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, (error as Error).message);
  }
});

/**
 * 预览规则按当天状态会推送的模板与正文
 * @route GET /rules/:id/preview
 * @param {string} req.params.id - 规则 ID
 * @returns {{ code: number; data: { templateId: string; content: string } }} 当天对应的模板 key 与渲染正文
 * @description 以 RULE_PREVIEW=1 跑一次规则委托链：脚本按当天状态判断模板但不发送、不留档；
 *              非触发日返回空 templateId / content，由前端显示「今日无需推送」
 */
router.get('/:id/preview', async (req, res) => {
  const { id } = req.params;
  try {
    const rules = await readRules();
    const rule = rules.find((r) => r.id === id);
    if (!rule) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '规则不存在');
    }
    const result = await runScript('scripts/custom_rules.sh', ['test', id], { RULE_PREVIEW: '1' });
    const marker = /^TEMPLATE_KEY=(\S+)$/m;
    const stdout = result.stdout ?? '';
    const templateId = marker.exec(stdout)?.[1] ?? '';
    // 去掉所有模板 key 标记行，正文保持脚本输出的原始换行（委托脚本可能输出多段）
    const content = stdout.replace(/^TEMPLATE_KEY=\S+\r?$\n?/gm, '').trim();
    return returnResponse(res, ErrorCode.SUCCESS, { templateId, content }, 'success');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, (error as Error).message);
  }
});

/**
 * 读取规则模板内容的反馈统计
 * @route GET /rules/:id/feedback
 * @param {string} req.params.id - 规则 ID
 * @returns {{ code: number; data: { useful: number; needsWork: number; myVote: string } }} 累计票数与本人当天投票
 * @description 供规则详情抽屉展示内容效果反馈，票数按规则累计
 */
router.get('/:id/feedback', async (req, res) => {
  const { id } = req.params;
  try {
    const rules = await readRules();
    if (!rules.some((r) => r.id === id)) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '规则不存在');
    }
    const stats = await readRuleFeedback(id, req.userEmail ?? '');
    return returnResponse(res, ErrorCode.SUCCESS, { ...stats }, 'success');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, (error as Error).message);
  }
});

/**
 * 提交规则模板内容反馈
 * @route POST /rules/:id/feedback
 * @param {string} req.params.id - 规则 ID
 * @param {{ vote: string; templateKey?: string }} req.body - 反馈取值与当天模板 key
 * @returns {{ code: number; data: { useful: number; needsWork: number; myVote: string } }} 写入后的最新统计
 * @description 每人每天对同一规则只保留一票，重复提交覆盖；模板 key 由预览接口给出
 */
router.post('/:id/feedback', async (req, res) => {
  const { id } = req.params;
  const { vote, templateKey } = req.body as { vote?: unknown; templateKey?: unknown };
  try {
    if (!isFeedbackVote(vote)) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '反馈取值无效');
    }
    const rules = await readRules();
    if (!rules.some((r) => r.id === id)) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '规则不存在');
    }
    const key = typeof templateKey === 'string' ? templateKey.slice(0, 64) : '';
    const stats = await saveRuleFeedback(id, key, vote, req.userEmail ?? '');
    return returnResponse(res, ErrorCode.SUCCESS, { ...stats }, 'success');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, (error as Error).message);
  }
});

/**
 * 立即测试执行指定规则（预览模式，不真发消息）
 * @route POST /rules/:id/test
 * @param {string} req.params.id - 规则 ID
 * @returns {{ ok: boolean, stdout: string, stderr: string }} 脚本执行结果
 */
router.post('/:id/test', async (req, res) => {
  const { id } = req.params;
  try {
    const rules = await readRules();
    const rule = rules.find((r) => r.id === id);
    if (!rule) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '规则不存在');
    }
    const result = await runScript('scripts/custom_rules.sh', ['test', id], { RULE_PREVIEW: '1' });
    return returnResponse(res, ErrorCode.SUCCESS, { stdout: result.stdout, stderr: result.stderr }, 'success');
  } catch (err) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, (err as Error).message);
  }
});

export default router;
