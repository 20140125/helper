import { queryProjectMap } from '@/utils/ai-chat/project-map';
import type { ToolImplementation, ToolResult } from '@/types/ai-chat';

/**
 * query_project_map 工具实现
 * @description 查项目**结构**（有哪些目录 / 文件、各是什么、在哪），
 *   回答「这个功能在哪个文件 / scripts 下有哪些脚本 / web/utils 里都有什么模块」这类问题。
 *   与 query_knowledge 分工：那个检索 docs/ 文档内容，这个查代码与目录本身。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "这个项目都由哪几块组成"                          → {}（顶层概览）
 *   - "scripts 下都有哪些脚本"                          → { path: 'scripts' }
 *   - "卡片相关的脚本在哪"                              → { keyword: 'card' }
 *   - "web/utils 里有哪些模块"                          → { path: 'web/utils', type: 'dir' }
 */
export const queryProjectMapTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const rawPath = typeof args.path === 'string' ? args.path.trim() : '';
    const keyword = typeof args.keyword === 'string' ? args.keyword.trim() : '';
    const type = args.type === 'dir' || args.type === 'file' ? args.type : undefined;

    const result = queryProjectMap({ path: rawPath, keyword, type });
    if (result.total === 0) {
      return {
        ok: false,
        data: `没有匹配的条目${rawPath ? `（path=${rawPath}）` : ''}${keyword ? `（keyword=${keyword}）` : ''}。`
          + '可先不传参数看顶层概览，或先加载对应技能说明书了解目录职责。',
      };
    }

    return {
      ok: true,
      data: {
        entries: result.entries,
        total: result.total,
        truncated: result.truncated,
      },
      summary: `命中 ${result.total} 条${result.truncated ? `（仅返回前 ${result.entries.length} 条，建议缩小 path 或加 keyword）` : ''}。`
        + '要看某个文件的具体内容用 read_project_file。',
    };
  },
};
