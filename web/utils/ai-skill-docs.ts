/**
 * md 技能文档写入校验与导入解析
 * @description 管理页 / 导入接口的入参在这里统一夹紧：副作用等级查 `hp_ai_skill_dict`，
 *   工具名对照代码注册表 `ALL_TOOLS`，代码里不硬编码任何下拉选项清单。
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
import type { AiSkillValidationSets } from '@/types/ai-skill-meta';

/** 工具名的合法字符（格式规则，不属于业务选项数据） */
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
 * 构造校验失败结果
 * @param {string} message - 可直接展示给用户的中文原因
 * @returns {AiSkillDocValidation} 失败的校验结果
 */
const validationFail = (message: string): AiSkillDocValidation => ({ ok: false, message, value: null });

/**
 * 校验并归一化技能名
 * @param {Record<string, unknown>} body - 请求体
 * @param {boolean} [requireName] - 新建时才校验技能名
 * @returns {{ name: string | undefined; error: string | null }} 归一化技能名与错误描述
 */
const validateSkillName = (
  body: Record<string, unknown>,
  requireName?: boolean,
): { name: string | undefined; error: string | null } => {
  if (!requireName) return { name: undefined, error: null };
  if (typeof body.name !== 'string') return { name: undefined, error: '技能名不能为空' };
  const name = body.name.trim().toLowerCase();
  if (!AI_SKILL_NAME_PATTERN.test(name)) {
    return {
      name: undefined,
      error: '技能名只能含小写字母、数字、连字符与下划线，且以字母或数字开头（2~64 位）',
    };
  }
  return { name, error: null };
};

/**
 * 校验并归一化一句话说明
 * @param {Record<string, unknown>} body - 请求体
 * @returns {{ description: string; error: string | null }} 归一化说明与错误描述
 */
const validateSkillDescription = (
  body: Record<string, unknown>,
): { description: string; error: string | null } => {
  if (typeof body.description !== 'string' || !body.description.trim()) {
    return { description: '', error: '一句话说明不能为空' };
  }
  const description = body.description.trim();
  if (description.length > AI_SKILL_DESCRIPTION_MAX) {
    return { description: '', error: `一句话说明不能超过 ${AI_SKILL_DESCRIPTION_MAX} 字符` };
  }
  return { description, error: null };
};

/**
 * 校验并归一化副作用等级与工具名
 * @param {Record<string, unknown>} body - 请求体
 * @returns {{ effect: string; tools: string[]; error: string | null }} 归一化值与错误描述
 */
const validateSkillTools = (
  body: Record<string, unknown>,
): { effect: string; tools: string[]; error: string | null } => {
  const effect = typeof body.effect === 'string' ? body.effect.trim().toLowerCase() : '';
  const tools = normalizeList(body.tools);
  if (tools === null) return { effect, tools: [], error: '工具名必须是数组或逗号分隔文本' };
  if (tools.length > AI_SKILL_LIST_MAX) {
    return { effect, tools, error: `工具名不能超过 ${AI_SKILL_LIST_MAX} 项` };
  }
  if (tools.some((item) => !LIST_ITEM_PATTERN.test(item))) return { effect, tools, error: '工具名含非法字符' };
  return { effect, tools, error: null };
};

/**
 * 与字典表、代码注册表比对合法值
 * @param {AiSkillValidationSets} sets - 等级与工具的合法值集合
 * @param {string} effect - 归一化后的副作用等级
 * @param {string[]} tools - 归一化后的工具名
 * @returns {string | null} 错误描述，null 表示通过
 * @description 等级集合为空（表尚未初始化）时不做存在性拦截，避免初始化阶段把合法写入全部拒绝
 */
const validateSkillSets = (
  sets: AiSkillValidationSets,
  effect: string,
  tools: string[],
): string | null => {
  if (sets.effects.size > 0 && !sets.effects.has(effect)) {
    return `副作用等级必须选自字典表 hp_ai_skill_dict，当前值：${effect || '（空）'}`;
  }
  if (sets.tools.size > 0) {
    const unknown = tools.filter((item) => !sets.tools.has(item));
    if (unknown.length > 0) return `工具名未在代码注册表中注册：${unknown.join('、')}`;
  }
  return null;
};

/**
 * 校验并归一化 Markdown 正文与启用状态
 * @param {Record<string, unknown>} body - 请求体
 * @returns {{ content: string; enabled: boolean; error: string | null }} 归一化值与错误描述
 */
const validateSkillContent = (
  body: Record<string, unknown>,
): { content: string; enabled: boolean; error: string | null } => {
  if (typeof body.content !== 'string' || !body.content.trim()) {
    return { content: '', enabled: true, error: 'Markdown 正文不能为空' };
  }
  const content = body.content.replace(/\r\n/g, '\n').trim();
  if (Buffer.byteLength(content, 'utf8') > AI_SKILL_CONTENT_MAX_BYTES) {
    return { content: '', enabled: true, error: `Markdown 正文不能超过 ${AI_SKILL_CONTENT_MAX_BYTES / 1024} KB` };
  }
  const enabled = body.enabled === undefined ? true : Boolean(body.enabled);
  return { content, enabled, error: null };
};

/**
 * 校验技能文档写入体
 * @param {unknown} raw - 请求体
 * @param {{ requireName?: boolean }} [options] - requireName=true 时校验技能名（新建用）
 * @returns {Promise<AiSkillDocValidation>} 校验结果与规范化后的写入体
 * @description 字典表与代码注册表各取一份集合，逐项比对；等级集合为空（表尚未初始化）时
 *   不做存在性拦截，避免初始化阶段把合法写入全部拒绝
 */
export const validateAiSkillDocBody = async (
  raw: unknown,
  options: { requireName?: boolean } = {},
): Promise<AiSkillDocValidation> => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return validationFail('请求体必须是对象');
  const body = raw as Record<string, unknown>;

  // 按原顺序分段校验：技能名 → 说明 → 等级与工具 → 合法值集合 → 正文，命中错误立即返回
  const nameResult = validateSkillName(body, options.requireName);
  if (nameResult.error) return validationFail(nameResult.error);
  const descriptionResult = validateSkillDescription(body);
  if (descriptionResult.error) return validationFail(descriptionResult.error);
  const toolsResult = validateSkillTools(body);
  if (toolsResult.error) return validationFail(toolsResult.error);

  const sets = await loadSkillValidationSets();
  const setsError = validateSkillSets(sets, toolsResult.effect, toolsResult.tools);
  if (setsError) return validationFail(setsError);

  const contentResult = validateSkillContent(body);
  if (contentResult.error) return validationFail(contentResult.error);

  const value: AiSkillDocWriteBody = {
    name: nameResult.name,
    description: descriptionResult.description,
    effect: toolsResult.effect,
    tools: toolsResult.tools,
    content: contentResult.content,
    enabled: contentResult.enabled,
  };
  return { ok: true, message: '', value };
};
