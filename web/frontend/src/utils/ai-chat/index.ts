// AI Chat 工具函数 barrel 导出

// SSE 解析相关
export {
  consumeSseBuffer,
  parseAndDispatchSseBlock,
  dispatchSseEvent,
  consumeSseStream,
  isClientAbort,
} from './sse-parser';

// 消息转换相关
export {
  genId,
  normalizeContent,
  extractMessageImages,
  parseToolResult,
  toUiToolCall,
  toUiMessage,
  convertToUiMessages,
} from './message-converter';

// Markdown 渲染（聊天气泡）
export {
  renderChatMarkdown,
  IMAGE_PLACEHOLDER_CLASS,
  MERMAID_PLACEHOLDER_CLASS,
} from './chat-markdown';

// 工具调用卡片：参数 / 结果格式化 + 工具说明解析
export {
  formatToolArgs,
  formatToolResult,
  extractToolParameterDocs,
} from './tool-call-format';

// 欢迎页相对时间格式化
export {
  formatWelcomeRelativeTime,
  type WelcomeRelativeTimeLabels,
} from './welcome-time';

// 快捷示例按当前页面上下文排序
export { rankAiChatExamples } from './context-examples';

// 输入草稿本地持久化
export { readAiChatDraft, writeAiChatDraft } from './draft';

// 工具说明 → 能力摘要
export { formatToolLabel } from './tool-label';

// 站内路由链接（裸路由补链接）
export { linkifyInternalPaths, internalLinkAttrs } from './internal-link';

// 渲染项推导（时间分隔条 + 回合 turnStart）
export {
  computeTurnBoundary,
  buildAiChatRenderItems,
  AI_CHAT_TIME_GROUP_GAP_MS,
  type AiChatRenderItem,
} from './render-items';

// 消息查找与占位消息构造
export {
  findPrevUserIndex,
  findPrevUserText,
  makePlaceholderMessage,
  findToolCallById,
} from './message-finders';

// 图片附件（上传压缩为 Data URL）
export {
  MAX_ATTACHED_IMAGES,
  fileToCompressedDataUrl,
  pickImageFiles,
} from './image-attachment';

// 聊天文档附件（读取本地 md 正文作为本轮上下文）
export {
  MAX_ATTACHED_DOCUMENTS,
  MAX_DOCUMENT_CHARS,
  pickDocumentFiles,
  readDocumentFile,
} from './document-attachment';

// 技能说明书正文截取
export { extractSkillDocBody } from './skill-doc';

// 会话分享：Markdown 导出 / .md 下载
export {
  buildConversationMarkdown,
  buildShareFileName,
  downloadMarkdownFile,
  type ShareMarkdownLabels,
} from './share';

// 「全部能力」最近使用记录（localStorage）
export { readRecentTools, markToolUsed } from './tool-usage';

// 皮肤配置：规范化预设/用户配置、图片本体解码与局部 CSS 变量构建
export {
  normalizeAiChatSkinPresets,
  normalizeAiChatSkinSettings,
  buildAiChatSkinStyle,
  toAiChatSkinBlob,
} from './skin';
