/**
 * 工具清单语义重排：字面召回之后，用一次轻量 LLM 判断本轮真正需要的工具
 * @description 字面相关度只能召回，判断「这个工具是否服务于当前问题」需要语义理解。
 *   两级结构（召回 + 重排）让任意新问法、新工具都不必再改路由代码：说明书负责召回，
 *   重排器负责精度；重排超时 / 返回不可解析时返回 null，由调用方退回确定性清单。
 */
import type { ChatMessage } from '@/types/ai-chat';
import { chatCompletion } from './llm-client';
import { extractJsonObject } from './planning';

/** 重排候选（工具名 + 一句话说明） */
export interface RerankCandidate {
  /** 工具名 */
  name: string;
  /** 说明书短描述 */
  description: string;
}

/** 重排最多返回的工具数 */
const MAX_RERANK_TOOLS = 6;
/** 候选说明的展示长度，避免把整篇说明书塞进重排请求 */
const DESCRIPTION_LIMIT = 160;
/** 重排调用超时：超时即降级到确定性清单，不能拖住主对话 */
const RERANK_TIMEOUT_MS = 8000;
/** 重排结果缓存上限：同一问法 + 同一候选清单复用，避免重复问题多花一次 LLM 调用 */
const CACHE_LIMIT = 200;
/** 进程内缓存：问题 + 模型 + 候选工具名单 → 选中的工具名 */
const rerankCache = new Map<string, string[]>();

/** 构造缓存键（候选名单参与哈希，说明书变更后自动失效） */
const buildCacheKey = (userText: string, candidates: RerankCandidate[], model?: string): string =>
  `${model ?? ''}|${userText.trim()}|${candidates.map((c) => c.name).join(',')}`;

/**
 * 构造重排请求消息
 * @param {string} userText - 本轮用户原话
 * @param {RerankCandidate[]} candidates - 字面召回的候选工具
 * @returns {ChatMessage[]} 非流式 chat completion 的消息列表
 * @description 规则只讲「什么算需要」，不列举具体工具或业务问法，新工具接入无需改提示词。
 */
export const buildRerankMessages = (userText: string, candidates: RerankCandidate[]): ChatMessage[] => {
  const system = [
    '你是工具路由器。根据用户本轮问题，从候选工具里选出「回答这个问题直接需要」的工具，只输出 JSON，不要解释。',
    '输出格式：{"tools":["工具名"]}',
    '规则：',
    '1. 只选会产出回答所需数据的工具；能力探测、列清单、查页面入口、为排版找链接、重复取同类数据都不算需要。',
    '2. 寒暄、常识、能力介绍，或候选工具确实答不了这个问题时，返回 {"tools":[]}，不要硬凑。',
    `3. 工具名只能取自候选清单，最多 ${MAX_RERANK_TOOLS} 个；一个工具只出现一次。`,
  ].join('\n');
  const list = candidates
    .map((c) => `- ${c.name}：${c.description.slice(0, DESCRIPTION_LIMIT)}`)
    .join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: `用户问题：${userText}\n\n候选工具：\n${list || '（无）'}` },
  ];
};

/**
 * 解析重排结果
 * @param {string} raw - 模型原文
 * @param {string[]} candidateNames - 允许出现的候选工具名
 * @returns {string[] | null} 选中的工具名（空数组表示本轮无需工具）；无法解析返回 null
 * @description 模型可能夹带解释文字或臆造工具名，统一按候选白名单过滤并去重、截断。
 */
export const parseRerankResult = (raw: string, candidateNames: string[]): string[] | null => {
  const parsed = extractJsonObject(raw);
  if (!parsed || !Array.isArray(parsed.tools)) return null;
  const allowed = new Set(candidateNames);
  return Array.from(new Set(
    parsed.tools.filter((name): name is string => typeof name === 'string' && allowed.has(name)),
  )).slice(0, MAX_RERANK_TOOLS);
};

/**
 * 语义重排候选工具
 * @param {string} userText - 本轮用户原话
 * @param {RerankCandidate[]} candidates - 字面召回的非基础工具
 * @param {string} [model] - 模型 ID，不传用默认配置
 * @param {AbortSignal} [signal] - 客户端断开信号
 * @returns {Promise<string[] | null>} 选中的工具名；null 表示重排不可用，调用方应走兜底
 * @description 与规划器一致的「尽力而为」增强：任何异常都吞掉返回 null，主链路不受影响。
 */
export const rerankTools = async (
  userText: string,
  candidates: RerankCandidate[],
  model?: string,
  signal?: AbortSignal,
): Promise<string[] | null> => {
  if (!userText.trim() || candidates.length === 0) return null;
  const cacheKey = buildCacheKey(userText, candidates, model);
  const hit = rerankCache.get(cacheKey);
  if (hit) return hit;
  const controller = new AbortController();
  const onAbort = (): void => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), RERANK_TIMEOUT_MS);
  try {
    const result = await chatCompletion(
      buildRerankMessages(userText, candidates),
      undefined,
      model,
      controller.signal,
    );
    const picked = parseRerankResult(result.content, candidates.map((c) => c.name));
    // 只缓存成功解析的结果；超时 / 格式错误下次仍可重试
    if (picked) {
      rerankCache.set(cacheKey, picked);
      if (rerankCache.size > CACHE_LIMIT) {
        const oldest = rerankCache.keys().next().value;
        if (oldest) rerankCache.delete(oldest);
      }
    }
    return picked;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
};
