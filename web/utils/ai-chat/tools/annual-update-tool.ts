import { UPDATE_TOOLS_SCRIPTS } from '@/types/update-tools';
import type { UpdateToolScript } from '@/types/update-tools';
import {
  runScript,
  getTriggerScriptByKey,
  validateRequiredArgs,
  buildFinalArgs,
  execUpdateScript,
  resolveUpdateScriptPath,
  updateScriptExists,
} from '@/routes/utils';
import type { ToolImplementation, ToolContext, ToolResult } from '@/types/ai-chat';
import { checkConsent } from './_consent-guard';

/**
 * 年度数据更新主脚本在 hp_trigger_scripts 中的 key
 * @description 主脚本与 update-tools 下的子工具走同一入口，靠这个 key 区分
 */
const ANNUAL_UPDATE_SCRIPT_KEY = 'annual_update';

/** stdout/stderr 截断长度（字符），与 triggerScriptTool 对齐，防止上下文爆炸 */
const OUTPUT_TAIL_LEN = 2000;

/**
 * 列出可用的年度更新脚本（主脚本 + update-tools 子工具）
 * @returns {Promise<ToolResult>} 工具清单（key / 中文名 / 脚本路径 / 参数说明）
 * @description 只读，不执行任何脚本；主脚本配置来自 hp_trigger_scripts
 */
const buildToolListResult = async (): Promise<ToolResult> => {
  const main = await getTriggerScriptByKey(ANNUAL_UPDATE_SCRIPT_KEY);
  const tools = [
    ...(main
      ? [{
        key: ANNUAL_UPDATE_SCRIPT_KEY,
        label: '年度数据更新（主脚本）',
        filename: main.scriptName,
        params: [] as Array<{ name: string; label: string; required: boolean }>,
      }]
      : []),
    ...Object.entries(UPDATE_TOOLS_SCRIPTS).map(([key, info]) => ({
      key,
      label: info.label,
      filename: info.filename,
      params: info.params.map((p) => ({ name: p.name, label: p.label, required: p.required })),
    })),
  ];
  return {
    ok: true,
    data: { tools, total: tools.length },
    summary: `可用年度更新工具 ${tools.length} 个，请用 tool 指定`,
  };
};

/**
 * 执行 update-tools 下的子工具
 * @param {string} key - 工具 key
 * @param {UpdateToolScript} toolInfo - 工具配置（参数定义 / autoArgs）
 * @param {string[]} strArgs - 用户传入的位置参数（按 params 顺序）
 * @param {string | null} triggeredBy - 触发人邮箱
 * @param {string} [year] - 目标年份；不传按 resolveAnnualTargetYear 推导
 * @returns {Promise<ToolResult>} 执行结果（stdout/stderr 尾部截断）
 * @description 与 web/routes/update-tools.ts 保持同一套校验与参数构建逻辑；
 *              执行记录由 execUpdateScript 统一写入 hp_trigger_runs
 */
const runUpdateTool = async (
  key: string,
  toolInfo: UpdateToolScript,
  strArgs: string[],
  triggeredBy: string | null,
  year?: string,
): Promise<ToolResult> => {
  const missing = validateRequiredArgs(toolInfo.params, strArgs);
  if (missing) {
    return { ok: false, data: `${key} 缺少必填参数：${missing}` };
  }
  const scriptPath = resolveUpdateScriptPath(toolInfo);
  if (!updateScriptExists(scriptPath)) {
    return { ok: false, data: `脚本不存在：${toolInfo.filename}` };
  }
  try {
    const result = await execUpdateScript(scriptPath, buildFinalArgs(toolInfo, strArgs, year), {
      scriptKey: key,
      triggerSource: 'ai',
      triggeredBy,
    });
    return {
      ok: true,
      data: {
        tool: key,
        stdout: result.stdout?.slice(-OUTPUT_TAIL_LEN) ?? '',
        stderr: result.stderr?.slice(-OUTPUT_TAIL_LEN) ?? '',
      },
      summary: `${toolInfo.label} 执行完成`,
    };
  } catch (err) {
    return { ok: false, data: `执行异常：${(err as Error).message}` };
  }
};

/**
 * 执行年度数据更新主脚本（scripts/annual_update.sh）
 * @param {string} scriptPath - 脚本相对路径
 * @param {string[]} args - 脚本参数（显式指定年份时为 [year]，否则取注册表默认参数）
 * @param {string | null} triggeredBy - 触发人邮箱
 * @returns {Promise<ToolResult>} 执行结果
 * @description 执行记录由 runScript 统一写入 hp_trigger_runs，触发来源标记为 ai
 */
const runAnnualUpdateScript = async (
  scriptPath: string,
  args: string[],
  triggeredBy: string | null,
): Promise<ToolResult> => {
  try {
    // runScript 已写 hp_trigger_runs，通知脚本不要再补一条执行记录
    const result = await runScript(scriptPath, args, { ANNUAL_RUN_RECORDED: '1' }, 30000, {
      scriptKey: ANNUAL_UPDATE_SCRIPT_KEY,
      triggerSource: 'ai',
      triggeredBy,
    });
    return {
      ok: true,
      data: {
        tool: ANNUAL_UPDATE_SCRIPT_KEY,
        stdout: result.stdout?.slice(-OUTPUT_TAIL_LEN) ?? '',
        stderr: result.stderr?.slice(-OUTPUT_TAIL_LEN) ?? '',
      },
      summary: `年度数据更新主脚本执行完成`,
    };
  } catch (err) {
    return { ok: false, data: `执行异常：${(err as Error).message}` };
  }
};

/** 解析 tool 参数：字符串去首尾空白，非字符串返回空串 */
const parseToolKey = (args: Record<string, unknown>): string =>
  (typeof args.tool === 'string' ? args.tool.trim() : '');

/**
 * 解析可选的 year 参数
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {string} 4 位年份；未传返回空串，非法返回 'invalid'
 * @description 年份是工具级参数而非子工具的位置参数，不占用 args（args 仍按各工具 params 顺序）
 */
const parseTargetYear = (args: Record<string, unknown>): string => {
  const raw = typeof args.year === 'string' ? args.year.trim() : '';
  if (!raw) return '';
  return /^\d{4}$/.test(raw) ? raw : 'invalid';
};

/**
 * 执行模式前置校验：edit 权限 + 用户意图短语
 * @param {Record<string, unknown>} args - 工具入参
 * @param {ToolContext} ctx - 工具上下文
 * @returns {ToolResult | null} 校验不通过返回错误结果，通过返回 null
 */
const validateExecution = (
  args: Record<string, unknown>,
  ctx: ToolContext,
): ToolResult | null => {
  if (!(ctx.userPermissions ?? []).includes('trigger:annual-update:edit')) {
    return {
      ok: false,
      data: `当前用户无权限执行年度更新脚本（需 ${'trigger:annual-update:edit'}）`,
    };
  }
  const phrase = typeof args.user_consent_phrase === 'string' ? args.user_consent_phrase : '';
  const consent = checkConsent(phrase, 'exec');
  if (!consent.ok) {
    return { ok: false, data: consent.reason };
  }
  return null;
};

/**
 * 执行主脚本分支：查注册表 → 执行
 * @param {ToolContext} ctx - 工具上下文
 * @returns {Promise<ToolResult>} 执行结果
 */
const runMainScript = async (ctx: ToolContext, year?: string): Promise<ToolResult> => {
  const meta = await getTriggerScriptByKey(ANNUAL_UPDATE_SCRIPT_KEY);
  if (!meta) {
    return { ok: false, data: `脚本未注册：${ANNUAL_UPDATE_SCRIPT_KEY}` };
  }
  return runAnnualUpdateScript(meta.scriptPath, year ? [year] : meta.args ?? [], ctx.userEmail || null);
};

/**
 * 执行 update-tools 子工具分支：查配置 → 归一化位置参数 → 执行
 * @param {string} toolKey - 工具 key
 * @param {Record<string, unknown>} args - 工具入参
 * @param {ToolContext} ctx - 工具上下文
 * @returns {Promise<ToolResult>} 执行结果
 */
const runSubTool = async (
  toolKey: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolResult> => {
  const toolInfo = UPDATE_TOOLS_SCRIPTS[toolKey];
  if (!toolInfo) {
    return {
      ok: false,
      data: `未知 tool=${toolKey}。可用：${ANNUAL_UPDATE_SCRIPT_KEY}、${Object.keys(UPDATE_TOOLS_SCRIPTS).join(', ')}`,
    };
  }
  const year = parseTargetYear(args);
  if (year === 'invalid') return { ok: false, data: 'year 需为 4 位数字年份（如 2027）' };
  const rawArgs = Array.isArray(args.args) ? args.args : [];
  const strArgs = rawArgs.map((a) => (typeof a === 'string' ? a : String(a ?? '')));
  return runUpdateTool(toolKey, toolInfo, strArgs, ctx.userEmail || null, year || undefined);
};

/**
 * annual_update 工具实现
 * @description 执行「年度数据更新」相关脚本（一年只用一两次，Web 上对应手动触发页的年度更新卡片）：
 *               主脚本 scripts/annual_update.sh，以及 scripts/update-tools/ 下的 4 个子工具
 *               （拉取节假日数据 / 生成节假日配置 / 更新月份配置 / 发送更新通知）。
 *               不传 tool 时只返回清单，不执行任何脚本。
 *               year 可显式指定目标年份；不传按 resolveAnnualTargetYear 推导（12 月取次年）。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "年度更新都能跑哪些工具？"                        → {}
 *   - "把明年的节假日数据拉下来"                        → { tool: 'get_holidays', user_consent_phrase: '把节假日数据拉下来' }
 *   - "单独拉 2027 年的节假日数据"                     → { tool: 'get_holidays', year: '2027', user_consent_phrase: '单独拉 2027 年的节假日数据' }
 *   - "把 2 月 4 号设为公司特别假"                     → { tool: 'generate_holiday_config', args: ['02-04'], user_consent_phrase: '把 2 月 4 号设为公司特别假' }
 *   - "发一下年度更新通知"                              → { tool: 'send_update_notification', args: ['✅ 成功', '', '✅ 成功'], user_consent_phrase: '发一下年度更新通知' }
 */
export const annualUpdateTool: ToolImplementation = {
  invoke: async (args, ctx: ToolContext): Promise<ToolResult> => {
    const toolKey = parseToolKey(args);
    // list 模式（不传 tool）无副作用，只读清单，view 权限即可
    if (!toolKey) {
      return buildToolListResult();
    }
    // 执行模式有副作用，必须持有年度更新的 edit 权限
    const invalid = validateExecution(args, ctx);
    if (invalid) return invalid;

    const year = parseTargetYear(args);
    if (year === 'invalid') return { ok: false, data: 'year 需为 4 位数字年份（如 2027）' };

    return toolKey === ANNUAL_UPDATE_SCRIPT_KEY
      ? runMainScript(ctx, year || undefined)
      : runSubTool(toolKey, args, ctx);
  },
};
