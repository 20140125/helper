import path from 'path';
import { runScript } from '@/routes/utils';
import type { ToolImplementation, ToolResult } from '@/types/ai-chat';

/** 单日工作日信息（与 scripts/tools/workday_query.sh 输出字段对齐） */
interface WorkdayInfo {
  date: string;
  weekday: string;
  is_workday: boolean;
  is_holiday: boolean;
  is_adjust_workday: boolean;
  holiday_name: string;
}

/** 一次最多查询天数，防止把整年都塞进上下文 */
const MAX_DAYS = 31;

/** 查询脚本相对 PROJECT_DIR 的路径 */
const SCRIPT_REL_PATH = path.posix.join('scripts', 'tools', 'workday_query.sh');

/**
 * 把单日信息转成人话
 * @param {WorkdayInfo} d - 单日信息
 * @returns {string} 如 "2026-10-10 周六 调休上班（国庆节调休上班）"
 */
const describeDay = (d: WorkdayInfo): string => {
  const suffix = d.holiday_name ? `（${d.holiday_name}）` : '';
  if (d.is_adjust_workday) return `${d.date} ${d.weekday} 调休上班${suffix}`;
  if (d.is_holiday) return `${d.date} ${d.weekday} 放假${suffix}`;
  return `${d.date} ${d.weekday} ${d.is_workday ? '工作日' : '休息日'}`;
};

/** 归一化后的入参 */
type WorkdayParams = { date: string; days: number };

/**
 * 读取字符串参数
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串，字符串去首尾空白
 */
const paramText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 校验日期格式（YYYY-MM-DD），不合规则用空串占位
 * @param {string} rawDate - 归一化后的日期文本
 * @returns {string} 合法日期或空串
 */
const normalizeDate = (rawDate: string): string =>
  (/^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '');

/**
 * 解析查询天数（默认 1，上限 MAX_DAYS）
 * @param {unknown} value - 原始参数
 * @returns {number} 归一化后的天数
 */
const normalizeDays = (value: unknown): number => {
  const rawDays = Number(value);
  return Number.isFinite(rawDays) && rawDays > 0
    ? Math.min(Math.trunc(rawDays), MAX_DAYS)
    : 1;
};

/**
 * 解析入参
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {WorkdayParams} 归一化参数
 */
const parseParams = (args: Record<string, unknown>): WorkdayParams => ({
  date: normalizeDate(paramText(args.date)),
  days: normalizeDays(args.days),
});

/**
 * 执行工作日查询脚本，返回 stdout 或错误结果
 * @param {WorkdayParams} params - 归一化参数
 * @returns {Promise<string | ToolResult>} 脚本 stdout 或错误结果
 */
const runWorkdayQuery = async (params: WorkdayParams): Promise<string | ToolResult> => {
  let result: { stdout: string; stderr: string };
  try {
    // date 为空时传空串占位，脚本侧按 ${1:-今天} 兜底
    result = await runScript(SCRIPT_REL_PATH, [params.date, String(params.days)]);
  } catch (err) {
    return { ok: false, data: `工作日查询失败：${(err as Error).message}` };
  }
  return (result.stdout ?? '').trim();
};

/**
 * 解析脚本输出中的单日列表
 * @param {string} stdout - 脚本标准输出
 * @returns {WorkdayInfo[]} 单日列表，解析失败为空数组
 */
const parseDayList = (stdout: string): WorkdayInfo[] => {
  let parsed: { days?: WorkdayInfo[] } | null = null;
  try {
    parsed = JSON.parse(stdout) as { days?: WorkdayInfo[] };
  } catch {
    parsed = null;
  }
  return parsed?.days ?? [];
};

/**
 * 组装「无返回结果」错误
 * @param {string} stdout - 脚本标准输出
 * @returns {ToolResult} 错误结果
 */
const buildEmptyResult = (stdout: string): ToolResult => ({
  ok: false,
  data: `工作日查询没有返回结果：${stdout.slice(0, 200) || '空输出'}`,
});

/**
 * 组装摘要（单日直接描述，多日汇总工作日 / 放假 / 调休）
 * @param {WorkdayInfo[]} list - 单日列表
 * @param {number} workdayCount - 工作日天数
 * @param {WorkdayInfo[]} holidays - 放假列表
 * @param {WorkdayInfo[]} adjusts - 调休上班列表
 * @returns {string} 摘要文案
 */
const buildSummary = (
  list: WorkdayInfo[],
  workdayCount: number,
  holidays: WorkdayInfo[],
  adjusts: WorkdayInfo[],
): string =>
  (list.length === 1
    ? describeDay(list[0])
    : `${list[0].date} ~ ${list[list.length - 1].date} 共 ${list.length} 天，工作日 ${workdayCount} 天`
      + `${holidays.length > 0 ? `，放假 ${holidays.length} 天（${holidays.map((d) => d.holiday_name || d.date).join('、')}）` : ''}`
      + `${adjusts.length > 0 ? `，调休上班 ${adjusts.length} 天` : ''}`);

/**
 * 组装成功结果
 * @param {WorkdayInfo[]} list - 单日列表
 * @param {number} workdayCount - 工作日天数
 * @param {WorkdayInfo[]} holidays - 放假列表
 * @param {WorkdayInfo[]} adjusts - 调休上班列表
 * @returns {ToolResult} 工具结果
 */
const buildResult = (
  list: WorkdayInfo[],
  workdayCount: number,
  holidays: WorkdayInfo[],
  adjusts: WorkdayInfo[],
): ToolResult => ({
  ok: true,
  data: {
    days: list,
    range: { start: list[0].date, end: list[list.length - 1].date, count: list.length },
    workday_count: workdayCount,
    holidays,
    adjust_workdays: adjusts,
  },
  summary: buildSummary(list, workdayCount, holidays, adjusts),
});

/**
 * query_workday 工具实现
 * @description 查询某日（或连续多日）是否工作日，复用 holiday_config.sh 的权威判断
 *              （法定节假日 + 公司特别假 + 调休上班日），而非只看周末。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "今天要上班吗"                    → {}
 *   - "2026-10-10 是工作日吗"           → { date: '2026-10-10' }
 *   - "这周哪几天上班"                  → { days: 7 }
 *   - "最近一个月有哪些假期"             → { days: 30 }
 */
export const queryWorkdayTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const params = parseParams(args);

    const stdoutOrError = await runWorkdayQuery(params);
    if (typeof stdoutOrError !== 'string') return stdoutOrError;
    const stdout = stdoutOrError;

    const list = parseDayList(stdout);
    if (list.length === 0) {
      return buildEmptyResult(stdout);
    }

    const workdayCount = list.filter((d) => d.is_workday).length;
    const holidays = list.filter((d) => d.is_holiday);
    const adjusts = list.filter((d) => d.is_adjust_workday);
    return buildResult(list, workdayCount, holidays, adjusts);
  },
};
