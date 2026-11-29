import type { ToolImplementation, ToolResult } from '@/types/ai-chat';

/** MyMemory 免费翻译接口（无需 Key，有日限额） */
const MYMEMORY_URL = 'https://api.mymemory.translated.net/get';

/** 单次请求超时（毫秒） */
const TIMEOUT_MS = 10000;

/** 单次翻译文本上限（字符），超出接口会拒绝 */
const MAX_TEXT_LEN = 500;

/** MyMemory 响应结构（只取需要的字段） */
interface MyMemoryResponse {
  responseData?: { translatedText?: string };
  responseStatus?: number;
  responseDetails?: string;
  matches?: Array<{ translation?: string; quality?: number | string }>;
}

/**
 * 读取字符串参数
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串，字符串去首尾空白
 */
const paramText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 校验待翻译文本
 * @param {string} text - 归一化后的待翻译内容
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateText = (text: string): ToolResult | null => {
  if (!text) {
    return { ok: false, data: '缺少待翻译内容（text）' };
  }
  if (text.length > MAX_TEXT_LEN) {
    return { ok: false, data: `单次翻译上限 ${MAX_TEXT_LEN} 字符，当前 ${text.length} 字，请分段` };
  }
  return null;
};

/**
 * 读取带默认值的语言参数（空串回退默认值）
 * @param {unknown} value - 原始参数
 * @param {string} fallback - 缺省值
 * @returns {string} 归一化后的语言码
 */
const paramTextOrDefault = (value: unknown, fallback: string): string => paramText(value) || fallback;

/**
 * 自动识别源语言：含中文则 zh-CN，否则 en
 * @param {string} text - 待翻译内容
 * @returns {string} 源语言码
 */
const detectSourceLang = (text: string): string => (/[\u4e00-\u9fa5]/.test(text) ? 'zh-CN' : 'en');

/** 归一化后的语言参数 */
type LangParams = { target: string; source: string };

/**
 * 解析目标 / 源语言参数
 * @param {Record<string, unknown>} args - 工具入参
 * @param {string} text - 待翻译内容（用于自动识别源语言）
 * @returns {LangParams} 归一化后的语言参数
 */
const parseLangParams = (args: Record<string, unknown>, text: string): LangParams => {
  const target = paramTextOrDefault(args.target, 'zh-CN');
  const rawSource = paramTextOrDefault(args.source, 'auto');
  // MyMemory 不支持 auto，自动识别时按中英判断：含中文则源为 zh-CN，否则 en
  const source = rawSource === 'auto' ? detectSourceLang(text) : rawSource;
  return { target, source };
};

/**
 * 组装翻译请求 URL
 * @param {string} text - 待翻译内容
 * @param {LangParams} langs - 归一化后的语言参数
 * @returns {string} 请求地址
 */
const buildUrl = (text: string, langs: LangParams): string =>
  `${MYMEMORY_URL}?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(`${langs.source}|${langs.target}`)}`;

/**
 * 从响应中提取译文（去首尾空白）
 * @param {MyMemoryResponse | null} data - 接口响应
 * @returns {string} 译文，无结果为空串
 */
const extractTranslated = (data: MyMemoryResponse | null): string =>
  (data?.responseData?.translatedText ?? '').trim();

/**
 * 组装「翻译无结果」错误
 * @param {MyMemoryResponse | null} data - 接口响应
 * @returns {ToolResult} 错误结果
 */
const buildNoResult = (data: MyMemoryResponse | null): ToolResult => ({
  ok: false,
  data: `翻译无结果：${data?.responseDetails ?? '接口未返回译文'}`,
});

/**
 * 判断译文是否为接口限额提示
 * @param {string} translated - 译文
 * @returns {boolean} 命中限额提示返回 true
 */
const isLimitWarning = (translated: string): boolean =>
  /MYMEMORY WARNING|QUERY LENGTH LIMIT|USAGE LIMIT/i.test(translated);

/**
 * 组装翻译成功结果
 * @param {string} text - 原文
 * @param {LangParams} langs - 语言参数
 * @param {string} translated - 译文
 * @returns {ToolResult} 工具结果
 */
const buildSuccess = (text: string, langs: LangParams, translated: string): ToolResult => ({
  ok: true,
  data: {
    source_lang: langs.source,
    target_lang: langs.target,
    original: text,
    translated,
  },
  summary: `【${langs.source} → ${langs.target}】${translated}`,
});

/**
 * translate 工具实现
 * @description 调用免费公开翻译接口做短句互译，无需 API Key。
 *              适合标题、报错信息、接口返回的英文内容快速看懂；长文本请分段。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "这句话什么意思：connection reset by peer"  → { text: 'connection reset by peer' }
 *   - "把'服务已启动'翻译成英文"                    → { text: '服务已启动', target: 'en' }
 */
export const translateTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const text = paramText(args.text);
    const invalid = validateText(text);
    if (invalid) return invalid;

    const langs = parseLangParams(args, text);
    const url = buildUrl(text, langs);
    let data: MyMemoryResponse | null = null;
    try {
      const resp = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!resp.ok) {
        return { ok: false, data: `翻译接口返回 ${resp.status}，请稍后重试` };
      }
      data = await resp.json() as MyMemoryResponse;
    } catch (err) {
      return { ok: false, data: `翻译失败：${(err as Error).message}` };
    }

    const translated = extractTranslated(data);
    if (!translated) {
      return buildNoResult(data);
    }
    // MYMEMORY 超出限额时会把提示语放在译文里，识别出来如实告知
    if (isLimitWarning(translated)) {
      return { ok: false, data: `翻译接口提示：${translated}` };
    }

    return buildSuccess(text, langs, translated);
  },
};
