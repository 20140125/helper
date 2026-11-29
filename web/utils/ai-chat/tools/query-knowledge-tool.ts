import type { ToolImplementation, ToolResult } from '@/types/ai-chat';
import { searchKnowledge } from '../knowledge';

/**
 * query_knowledge 工具实现（项目知识库检索）
 * @description 让贾维斯能回答「这个项目怎么用」类问题：查本地 docs/ 文档而不是靠模型记忆编。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "怎么新增一条自定义提醒规则"   → { query: '新增自定义规则 步骤', top_k: 3 }
 *   - "守护进程怎么重启"              → { query: 'daemon 重启 守护进程', top_k: 3 }
 */
export const queryKnowledgeTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (!query) {
      return { ok: false, data: 'query 不能为空' };
    }
    const rawTopK = Number(args.top_k);
    const topK = Number.isFinite(rawTopK) ? Math.min(Math.max(Math.floor(rawTopK), 1), 5) : 3;

    const hits = await searchKnowledge(query, topK);
    if (hits.length === 0) {
      return {
        ok: true,
        data: { hits: [], note: '知识库中没有相关片段' },
        summary: '未命中相关文档',
      };
    }
    return {
      ok: true,
      data: {
        hits: hits.map((h) => ({
          source: h.source,
          title: h.title,
          text: h.text.slice(0, 900),
        })),
      },
      summary: `命中 ${hits.length} 个文档片段`,
    };
  },
};
