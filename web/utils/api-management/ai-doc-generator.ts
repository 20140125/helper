/**
 * AI 生成接口使用说明（Markdown）
 * @description 依据接口元数据、结构化文档骨架与白名单内的后端源码片段调用 LLM，
 *  生成简体中文使用说明；本模块只负责生成文本，落库由路由统一处理
 */
import fs from 'fs';
import path from 'path';
import { PROJECT_DIR } from '@/utils/paths';
import { chatCompletion, validateLlmConfig } from '@/utils/ai-chat/llm-client';
import type { ChatMessage } from '@/types/ai-chat';
import type { ApiItem } from '@/types/api-management';
import { generateApiDoc } from './doc-generator';

/** LLM 单次生成超时（毫秒） */
const AI_DOC_TIMEOUT_MS = 90_000;
/** 单个源码文件进入提示词的最大字符数 */
const MAX_SOURCE_FILE_CHARS = 6000;
/** 所有源码片段进入提示词的总字符上限 */
const MAX_SOURCE_CONTEXT_CHARS = 16000;
/** 自动文档隐藏标记：AI 文档不带此标记，避免后续被模板文档覆盖 */
const AUTO_DOC_MARKER_PATTERN = /<!--\s*api-doc:auto-generated\s*-->/g;

/**
 * 安全解析白名单内的项目源码路径
 * @param {string} rel - 相对项目根的路径
 * @returns {string | null} 允许的绝对路径，否则 null
 */
const resolveSafeSourcePath = (rel: string): string | null => {
  if (!/^web\/(routes|types)\/[a-z0-9_-]+\.ts$/i.test(rel)) return null;
  const abs = path.resolve(PROJECT_DIR, rel);
  const check = path.relative(PROJECT_DIR, abs).split(path.sep).join('/');
  return check === rel ? abs : null;
};

/**
 * 推断与接口最相关的路由/类型源码候选文件
 * @param {ApiItem} item - 接口条目元数据
 * @returns {string[]} 相对项目根的文件路径列表
 */
const buildSourceCandidates = (item: ApiItem): string[] => {
  const segments = item.path.replace(/^\/api\//, '').split('/').filter(Boolean);
  const bases = new Set<string>();
  const addBase = (value: string | undefined): void => {
    if (!value || value.startsWith(':')) return;
    const base = value.replace(/[^a-z0-9-]/gi, '').toLowerCase();
    if (!base) return;
    bases.add(base);
    if (base.endsWith('s')) bases.add(base.slice(0, -1));
  };
  addBase(segments[0]);
  addBase(segments[1]);
  item.item_key.replace(/^api_/, '').split('_').slice(0, 2).forEach(addBase);
  const files = new Set<string>(['web/types/api-management.ts']);
  for (const base of bases) {
    files.add(`web/routes/${base}.ts`);
    files.add(`web/types/${base}.ts`);
  }
  return [...files];
};

/**
 * 脱敏源码中的密钥字面量，避免随提示词外发
 * @param {string} source - 源码片段
 * @returns {string} 脱敏后的源码片段
 */
const redactSecrets = (source: string): string => source.replace(
  /((?:api[_-]?key|token|password|secret)\s*[:=]\s*)(['"`])[^'"`]+\2/gi,
  "$1'<redacted>'",
);

/**
 * 读取并拼装接口相关的源码上下文
 * @param {ApiItem} item - 接口条目元数据
 * @returns {string} 带文件名分隔的源码上下文
 */
const buildSourceContext = (item: ApiItem): string => {
  const chunks: string[] = [];
  let total = 0;
  for (const rel of buildSourceCandidates(item)) {
    const abs = resolveSafeSourcePath(rel);
    if (!abs || !fs.existsSync(abs)) continue;
    const remaining = MAX_SOURCE_CONTEXT_CHARS - total;
    if (remaining <= 0) break;
    let source = '';
    try {
      source = redactSecrets(fs.readFileSync(abs, 'utf-8')).slice(
        0,
        Math.min(MAX_SOURCE_FILE_CHARS, remaining),
      );
    } catch {
      continue;
    }
    chunks.push(`### ${rel}\n\`\`\`typescript\n${source}\n\`\`\``);
    total += source.length + rel.length + 32;
  }
  return chunks.length > 0
    ? chunks.join('\n\n')
    : '未找到对应后端源码片段；请严格依据接口元数据与文档骨架生成，不得编造字段。';
};

/**
 * 剥离 LLM 输出的代码围栏并移除自动文档标记
 * @param {string} raw - LLM 原始输出
 * @param {string} fallback - 生成失败时使用的模板文档
 * @returns {string} 可直接入库的 Markdown 文档
 */
const finalizeDoc = (raw: string, fallback: string): string => {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:markdown|md|text)?\s*([\s\S]*?)\s*```$/i);
  const cleaned = (fenced?.[1] ?? trimmed).replace(AUTO_DOC_MARKER_PATTERN, '').trim();
  const safeFallback = fallback.replace(AUTO_DOC_MARKER_PATTERN, '').trim();
  if (!cleaned.startsWith('#') || cleaned.length < 80) return `${safeFallback}\n`;
  return `${cleaned}\n`;
};

/**
 * 构造 AI 文档生成消息
 * @param {ApiItem} item - 接口条目元数据
 * @param {string} categoryName - 分类名称
 * @param {string} skeleton - 结构化文档骨架
 * @param {string} sourceContext - 后端源码上下文
 * @returns {ChatMessage[]} 非流式 chatCompletion 消息
 */
const buildMessages = (
  item: ApiItem,
  categoryName: string,
  skeleton: string,
  sourceContext: string,
): ChatMessage[] => {
  const metadata = {
    item_key: item.item_key,
    category_id: item.category_id,
    categoryName,
    name: item.name,
    method: item.method,
    path: item.path,
    description: item.description,
    enabled: item.enabled,
    updated_at: item.updated_at,
  };
  const system: ChatMessage = {
    role: 'system',
    content: [
      '你是严谨的 API 文档工程师。只依据提供的接口元数据、文档骨架和真实后端源码片段，生成简体中文 Markdown 使用说明。',
      '要求：',
      '1. 只输出 Markdown 正文，首行必须是 # 标题；不要输出解释、代码块围栏或 HTML 注释。',
      '2. 保留骨架的章节顺序：用途、鉴权与权限、路径参数、请求参数、响应、调用示例、备注；内容可比骨架更具体。',
      '3. 请求字段、响应字段、错误码只能写源码中明确出现的内容；源码没有明确依据时写「以后端路由实现为准」，禁止编造。',
      '4. 鉴权统一写 `Authorization: Bearer <JWT>`；不得输出任何真实密钥、Token、密码的具体值。',
      '5. curl 示例使用 http://localhost:9527 与 <JWT> 占位；路径参数保留源码中的占位符写法。',
      '6. 不要添加自动文档标记，不要输出 Markdown 之外的任何文字。',
    ].join('\n'),
  };
  const user: ChatMessage = {
    role: 'user',
    content: [
      `接口元数据：\n${JSON.stringify(metadata, null, 2)}`,
      `参考文档骨架：\n${skeleton}`,
      `后端源码片段：\n${sourceContext}`,
      '请生成该接口最终的使用说明 Markdown。',
    ].join('\n\n'),
  };
  return [system, user];
};

/**
 * 调用 LLM 生成接口使用说明
 * @param {ApiItem} item - 接口条目元数据
 * @param {string} categoryName - 分类名称
 * @param {string} syncedAt - 本次同步时间
 * @param {string} [model] - 可选模型 ID
 * @returns {Promise<string>} 可直接写入 doc_markdown 的 Markdown 文档
 * @description 先校验模型配置；源码读取走路径白名单、脱敏与截断；超时或异常由路由转成接口错误
 */
export const generateAiApiDoc = async (
  item: ApiItem,
  categoryName: string,
  syncedAt: string,
  model?: string,
): Promise<string> => {
  const configError = await validateLlmConfig(model);
  if (configError) throw new Error(configError);

  const skeleton = generateApiDoc(item, categoryName, syncedAt);
  const messages = buildMessages(item, categoryName, skeleton, buildSourceContext(item));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_DOC_TIMEOUT_MS);
  try {
    const result = await chatCompletion(messages, undefined, model, controller.signal);
    return finalizeDoc(result.content ?? '', skeleton);
  } catch (err) {
    if (controller.signal.aborted) throw new Error('AI 生成超时，请稍后重试');
    throw err;
  } finally {
    clearTimeout(timer);
  }
};
