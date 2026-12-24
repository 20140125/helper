import type { AiSkillMeta } from '@/types/ai-chat-skill';
import { getAiPrompt } from './persona-store';
import { fillToolListPlaceholders } from './tool-list-placeholders';

/**
 * AI Chat 的 system prompt 组装
 * @description 全部提示词文案（人设 / 安全边界 / 工具规则 / 技能与记忆说明）
 *   都放在 `hp_env_config.AI_PERSONA`，在 Web「贾维斯人设」页维护；本文件不保留任何写死的
 *   提示词句子，只把库里正文里的占位符替换成本轮会话的纯数据。
 * @note 占位符写在正文里，位置可自由移动；删掉某个占位符就表示不再注入对应数据，
 *   完全由数据库里那个字段决定最终 system prompt。库里为空时正文为空，启动日志会告警。
 * @note {{APPROVABLE_TOOLS}} / {{MUTATION_TOOLS}} 由 tool-list-placeholders 按代码常量注入，
 *   与 {{AVAILABLE_TOOLS}} 等按会话注入的占位符共用同一套填充链路。
 * @note 保持同步签名是有意为之：主会话 / 巡检 / 群消息 / 子 Agent / 评测都在同步上下文里构建提示词。
 */

/** 可用工具名清单占位符（未启用工具时替换为空串） */
const TOOLS_PLACEHOLDER = '{{AVAILABLE_TOOLS}}';

/** 技能索引占位符（无技能时替换为空串） */
const SKILLS_PLACEHOLDER = '{{SKILL_INDEX}}';

/** 长期记忆占位符（无记忆时替换为空串） */
const MEMORY_PLACEHOLDER = '{{MEMORY_ITEMS}}';

/**
 * 替换正文中所有同名占位符
 * @param {string} text - 提示词正文
 * @param {string} placeholder - 占位符文本
 * @param {string} value - 本轮会话的纯数据
 * @returns {string} 替换后的正文
 * @description tsconfig target 为 ES2020，没有 String.replaceAll，用 split/join 做全局替换
 */
const fillPlaceholder = (text: string, placeholder: string, value: string): string =>
  text.split(placeholder).join(value);

/**
 * 技能索引纯数据
 * @param {AiSkillMeta[]} skillMetas - 当前用户有权加载的技能索引
 * @returns {string} 每行一条「技能名：说明」；无技能时返回空串
 * @description 【渐进式披露】只列名字与一句话说明，命中后由模型调 load_skill 取全文；
 *   使用规则写在数据库正文里，不在代码里
 */
const buildSkillIndex = (skillMetas: AiSkillMeta[]): string =>
  skillMetas.map((m) => `- ${m.name}：${m.description}`).join('\n');

/**
 * 长期记忆纯数据
 * @param {string[]} memories - 记忆条目正文列表
 * @returns {string} 每行一条记忆；无记忆时返回空串
 * @description 「记忆可能过时、不得当作工具结果」的声明写在数据库正文里
 */
const buildMemoryItems = (memories: string[]): string =>
  memories.map((m) => `- ${m}`).join('\n');

/**
 * 组装完整的 system prompt
 * @param {boolean} enableTools - 是否启用工具
 * @param {string[]} toolNames - 可用工具名清单
 * @param {string[]} [memories] - 长期记忆条目（可选）
 * @param {AiSkillMeta[]} [skillMetas] - 当前用户有权加载的 md 技能索引（可选）
 * @returns {string} 完整 system prompt
 * @description 直接取 hp_env_config.AI_PERSONA 的正文并填充占位符，不再追加任何代码里的段落；
 *   库里为空时返回空串，由启动日志与配置页提示管理员填写
 */
export const buildSystemPrompt = (
  enableTools: boolean,
  toolNames: string[],
  memories?: string[],
  skillMetas?: AiSkillMeta[],
): string => {
  const tools = enableTools && toolNames.length > 0 ? toolNames.join('、') : '';
  let prompt = getAiPrompt();
  prompt = fillPlaceholder(prompt, TOOLS_PLACEHOLDER, tools);
  prompt = fillPlaceholder(prompt, SKILLS_PLACEHOLDER, buildSkillIndex(skillMetas ?? []));
  prompt = fillPlaceholder(prompt, MEMORY_PLACEHOLDER, buildMemoryItems(memories ?? []));
  return fillToolListPlaceholders(prompt);
};
