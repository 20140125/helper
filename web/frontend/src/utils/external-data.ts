/**
 * 外部数据详情页展示工具
 * @description 只放纯函数：把 extra_json 原文转换成易读的 Markdown
 */

/**
 * 把 JSON 正文转换成易读的 Markdown
 * @param {string} body - 原始 JSON 正文
 * @param {string} truncatedLabel - 内容截断提示文案（来自 i18n）
 * @returns {string | null} Markdown 文本；正文不是合法 JSON 时返回 null
 * @description 对象渲染成键值列表，结构一致的数组渲染成表格，超过 20000 字符时截断
 */
export const jsonToMarkdown = (body: string, truncatedLabel: string): string | null => {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  const maxLength = 20000;
  const lines: string[] = [];
  let size = 0;
  let truncated = false;
  const push = (line: string): void => {
    if (truncated) return;
    const remaining = maxLength - size - 1;
    if (remaining <= 0) {
      truncated = true;
      return;
    }
    if (line.length > remaining) {
      lines.push(`${line.slice(0, Math.max(0, remaining - 1))}…`);
      truncated = true;
      return;
    }
    lines.push(line);
    size += line.length + 1;
  };
  const escapeInline = (value: string): string =>
    value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/`/g, '\\`').replace(/\r?\n/g, ' ').trim();
  const isPlain = (value: unknown): boolean => value === null || typeof value !== 'object';
  const primitive = (value: unknown): string => {
    if (value === null) return '`null`';
    if (typeof value === 'number' || typeof value === 'boolean') return `\`${String(value)}\``;
    const text = escapeInline(String(value));
    return text ? `\`${text}\`` : '`""`';
  };
  const renderTable = (items: Array<Record<string, unknown>>, indent: string): string[] => {
    const keys = Array.from(new Set(items.flatMap((item) => Object.keys(item)))).slice(0, 8);
    const cell = (value: unknown): string => (isPlain(value)
      ? primitive(value)
      : `\`${escapeInline(JSON.stringify(value))}\``);
    return [
      `${indent}| ${keys.map(escapeInline).join(' | ')} |`,
      `${indent}| ${keys.map(() => '---').join(' | ')} |`,
      ...items.slice(0, 50).map((item) => `${indent}| ${keys.map((key) => cell(item[key])).join(' | ')} |`),
    ];
  };
  const render = (value: unknown, depth: number): void => {
    if (truncated) return;
    const indent = '  '.repeat(depth);
    if (depth > 6) {
      push(`${indent}- \`…\``);
      return;
    }
    if (isPlain(value)) {
      push(`${indent}- ${primitive(value)}`);
      return;
    }
    if (Array.isArray(value)) {
      if (value.length === 0) {
        push(`${indent}- \`[]\``);
        return;
      }
      const objects = value.filter((item) => item !== null && typeof item === 'object' && !Array.isArray(item));
      if (objects.length === value.length && depth < 3) {
        renderTable(objects as Array<Record<string, unknown>>, indent).forEach(push);
        return;
      }
      value.forEach((item, index) => {
        if (truncated) return;
        if (isPlain(item)) push(`${indent}- **${index + 1}**: ${primitive(item)}`);
        else {
          push(`${indent}- **${index + 1}**`);
          render(item, depth + 1);
        }
      });
      return;
    }
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) {
      push(`${indent}- \`{}\``);
      return;
    }
    for (const [key, val] of entries) {
      if (truncated) return;
      if (isPlain(val)) push(`${indent}- **${escapeInline(key)}**: ${primitive(val)}`);
      else {
        push(`${indent}- **${escapeInline(key)}**`);
        render(val, depth + 1);
      }
    }
  };
  render(data, 0);
  if (truncated && truncatedLabel) lines.push(`> ${truncatedLabel}`);
  return lines.length > 0 ? lines.join('\n') : '`{}`';
};
