import { Router } from 'express';
import type { Request, Response } from 'express';
import {
  returnResponse,
  ErrorCode,
  GREETINGS_GROUPS,
  readGreetingsFile,
  writeGreetingsFile,
  flattenGreetings,
  rebuildGreetingsFile,
  generateGreetingDraft,
} from './utils';
import type {
  GreetingItem,
  GreetingsGroup,
  CreateGreetingBody,
  UpdateGreetingBody,
  GreetingAiDraftBody,
} from '@/types/greetings';

const router = Router();

const isValidGroup = (group: string): group is GreetingsGroup =>
  (GREETINGS_GROUPS as string[]).includes(group);

/** date_rule 格式：空串、公历 MM-DD 或农历 lunar:MM-DD */
const DATE_RULE_PATTERN = /^(\d{2}-\d{2}|lunar:\d{2}-\d{2})$/;

/** 校验 date_rule 入参，非法格式返回 400 */
const isValidDateRule = (value: unknown): boolean =>
  typeof value === 'string' && (value === '' || DATE_RULE_PATTERN.test(value));

/** 仅公历特殊日期 / 农历节日分组存日期规则，其余分组留空 */
const hasDateRule = (group: GreetingsGroup): boolean =>
  group === 'special_days' || group === 'lunar_festivals';

/** 为新条目生成唯一 ID */
const genId = (group: GreetingsGroup, name: string): string => {
  if (group === 'birthday') {
    return `birthday::${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }
  return `${group}::${name}`;
};

/**
 * 获取所有祝福语条目（扁平化）
 * @route GET /
 */
router.get('/', async (_req: Request, res: Response) => {
  try {
    const items = flattenGreetings(await readGreetingsFile());
    return returnResponse(res, ErrorCode.SUCCESS, { items } as Record<string, unknown>, '');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, error instanceof Error ? error.message : '读取祝福语失败');
  }
});

/**
 * 新建祝福语条目
 * @route POST /
 * @body {CreateGreetingBody}
 */
router.post('/', async (req: Request, res: Response) => {
  const { group, name = '', content, date_rule } = req.body as CreateGreetingBody;
  if (!group || !isValidGroup(group)) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '分组非法');
  }
  if (!content?.trim()) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '内容不能为空');
  }
  if (date_rule !== undefined && !isValidDateRule(date_rule)) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '日期规则非法');
  }
  if (group !== 'birthday' && !name.trim()) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '名称不能为空');
  }
  const nextDateRule = hasDateRule(group) ? (date_rule ?? '') : '';
  try {
    const file = await readGreetingsFile();
    // 命名型分组：重名则拒绝
    if (group !== 'birthday' && file[group][name]) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '同名条目已存在');
    }
    if (group === 'birthday') {
      file.birthday.templates.push(content);
    } else {
      file[group][name] = content;
      // 只改本条目的 date_rule，其余条目的日期规则原样保留
      if (!file.date_rules) file.date_rules = {};
      if (nextDateRule) file.date_rules[`${group}::${name}`] = nextDateRule;
      else delete file.date_rules[`${group}::${name}`];
    }
    await writeGreetingsFile(file);
    const newItem: GreetingItem = {
      id: genId(group, name),
      group,
      name: group === 'birthday' ? '' : name,
      content,
      date_rule: nextDateRule,
    };
    return returnResponse(res, ErrorCode.SUCCESS, { item: newItem } as Record<string, unknown>, '创建成功');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, error instanceof Error ? error.message : '创建祝福语失败');
  }
});

/**
 * AI 编写祝福语草稿
 * @route POST /ai-draft
 * @body {GreetingAiDraftBody}
 * @description 只生成草稿返回给前端、不写库，人工确认后由 POST / 或 PUT /:id 保存；
 *   本接口在 hp_api_permissions 中单独映射到 greetings:ai-write 权限
 */
router.post('/ai-draft', async (req: Request, res: Response) => {
  const { group, name, content, instruction, model } = req.body as GreetingAiDraftBody;
  if (!group || !isValidGroup(group)) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '分组非法');
  }
  const draftInput = {
    group,
    name: typeof name === 'string' ? name.trim().slice(0, 100) : '',
    content: typeof content === 'string' ? content.slice(0, 16 * 1024) : '',
    instruction: typeof instruction === 'string' ? instruction.trim().slice(0, 500) : '',
  };
  const draftModel = typeof model === 'string' ? model.trim() : undefined;
  try {
    const draft = await generateGreetingDraft(draftInput, draftModel);
    return returnResponse(res, ErrorCode.SUCCESS, { draft } as Record<string, unknown>, '草稿已生成，确认后再保存');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, error instanceof Error ? error.message : 'AI 编写失败');
  }
});

/**
 * 更新祝福语条目
 * @route PUT /:id
 * @body {UpdateGreetingBody}
 */
router.put('/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const { group, name, content, date_rule } = req.body as UpdateGreetingBody;
  if (date_rule !== undefined && !isValidDateRule(date_rule)) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '日期规则非法');
  }
  try {
    const file = await readGreetingsFile();
    const items = flattenGreetings(file);
    const target = items.find((i) => i.id === id);
    if (!target) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '条目不存在');
    }
    const nextGroup = group ?? target.group;
    const nextName = name ?? target.name;
    const nextContent = content ?? target.content;
    if (!isValidGroup(nextGroup)) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '分组非法');
    }
    if (nextGroup !== 'birthday' && !nextName.trim()) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '名称不能为空');
    }
    // 不传沿用原值；传空串清除；改到非日期分组时留空
    const nextDateRule = hasDateRule(nextGroup)
      ? (date_rule ?? target.date_rule ?? '')
      : '';
    // 用"先剔除旧条目 → 写入新条目"的方式处理（顺便支持改名 / 改组）
    const remaining = items.filter((i) => i.id !== id);
    remaining.push({
      ...target, group: nextGroup, name: nextGroup === 'birthday' ? '' : nextName,
      content: nextContent, date_rule: nextDateRule,
    });
    const rebuilt = rebuildGreetingsFile(remaining);
    await writeGreetingsFile(rebuilt);
    return returnResponse(res, ErrorCode.SUCCESS, { item: { ...target, group: nextGroup, name: nextName, content: nextContent, date_rule: nextDateRule } } as Record<string, unknown>, '更新成功');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, error instanceof Error ? error.message : '更新祝福语失败');
  }
});

/**
 * 删除祝福语条目
 * @route DELETE /:id
 */
router.delete('/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const file = await readGreetingsFile();
    const items = flattenGreetings(file);
    const index = items.findIndex((i) => i.id === id);
    if (index === -1) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '条目不存在');
    }
    items.splice(index, 1);
    await writeGreetingsFile(rebuildGreetingsFile(items));
    return returnResponse(res, ErrorCode.SUCCESS, {} as Record<string, unknown>, '删除成功');
  } catch (error) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, error instanceof Error ? error.message : '删除祝福语失败');
  }
});

export default router;
