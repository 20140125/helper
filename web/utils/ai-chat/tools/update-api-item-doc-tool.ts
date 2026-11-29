/**
 * 接口使用说明文档审批写回工具
 * @description AI 通过 request_approval 提交文档内容进入审批记录；管理员通过后由 executeApproval 调用本工具，
 *  把 Markdown 写回 hp_api_items.doc_markdown
 */
import type { ToolContext, ToolImpl, ToolResult } from '@/types/ai-chat';
import { updateApiItemDoc } from '@/utils/api-management/storage';
import { formatDate } from '@/utils/script';

/** 单篇接口文档最大字节数，避免审批单 JSON 过大 */
const MAX_API_DOC_BYTES = 64 * 1024;

/**
 * update_api_item_doc 工具实现
 * @description 只负责审批通过后的单条写库；不生成文档、不直接建审批单
 */
export const updateApiItemDocTool: ToolImpl = {
  name: 'update_api_item_doc',
  description:
    '把审批通过的 Markdown 使用说明写回 hp_api_items.doc_markdown。'
    + 'AI 不直接调用本工具，应使用 request_approval 提交申请；管理员在 AI 审批页通过后由系统执行。'
    + 'item_key 必须来自 list_apis，doc_markdown 必填且首行必须是 Markdown 标题。',
  parameters: {
    type: 'object',
    properties: {
      item_key: {
        type: 'string',
        description: 'API 条目 item_key，必须来自 list_apis，不可猜测',
      },
      doc_markdown: {
        type: 'string',
        description: '完整的 Markdown 使用说明，必填，首行必须是 # 标题',
      },
      summary: {
        type: 'string',
        description: '一句话摘要，便于审批列表阅读；不会写入数据库',
      },
      reason: {
        type: 'string',
        description: '申请理由，便于审批列表阅读；不会写入数据库',
      },
    },
    required: ['item_key', 'doc_markdown'],
  },
  requiredPermissions: ['api-management:edit'],
  invoke: async (args, ctx: ToolContext): Promise<ToolResult> => {
    const canEdit = (ctx.userPermissions ?? []).includes('api-management:edit');
    if (!canEdit) return { ok: false, data: '当前用户没有接口管理编辑权限，无法更新文档' };

    const itemKey = typeof args.item_key === 'string' ? args.item_key.trim() : '';
    const doc = typeof args.doc_markdown === 'string' ? args.doc_markdown.trim() : '';
    if (!itemKey) return { ok: false, data: 'item_key 不能为空' };
    if (!doc) return { ok: false, data: 'doc_markdown 不能为空：文档内容必填' };
    if (!doc.startsWith('#')) return { ok: false, data: 'doc_markdown 必须以 Markdown 标题（#）开头' };

    const bytes = Buffer.byteLength(doc, 'utf-8');
    if (bytes > MAX_API_DOC_BYTES) {
      return { ok: false, data: `doc_markdown 超过 ${MAX_API_DOC_BYTES} 字节上限（当前 ${bytes} 字节）` };
    }

    const updated = await updateApiItemDoc(itemKey, doc, formatDate());
    if (!updated) return { ok: false, data: `API 条目不存在：${itemKey}` };
    return {
      ok: true,
      data: { item_key: itemKey, bytes },
      summary: `已更新接口 ${itemKey} 的使用说明（${bytes} 字节）`,
    };
  },
};
