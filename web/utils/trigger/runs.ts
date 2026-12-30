/**
 * 脚本执行记录写入
 * @description 只写 hp_trigger_runs，采用连接池 + fire-and-forget；
 *              失败只往 stderr 打一次告警，绝不影响脚本执行结果返回。
 */

import path from 'path';
import { getPool } from '@/utils/database/connection';
import type { ScriptRunContext, TriggerRunEntry } from '@/types/trigger-run';

/** 入库语句（参数化，杜绝拼接注入） */
const INSERT_SQL = [
  'INSERT INTO hp_trigger_runs',
  '(script_key, script_path, trigger_source, status, args_json, stdout, stderr,',
  ' error_message, duration_ms, triggered_by, started_at, finished_at)',
  'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
].join(' ');

/** 尚未完成的写入任务，供进程退出前排空 */
const pending = new Set<Promise<void>>();

/** 失败告警只打一次，避免数据库不可用时刷屏 */
let warned = false;

/** 补零 */
const pad = (value: number, width = 2): string => String(value).padStart(width, '0');

/**
 * 把时间戳转成 MySQL DATETIME(3) 字面量（服务器本地时间，与运行日志一致）
 * @param {number} ms - 毫秒时间戳
 * @returns {string} 形如 2026-11-28 01:30:00.123
 */
const toMysqlDatetime = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} `
    + `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
};

/**
 * 记录一次入库失败
 * @param {unknown} err - 异常对象
 * @description 用 process.stderr.write：console.* 已被劫持，会再回到运行日志模块
 */
const warnOnce = (err: unknown): void => {
  if (warned) return;
  warned = true;
  const reason = err instanceof Error ? err.message : String(err);
  process.stderr.write(`[trigger-run] 执行记录入库失败：${reason}\n`);
};

/**
 * 写入一条执行记录
 * @param {TriggerRunEntry} entry - 本次脚本执行的完整信息
 * @returns {Promise<void>} 写入在后台完成；需要确保落库时（进程退出 / 返回调用方前）可 await
 * @description 失败只告警，返回的 Promise 不会 reject，调用方 await 不影响脚本执行结果
 */
export const insertTriggerRun = (entry: TriggerRunEntry): Promise<void> => {
  const startedAt = entry.startedAt || Date.now();
  const params: Array<string | number | null> = [
    entry.scriptKey,
    entry.scriptPath,
    entry.triggerSource,
    entry.status,
    JSON.stringify(entry.args),
    entry.stdout,
    entry.stderr,
    entry.errorMessage,
    Math.max(0, Math.round(entry.durationMs)),
    entry.triggeredBy,
    toMysqlDatetime(startedAt),
    toMysqlDatetime(startedAt + Math.max(0, entry.durationMs)),
  ];

  let task: Promise<void>;
  try {
    task = getPool()
      .execute(INSERT_SQL, params)
      .then(() => undefined)
      .catch(warnOnce)
      .finally(() => pending.delete(task));
    pending.add(task);
    return task;
  } catch (err) {
    warnOnce(err);
    return Promise.resolve();
  }
};

/**
 * 记录一次脚本执行结果（runScript / execUpdateScript 的统一入口）
 * @param {string} scriptRelPath - 相对项目根目录的脚本路径
 * @param {string[]} args - 本次参数
 * @param {number} startedAt - 开始时间戳（毫秒）
 * @param {{ stdout: string; stderr: string } | null} outcome - 脚本输出，异常时可为 null
 * @param {unknown} error - 执行异常对象，成功时为 null
 * @param {ScriptRunContext} context - 来源 / 触发人 / 脚本标识
 * @returns {Promise<void>} 执行记录写入任务（不会 reject）
 * @description 所有脚本执行都经此写入 hp_trigger_runs；不传上下文时记为 system
 */
export const recordScriptRun = (
  scriptRelPath: string,
  args: string[],
  startedAt: number,
  outcome: { stdout: string; stderr: string } | null,
  error: unknown,
  context: ScriptRunContext = {},
): Promise<void> => {
  return insertTriggerRun({
    scriptKey: context.scriptKey ?? path.basename(scriptRelPath),
    scriptPath: scriptRelPath,
    triggerSource: context.triggerSource ?? 'system',
    status: error ? 'failed' : 'success',
    args,
    stdout: outcome?.stdout ?? '',
    stderr: outcome?.stderr ?? '',
    errorMessage: error instanceof Error ? error.message : error ? String(error) : null,
    durationMs: Date.now() - startedAt,
    triggeredBy: context.triggeredBy ?? null,
    startedAt,
  });
};

/**
 * 等待所有在途写入完成
 * @returns {Promise<void>}
 * @description 进程退出前调用，避免最后几条执行记录随进程一起丢失
 */
export const flushTriggerRuns = async (): Promise<void> => {
  if (pending.size === 0) return;
  await Promise.allSettled(Array.from(pending));
};
