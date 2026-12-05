/**
 * AI 编写节日祝福语草稿
 * @description 依据分组、名称、现有正文与补充要求调用 LLM 生成 Markdown 祝福语草稿；
 *   只返回文本、不写库，由用户在编辑抽屉里确认后再保存。
 */
import { chatCompletion, validateLlmConfig } from '@/utils/ai-chat/llm-client';
import type { ChatMessage } from '@/types/ai-chat';
import type { GreetingAiDraft, GreetingAiDraftInput } from '@/types/greetings';

/** 单次生成超时（毫秒） */
const AI_DRAFT_TIMEOUT_MS = 90_000;

/** 系统提示词：约束输出格式与改写边界 */
const SYSTEM_PROMPT = `你是 helper 智能提醒系统的节日祝福语文案撰写助手，负责编写节气、节日、生日等场景下可直接推送的祝福语。
严格只输出祝福语正文：简体中文 Markdown，不要解释、不要 JSON、不要 Markdown 代码围栏、不要附加前后缀。
分组取值：solar_terms=二十四节气，holidays=公历节日，lunar_festivals=农历节日，special_days=特殊日期，birthday=生日模板。
依据分组与名称写出贴合场景的问候；正文可沿用现有文案的结构（标题、分隔线、小节、列表、emoji），但不要照抄无关节日的内容。
保留现有正文里的模板占位符（如 {{name}}）与 Markdown 语法，不要编造新的占位符或事实数据。
有现有正文时按补充要求润色或补全，没有补充要求时保留仍准确的内容并修正过时、重复与不通顺的表达。
没有现有正文时从零撰写一篇结构完整、语气得体的祝福语。`;

/**
 * 规范化 LLM 返回的祝福语正文
 * @param {string} raw - 模型原始输出
 * @returns {string} 去掉代码围栏后的 Markdown 正文
 * @description 空内容直接报错，避免把脏草稿回填到表单
 */
const normalizeDraft = (raw: string): string => {
  const text = raw.trim().replace(/^```(?:markdown|md)?\s*/i, '').replace(/```\s*$/, '').trim();
  if (!text) throw new Error('AI 未返回祝福语内容，请重试');
  return text;
};

/**
 * 生成节日祝福语草稿
 * @param {GreetingAiDraftInput} input - 分组、名称、现有正文与补充要求
 * @param {string} [model] - 可选模型 ID
 * @returns {Promise<GreetingAiDraft>} 建议的 Markdown 祝福语正文
 * @description 只生成文本、不写库；模型配置校验与超时控制复用技能帮写的同一套做法
 */
export const generateGreetingDraft = async (
  input: GreetingAiDraftInput,
  model?: string,
): Promise<GreetingAiDraft> => {
  const configError = await validateLlmConfig(model);
  if (configError) throw new Error(configError);
  const userPrompt = [
    `祝福语分组：${input.group}`,
    `节日/场景名称：${input.name || '（未填写，请按分组生成通用模板）'}`,
    '现有祝福语正文：',
    input.content || '（空，请从零撰写）',
    input.instruction ? `补充要求：${input.instruction}` : '请按系统提示词要求生成或润色正文。',
  ].join('\n');
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: userPrompt },
  ];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_DRAFT_TIMEOUT_MS);
  try {
    const result = await chatCompletion(messages, undefined, model, controller.signal);
    return { content: normalizeDraft(result.content ?? '') };
  } catch (err) {
    if (controller.signal.aborted) throw new Error('AI 编写超时，请稍后重试');
    throw err;
  } finally {
    clearTimeout(timer);
  }
};
