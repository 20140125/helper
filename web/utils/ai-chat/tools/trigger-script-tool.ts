import path from 'path';
import fs from 'fs';
import { PROJECT_DIR, runScript, runScriptWithCard } from '@/routes/utils';
import type { ToolImplementation, ToolContext, ToolResult } from '@/types/ai-chat';
import type { ScriptRunContext } from '@/types/trigger-run';
import { checkConsent } from './_consent-guard';

/** 工具脚本目录前缀（相对 PROJECT_DIR），命中后按卡片脚本处理 */
const TOOLS_DIR_REL = path.posix.join('scripts', 'tools') + '/';
/** 透传给脚本的位置参数数量上限 */
const MAX_SCRIPT_ARGS = 8;
/** 单个位置参数的最大长度（图表 JSON 等允许较长入参） */
const MAX_SCRIPT_ARG_LEN = 4096;
/** 回显给模型的 stdout / stderr 尾部长度 */
const OUTPUT_TAIL_LEN = 2000;

/** 读取脚本名参数：非字符串返回空串，字符串保持原样 */
const parseScriptName = (args: Record<string, unknown>): string =>
  (typeof args.script_name === 'string' ? args.script_name : '');

/** 校验脚本名：必须是合法的 .sh 文件名 */
const validateScriptName = (name: string): ToolResult | null => {
  if (!name || !/^[a-z0-9_]+\.sh$/i.test(name)) {
    return { ok: false, data: 'script_name 必须是合法的 .sh 文件名（仅字母数字下划线）' };
  }
  return null;
};

/** 读取并清洗脚本位置参数：非数组返回空数组，逐项限长并去掉空字节 */
const parseScriptArgs = (args: Record<string, unknown>): string[] => {
  const raw = args.args;
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_SCRIPT_ARGS).map((item) =>
    (typeof item === 'string' ? item.slice(0, MAX_SCRIPT_ARG_LEN).replace(/\0/g, '') : ''));
};

/** 执行前校验用户意图短语（consent） */
const validateConsent = (args: Record<string, unknown>): ToolResult | null => {
  const phrase = typeof args.user_consent_phrase === 'string' ? args.user_consent_phrase : '';
  const consent = checkConsent(phrase, 'exec');
  if (!consent.ok) {
    return { ok: false, data: consent.reason };
  }
  return null;
};

/** 列出可执行脚本清单（只读，不执行任何脚本） */
const listAvailableScripts = (): ToolResult => {
  const dirs = ['scripts', path.posix.join('scripts', 'tools')];
  const scripts = dirs.flatMap((dir) => {
    const absDir = path.join(PROJECT_DIR, dir);
    if (!fs.existsSync(absDir)) return [] as string[];
    return fs.readdirSync(absDir)
      .filter((file) => /^[a-z0-9_]+\.sh$/i.test(file))
      .map((file) => `${dir}/${file}`);
  });
  return {
    ok: true,
    data: { scripts, total: scripts.length },
    summary: `共 ${scripts.length} 个可执行脚本`,
  };
};

/** 定位脚本相对路径：scripts/ 根目录或 scripts/tools/ 目录 */
const findScriptPath = (scriptName: string): string | undefined => {
  // 脚本可能位于 scripts/ 根目录（提醒类脚本）或 scripts/tools/（工具/卡片脚本）
  return ['scripts', path.join('scripts', 'tools')]
    .map((dir) => path.join(dir, scriptName))
    .find((rel) => fs.existsSync(path.join(PROJECT_DIR, rel)));
};

/** 校验执行脚本所需的编辑权限（trigger 族或技能地图编辑权限均可） */
const validateEditPermission = (ctx: ToolContext): ToolResult | null => {
  const hasEdit = ctx.userPermissions.some((p) =>
    (p.startsWith('trigger:') && p.endsWith(':edit')) || p === 'skill-map:edit');
  if (!hasEdit) {
    return { ok: false, data: '当前用户无权限执行脚本（需 trigger:*:edit 或 skill-map:edit）' };
  }
  return null;
};

/** 执行脚本并组装结果；工具脚本自动把 PNG 入库，本地不留图片 */
const runScriptSafely = async (
  scriptName: string,
  relScriptPath: string,
  scriptArgs: string[],
  ctx: ToolContext,
): Promise<ToolResult> => {
  const context: ScriptRunContext = {
    scriptKey: scriptName,
    triggerSource: 'ai',
    triggeredBy: ctx.userEmail || null,
  };
  try {
    let result: { stdout: string; stderr: string; imageUrl: string };
    if (relScriptPath.startsWith(TOOLS_DIR_REL)) {
      // scripts/tools/ 下的脚本：注入出图开关，PNG 转存 hp_card_images 并删除本地文件
      result = await runScriptWithCard(relScriptPath, scriptArgs, context);
    } else {
      const raw = await runScript(relScriptPath, scriptArgs, {}, 30000, context);
      result = { stdout: raw.stdout, stderr: raw.stderr, imageUrl: '' };
    }
    return {
      ok: true,
      data: {
        script: scriptName,
        stdout: result.stdout.slice(-OUTPUT_TAIL_LEN),
        stderr: result.stderr.slice(-OUTPUT_TAIL_LEN),
        ...(result.imageUrl ? { image_url: result.imageUrl } : {}),
      },
      summary: result.imageUrl
        ? `脚本 ${scriptName} 执行完成，已生成卡片：${result.imageUrl}`
        : `脚本 ${scriptName} 执行完成`,
    };
  } catch (err) {
    return { ok: false, data: `执行异常：${(err as Error).message}` };
  }
};

/**
 * trigger_script 工具实现
 * @description 执行 scripts/ 与 scripts/tools/ 下的 .sh 脚本，是贾维斯唯一的脚本执行 / 出图入口。
 *              不传 script_name 时只读返回可用脚本清单；执行 scripts/tools/ 下的工具脚本时，
 *              自动把脚本产出的 PNG 转存 hp_card_images、删除本地临时文件，并返回 image_url。
 *              执行记录由 runScript 统一写入 hp_trigger_runs，来源标记为 ai。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "现在跑一下生日提醒脚本"      → { script_name: 'birthday_reminder.sh', user_consent_phrase: '跑一下' }
 *   - "给我一张今日天气卡片"        → { script_name: 'weather_card_gen.sh', user_consent_phrase: '给我一张今日天气卡片' }
 *   - "有哪些脚本可以执行"          → {} （返回清单，不执行）
 */
export const triggerScriptTool: ToolImplementation = {
  invoke: async (args, ctx: ToolContext): Promise<ToolResult> => {
    const scriptName = parseScriptName(args);
    // 清单模式：只读，不需要 consent 与编辑权限
    if (!scriptName) return listAvailableScripts();

    const invalidName = validateScriptName(scriptName);
    if (invalidName) return invalidName;

    const invalidConsent = validateConsent(args);
    if (invalidConsent) return invalidConsent;

    const relScriptPath = findScriptPath(scriptName);
    if (!relScriptPath) {
      return {
        ok: false,
        data: `脚本不存在：scripts/${scriptName}、scripts/tools/${scriptName}；不传 script_name 可查看当前可用的 .sh 脚本清单`,
      };
    }

    // 鉴权：执行脚本需要 trigger:*:edit 或 skill-map:edit（粗粒度，按权限模型约定）
    const invalidPermission = validateEditPermission(ctx);
    if (invalidPermission) return invalidPermission;

    return runScriptSafely(scriptName, relScriptPath, parseScriptArgs(args), ctx);
  },
};
