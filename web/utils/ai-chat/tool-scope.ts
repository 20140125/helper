/**
 * 工具清单路由：用工具说明书自身的触发语义给本轮问题打分，只下发最相关的一小组工具
 * @description 不再维护「关键词正则 → 手工工具包」的穷举表。hp_ai_skill_docs 的 description
 *   与正文「何时使用」段已经写清每个工具的触发示例和配套工具，新增工具、换一种问法都自动进入路由，
 *   不需要改代码。打分是 IDF 加权的用户问题 token 与触发 token 的重合度（示例 / 何时使用分层加权、
 *   说明书交叉引用按折扣传递），保证「写入 + 查原文」这类配套工具同轮可用。
 *   本模块是纯函数：说明书文本由调用方注入，离线评测可以不连数据库。
 */
import type { ChatMessage, ToolImpl } from '@/types/ai-chat';
import { extractMessageText } from './content';

/** 工具裁剪结果 */
export interface ToolScopeResult {
  /** 本轮实际提供给模型的工具 */
  tools: ToolImpl[];
  /** 命中的路由信息（便于调试与 SSE meta） */
  scenarios: string[];
  /** 是否未裁剪（全量工具） */
  full: boolean;
}

/** 一个工具的触发语义来源 */
export interface ToolTriggerDoc {
  /** 给模型看的短说明 */
  description: string;
  /** 说明书正文（「何时使用」段是主要触发语义） */
  body?: string;
}

/** 路由可选参数（暴露阈值便于用评测集做参数回归，运行时用默认值） */
export interface ToolScopeOptions {
  /** 工具名 → 说明书文本；不传时只有基础工具与兜底工具包 */
  docs?: Record<string, ToolTriggerDoc>;
  /** 最多选多少个相关工具，默认 8 */
  topK?: number;
  /** 相对最高分的入选阈值，默认 0.3 */
  minRelativeScore?: number;
}

/** 单个工具的相关度 */
export interface ToolMatch {
  /** 工具名 */
  name: string;
  /** 相关度得分（越高越匹配本轮问题） */
  score: number;
}

/** 所有场景都保留的基础工具：说明书、委派、审批、当前用户身份、技能库（不参与语义重排） */
export const BASE_TOOL_NAMES: string[] = [
  'load_skill',
  'delegate_task',
  'request_approval',
  'query_current_user',
  'skill_store',
];

/** 没有任何工具匹配时的兜底：只给通用只读工具，避免空清单或全量下发 */
const DEFAULT_TOOL_NAMES: string[] = [
  'query_knowledge',
  'query_knowledge_docs',
  'query_workday',
];

/**
 * 召回层参数：由 evals/cases.json 全量回归网格搜索得到（零漏检前提下候选最少）
 * @description 字面打分只负责「不漏」，精度由 tool-rerank.ts 的语义重排负责；
 *   重排不可用时按分数兜底截断，因此这里宁可多召回几个，也不把正确工具挡在门外。
 */
const DEFAULT_TOP_K = 16;
/** 说明书交叉引用传递给被引用工具的折扣 */
const RELATED_DISCOUNT = 0.35;
/** 相对最高分的入选阈值（召回层，故意放宽） */
const MIN_RELATIVE_SCORE = 0.12;
/** 历史追问对场景的贡献折扣 */
const HISTORY_DISCOUNT = 0.35;
/**
 * 触发语义各层的权重：示例短语 > 何时使用段 > 一句话定位 > 工具名 > 说明全文
 * @description 说明书全文含大量「何时不用 / 用 xxx 代劳」的交叉引用，那些是给别人看的指引，
 *   不是本工具的触发条件，权重必须压低，否则会被无关工具借走分数。
 */
const LAYER_WEIGHTS = { example: 2.4, usage: 1.3, headline: 1.2, name: 1, description: 0.25 } as const;

/** 明确询问工具能力时返回全量，避免裁剪掉正在讨论的工具 */
const FULL_SCOPE_PATTERN = /有哪些工具|什么工具|哪个工具|选哪个工具|工具路由|tool[\s_-]?router|全部工具|所有工具|你能用什么/i;
/** token 切分边界：保留中英文与数字 */
const WORD_BOUNDARY = /[^\p{L}\p{N}]+/u;
/** 纯 ASCII 片段（工具名 / 参数名 / 英文词） */
const ASCII_SEGMENT = /^[a-z0-9_]+$/;
/** 说明书里的「…时用」示例短语 */
const EXAMPLE_RE = /「([^」]+)」/g;
/** 说明书里反引号引用的工具名 / 参数名 */
const REF_RE = /`([a-z][a-z0-9_]*)`/g;
/** 「何时使用」段起始标记 */
const USAGE_HEADING = '## 何时使用';

/**
 * 把文本切成可比较的 token
 * @param {string} text - 原始文本
 * @returns {string[]} token 列表
 * @description 英文 / 数字按下划线拆词并保留整名；中文用相邻二字组与三字组（不取单字），
 *   既能让「A股数据复盘」与「A 股收盘复盘」靠「复盘」「数据」重合，又避免「的 / 系 / 统」这类
 *   到处都出现的单字把无关工具拉进清单。三字组给更长上下文的匹配留信号。
 */
const tokenize = (text: string): string[] => {
  const tokens: string[] = [];
  for (const segment of text.toLowerCase().split(WORD_BOUNDARY).filter(Boolean)) {
    if (ASCII_SEGMENT.test(segment)) {
      segment.split('_').filter((word) => word.length >= 2).forEach((word) => tokens.push(word));
      if (segment.length >= 2) tokens.push(segment);
      continue;
    }
    const chars = Array.from(segment);
    for (let i = 0; i + 1 < chars.length; i += 1) {
      tokens.push(chars[i] + chars[i + 1]);
      if (i + 2 < chars.length) tokens.push(chars[i] + chars[i + 1] + chars[i + 2]);
    }
  }
  return tokens;
};

/** 文本的唯一 token 集合 */
const uniqueTokens = (text: string): Set<string> => new Set(tokenize(text));

/** 抽出说明书里所有「…时用」示例，拼成一段可 token 化的文本 */
const extractExamples = (text: string): string =>
  (text.match(EXAMPLE_RE) ?? []).map((m) => m.slice(1, -1)).join(' ');

/** 截出说明书正文的「何时使用」段，到下一个二级标题为止 */
const extractUsageSection = (body: string): string => {
  const start = body.indexOf(USAGE_HEADING);
  if (start < 0) return '';
  const rest = body.slice(start + USAGE_HEADING.length);
  const end = rest.indexOf('## ');
  return end < 0 ? rest : rest.slice(0, end);
};

/** 抽出说明书反引号里引用、且确实是工具名的名字 */
const extractRelated = (text: string, names: Set<string>): string[] =>
  Array.from(new Set(
    (text.match(REF_RE) ?? [])
      .map((m) => m.slice(1, -1))
      .filter((name) => names.has(name)),
  ));

/** 预计算好的工具触发索引 */
interface TriggerIndex {
  /** 工具名 → token → 权重 */
  weights: Map<string, Map<string, number>>;
  /** 工具名 → 说明书引用的配套工具 */
  related: Map<string, string[]>;
}

/**
 * 从说明书文本构造触发索引
 * @param {ToolImpl[]} tools - 已按权限过滤的工具
 * @param {Record<string, ToolTriggerDoc>} docs - 工具名 → 说明书文本
 * @returns {TriggerIndex} 权重表与交叉引用表
 * @description 同一 token 可能出现在多层，取最高层权重而不是累加；IDF 由「多少工具的说明书里
 *   出现该 token」算出，高频通用词自动被压低。维护者补充示例或「何时使用」条目即等于调整路由。
 */
const buildTriggerIndex = (
  tools: ToolImpl[],
  docs: Record<string, ToolTriggerDoc>,
): TriggerIndex => {
  const names = new Set(tools.map((t) => t.name));
  const rawWeights = new Map<string, Map<string, number>>();
  const related = new Map<string, string[]>();
  const df = new Map<string, number>();

  tools.forEach((tool) => {
    const description = docs[tool.name]?.description ?? '';
    const usage = extractUsageSection(docs[tool.name]?.body ?? '');
    const layers: Array<{ text: string; weight: number }> = [
      { text: `${extractExamples(description)} ${extractExamples(usage)}`, weight: LAYER_WEIGHTS.example },
      { text: usage, weight: LAYER_WEIGHTS.usage },
      { text: description.split(/[：:；.]/)[0], weight: LAYER_WEIGHTS.headline },
      { text: tool.name.replace(/_/g, ' '), weight: LAYER_WEIGHTS.name },
      { text: description, weight: LAYER_WEIGHTS.description },
    ];
    const weights = new Map<string, number>();
    layers.forEach(({ text, weight }) => {
      uniqueTokens(text).forEach((token) => {
        weights.set(token, Math.max(weights.get(token) ?? 0, weight));
      });
    });
    rawWeights.set(tool.name, weights);
    related.set(tool.name, extractRelated(`${description} ${usage}`, names));
    weights.forEach((_, token) => df.set(token, (df.get(token) ?? 0) + 1));
  });

  const total = Math.max(tools.length, 1);
  rawWeights.forEach((weights) => {
    weights.forEach((layerWeight, token) => {
      weights.set(token, Math.log(1 + total / (df.get(token) ?? 1)) * layerWeight);
    });
  });
  return { weights: rawWeights, related };
};

/**
 * 给工具按本轮问题的相关度打分
 * @param {string} text - 用户问题
 * @param {ToolImpl[]} tools - 已按权限过滤的工具
 * @param {Record<string, ToolTriggerDoc>} docs - 工具名 → 说明书文本
 * @returns {ToolMatch[]} 按分数降序的匹配结果（不含 0 分工具）
 * @description 主分是用户 token 在工具触发 token 上的 IDF 加权和，按触发 token 数开方归一化，
 *   避免长说明书天然占优；说明书交叉引用把主分打折传给配套工具，且只传递一层不级联放大。
 */
export const rankToolMatches = (
  text: string,
  tools: ToolImpl[],
  docs: Record<string, ToolTriggerDoc> = {},
): ToolMatch[] => {
  const index = buildTriggerIndex(tools, docs);
  const queryTokens = uniqueTokens(text);
  const scores = new Map<string, number>();
  index.weights.forEach((weights, name) => {
    let score = 0;
    queryTokens.forEach((token) => { score += weights.get(token) ?? 0; });
    scores.set(name, score / Math.sqrt(Math.max(weights.size, 1)));
  });
  // 交叉引用只传递一层：被引用工具拿主工具的折扣分，不再继续向下扩散
  index.related.forEach((refs, parent) => {
    const parentScore = scores.get(parent) ?? 0;
    if (parentScore <= 0) return;
    refs.forEach((child) => {
      scores.set(child, Math.max(scores.get(child) ?? 0, parentScore * RELATED_DISCOUNT));
    });
  });
  return tools
    .map((tool) => ({ name: tool.name, score: scores.get(tool.name) ?? 0 }))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
};

/** 最近几轮用户原话（不含本轮），用于连续追问时保留上下文语义 */
const recentUserText = (messages: ChatMessage[], count = 3): string =>
  messages
    .filter((m) => m.role === 'user')
    .slice(-count, -1)
    .map((m) => extractMessageText(m.content))
    .filter(Boolean)
    .join(' ');

/**
 * 按本轮问题的工具相关度裁剪可用工具
 * @param {ToolImpl[]} tools - 已按权限过滤后的工具列表
 * @param {ChatMessage[] | string} messagesOrText - 完整消息列表或用户最新文本
 * @param {ToolScopeOptions} options - 说明书文本与选取上限
 * @returns {ToolScopeResult} 裁剪结果
 * @description 只影响发给模型的 tool schema 与 system prompt 工具名；执行层用同一份清单做白名单。
 *   用户点名某个工具、或明确询问工具能力时返回全量；无任何匹配时退回通用只读工具包。
 */
export const selectToolsByScenario = (
  tools: ToolImpl[],
  messagesOrText: ChatMessage[] | string,
  options: ToolScopeOptions = {},
): ToolScopeResult => {
  const text = typeof messagesOrText === 'string'
    ? messagesOrText
    : extractMessageText([...messagesOrText].reverse().find((m) => m.role === 'user')?.content ?? '');
  // 用户显式说出工具名时返回全量，避免裁剪掉他指定的工具（只看本轮，历史里的工具名不触发）
  const lowerText = text.toLowerCase();
  if (tools.some((tool) => lowerText.includes(tool.name.toLowerCase()))) {
    return { tools, scenarios: ['explicit-tool'], full: true };
  }
  if (FULL_SCOPE_PATTERN.test(text)) {
    return { tools, scenarios: ['all'], full: true };
  }

  const docs = options.docs ?? {};
  const ranked = rankToolMatches(text, tools, docs);
  // 连续追问常是「那它呢」这类指代，把上几轮原话按折扣并入打分
  const history = typeof messagesOrText === 'string' ? '' : recentUserText(messagesOrText);
  if (history) {
    const historyScores = new Map(rankToolMatches(history, tools, docs)
      .map((m) => [m.name, m.score * HISTORY_DISCOUNT]));
    ranked.forEach((match) => {
      match.score = Math.max(match.score, historyScores.get(match.name) ?? 0);
    });
    ranked.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  }

  const top = ranked[0]?.score ?? 0;
  const picked = ranked
    .filter((match) => match.score >= top * (options.minRelativeScore ?? MIN_RELATIVE_SCORE))
    .slice(0, options.topK ?? DEFAULT_TOP_K)
    .map((match) => match.name);
  const allowed = new Set<string>([
    ...BASE_TOOL_NAMES,
    ...(picked.length > 0 ? picked : DEFAULT_TOOL_NAMES),
  ]);
  const scoped = tools.filter((tool) => allowed.has(tool.name));
  if (scoped.length === 0) {
    return { tools, scenarios: ['fallback'], full: true };
  }
  return {
    tools: scoped,
    scenarios: ['auto', ...picked.slice(0, 3)],
    full: false,
  };
};
