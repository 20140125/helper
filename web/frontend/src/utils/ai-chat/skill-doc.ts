/**
 * 截取技能说明书正文的可展示部分
 * @param {string} content - 说明书 Markdown 全文
 * @returns {string} 「## 用法」及之后的正文；无该标题时返回全文
 * @description 技能名与一句话说明已由卡片/汇总行展示，正文从第一个二级标题起渲染避免重复
 */
export const extractSkillDocBody = (content: string): string => {
  const heading = content.indexOf('\n## ');
  return (heading > 0 ? content.slice(heading) : content).trim();
};
