import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { PROJECT_DIR } from '@/routes/utils';
import { UpdateToolScript } from '@/types/update-tools';
import { recordScriptRun } from '@/utils/trigger';
import type { ScriptRunContext } from '@/types/trigger-run';

/**
 * 校验必填参数是否完整
 * @param params - 参数定义列表
 * @param strArgs - 字符串化后的实际参数列表
 * @returns 缺失的必填参数标签，无缺失时返回 null
 */
export const validateRequiredArgs = (
  params: UpdateToolScript['params'],
  strArgs: string[],
): string | null => {
  for (let i = 0; i < params.length; i++) {
    const param = params[i];
    if (param.required && (!strArgs[i] || strArgs[i].trim() === '')) {
      return param.label;
    }
  }
  return null;
};

/**
 * 年度更新的目标年份
 * @param now - 当前时间（可注入便于测试）
 * @returns 4 位年份字符串
 * @description 与 scripts/annual_update.sh 同口径：12 月要为次年准备数据，其余月份按当年；
 *   绝不能固定用「当前年 + 1」，否则次年 1 月跑会拉到下下年的数据。
 */
export const resolveAnnualTargetYear = (now: Date = new Date()): string => {
  const year = now.getFullYear();
  return String(now.getMonth() === 11 ? year + 1 : year);
};

/**
 * 构建脚本最终参数列表
 * @param toolInfo - 脚本配置信息
 * @param strArgs - 字符串化后的用户传入参数
 * @param year - 目标年份（不传按 resolveAnnualTargetYear 推导）
 * @returns 最终传给脚本的参数数组
 */
export const buildFinalArgs = (
  toolInfo: UpdateToolScript,
  strArgs: string[],
  year: string = resolveAnnualTargetYear(),
): string[] => {
  if (typeof toolInfo.autoArgs === 'function') {
    return toolInfo.autoArgs(strArgs, year);
  }
  // 过滤末尾空参数
  const filtered = [...strArgs];
  while (filtered.length > 0 && (!filtered[filtered.length - 1] || filtered[filtered.length - 1].trim() === '')) {
    filtered.pop();
  }
  return filtered;
};

/**
 * 解析 update-tools 脚本的绝对路径
 * @param toolInfo - 脚本配置信息
 * @returns 脚本绝对路径
 */
export const resolveUpdateScriptPath = (toolInfo: UpdateToolScript): string =>
  path.join(PROJECT_DIR, toolInfo.filename);

/**
 * 判断脚本文件是否存在
 * @param scriptPath - 脚本绝对路径
 * @returns 存在返回 true
 */
export const updateScriptExists = (scriptPath: string): boolean => fs.existsSync(scriptPath);

/**
 * 执行指定路径的 bash 脚本
 * @param scriptPath - 脚本绝对路径
 * @param finalArgs - 传给脚本的参数列表
 * @param context - 执行记录上下文（来源 / 触发人 / 脚本标识）
 * @returns 脚本执行结果 { stdout, stderr }
 * @description 与 runScript 一样，成功与失败都写 hp_trigger_runs
 */
export const execUpdateScript = (
  scriptPath: string,
  finalArgs: string[],
  context?: ScriptRunContext,
): Promise<{ stdout: string; stderr: string }> =>
  new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const scriptRelPath = path.relative(PROJECT_DIR, scriptPath);
    execFile(
      'bash',
      [scriptPath, ...finalArgs],
      {
        cwd: PROJECT_DIR,
        timeout: 120000,
        env: { ...process.env, PROJECT_DIR },
      },
      (err, stdout, stderr) => {
        const output = { stdout: stdout ?? '', stderr: stderr ?? '' };
        if (err) {
          const failure = new Error(stderr || err.message);
          void recordScriptRun(scriptRelPath, finalArgs, startedAt, output, failure, context)
            .finally(() => reject(failure));
          return;
        }
        void recordScriptRun(scriptRelPath, finalArgs, startedAt, output, null, context)
          .finally(() => resolve(output));
      },
    );
  });
