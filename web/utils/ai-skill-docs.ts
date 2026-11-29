/**
 * md 技能文档写入校验与导入解析
 * @description 管理页 / 导入接口的入参在这里统一夹紧。合法值集合全部来自数据库：
 *   副作用等级查 `hp_ai_skill_dict`、权限码查 `hp_permissions`、工具名查 `hp_ai_tools`，
 *   代码里不再硬编码任何下拉选项清单。
 */
import { loadSkillValidationSets } from '@/utils/database/ai-skill-meta';
import {
  AI_SKILL_CONTENT_MAX_BYTES,
  AI_SKILL_DESCRIPTION_MAX,
  AI_SKILL_LIST_MAX,
  AI_SKILL_NAME_PATTERN,
} from '@/types/ai-skill-doc';
import type {
  AiSkillDocValidation,
  AiSkillDocWriteBody,
} from '@/types/ai-skill-doc';

/** 权限码 / 工具名的合法字符（格式规则，不属于业务选项数据） */
const LIST_ITEM_PATTERN = /^[a-zA-Z0-9_:.-]+$/;

/**
 * 把数组或逗号分隔文本规范化为去重字符串数组
 * @param {unknown} value - 原始值
 * @returns {string[] | null} 规范化数组；类型不合法返回 null
 */
const normalizeList = (value: unknown): string[] | null => {
  if (value === undefined || value === null || value === '') return [];
  let items: unknown[];
  if (Array.isArray(value)) items = value;
  else if (typeof value === 'string') items = value.split(/[,，\n]/);
  else return null;
  const result: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') return null;
    const trimmed = item.trim();
    if (trimmed) result.push(trimmed);
  }
  return Array.from(new Set(result));
};

/**
 * 校验技能文档写入体
 * @param {unknown} raw - 请求体
 * @param {{ requireName?: boolean }} [options] - requireName=true 时校验技能名（新建用）
 * @returns {Promise<AiSkillDocValidation>} 校验结果与规范化后的写入体
 * @description 三张真源表各查一次集合，逐项比对；集合为空（表尚未初始化）时不做存在性拦截，
 *   避免初始化阶段把合法写入全部拒绝
 */
export const validateAiSkillDocBody = async (
  raw: unknown,
  options: { requireName?: boolean } = {},
): Promise<AiSkillDocValidation> => {
  const fail = (message: string): AiSkillDocValidation => ({ ok: false, message, value: null });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('请求体必须是对象');
  const body = raw as Record<string, unknown>;

  let name: string | undefined;
  if (options.requireName) {
    if (typeof body.name !== 'string') return fail('技能名不能为空');
    name = body.name.trim().toLowerCase();
    if (!AI_SKILL_NAME_PATTERN.test(name)) {
      return fail('技能名只能含小写字母、数字、连字符与下划线，且以字母或数字开头（2~64 位）');
    }
  }

  if (typeof body.description !== 'string' || !body.description.trim()) {
    return fail('一句话说明不能为空');
  }
  const description = body.description.trim();
  if (description.length > AI_SKILL_DESCRIPTION_MAX) {
    return fail(`一句话说明不能超过 ${AI_SKILL_DESCRIPTION_MAX} 字符`);
  }

  const effect = typeof body.effect === 'string' ? body.effect.trim().toLowerCase() : '';
  const permissions = normalizeList(body.permissions);
  const tools = normalizeList(body.tools);
  if (permissions === null) return fail('权限码必须是数组或逗号分隔文本');
  if (tools === null) return fail('工具名必须是数组或逗号分隔文本');
  if (permissions.length > AI_SKILL_LIST_MAX || tools.length > AI_SKILL_LIST_MAX) {
    return fail(`权限码与工具名各不能超过 ${AI_SKILL_LIST_MAX} 项`);
  }
  if (permissions.some((item) => !LIST_ITEM_PATTERN.test(item))) return fail('权限码含非法字符');
  if (tools.some((item) => !LIST_ITEM_PATTERN.test(item))) return fail('工具名含非法字符');

  const sets = await loadSkillValidationSets();
  if (sets.effects.size > 0 && !sets.effects.has(effect)) {
    return fail(`副作用等级必须选自字典表 hp_ai_skill_dict，当前值：${effect || '（空）'}`);
  }
  if (sets.permissions.size > 0) {
    const unknown = permissions.filter((item) => !sets.permissions.has(item));
    if (unknown.length > 0) return fail(`权限码不存在于 hp_permissions：${unknown.join('、')}`);
  }
  if (sets.tools.size > 0) {
    const unknown = tools.filter((item) => !sets.tools.has(item));
    if (unknown.length > 0) return fail(`工具名未注册或已停用：${unknown.join('、')}`);
  }
  if (typeof body.content !== 'string' || !body.content.trim()) return fail('Markdown 正文不能为空');
  const content = body.content.replace(/\r\n/g, '\n').trim();
  if (Buffer.byteLength(content, 'utf8') > AI_SKILL_CONTENT_MAX_BYTES) {
    return fail(`Markdown 正文不能超过 ${AI_SKILL_CONTENT_MAX_BYTES / 1024} KB`);
  }

  const enabled = body.enabled === undefined ? true : Boolean(body.enabled);
  const value: AiSkillDocWriteBody = {
    name,
    description,
    effect,
    permissions,
    tools,
    content,
    enabled,
  };
  return { ok: true, message: '', value };
};

