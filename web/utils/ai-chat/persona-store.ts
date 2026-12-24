/**
 * 贾维斯完整 system prompt 可配置化存储
 * @description 唯一真源是 `hp_env_config.AI_PERSONA`（TEXT，支持多行），代码里不保留任何提示词正文。
 *   启动时载入内存快照，配置页写库后主动刷新，轮询兜底外部直改库；改完下一次对话即时生效，
 *   不用改代码、不用重启、不用发版。库里为空时 system prompt 为空，需在 Web「贾维斯人设」页填写。
 * @note 保持同步 getter 是有意为之：主会话 / 巡检 / 群消息 / 子 Agent / 评测都在同步上下文构建提示词，
 *   异步刷新只发生在启动、保存与后台轮询，避免把整条调用链改成 async。
 * @note 三个按本轮会话替换的占位符：{{AVAILABLE_TOOLS}} / {{SKILL_INDEX}} / {{MEMORY_ITEMS}}；
 *   另有 {{APPROVABLE_TOOLS}} / {{MUTATION_TOOLS}} 按代码里的工具清单常量替换。
 *   全部由 buildSystemPrompt 填充，占位符的位置可以自由移动，删掉某个占位符即不再注入对应数据。
 */
import { AI_PERSONA_KEY, readEnvConfigMap } from '@/utils/env-config';

/** 轮询间隔下限（毫秒），避免配置过小打爆数据库 */
const MIN_REFRESH_INTERVAL_MS = 2000;

/** 默认轮询间隔（毫秒） */
const DEFAULT_REFRESH_INTERVAL_MS = 10000;

/** 内存快照：hp_env_config.AI_PERSONA 的正文；空串表示库里未配置 */
let cachedCustomPrompt = '';

/** 后台轮询定时器 */
let autoRefreshTimer: ReturnType<typeof setInterval> | null = null;

/**
 * 读取当前生效的完整提示词正文（同步）
 * @returns {string} 数据库里的正文；库里为空时返回空串；非空时末尾保证有换行
 * @description 高频调用点全部是同步上下文，这里只读内存，不查库；不做任何内置回退
 */
export const getAiPrompt = (): string => {
  const text = cachedCustomPrompt;
  return text && !text.endsWith('\n') ? `${text}\n` : text;
};

/**
 * 从数据库刷新内存快照
 * @returns {Promise<string>} 刷新后生效的正文
 * @description 库不可用时保留上一份可用快照并抛错，不让贾维斯因一次查询失败失去提示词
 */
export const refreshAiPrompt = async (): Promise<string> => {
  const map = await readEnvConfigMap();
  cachedCustomPrompt = map[AI_PERSONA_KEY] ?? '';
  return getAiPrompt();
};

/**
 * 初始化提示词快照（服务启动时调用）
 * @returns {Promise<string>} 生效的正文
 * @description 依赖 ensureEnvConfigSeed() 先补齐 AI_PERSONA 行；表无该行时按空正文运行，
 *   由启动日志提示管理员到 Web「贾维斯人设」页填写
 */
export const initAiPrompt = async (): Promise<string> => refreshAiPrompt();

/**
 * 启动后台轮询（兜底其它进程 / 直连数据库改动）
 * @param {number} [intervalMs] - 轮询间隔，默认 10 秒，最小 2 秒
 * @returns {void}
 * @description 只在值变化时替换快照；定时器 unref，不阻塞进程退出
 */
export const startAiPromptAutoRefresh = (intervalMs: number = DEFAULT_REFRESH_INTERVAL_MS): void => {
  if (autoRefreshTimer) return;
  autoRefreshTimer = setInterval(() => {
    void (async () => {
      try {
        const map = await readEnvConfigMap();
        const next = map[AI_PERSONA_KEY] ?? '';
        if (next !== cachedCustomPrompt) cachedCustomPrompt = next;
      } catch (err) {
        console.warn('[ai-chat] 贾维斯人设轮询失败，沿用上一次快照：', (err as Error).message);
      }
    })();
  }, Math.max(MIN_REFRESH_INTERVAL_MS, intervalMs));
  autoRefreshTimer.unref();
};

/**
 * 停止后台轮询
 * @returns {void}
 */
export const stopAiPromptAutoRefresh = (): void => {
  if (!autoRefreshTimer) return;
  clearInterval(autoRefreshTimer);
  autoRefreshTimer = null;
};
