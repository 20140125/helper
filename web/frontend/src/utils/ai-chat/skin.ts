import {
  AI_CHAT_SKIN_CUSTOM_VARS,
  AI_CHAT_SKIN_MAX_DATA_URL_CHARS,
  DEFAULT_AI_CHAT_SKIN_SETTINGS,
} from '@/constants/ai-chat-skin';
import type { AiChatSkinPreset, AiChatSkinSettings } from '@/types/ai-chat-skin';

/**
 * 背景图地址白名单：站内 /card-images 短地址，或历史 data URL（兼容未迁移数据）
 * @description 图片本体存 hp_card_images，配置里只留短地址；值会拼进 CSS url()，
 *              禁止外链、协议、引号与路径穿越字符
 */
const SAFE_BACKGROUND_URL = /^(?:data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+|\/card-images\/[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp|gif)\?v=[a-f0-9]{32})$/i;

/**
 * 预设 CSS 值中的危险片段
 * @description 预设来自数据库，最终会进入 style 与 CSS 变量，禁止分隔符、引号与外部 url()
 */
const UNSAFE_CSS_PATTERN = /[<>{};"']|javascript:|url\s*\(/i;

/**
 * 判断预设 CSS 值是否为安全字符串
 * @param {unknown} value - 待校验的字段值
 * @returns {boolean} 是字符串且不含危险片段时返回 true
 * @description 预设值最终进入 style 与 CSS 变量，非字符串或含危险片段一律丢弃
 */
const isSafeCssValue = (value: unknown): value is string =>
  typeof value === 'string' && !UNSAFE_CSS_PATTERN.test(value);

/**
 * 规范化预设变量字典
 * @param {unknown} rawVars - 预设的 vars 字段
 * @returns {Record<string, string>} 键为 --xxx 且值安全的变量字典
 * @description 非对象或数组一律视作空字典；逐条过滤非法键与危险 CSS 值
 */
const normalizeAiChatSkinVars = (rawVars: unknown): Record<string, string> => {
  const vars: Record<string, string> = {};
  if (!rawVars || typeof rawVars !== 'object' || Array.isArray(rawVars)) return vars;
  for (const [key, itemValue] of Object.entries(rawVars as Record<string, unknown>)) {
    if (!/^--[a-z0-9-]+$/i.test(key)) continue;
    if (!isSafeCssValue(itemValue)) continue;
    vars[key] = itemValue;
  }
  return vars;
};

/**
 * 校验并组装单条皮肤预设
 * @param {unknown} item - 预设列表中的单条原始数据
 * @param {number} fallbackSortOrder - 缺少合法排序值时的兜底序号
 * @returns {AiChatSkinPreset | null} 字段合法时返回预设，否则返回 null
 * @description ID、双语名称、色块与背景图均须合法；变量字典单独规范化
 */
const normalizeAiChatSkinPreset = (
  item: unknown,
  fallbackSortOrder: number,
): AiChatSkinPreset | null => {
  if (!item || typeof item !== 'object') return null;
  const value = item as Record<string, unknown>;
  if (typeof value.skinKey !== 'string' || !/^[a-z0-9_-]{1,32}$/i.test(value.skinKey)) return null;
  const { labelZh, labelEn, swatch, bgImage } = value;
  if (typeof labelZh !== 'string' || typeof labelEn !== 'string') return null;
  if (!isSafeCssValue(swatch) || !isSafeCssValue(bgImage)) return null;
  return {
    skinKey: value.skinKey,
    labelZh,
    labelEn,
    swatch,
    bgImage,
    vars: normalizeAiChatSkinVars(value.vars),
    sortOrder: typeof value.sortOrder === 'number' ? value.sortOrder : fallbackSortOrder,
    enabled: value.enabled !== false,
  };
};

/**
 * 规范化服务端返回的预设列表
 * @param {unknown} raw - GET /skin/presets 的 data.presets
 * @returns {AiChatSkinPreset[]} 合法预设；全部非法时返回空数组由 Store 兜底
 * @description 逐条校验 ID、名称、CSS 值与变量字典，杜绝脏数据进入 style
 */
export const normalizeAiChatSkinPresets = (raw: unknown): AiChatSkinPreset[] => {
  if (!Array.isArray(raw)) return [];
  const result: AiChatSkinPreset[] = [];
  for (const item of raw) {
    const preset = normalizeAiChatSkinPreset(item, result.length + 1);
    if (!preset) continue;
    result.push(preset);
  }
  return result.sort((a, b) => a.sortOrder - b.sortOrder);
};

/**
 * 规范化服务端返回的用户皮肤配置
 * @param {unknown} raw - 接口返回的 skin 字段
 * @param {AiChatSkinPreset[]} presets - 当前已启用的预设
 * @returns {AiChatSkinSettings} 合法皮肤配置
 * @description 未知预设 ID 与非法图片数据均降级为默认值，避免脏数据影响渲染
 */
export const normalizeAiChatSkinSettings = (
  raw: unknown,
  presets: AiChatSkinPreset[],
): AiChatSkinSettings => {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_AI_CHAT_SKIN_SETTINGS };
  }
  const value = raw as Partial<AiChatSkinSettings>;
  const skinId = presets.some((item) => item.skinKey === value.skinId && item.enabled)
    ? String(value.skinId)
    : DEFAULT_AI_CHAT_SKIN_SETTINGS.skinId;
  const backgroundUrl = typeof value.backgroundUrl === 'string'
    && value.backgroundUrl.length <= AI_CHAT_SKIN_MAX_DATA_URL_CHARS
    && SAFE_BACKGROUND_URL.test(value.backgroundUrl)
    ? value.backgroundUrl
    : '';
  return { skinId, backgroundUrl };
};

/**
 * 专用皮肤变量与预设配色字段的对应关系
 * @description 集中定义一套 --ai-chat-* 变量，组件与 TDesign 都只认这套变量，避免出现
 *   「文字跟随皮肤、背景仍用站点主题」的错配
 */
const CANONICAL_VAR_SOURCES: ReadonlyArray<readonly [string, string]> = [
  ['--ai-chat-surface', '--bg-card'],
  ['--ai-chat-panel-bg', '--bg-secondary'],
  ['--ai-chat-bubble-bg', '--bg-tertiary'],
  ['--ai-chat-code-bg', '--bg-card'],
  ['--ai-chat-hover', '--bg-hover'],
  ['--ai-chat-border', '--border-color'],
  ['--ai-chat-text', '--text-primary'],
  ['--ai-chat-text-secondary', '--text-secondary'],
  ['--ai-chat-text-muted', '--text-muted'],
  ['--ai-chat-accent', '--accent-primary'],
  ['--ai-chat-accent-rgb', '--accent-primary-rgb'],
  ['--ai-chat-accent-bg', '--accent-primary-bg'],
  ['--ai-chat-accent-green', '--accent-green'],
];

/**
 * 项目通用变量 → 专用皮肤变量
 * @description ai-chat 组件历史样式大量使用 --bg-* / --text-* / --accent-*，统一映射到同一套皮肤色
 */
const PROJECT_VAR_MAP: Record<string, string> = {
  '--bg-card': 'var(--ai-chat-surface)',
  '--bg-primary': 'var(--ai-chat-surface)',
  '--bg-secondary': 'var(--ai-chat-panel-bg)',
  '--bg-tertiary': 'var(--ai-chat-bubble-bg)',
  '--bg-hover': 'var(--ai-chat-hover)',
  '--card-bg': 'var(--ai-chat-surface)',
  '--input-bg': 'var(--ai-chat-panel-bg)',
  '--border-color': 'var(--ai-chat-border)',
  '--text-primary': 'var(--ai-chat-text)',
  '--text-secondary': 'var(--ai-chat-text-secondary)',
  '--text-muted': 'var(--ai-chat-text-muted)',
  '--accent-primary': 'var(--ai-chat-accent)',
  '--accent-primary-rgb': 'var(--ai-chat-accent-rgb)',
  '--accent-primary-bg': 'var(--ai-chat-accent-bg)',
  '--accent-green': 'var(--ai-chat-accent-green)',
};

/**
 * TDesign 内部变量 → 专用皮肤变量
 * @description Drawer 容器、Button、Input、Textarea 的颜色由 --td-* 决定，不覆盖会绕过皮肤
 */
const TDESIGN_VAR_MAP: Record<string, string> = {
  '--td-bg-color-container': 'var(--ai-chat-surface)',
  '--td-bg-color-container-hover': 'var(--ai-chat-hover)',
  '--td-bg-color-container-active': 'var(--ai-chat-hover)',
  '--td-bg-color-secondarycontainer': 'var(--ai-chat-panel-bg)',
  '--td-bg-color-component': 'var(--ai-chat-panel-bg)',
  '--td-bg-color-component-hover': 'var(--ai-chat-hover)',
  '--td-bg-color-component-active': 'var(--ai-chat-hover)',
  '--td-text-color-primary': 'var(--ai-chat-text)',
  '--td-text-color-secondary': 'var(--ai-chat-text-secondary)',
  '--td-text-color-placeholder': 'var(--ai-chat-text-muted)',
  '--td-border-level-1-color': 'var(--ai-chat-border)',
  '--td-brand-color': 'var(--ai-chat-accent)',
};

/**
 * 把校验过的图片 data URL 解码成 Blob
 * @param {string} dataUrl - 图片本体 data URL
 * @returns {Blob | null} 解码后的 Blob；格式非法或环境不支持时返回 null
 * @description 浏览器对单个 CSS 自定义属性值有约 2MiB 上限，MB 级 data URL 不能
 *   直接拼进 --ai-chat-bg-image；先还原成 Blob，再由 Store 生成短地址
 */
export const toAiChatSkinBlob = (dataUrl: string): Blob | null => {
  if (typeof atob !== 'function' || typeof Blob === 'undefined') return null;
  const matched = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
  if (!matched) return null;
  try {
    const binary = atob(matched[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: matched[1] });
  } catch {
    return null;
  }
};

/**
 * 构建聊天抽屉的局部 CSS 变量
 * @param {AiChatSkinSettings} settings - 当前用户皮肤配置
 * @param {AiChatSkinPreset[]} presets - 数据库读取的预设列表
 * @param {string} backgroundObjectUrl - 自定义背景图的短 Blob 地址（由 Store 生成）
 * @returns {Record<string, string>} 绑定到抽屉根节点与浮层的 CSS 变量
 * @description 无任何配色覆盖时返回空对象，完全沿用站点明暗主题；其余情况统一注入
 *   --ai-chat-*、项目通用变量与 TDesign 内部变量三层映射；自定义背景图叠加暗色遮罩。
 *   背景图一律使用短地址，绝不把图片本体写进 CSS（超过浏览器 2MiB 上限会被静默丢弃）
 */
export const buildAiChatSkinStyle = (
  settings: AiChatSkinSettings,
  presets: AiChatSkinPreset[],
  backgroundObjectUrl: string = '',
): Record<string, string> => {
  const preset = presets.find((item) => item.skinKey === settings.skinId && item.enabled);
  const hasBackground = Boolean(
    settings.backgroundUrl
    && settings.backgroundUrl.length <= AI_CHAT_SKIN_MAX_DATA_URL_CHARS
    && SAFE_BACKGROUND_URL.test(settings.backgroundUrl),
  );
  if (!hasBackground && (!preset || (Object.keys(preset.vars).length === 0 && !preset.bgImage))) {
    return {};
  }

  const source: Record<string, string> = hasBackground
    ? { ...(preset?.vars ?? {}), ...AI_CHAT_SKIN_CUSTOM_VARS }
    : { ...(preset?.vars ?? {}) };
  const style: Record<string, string> = {};
  for (const [canonical, sourceKey] of CANONICAL_VAR_SOURCES) {
    const value = source[sourceKey];
    if (value) {
      style[canonical] = value;
    }
  }
  Object.assign(style, PROJECT_VAR_MAP, TDESIGN_VAR_MAP);

  if (hasBackground) {
    if (backgroundObjectUrl) {
      style['--ai-chat-bg-image'] =
        `linear-gradient(rgba(8, 12, 22, 0.55), rgba(8, 12, 22, 0.55)), url("${backgroundObjectUrl}")`;
    }
  } else if (preset?.bgImage) {
    style['--ai-chat-bg-image'] = preset.bgImage;
  }
  return style;
};
