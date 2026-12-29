// ============================================================
// AI 工具调用卡片：参数 / 结果格式化
// ============================================================

import { prettifyJson } from '@/utils/format';

/**
 * 格式化工具调用参数字符串为美化 JSON
 * @param {string} args - 原始 JSON 字符串
 * @returns {string} 美化后的 JSON 字符串；解析失败时原样返回
 */
export const formatToolArgs = (args: string): string => {
  if (!args) return '{}';
  return prettifyJson(args) ?? args;
};

/**
 * 格式化工具调用结果为字符串
 * @param {unknown} result - 原始结果（可能是对象/字符串/原始值）
 * @returns {string} 美化后的字符串
 * @description 对象统一 JSON 美化输出，工具结果只承载内容文本，不再单独展示卡片图。
 */
export const formatToolResult = (result: unknown): string => {
  if (result === null || result === undefined) return '';
  if (typeof result === 'string') return result;
  try {
    return JSON.stringify(result, null, 2);
  } catch {
    return String(result);
  }
};

/**
 * 从工具的 JSON Schema 中提取参数说明
 * @param {unknown} parameters - /tools 与 SSE meta 返回的参数定义
 * @returns {Array<{ name: string; type: string; description: string }>} 参数名、类型与说明；无参数时为空数组
 * @description 只读取顶层 properties，不递归展开嵌套对象，避免把 LLM 协议细节铺满 UI
 */
export const extractToolParameterDocs = (
  parameters: unknown,
): Array<{ name: string; type: string; description: string }> => {
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) return [];
  const properties = (parameters as Record<string, unknown>).properties;
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) return [];
  return Object.entries(properties as Record<string, unknown>).map(([name, raw]) => {
    const schema = raw && typeof raw === 'object' && !Array.isArray(raw)
      ? raw as Record<string, unknown>
      : {};
    return {
      name,
      type: typeof schema.type === 'string' ? schema.type : '',
      description: typeof schema.description === 'string' ? schema.description : '',
    };
  });
};
