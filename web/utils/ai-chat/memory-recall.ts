import { MEMORY_RECALL_FALLBACK_COUNT, type MemoryItem, type MemoryRecallHit, type MemoryRecallPlan } from '@/types/ai-chat';
import { tokenize } from './knowledge';

/**
 * 相关性召回（长期记忆）
 * @description 旧逻辑按 hits 取 Top-N，与「本轮问了什么」无关，且每次注入都给 hits +1，
 *   形成越老的高频条目越固定的自增强。这里改为：先用集合内 IDF 给「提问 × 记忆」打分，
 *   相关条目优先注入；不足时再补少量常驻条目，保住身份/偏好这类不与字面相关的稳定事实。
 *   纯函数、零外部依赖、不额外调用 LLM——每轮对话都能承受。
 */

/**
 * 统计查询词元在当前用户记忆集合中的文档频次，换算成 IDF
 * @param {MemoryItem[]} items - 当前用户的全部记忆
 * @param {string[]} queryTokens - 去重后的查询词元
 * @returns {Map<string, number>} 词元 → IDF（越稀有越高）
 * @description 常见虚词（「帮我」「请问」的 bigram）在多数记忆里都出现，IDF 自动趋近 0，
 *   无需维护停用词表；集合只有几十条，逐条统计的开销可忽略。
 */
const buildIdf = (items: MemoryItem[], queryTokens: string[]): Map<string, number> => {
  const tokenSets = items.map((item) => new Set(tokenize(item.content)));
  const total = Math.max(items.length, 1);
  const idf = new Map<string, number>();
  for (const token of queryTokens) {
    const df = tokenSets.reduce((count, set) => count + (set.has(token) ? 1 : 0), 0);
    idf.set(token, Math.max(0, Math.log(1 + (total - df + 0.5) / (df + 0.5))));
  }
  return idf;
};

/**
 * 给单条记忆打分
 * @param {MemoryItem} item - 待评分的记忆
 * @param {string[]} queryTokens - 去重后的查询词元
 * @param {Map<string, number>} idf - 词元 IDF
 * @returns {MemoryRecallHit} 命中明细（得分为 0 表示不相关）
 * @description 得分 = 命中词元 IDF 之和 × 覆盖率系数；覆盖率让「命中更多提问词」的记忆排前面，
 *   避免一条恰好含某个稀有词的无关记忆压过命中多个普通词的相关记忆。
 */
const scoreOne = (
  item: MemoryItem,
  queryTokens: string[],
  idf: Map<string, number>,
): MemoryRecallHit => {
  const itemTokens = new Set(tokenize(item.content));
  const matched = queryTokens.filter((token) => itemTokens.has(token));
  const raw = matched.reduce((sum, token) => sum + (idf.get(token) ?? 0), 0);
  const coverage = queryTokens.length > 0 ? matched.length / queryTokens.length : 0;
  const score = raw > 0 ? raw * (0.5 + 0.5 * coverage) : 0;
  return { id: item.id, content: item.content, score, matched, reason: 'relevance' };
};

/**
 * 按提问给记忆打分并排序
 * @param {MemoryItem[]} items - 当前用户的全部记忆
 * @param {string} query - 本轮用户提问
 * @returns {MemoryRecallHit[]} 得分大于 0 的命中，按相关度降序
 * @description 与知识库共用 tokenize（中文 bigram + 英文连续串），保证两处词元口径一致。
 */
export const rankMemoriesByQuery = (items: MemoryItem[], query: string): MemoryRecallHit[] => {
  const queryTokens = [...new Set(tokenize(query))];
  if (queryTokens.length === 0 || items.length === 0) return [];
  const idf = buildIdf(items, queryTokens);
  return items
    .map((item) => scoreOne(item, queryTokens, idf))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score);
};

/**
 * 生成本轮记忆召回计划
 * @param {MemoryItem[]} items - 当前用户的全部记忆
 * @param {string} query - 本轮用户提问
 * @param {number} [limit] - 最多注入条数
 * @param {number} [fallbackCount] - 相关命中不足时最多补足的常驻条数
 * @returns {MemoryRecallPlan} 注入顺序与命中明细
 * @description 相关命中优先且不强行塞满 limit；兜底位一半给最近沉淀的记忆、一半给高频常驻条目，
 *   保住用户画像的同时让上一轮刚记下的事实能进入下一轮，避免老高频条目长期霸占上下文。
 */
export const planMemoryRecall = (
  items: MemoryItem[],
  query: string,
  limit = 10,
  fallbackCount = MEMORY_RECALL_FALLBACK_COUNT,
): MemoryRecallPlan => {
  const relevant = rankMemoriesByQuery(items, query).slice(0, limit);
  const pickedIds = new Set(relevant.map((hit) => hit.id));
  const fallbackRoom = Math.min(fallbackCount, Math.max(0, limit - relevant.length));
  const rest = items.filter((item) => !pickedIds.has(item.id));
  const recent = [...rest].sort((a, b) => b.updated_at - a.updated_at || b.hits - a.hits);
  const frequent = [...rest].sort((a, b) => b.hits - a.hits || b.updated_at - a.updated_at);
  const recentRoom = Math.ceil(fallbackRoom / 2);
  const fallback: MemoryRecallHit[] = [];
  const usedIds = new Set<string>();
  for (const item of [...recent.slice(0, recentRoom), ...frequent]) {
    if (fallback.length >= fallbackRoom) break;
    if (usedIds.has(item.id)) continue;
    usedIds.add(item.id);
    fallback.push({
      id: item.id,
      content: item.content,
      score: 0,
      matched: [],
      reason: 'fallback',
    });
  }
  const hits = [...relevant, ...fallback];
  return { ids: hits.map((hit) => hit.id), hits };
};
