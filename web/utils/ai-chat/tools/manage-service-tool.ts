import path from 'path';
import { runScript } from '@/routes/utils';
import { PROJECT_DIR } from '@/utils/paths';
import { readPidFile } from '@/utils/runtime';
import { PID_FILE, LEGACY_PID_FILE } from '@/types/web-service';
import type { ToolImplementation, ToolContext, ToolResult } from '@/types/ai-chat';
import { checkConsent } from './_consent-guard';

/** 可控目标：Web 服务 / 提醒守护进程 */
type ServiceTarget = 'web' | 'daemon';

/** 归一化入参（模块内部使用，不对外暴露） */
type ServiceParams = {
  target: string;
  action: string;
};

/** 校验通过后的执行上下文（target 已收窄为受控目标） */
type ServiceCall = {
  target: ServiceTarget;
  action: string;
  isReadonly: boolean;
};

/** 进程探活结果 */
type Probe = { alive: boolean; pid: number };

/** 管理脚本执行输出（runScript 的返回） */
type ScriptOutput = { stdout: string; stderr: string };

/** launcher 指令发送结果 */
type LauncherSent = { ok: boolean; message: string };

/** 前置校验结果：通过携带执行上下文，失败携带错误工具结果 */
type ServiceVerdict =
  | { ok: true; call: ServiceCall }
  | { ok: false; error: ToolResult };

/** 目标 → 管理脚本路径（相对 PROJECT_DIR） */
const SCRIPT_MAP: Record<ServiceTarget, string> = {
  web: path.posix.join('scripts', 'start_web.sh'),
  daemon: path.posix.join('scripts', 'daemon.sh'),
};

/** 目标 → 查看 / 执行权限码 */
const VIEW_PERMISSION_MAP: Record<ServiceTarget, string> = {
  web: 'web-service:view',
  daemon: 'daemon:view',
};
const EDIT_PERMISSION_MAP: Record<ServiceTarget, string> = {
  web: 'web-service:edit',
  daemon: 'daemon:edit',
};

/** 目标中文名（用于日志与返回文案） */
const TARGET_LABEL: Record<ServiceTarget, string> = {
  web: 'Web 服务（9527）',
  daemon: '提醒守护进程 / 年度调度器',
};

/**
 * 目标 → PID 文件读取器（管理脚本的 status 输出只进日志文件，需靠 PID 文件判断存活）
 * @description web 走 web/.runtime/web.pid，缺失时回退 scripts/web.pid 兼容历史部署
 */
const PID_READER_MAP: Record<ServiceTarget, () => number | null> = {
  web: () => readPidFile(PID_FILE, LEGACY_PID_FILE),
  daemon: () => readPidFile(path.join(PROJECT_DIR, 'scripts', 'reminder_daemon.pid')),
};

/** 脚本输出回传长度（字符），避免超长日志炸上下文 */
const OUTPUT_TAIL_LEN = 1500;

/** Launcher（3001）地址：重启 Web 服务必须借道它，否则 9527 属于自杀 */
const LAUNCHER_BASE_URL = 'http://127.0.0.1:3001';

/**
 * AI 触发重启时的延迟（毫秒）
 * @description 给本轮「说完结论 + 会话落盘 + 回 done」留出时间。
 *              会话落盘发生在流正常结束时（routes/ai-chat.ts 的 final_messages），
 *              若 9527 在回答写完前被杀，这一轮问答（含用户消息）会直接丢失。
 */
const AI_RESTART_DELAY_MS = 8000;

/** 受支持的 action 清单 */
const SUPPORTED_ACTIONS = ['start', 'stop', 'restart', 'status'];

/**
 * 读取原始字符串参数（不去空白），非字符串取默认值
 * @param {unknown} value - 原始参数
 * @param {string} fallback - 非字符串时的默认值
 * @returns {string} 归一化后的字符串
 */
const paramString = (value: unknown, fallback: string): string =>
  (typeof value === 'string' ? value : fallback);

/**
 * 判断字符串是否为受控目标
 * @param {string} value - 归一化后的 target
 * @returns {boolean} 是 web / daemon 时返回 true
 */
const isServiceTarget = (value: string): value is ServiceTarget =>
  (value === 'web' || value === 'daemon');

/**
 * 解析入参：target 默认空串、action 默认 status
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {ServiceParams} 归一化参数
 */
const parseParams = (args: Record<string, unknown>): ServiceParams => ({
  target: paramString(args.target, ''),
  action: paramString(args.action, 'status'),
});

/**
 * 目标字符串收窄为 ServiceTarget
 * @param {string} value - 归一化后的 target
 * @returns {ServiceTarget | null} 非法时返回 null
 */
const resolveTarget = (value: string): ServiceTarget | null =>
  (isServiceTarget(value) ? value : null);

/**
 * 按只读 / 操作选取权限映射
 * @param {ServiceTarget} target - 目标服务
 * @param {boolean} isReadonly - 是否只读动作
 * @returns {string} 所需权限码
 */
const permissionFor = (target: ServiceTarget, isReadonly: boolean): string =>
  (isReadonly ? VIEW_PERMISSION_MAP : EDIT_PERMISSION_MAP)[target];

/**
 * 校验 action 是否受支持
 * @param {string} action - 归一化后的 action
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateAction = (action: string): ToolResult | null => {
  if (!SUPPORTED_ACTIONS.includes(action)) {
    return { ok: false, data: `不支持的 action：${action}` };
  }
  return null;
};

/**
 * 校验本次调用所需的权限码
 * @param {ServiceTarget} target - 目标服务
 * @param {boolean} isReadonly - 是否只读动作
 * @param {string[]} permissions - 当前用户权限码
 * @returns {ToolResult | null} 无权时返回错误结果，有权返回 null
 */
const validatePermission = (
  target: ServiceTarget,
  isReadonly: boolean,
  permissions: string[],
): ToolResult | null => {
  const needPermission = permissionFor(target, isReadonly);
  if (!permissions.includes(needPermission)) {
    return {
      ok: false,
      data: `无权限${isReadonly ? '查看' : '操作'}${TARGET_LABEL[target]}（需 ${needPermission}）`,
    };
  }
  return null;
};

/**
 * 校验副作用动作的 consent 短语（只读动作直接放行）
 * @param {Record<string, unknown>} args - 工具入参
 * @param {boolean} isReadonly - 是否只读动作
 * @returns {ToolResult | null} 校验失败返回错误结果，通过返回 null
 */
const validateConsent = (
  args: Record<string, unknown>,
  isReadonly: boolean,
): ToolResult | null => {
  if (isReadonly) return null;
  // 副作用动作：要求 LLM 如实摘录用户意图短语
  const consent = checkConsent(String(args.user_consent_phrase ?? ''), 'exec');
  if (!consent.ok) return { ok: false, data: consent.reason };
  return null;
};

/**
 * 包装校验失败结果
 * @param {ToolResult} error - 错误工具结果
 * @returns {ServiceVerdict} 校验失败分支
 */
const reject = (error: ToolResult): ServiceVerdict => ({ ok: false, error });

/**
 * 按顺序校验入参：target → action → 权限 → consent
 * @description 权限校验必须先于 consent，二者共同构成副作用动作的双重护栏
 * @param {Record<string, unknown>} args - 工具入参
 * @param {ToolContext} ctx - 工具执行上下文
 * @returns {ServiceVerdict} 校验结果
 */
const validateCall = (
  args: Record<string, unknown>,
  ctx: ToolContext,
): ServiceVerdict => {
  const params = parseParams(args);
  const target = resolveTarget(params.target);
  if (!target) return reject({ ok: false, data: 'target 必须是 web 或 daemon' });
  const actionError = validateAction(params.action);
  if (actionError) return reject(actionError);
  const isReadonly = params.action === 'status';
  const permissionError = validatePermission(target, isReadonly, ctx.userPermissions ?? []);
  if (permissionError) return reject(permissionError);
  const consentError = validateConsent(args, isReadonly);
  if (consentError) return reject(consentError);
  return { ok: true, call: { target, action: params.action, isReadonly } };
};

/**
 * 借道 launcher 异步重启 Web 服务（立即返回，由 launcher 延迟执行）
 * @returns {Promise<{ ok: boolean; message: string }>} 指令是否发出成功
 */
const restartWebViaLauncher = async (): Promise<LauncherSent> => {
  try {
    const resp = await fetch(`${LAUNCHER_BASE_URL}/api/launcher/restart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delay_ms: AI_RESTART_DELAY_MS }),
    });
    const text = await resp.text();
    return { ok: resp.ok, message: text.slice(0, 200) };
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }
};

/**
 * 探测服务进程是否存活（读 PID 文件 + kill -0 探活）
 * @param {ServiceTarget} target - 目标服务
 * @returns {{ alive: boolean; pid: number }} 存活状态与 PID
 */
const probeAlive = (target: ServiceTarget): Probe => {
  try {
    const pid = PID_READER_MAP[target]() ?? 0;
    if (!Number.isInteger(pid) || pid <= 0) return { alive: false, pid: 0 };
    process.kill(pid, 0);
    return { alive: true, pid };
  } catch {
    return { alive: false, pid: 0 };
  }
};

/**
 * 组装「延迟重启指令已发送」结果
 * @param {ServiceCall} call - 执行上下文
 * @param {LauncherSent} sent - launcher 指令发送结果
 * @param {Probe} probe - 当前进程探活结果
 * @returns {ToolResult} 工具结果
 */
const buildScheduledResult = (call: ServiceCall, sent: LauncherSent, probe: Probe): ToolResult => ({
  ok: true,
  data: {
    target: call.target,
    action: call.action,
    scheduled: true,
    delay_ms: AI_RESTART_DELAY_MS,
    pid: probe.pid,
    launcher_response: sent.message,
  },
  summary: `Web 服务重启指令已发送，约 ${AI_RESTART_DELAY_MS / 1000} 秒后执行（当前 PID ${probe.pid}）；本轮回答会先完成并保存，之后刷新页面即可`,
});

/**
 * 组装「同步重启失败」结果（launcher 与脚本都不可用）
 * @param {LauncherSent} sent - launcher 指令发送结果
 * @param {Error} fallback - 同步重启异常
 * @returns {ToolResult} 工具结果
 */
const buildFallbackFailure = (sent: LauncherSent, fallback: Error): ToolResult => ({
  ok: false,
  data: `launcher 不可用（${sent.message}），且同步重启失败：${fallback.message}`,
});

/**
 * 组装「launcher 不可用、已同步重启」结果
 * @param {ServiceCall} call - 执行上下文
 * @param {LauncherSent} sent - launcher 指令发送结果
 * @param {ScriptOutput} fallback - 同步重启脚本输出
 * @returns {ToolResult} 工具结果
 */
const buildFallbackSuccess = (
  call: ServiceCall,
  sent: LauncherSent,
  fallback: ScriptOutput,
): ToolResult => ({
  ok: true,
  data: {
    target: call.target,
    action: call.action,
    scheduled: false,
    warning: `launcher 不可用（${sent.message}），已同步重启，本轮会话可能中断丢失`,
    stdout: (fallback.stdout ?? '').trim().slice(-OUTPUT_TAIL_LEN),
  },
  summary: 'Web 服务已同步重启（launcher 不可用，本轮会话可能中断）',
});

/**
 * 组装存活状态文案
 * @param {Probe} probe - 进程探活结果
 * @returns {string} 中文状态描述
 */
const aliveText = (probe: Probe): string =>
  (probe.alive ? `运行中（PID ${probe.pid}）` : '未运行');

/**
 * 组装脚本执行结果的 summary（只读查询与动作口径不同）
 * @param {ServiceCall} call - 执行上下文
 * @param {Probe} probe - 进程探活结果
 * @param {string} output - 归一化后的脚本输出
 * @returns {string} summary 文案
 */
const buildScriptSummary = (call: ServiceCall, probe: Probe, output: string): string => {
  if (call.isReadonly) {
    return `${TARGET_LABEL[call.target]}：${aliveText(probe)}${output ? `；${output}` : ''}`;
  }
  return `${TARGET_LABEL[call.target]} 已执行 ${call.action}；当前${aliveText(probe)}`;
};

/**
 * 归一化脚本输出：stdout 为空时取 stderr，并截取末尾片段
 * @param {ScriptOutput} result - 脚本原始输出
 * @returns {string} 回传给模型的输出片段
 */
const scriptOutput = (result: ScriptOutput): string => {
  const stdout = (result.stdout ?? '').trim();
  const stderr = (result.stderr ?? '').trim();
  // 管理脚本的输出基本都走 log_utils（只进日志文件），stdout 常为空，用 stderr 兜底
  return (stdout || stderr).slice(-OUTPUT_TAIL_LEN);
};

/**
 * 组装脚本执行失败结果
 * @param {ServiceCall} call - 执行上下文
 * @param {Error} err - 脚本执行异常
 * @returns {ToolResult} 工具结果
 */
const buildScriptFailure = (call: ServiceCall, err: Error): ToolResult => ({
  ok: false,
  data: `${TARGET_LABEL[call.target]} ${call.action} 执行失败：${err.message}`,
});

/**
 * 组装脚本执行成功结果
 * @param {ServiceCall} call - 执行上下文
 * @param {string} output - 归一化后的脚本输出
 * @param {Probe} probe - 进程探活结果
 * @returns {ToolResult} 工具结果
 */
const buildScriptResult = (call: ServiceCall, output: string, probe: Probe): ToolResult => ({
  ok: true,
  data: {
    target: call.target,
    action: call.action,
    alive: probe.alive,
    pid: probe.pid,
    output,
    note: output ? undefined : '管理脚本 stdout 为空属正常；运行日志已写入 hp_run_logs，可在日志查看页检索',
  },
  summary: buildScriptSummary(call, probe, output),
});

/**
 * 执行管理脚本，异常转成 Error 值返回（不抛出）
 * @param {ServiceCall} call - 执行上下文
 * @returns {Promise<ScriptOutput | Error>} 脚本输出或异常
 */
const execService = (call: ServiceCall): Promise<ScriptOutput | Error> =>
  runScript(SCRIPT_MAP[call.target], [call.action]).catch((err: Error) => err);

// Web 服务重启必须借道 launcher（3001 独立进程）异步执行：
// 在 9527 进程内同步 kill 自己会立刻掐断当前 SSE 流，本轮问答来不及落盘就丢了
/**
 * Web 服务重启：借道 launcher 延迟执行，不可用时回退同步重启
 * @param {ServiceCall} call - 执行上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const handleWebRestart = async (call: ServiceCall): Promise<ToolResult> => {
  const sent = await restartWebViaLauncher();
  if (sent.ok) {
    return buildScheduledResult(call, sent, probeAlive(call.target));
  }
  // launcher 不可用时回退同步重启：会中断本轮会话，如实说明
  const fallback = await runScript(SCRIPT_MAP[call.target], [call.action]).catch((err: Error) => err);
  if (fallback instanceof Error) return buildFallbackFailure(sent, fallback);
  return buildFallbackSuccess(call, sent, fallback);
};

/**
 * 通用动作（start / stop / status / daemon restart）：执行管理脚本并组装结果
 * @param {ServiceCall} call - 执行上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const handleScriptAction = async (call: ServiceCall): Promise<ToolResult> => {
  const result = await execService(call);
  if (result instanceof Error) return buildScriptFailure(call, result);
  const output = scriptOutput(result);
  const probe = probeAlive(call.target);
  return buildScriptResult(call, output, probe);
};

/**
 * 按 target + action 分发：web/restart 走 launcher，其余走管理脚本
 * @param {ServiceCall} call - 执行上下文
 * @returns {Promise<ToolResult>} 工具结果
 */
const dispatch = (call: ServiceCall): Promise<ToolResult> =>
  (call.target === 'web' && call.action === 'restart'
    ? handleWebRestart(call)
    : handleScriptAction(call));

/**
 * manage_service 工具实现
 * @description 启停 / 重启 Web 服务与提醒守护进程，或查询它们的状态。
 *              status 为只读；start / stop / restart 属于副作用，必须带 user_consent_phrase，
 *              并持有对应的 :edit 权限码——双重护栏，避免 AI 擅自重启生产服务。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "Web 服务现在跑着吗"                 → { target: 'web', action: 'status' }
 *   - "帮我把 Web 服务重启一下"             → { target: 'web', action: 'restart', user_consent_phrase: '帮我把 Web 服务重启一下' }
 *   - "守护进程停掉"                        → { target: 'daemon', action: 'stop', user_consent_phrase: '守护进程停掉' }
 */
export const manageServiceTool: ToolImplementation = {
  invoke: async (args, ctx: ToolContext): Promise<ToolResult> => {
    const verdict = validateCall(args, ctx);
    if (!verdict.ok) return verdict.error;
    return dispatch(verdict.call);
  },
};
