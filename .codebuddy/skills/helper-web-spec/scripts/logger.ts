#!/usr/bin/env node

/**
 * 日志工具模块
 * 为代码生成脚本提供统一的日志输出格式
 */

import path from 'path';

enum LogLevel {
  INFO = 'info',
  SUCCESS = 'success',
  WARNING = 'warning',
  ERROR = 'error',
}

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
};

function colorize(color: string, text: string): string {
  return `${color}${text}${colors.reset}`;
}

export function logInfo(message: string): void {
  console.log(colorize(colors.cyan, 'ℹ'), message);
}

export function logSuccess(message: string): void {
  console.log(colorize(colors.green, '✅'), message);
}

export function logWarning(message: string): void {
  console.log(colorize(colors.yellow, '⚠️ '), message);
}

export function logError(message: string): void {
  console.error(colorize(colors.red, '❌'), message);
}

export function logStep(step: number, total: number, message: string): void {
  console.log(colorize(colors.gray, `[${step}/${total}]`), message);
}

/** 进度采样点数：TTY 下这些帧会换行落定，非 TTY 下只打印这些行 */
const PROGRESS_SAMPLES = 10;
const BAR_WIDTH = 20;

/** 生成 [████░░░░] 35% 形式的进度条 */
export function progressBar(current: number, total: number, width = BAR_WIDTH): string {
  const safeTotal = Math.max(total, 1);
  const ratio = Math.min(current / safeTotal, 1);
  const filled = Math.round(ratio * width);
  return `[${'█'.repeat(filled)}${'░'.repeat(width - filled)}] ${Math.round(ratio * 100)}%`;
}

/**
 * 巡检文件级进度：进度条 +「已审查 / 总数」+ 当前文件
 * SPEC_INSPECT=1（统一巡检）时只发 __SPEC_PROGRESS__ 事件，外层汇总成一条总进度条，
 * 脚本自身只输出结果与告警；单独调用时 TTY 每帧刷新 + 采样落定、非 TTY 抽样、末尾汇总。
 */
export function logProgress(current: number, total: number, file: string): void {
  if (total <= 0) return;
  const display = path.isAbsolute(file) ? path.relative(process.cwd(), file) : file;

  if (process.env.SPEC_INSPECT === '1') {
    console.log(`__SPEC_PROGRESS__ ${current} ${total} ${display}`);
    return;
  }

  const interactive = Boolean(process.stdout.isTTY) && !process.env.CI;
  const every = Math.max(1, Math.ceil(total / PROGRESS_SAMPLES));
  const sampled = current === 1 || current === total || current % every === 0;
  const prefix = `🔍 ${progressBar(current, total)} (${current}/${total})`;
  const frame = `${prefix} ${display}`;

  if (interactive) {
    process.stdout.write(`\r${colors.gray}${frame}${colors.reset}\x1b[K`);
    if (sampled) {
      // 采样帧另打一行稳定落定：IDE 终端会折叠回车刷新帧，只靠 \r + \n 容易只剩最后一帧
      process.stdout.write('\r\x1b[K');
      console.log(colorize(colors.gray, prefix), display);
    }
  } else if (sampled) {
    console.log(colorize(colors.gray, prefix), display);
  }
  if (current === total) {
    console.log(colorize(colors.green, `✅ ${progressBar(total, total)} (${total}/${total})`), `已审查 ${total} 个文件`);
  }
}
