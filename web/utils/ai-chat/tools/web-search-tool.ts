import { readAiModelGroups } from '@/utils/ai-model-config';
import type { ToolImplementation, ToolResult } from '@/types/ai-chat';

/** 智谱 /web_search 接口请求体 */
interface ZhipuWebSearchBody {
  search_engine: string;
  search_query: string;
  count?: number;
  search_recency_filter?: string;
  content_size?: 'medium' | 'high';
}

/** 智谱 /web_search 单条结果 */
interface ZhipuSearchHit {
  title?: string;
  link?: string;
  content?: string;
  media?: string;
  refer?: string;
  publish_date?: string;
}

/** 智谱 /web_search 响应体 */
interface ZhipuWebSearchResp {
  id?: string;
  request_id?: string;
  search_intent?: Array<{ query?: string; intent?: string; keywords?: string }>;
  search_result?: ZhipuSearchHit[];
}

/** 单条结果摘要长度上限（避免回灌给 LLM 时上下文爆炸） */
const SNIPPET_LIMIT = 500;

/** 默认返回条数 */
const DEFAULT_COUNT = 5;

/** 最大返回条数 */
const MAX_COUNT = 10;

/** 智谱官方联网搜索端点前缀（/web_search 只挂在该版本路径下） */
const ZHIPU_SEARCH_BASE_SUFFIX = '/api/paas/v4';

/** 智谱官方 search_engine 枚举 */
const SEARCH_ENGINES = ['search_std', 'search_pro', 'search_pro_sogou', 'search_pro_quark'];

/**
 * 把 LLM 输入的 engine 参数归一为智谱官方 search_engine 值
 * @param {unknown} raw - 原始入参
 * @returns {string} 规范化的 search_engine
 */
const normalizeEngine = (raw: unknown): string => {
  const key = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return SEARCH_ENGINES.includes(key) ? key : 'search_std';
};

/**
 * 截断超长字符串
 * @param {string | undefined} s - 原始字符串
 * @param {number} max - 最大长度
 * @returns {string} 截断后字符串
 */
const truncate = (s: string | undefined, max: number): string => {
  if (!s) return '';
  return s.length > max ? `${s.slice(0, max)}…` : s;
};

/**
 * 解析智谱官方联网搜索配置
 * @returns {Promise<{ baseUrl: string; apiKey: string }>} 智谱 v4 端点与 Key
 * @description /web_search 是智谱官方独立工具 API，不在 OpenAI 兼容代理上提供；
 *   必须从配置组里挑 /api/paas/v4 那一组，不能沿用默认模型组（可能是第三方代理）
 */
const resolveZhipuSearchConfig = async (): Promise<{ baseUrl: string; apiKey: string }> => {
  const groups = await readAiModelGroups();
  const zhipu = groups.find((g) => g.baseUrl.trim().replace(/\/+$/, '').endsWith(ZHIPU_SEARCH_BASE_SUFFIX));
  if (!zhipu) {
    throw new Error('未找到智谱 /api/paas/v4 配置组，请到「系统配置 → AI 模型与记忆」添加');
  }
  if (!zhipu.apiKey) {
    throw new Error('智谱配置组未填写 API Key，请到「系统配置 → AI 模型与记忆」补全');
  }
  return { baseUrl: zhipu.baseUrl.trim().replace(/\/+$/, ''), apiKey: zhipu.apiKey };
};

/**
 * 调用智谱 /web_search 接口
 * @param {ZhipuWebSearchBody} body - 请求体
 * @returns {Promise<ZhipuWebSearchResp>} 响应
 */
const callZhipuSearch = async (body: ZhipuWebSearchBody): Promise<ZhipuWebSearchResp> => {
  const cfg = await resolveZhipuSearchConfig();
  const resp = await fetch(`${cfg.baseUrl}/web_search`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`智谱搜索失败：${resp.status} ${text.slice(0, 200)}`);
  }
  return (await resp.json()) as ZhipuWebSearchResp;
};

/**
 * web_search 工具实现
 * @description 调用智谱 search_std / search_pro 等官方引擎进行联网检索，
 *              返回精简后的标题/链接/摘要，供 LLM 进一步总结回答。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "今天 A 股大盘怎么样？"                  → { query: 'A 股 今日大盘' }
 *   - "搜一下 GPT-5 发布会有什么新东西"         → { query: 'GPT-5 发布会', engine: 'search_pro' }
 */
export const webSearchTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (!query) {
      return { ok: false, data: 'query 不能为空' };
    }
    const engine = normalizeEngine(args.engine);
    const rawCount = typeof args.count === 'number' ? args.count : DEFAULT_COUNT;
    const count = Math.max(1, Math.min(MAX_COUNT, Math.floor(rawCount)));
    const recency = typeof args.recency === 'string' ? args.recency : undefined;

    const body: ZhipuWebSearchBody = {
      search_engine: engine,
      search_query: query,
      count,
      content_size: 'medium',
    };
    if (recency && recency !== 'noLimit') {
      body.search_recency_filter = recency;
    }

    try {
      const resp = await callZhipuSearch(body);
      const hits = (resp.search_result ?? []).slice(0, count).map((h) => ({
        title: h.title ?? '',
        link: h.link ?? '',
        media: h.media ?? '',
        publish_date: h.publish_date ?? '',
        snippet: truncate(h.content, SNIPPET_LIMIT),
      }));
      return {
        ok: true,
        data: {
          engine,
          query,
          intents: resp.search_intent ?? [],
          results: hits,
        },
        summary: `${engine} 命中 ${hits.length} 条结果`,
      };
    } catch (err) {
      return { ok: false, data: (err as Error).message };
    }
  },
};
