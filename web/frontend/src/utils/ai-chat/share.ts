import { ChatRole } from '@/types/ai-chat';
import type { UiMessage } from '@/types/ai-chat';

/** 导出 Markdown 用到的文案（由语言包注入，避免 utils 里写死中文） */
export interface ShareMarkdownLabels {
  /** 用户消息标题 */
  user: string;
  /** 助手消息标题 */
  assistant: string;
  /** 导出来源说明 */
  exportedBy: string;
  /** 图片附件省略提示 */
  imageOmitted: string;
  /** 工具调用提示 */
  toolsUsed: string;
}

/** 导出文件名的最大标题长度 */
const MAX_FILE_TITLE_CHARS = 60;

/**
 * 把会话消息导出为可分享的 Markdown
 * @param {string} title - 会话标题
 * @param {UiMessage[]} messages - 会话消息（已转为 UI 消息，tool 结果合并到 assistant）
 * @param {ShareMarkdownLabels} labels - 语言包文案
 * @param {Date} [exportedAt] - 导出时间，默认当前时间
 * @returns {string} Markdown 全文
 * @description 只导出可见对话：思考过程、图片 Data URL、工具调用原始结果都不写入，
 *   工具名与图片附件仅留一行提示，避免把内部过程与数 MB 的 base64 带进分享内容
 */
export const buildConversationMarkdown = (
  title: string,
  messages: UiMessage[],
  labels: ShareMarkdownLabels,
  exportedAt: Date = new Date(),
): string => {
  const head = [
    `# ${title.trim() || labels.assistant}`,
    '',
    `> ${labels.exportedBy} · ${exportedAt.toLocaleString()}`,
    '',
  ];
  const body = messages.flatMap((m) => {
    const blocks = [
      `## ${m.role === ChatRole.User ? labels.user : labels.assistant}`,
      '',
      (m.content ?? '').trim(),
    ];
    if (m.images?.length) {
      blocks.push('', `> ${labels.imageOmitted} (${m.images.length})`);
    }
    if (m.tool_calls?.length) {
      const names = m.tool_calls.map((call) => call.name).join(', ');
      blocks.push('', `> ${labels.toolsUsed}: ${names}`);
    }
    blocks.push('', '---', '');
    return blocks;
  });
  return [...head, ...body].join('\n').trimEnd().concat('\n');
};

/**
 * 构造导出的 .md 文件名
 * @param {string} title - 会话标题
 * @param {Date} [date] - 导出时间，默认当前时间
 * @returns {string} 形如「会话标题-20261230-1720.md」的安全文件名
 */
export const buildShareFileName = (title: string, date: Date = new Date()): string => {
  const safeTitle = title
    .replace(/[\\/:*?"<>|\r\n\t]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_FILE_TITLE_CHARS);
  const stamp = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
    '-',
    String(date.getHours()).padStart(2, '0'),
    String(date.getMinutes()).padStart(2, '0'),
  ].join('');
  return `${safeTitle || 'jarvis-chat'}-${stamp}.md`;
};

/**
 * 触发浏览器下载 Markdown 文件
 * @param {string} fileName - 文件名（含 .md）
 * @param {string} content - Markdown 正文
 * @returns {void}
 * @description 纯前端 Blob 下载，不经过后端；URL 在下载触发后下一轮事件循环释放
 */
export const downloadMarkdownFile = (fileName: string, content: string): void => {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
