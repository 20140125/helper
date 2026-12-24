/**
 * 按当前页面上下文为快捷示例排序并推荐能力卡问题
 * @param {string[]} examples - 语言包中的示例问题列表
 * @param {string[]} pageLabels - 当前页面名称（本地化名与中文名，取并集做关键词）
 * @param {{ title: string; desc: string; prompt: string }[]} capabilities - 欢迎页能力卡，作为页面级推荐来源
 * @returns {{ examples: string[]; contextIndex: number }} 排序后的列表与首个上下文相关项下标（-1 表示无匹配）
 * @description 命中页面关键词的示例稳定地提到最前；若能力卡与当前页面相关，其 prompt 去重后置于首位。
 *   纯函数，不读取 DOM 或路由，便于在 Model 的 computed 里复用
 */
export const rankAiChatExamples = (
  examples: string[],
  pageLabels: string[],
  capabilities: { title: string; desc: string; prompt: string }[] = [],
): { examples: string[]; contextIndex: number } => {
  const normalize = (text: string): string => text.toLowerCase().replace(/\s+/g, '');
  // 去掉菜单标题里的通用后缀，保留可匹配的语义核心（如「运行日志」「日志」）
  const keywords = pageLabels
    .map(normalize)
    .map((label) => label.replace(/管理|配置|中心|列表|页面|management|settings|panel/g, ''))
    .filter((label) => label.length >= 2);
  if (keywords.length === 0) return { examples: [...examples], contextIndex: -1 };

  const matches = (text: string): boolean => keywords.some((word) => normalize(text).includes(word));
  const scored = examples.map((text, index) => ({
    text,
    index,
    score: matches(text) ? 1 : 0,
  }));
  // 稳定排序：命中项按原顺序整体前移，未命中项顺序不变
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  const ranked = scored.map((item) => item.text);

  const capability = capabilities.find((cap) =>
    matches(cap.title) || matches(cap.desc) || matches(cap.prompt));
  if (!capability) {
    return { examples: ranked, contextIndex: scored[0]?.score ? 0 : -1 };
  }
  return {
    examples: [capability.prompt, ...ranked.filter((text) => text !== capability.prompt)],
    contextIndex: 0,
  };
};
