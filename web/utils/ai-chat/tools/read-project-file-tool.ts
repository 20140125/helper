import fs from 'fs';
import path from 'path';
import { PROJECT_DIR } from '@/utils/paths';
import type { ToolImplementation, ToolResult } from '@/types/ai-chat';

/** 允许读取的目录（相对项目根），白名单之外一律拒绝 */
const ALLOWED_DIRS = [
  'scripts',
  'sql',
  'web/utils',
  'web/routes',
  'web/types',
  'web/frontend/src',
];

/** 允许读取的根目录散文件 */
const ALLOWED_ROOT_FILES = new Set(['README.md', 'CHANGELOG', 'CONTRIBUTING.md']);

/** 禁止的路径片段（含密钥、运行时数据、依赖与构建产物） */
const FORBIDDEN_SEGMENTS = [
  '.env', '.git', '.cache', '.runtime', 'node_modules', '.codebuddy', 'dist', 'build', 'public',
];

/** 禁止的后缀 */
const FORBIDDEN_EXTS = new Set([
  '.log', '.pid', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico',
  '.woff', '.woff2', '.ttf', '.map', '.lock', '.zip', '.gz',
]);

/** 默认读取行数 */
const DEFAULT_LINES = 200;
/** 单次最大行数 */
const MAX_LINES = 500;
/** 返回内容字符上限，防止上下文爆炸 */
const MAX_CHARS = 8000;

/**
 * 判断相对路径是否在白名单内
 * @param {string} rel - 相对项目根的路径（/ 分隔）
 * @returns {boolean} 允许返回 true
 */
const isAllowed = (rel: string): boolean => {
  const parts = rel.split('/');
  for (const seg of parts) {
    if (FORBIDDEN_SEGMENTS.some((f) => seg === f || seg.startsWith(`${f}.`))) return false;
  }
  if (FORBIDDEN_EXTS.has(path.extname(rel).toLowerCase())) return false;
  if (parts.length === 1) return ALLOWED_ROOT_FILES.has(rel);
  return ALLOWED_DIRS.some((d) => rel === d || rel.startsWith(`${d}/`));
};

/** 解析后的安全路径（模块内部使用，不对外暴露） */
type ResolvedPath = {
  abs: string;
  rel: string;
};

/**
 * 读取字符串参数
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串，字符串去首尾空白
 */
const paramText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 解析路径：先 resolve 成绝对路径，再换回相对路径，越界返回 null
 * @param {string} raw - 原始 path 入参
 * @returns {ResolvedPath | null} 合法时返回绝对/相对路径，越界返回 null
 */
const resolveSafePath = (raw: string): ResolvedPath | null => {
  const abs = path.resolve(PROJECT_DIR, raw);
  const rel = path.relative(PROJECT_DIR, abs).split(path.sep).join('/');
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return { abs, rel };
};

/**
 * 校验目标是否为允许读取的普通文件（stat / 目录 / 白名单）
 * @param {string} abs - 绝对路径
 * @param {string} rel - 相对路径
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateFile = (abs: string, rel: string): ToolResult | null => {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(abs);
  } catch {
    return { ok: false, data: `文件不存在或不可读：${rel}（先用 query_project_map 确认路径）` };
  }
  if (stat.isDirectory()) {
    return { ok: false, data: `${rel} 是目录，不是文件；查目录内容用 query_project_map` };
  }
  if (!isAllowed(rel)) {
    return {
      ok: false,
      data: `不允许读取 ${rel}。可白名单：${ALLOWED_DIRS.join('、')} 与根目录 README.md / CHANGELOG / CONTRIBUTING.md；`
        + '.env / .cache / node_modules / 日志图片一律拒绝。',
    };
  }
  return null;
};

/**
 * 读取文件内容
 * @param {string} abs - 绝对路径
 * @returns {string | ToolResult} 成功返回正文，失败返回错误结果
 */
const readFileContent = (abs: string): string | ToolResult => {
  try {
    return fs.readFileSync(abs, 'utf-8');
  } catch (err) {
    return { ok: false, data: `读取失败：${(err as Error).message}` };
  }
};

/**
 * 计算起始行下标：offset 从 1 开始转 0-based，非法回落 0
 * @param {unknown} value - 原始 offset 入参
 * @returns {number} 起始下标
 */
const parseStart = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) - 1 : 0;
};

/**
 * 计算读取行数：非法回落默认值，超过上限夹紧
 * @param {unknown} value - 原始 limit 入参
 * @returns {number} 行数
 */
const parseLimit = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), MAX_LINES) : DEFAULT_LINES;
};

/**
 * 组装成功读取结果（带行号、截断提示与 summary）
 * @param {string} rel - 相对路径
 * @param {string} content - 文件正文
 * @param {Record<string, unknown>} args - 工具入参（用于 offset / limit）
 * @returns {ToolResult} 工具结果
 */
const buildFileResult = (rel: string, content: string, args: Record<string, unknown>): ToolResult => {
  const allLines = content.split(/\r?\n/);
  const start = parseStart(args.offset);
  const limit = parseLimit(args.limit);
  const slice = allLines.slice(start, start + limit);
  const numbered = slice.map((line, i) => `${start + i + 1}\t${line}`).join('\n');
  const truncated = numbered.length > MAX_CHARS;
  const text = truncated
    ? `${numbered.slice(0, MAX_CHARS)}\n…（已截断：请缩小 limit 或调大 offset 分段查看）`
    : numbered;
  return {
    ok: true,
    data: {
      path: rel,
      total_lines: allLines.length,
      from_line: start + 1,
      to_line: Math.min(start + limit, allLines.length),
      truncated,
      content: text,
    },
    summary: `${rel}（共 ${allLines.length} 行，已读 ${start + 1}~${Math.min(start + limit, allLines.length)} 行）`,
  };
};

/**
 * read_project_file 工具实现
 * @description 只读地查看项目里的某个文件内容（带行号），用于回答「这段逻辑是怎么写的」
 *   这类必须看代码才能答的问题。安全边界：白名单目录 + 路径穿越防护 + 禁敏感后缀 + 截断。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "看一下 reminder_daemon.sh 是怎么调度的"      → { path: 'scripts/reminder_daemon.sh' }
 *   - "web/utils/skill-docs.ts 前 80 行"           → { path: 'web/utils/ai-chat/skill-docs.ts', limit: 80 }
 */
export const readProjectFileTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const raw = paramText(args.path);
    if (!raw) return { ok: false, data: 'path 不能为空' };

    // 路径穿越防护：先 resolve 成绝对路径，再换回相对路径比对白名单
    const resolved = resolveSafePath(raw);
    if (!resolved) return { ok: false, data: `路径越界：${raw}` };

    const invalidFile = validateFile(resolved.abs, resolved.rel);
    if (invalidFile) return invalidFile;

    const content = readFileContent(resolved.abs);
    if (typeof content !== 'string') return content;

    return buildFileResult(resolved.rel, content, args);
  },
};
