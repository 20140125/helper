import { listLogSources, isLogSourceValid, clearLogSource } from '@/routes/utils';
import type { LogSourceInfo } from '@/types/log';
import type { ToolImplementation, ToolResult } from '@/types/ai-chat';

/**
 * 把字节数格式化为易读文本
 * @param {number} bytes - 字节数
 * @returns {string} 形如「2.4 MB」的文本
 */
const formatSize = (bytes: number): string => {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
};

/** 清单快照读取结果：成功带来源列表，失败带错误结果 */
type SourcesSnapshot =
  | { ok: true; sources: LogSourceInfo[] }
  | { ok: false; result: ToolResult };

/**
 * 读取字符串参数
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串，字符串去首尾空白
 */
const paramText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 校验 action 是否受支持
 * @param {string} action - 归一化后的 action
 * @returns {ToolResult | null} 不支持时返回错误结果，支持返回 null
 */
const validateAction = (action: string): ToolResult | null => {
  if (action !== 'clear' && action !== 'clear_all') {
    return { ok: false, data: `不支持的 action：${action}（只支持 clear / clear_all）` };
  }
  return null;
};

/**
 * 读取日志来源清单快照（库聚合），查询失败转成工具错误结果
 * @returns {Promise<SourcesSnapshot>} 读取结果
 */
const loadSources = async (): Promise<SourcesSnapshot> => {
  // 列表快照来自库聚合：既用于体积统计，也用于 clear_all 的目标集合
  try {
    return { ok: true, sources: await listLogSources() };
  } catch (err) {
    return { ok: false, result: { ok: false, data: `日志来源清单查询失败：${(err as Error).message}` } };
  }
};

/**
 * clear_all：清空所有有记录的日志来源
 * @param {LogSourceInfo[]} sources - 来源清单快照
 * @returns {Promise<ToolResult>} 工具结果
 */
const clearAllLogs = async (sources: LogSourceInfo[]): Promise<ToolResult> => {
  const targets = sources.filter((s) => s.rows > 0);
  if (targets.length === 0) {
    return { ok: true, data: { cleared: [], freed_bytes: 0 }, summary: '库里本来就没有日志记录，无需清空' };
  }
  const freedBytes = targets.reduce((sum, s) => sum + s.bytes, 0);
  const cleared = targets.map((s) => ({ source: s.source, size: s.bytes }));
  await Promise.all(targets.map((s) => clearLogSource(s.source)));
  return {
    ok: true,
    data: { cleared, freed_bytes: freedBytes },
    summary: `已清空 ${cleared.length} 个日志来源（删除对应库记录），释放 ${formatSize(freedBytes)}`,
  };
};

/**
 * 校验单个来源 log_key 是否合法
 * @param {string} source - 归一化后的 log_key
 * @param {LogSourceInfo[]} sources - 来源清单快照
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateSource = (source: string, sources: LogSourceInfo[]): ToolResult | null => {
  if (!source || !isLogSourceValid(source) || !sources.some((s) => s.source === source)) {
    return {
      ok: false,
      data: `未知 log_key=${source || '(空)'}，请先调 query_logs 不带参数查看库里的来源清单`,
    };
  }
  return null;
};

/**
 * 组装 clear 成功结果
 * @param {string} source - 来源标识
 * @param {LogSourceInfo | undefined} target - 来源统计（可能缺失）
 * @param {number} removed - 实际删除的库记录条数
 * @returns {ToolResult} 工具结果
 */
const buildClearResult = (
  source: string,
  target: LogSourceInfo | undefined,
  removed: number,
): ToolResult => ({
  ok: true,
  data: { source, freed_bytes: target?.bytes ?? 0, removed },
  summary: target?.rows
    ? `已清空 ${source}，删除 ${removed} 条库记录`
    : `已清空 ${source}，该来源原本没有记录`,
});

/**
 * clear：校验 log_key 后清空单个日志来源
 * @param {Record<string, unknown>} args - 工具入参
 * @param {LogSourceInfo[]} sources - 来源清单快照
 * @returns {Promise<ToolResult>} 工具结果
 */
const clearOneLog = async (args: Record<string, unknown>, sources: LogSourceInfo[]): Promise<ToolResult> => {
  const source = paramText(args.log_key);
  const invalid = validateSource(source, sources);
  if (invalid) return invalid;

  const target = sources.find((s) => s.source === source);
  const removed = await clearLogSource(source);
  return buildClearResult(source, target, removed);
};

/**
 * manage_logs 工具实现（日志写能力）
 * @description 清空的是 hp_run_logs 中对应 source 的库记录，目标集合来自 SELECT ... GROUP BY source，
 *   不再涉及任何日志文件、静态注册表或中文别名。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "把 web_access 日志清空" → { action: 'clear', log_key: 'web_access' }
 *   - "把所有日志都清了"       → { action: 'clear_all' }
 */
export const manageLogsTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const action = paramText(args.action);
    const invalidAction = validateAction(action);
    if (invalidAction) return invalidAction;

    const snapshot = await loadSources();
    if (!snapshot.ok) return snapshot.result;
    const sources = snapshot.sources;

    return action === 'clear_all'
      ? clearAllLogs(sources)
      : clearOneLog(args, sources);
  },
};
