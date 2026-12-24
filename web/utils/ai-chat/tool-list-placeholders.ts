/**
 * 工具清单占位符填充
 * @description 副作用 / 增删改工具清单的唯一真源是 `types/ai-chat.ts` 的
 *   `APPROVABLE_TOOLS` / `MUTATION_TOOLS`；人设正文、技能说明书与工具参数说明里只写占位符，
 *   运行时统一替换成当前代码里的清单，避免新增工具时漏改文案导致模型误判能力边界。
 *   文案仍由数据库维护，这里只注入纯数据；不写占位符的正文原样返回。
 */
import { APPROVABLE_TOOLS, MUTATION_TOOLS } from '@/types/ai-chat';

/** 可发起审批的副作用工具清单占位符 */
export const APPROVABLE_TOOLS_PLACEHOLDER = '{{APPROVABLE_TOOLS}}';

/** 严格模式自动建单的增删改工具清单占位符 */
export const MUTATION_TOOLS_PLACEHOLDER = '{{MUTATION_TOOLS}}';

/** 清单分隔符（注入提示词与参数说明时统一使用） */
const TOOL_LIST_SEPARATOR = ' / ';

/**
 * 全局替换同名占位符
 * @param {string} text - 待处理正文
 * @param {string} placeholder - 占位符文本
 * @param {string} value - 派生出的清单
 * @returns {string} 替换后的正文
 * @description tsconfig target 为 ES2020，没有 String.replaceAll，用 split/join 做全局替换
 */
const replaceAll = (text: string, placeholder: string, value: string): string =>
  text.split(placeholder).join(value);

/**
 * 把正文里的工具清单占位符替换成代码常量派生出的清单
 * @param {string} text - 数据库里的文案（人设正文 / 技能说明书 / 工具参数说明）
 * @returns {string} 填充后的文案
 */
export const fillToolListPlaceholders = (text: string): string => {
  if (!text.includes('{{')) return text;
  let out = replaceAll(text, APPROVABLE_TOOLS_PLACEHOLDER, APPROVABLE_TOOLS.join(TOOL_LIST_SEPARATOR));
  out = replaceAll(out, MUTATION_TOOLS_PLACEHOLDER, MUTATION_TOOLS.join(TOOL_LIST_SEPARATOR));
  return out;
};
