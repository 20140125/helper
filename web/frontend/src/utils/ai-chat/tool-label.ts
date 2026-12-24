import type { AiToolMeta } from '@/types/ai-chat';

/**
 * 把给 LLM 看的工具说明清洗成一句可读的能力摘要
 * @param {AiToolMeta} tool - 工具元数据
 * @returns {string} 简短摘要；说明为空时退化为工具名
 * @description 去掉反引号里的技术标识与首个分句之后的调用细节，避免欢迎页出现调试面板式文案
 */
export const formatToolLabel = (tool: AiToolMeta): string => {
  const description = (tool.description ?? '')
    .replace(/`[^`]*`/g, ' ')
    .replace(/[（(][^）)]*[）)]/g, '');
  const head = description
    .split(/[,，;；:：。]/)[0]
    .replace(/\s+/g, ' ')
    .replace(/([\u4e00-\u9fa5])\s+/g, '$1')
    .replace(/\s+([\u4e00-\u9fa5])/g, '$1')
    .trim();
  const label = head.length > 18 ? `${head.slice(0, 18)}…` : head;
  return label || tool.name.replace(/_/g, ' ');
};
