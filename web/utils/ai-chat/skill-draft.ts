/**
 * AI 帮写技能说明草稿
 * @description 依据技能的结构化参数 Schema、现有说明与正文调用 LLM 生成建议文本；
 *   只返回草稿、不写库，由用户在编辑抽屉里确认后再保存。
 */
import { chatCompletion, validateLlmConfig } from '@/utils/ai-chat/llm-client';
import type { ChatMessage } from '@/types/ai-chat';

/** 单次生成超时（毫秒） */
const AI_DRAFT_TIMEOUT_MS = 90_000;

/** 用户补充要求的最大字符数 */
const MAX_INSTRUCTION_CHARS = 500;

/** 生成入参 */
export interface SkillDraftInput {
  /** 技能名（与工具名一致） */
  name: string;
  /** 现有一句话说明 */
  description: string;
  /** 现有说明书正文 */
  content: string;
  /** 本技能涉及的工具名 */
  tools: string[];
  /** 工具入参 JSON Schema */
  parameters: unknown;
  /** 用户补充要求（可选） */
  instruction?: string;
}

/** 生成结果 */
export interface SkillDraft {
  /** 建议的一句话说明 */
  description: string;
  /** 建议的 Markdown 正文 */
  content: string;
}

/** 系统提示词：约束输出格式与事实边界 */
const SYSTEM_PROMPT = `你是 helper 智能提醒系统的技术文档撰写助手，负责为贾维斯的工具编写「技能说明书」。
严格按用户给出的工具入参 JSON Schema 撰写，禁止编造不存在的参数、工具名或系统行为。
输出必须是简体中文 Markdown 内容，且只返回一个 JSON 对象，不要附加解释、不要使用 Markdown 代码围栏：
{"description":"三段式说明（不超过 200 字）：功能与返回 / 「触发语」及替代工具 / 必填参数与权限边界","content":"完整说明书正文"}
说明固定三句、全角句号结尾，工具名与参数用反引号、触发示例用「」；细节留给正文，不写进说明。
正文格式固定为：
# <技能名>

<一句话说明，与 description 一致>

## 用法

说明适用场景与调用方式。

## 参数说明

用 Markdown 表格列出全部参数（参数名 / 类型 / 必填 / 说明），说明取自 schema 里每个参数的 description，不得臆造。

## 步骤

用有序列表写清调用工具的步骤。`;

/**
 * 解析 LLM 返回的 JSON 草稿
 * @param {string} raw - 模型输出
 * @returns {SkillDraft} 规范化后的草稿
 * @description 容错去掉 ```json 围栏；字段缺失或不是字符串时直接报错，避免脏草稿覆盖表单
 */
const parseDraft = (raw: string): SkillDraft => {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('AI 返回内容不是合法 JSON，请重试');
  }
  const draft = parsed as Partial<SkillDraft>;
  if (typeof draft.description !== 'string' || !draft.description.trim()
    || typeof draft.content !== 'string' || !draft.content.trim()) {
    throw new Error('AI 返回内容缺少说明或正文，请重试');
  }
  return { description: draft.description.trim(), content: draft.content.trim() };
};

/**
 * 生成技能说明草稿
 * @param {SkillDraftInput} input - 技能上下文
 * @param {string} [model] - 可选模型 ID
 * @returns {Promise<SkillDraft>} 建议的说明与正文
 * @description 只生成文本、不写库；模型配置校验与超时控制复用接口文档生成的同一套做法
 */
export const generateSkillDraft = async (input: SkillDraftInput, model?: string): Promise<SkillDraft> => {
  const configError = await validateLlmConfig(model);
  if (configError) throw new Error(configError);
  const instruction = (input.instruction ?? '').trim().slice(0, MAX_INSTRUCTION_CHARS);
  const userPrompt = [
    `技能名：${input.name}`,
    `涉及工具：${input.tools.join('、') || input.name}`,
    `现有说明：${input.description || '（空）'}`,
    '工具入参 JSON Schema：',
    JSON.stringify(input.parameters ?? {}, null, 2),
    '现有说明书正文：',
    input.content || '（空，请从零撰写）',
    instruction ? `补充要求：${instruction}` : '请基于以上信息重写或补全说明与正文，保留现有正文里仍准确的内容。',
  ].join('\n');
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: userPrompt },
  ];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_DRAFT_TIMEOUT_MS);
  try {
    const result = await chatCompletion(messages, undefined, model, controller.signal);
    return parseDraft(result.content ?? '');
  } catch (err) {
    if (controller.signal.aborted) throw new Error('AI 帮写超时，请稍后重试');
    throw err;
  } finally {
    clearTimeout(timer);
  }
};
