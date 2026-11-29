/**
 * 方向通用工具的能力执行器
 * @description 能力（capability）由「技能说明书」里的 ```capability JSON 块声明：
 *   说明书是用户配置（告诉 AI 能做什么、怎么传参），本文件是代码强制层——
 *   方向、权限、步骤数量、工具白名单、副作用拦截全部在这里校验。
 *   说明书只能收紧、不能放开，也不能授予任何执行权限：执行权限始终取自
 *   每个步骤底层工具的 requiredPermissions（与 getAvailableTools 同一套口径）。
 *
 * 因此新增一个「查某个东西」的技能 = 在管理页给说明书加一个 capability 块，
 * 不需要在 tools/ 下新增 *-tool.ts 文件。
 */
import {
  MUTATION_TOOLS,
  SIDE_EFFECT_TOOLS,
  type ToolContext,
  type ToolImpl,
  type ToolResult,
} from '@/types/ai-chat';
import { listSkillDocs } from '@/utils/ai-chat/skill-docs';

/**
 * 运行时才取工具注册表与严格模式开关
 * @description tools/index 会在加载期扫描并 require 所有 *-tool.ts，若本模块在加载期 import 它，
 *   就会形成「index → 工具文件 → 本模块 → index」的循环，导致 createDirectionTool 尚未赋值。
 *   因此这里一律用惰性 require，在执行能力时才解析，加载顺序无论谁先都不会出问题。
 */
const lookupTool = (name: string): ToolImpl | undefined => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { findTool } = require('./index') as typeof import('./index');
  return findTool(name);
};

/** 读取严格模式开关（同样惰性，避免 approval-store 反向引回 tools/index） */
const strictSideEffects = (): boolean => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { isStrictSideEffects } = require('../approval-store') as typeof import('../approval-store');
  return isStrictSideEffects();
};

/** 四个方向 */
export type CapabilityDirection = 'read' | 'write' | 'project' | 'action';

/** 方向通用工具名（步骤里禁止出现，防止递归） */
export const GENERIC_TOOL_NAMES: string[] = [
  'data_read', 'data_write', 'project_read', 'action_run',
];

/** 方向 → 工具名 */
const DIRECTION_TOOLS: Record<CapabilityDirection, string> = {
  read: 'data_read',
  write: 'data_write',
  project: 'project_read',
  action: 'action_run',
};

/** 方向 → 技能副作用等级：无人值守入口（webhook / 巡检 / 子 Agent）只放行 read */
const DIRECTION_EFFECTS: Record<CapabilityDirection, 'read' | 'action' | 'mutation'> = {
  read: 'read',
  project: 'read',
  write: 'mutation',
  action: 'action',
};

/** 说明书里能力配置块的围栏标记 */
const CAPABILITY_BLOCK = /```capability\s*\n([\s\S]*?)```/g;

/** 单个能力最多几步，防止配置成死循环式长链 */
const MAX_STEPS = 8;

/** 单个参数值最大字符数 */
const MAX_PARAM_CHARS = 1000;

/** 对象 / 数组参数序列化后的最大字符数（如 annual_update 的 args 数组） */
const MAX_PARAM_JSON_CHARS = 2000;

/** 汇总返回的最大字符数，避免把主上下文撑爆 */
const MAX_RESULT_CHARS = 12000;

/** 只读方向额外禁止的建单类工具（它们不在 SIDE_EFFECT_TOOLS 里，但会写库） */
const READ_BLOCKED_TOOLS: string[] = [...SIDE_EFFECT_TOOLS, 'request_approval'];

/** 能力步骤 */
interface CapabilityStep {
  /** 已注册的底层工具名 */
  tool: string;
  /** 传给底层工具的参数，字符串值可含 {{param}} 占位符 */
  args?: Record<string, unknown>;
}

/** 能力参数声明 */
interface CapabilityParam {
  type?: 'string' | 'number' | 'boolean' | 'object' | 'array';
  required?: boolean;
  description?: string;
}

/** 规范化后的能力规格 */
export interface CapabilitySpec {
  name: string;
  direction: CapabilityDirection;
  description: string;
  /** 额外收紧的加载权限（不能放开底层工具的权限） */
  permissions: string[];
  params: Record<string, CapabilityParam>;
  steps: CapabilityStep[];
  /** 来自哪份说明书，便于报错时定位配置 */
  source: string;
}

/**
 * 校验并规范化一份能力配置
 * @param {Record<string, unknown>} raw - JSON 块解析出的对象
 * @param {string} source - 来源说明书名
 * @returns {CapabilitySpec | null} 合法规格；不合法返回 null（不让坏配置拖垮整个工具）
 */
const normalizeSpec = (raw: Record<string, unknown>, source: string): CapabilitySpec | null => {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const direction = raw.direction as CapabilityDirection;
  const description = typeof raw.description === 'string' ? raw.description.trim() : '';
  const steps = raw.steps;
  if (!/^[a-z0-9_-]{2,64}$/.test(name)) return null;
  if (!['read', 'write', 'project', 'action'].includes(direction)) return null;
  if (!description) return null;
  if (!Array.isArray(steps) || steps.length === 0 || steps.length > MAX_STEPS) return null;

  const normalizedSteps: CapabilityStep[] = [];
  for (const item of steps) {
    if (!item || typeof item !== 'object') return null;
    const step = item as Record<string, unknown>;
    const tool = typeof step.tool === 'string' ? step.tool.trim() : '';
    if (!/^[a-z0-9_]+$/.test(tool) || GENERIC_TOOL_NAMES.includes(tool)) return null;
    const args = step.args === undefined
      ? {}
      : (step.args && typeof step.args === 'object' && !Array.isArray(step.args)
        ? step.args as Record<string, unknown>
        : null);
    if (args === null) return null;
    normalizedSteps.push({ tool, args });
  }

  const rawParams = raw.params && typeof raw.params === 'object' && !Array.isArray(raw.params)
    ? raw.params as Record<string, unknown>
    : {};
  const params: Record<string, CapabilityParam> = {};
  for (const [key, value] of Object.entries(rawParams)) {
    if (!/^[a-z0-9_]{1,40}$/.test(key)) return null;
    const def = (value && typeof value === 'object' && !Array.isArray(value))
      ? value as Record<string, unknown>
      : {};
    const type = ['string', 'number', 'boolean', 'object', 'array'].includes(String(def.type))
      ? def.type as CapabilityParam['type']
      : 'string';
    params[key] = {
      type,
      required: def.required === true,
      description: typeof def.description === 'string' ? def.description : '',
    };
  }

  const permissions = Array.isArray(raw.permissions)
    ? raw.permissions.filter((p): p is string => typeof p === 'string' && /^[a-z0-9:_-]+$/.test(p))
    : [];
  return { name, direction, description, permissions, params, steps: normalizedSteps, source };
};

/**
 * 从一段 Markdown 里解析能力配置块
 * @param {string} markdown - 说明书正文
 * @param {string} source - 来源说明书名（报错定位用）
 * @returns {CapabilitySpec[]} 合法的能力规格列表
 */
export const parseCapabilitySpecs = (markdown: string, source = 'inline'): CapabilitySpec[] => {
  const specs: CapabilitySpec[] = [];
  CAPABILITY_BLOCK.lastIndex = 0;
  let match: RegExpExecArray | null = CAPABILITY_BLOCK.exec(markdown);
  while (match !== null) {
    try {
      const raw = JSON.parse(match[1]) as Record<string, unknown>;
      const spec = normalizeSpec(raw, source);
      if (spec) specs.push(spec);
      else console.warn(`[capability] ${source} 中有配置块字段不合法，已跳过`);
    } catch (err) {
      console.warn(`[capability] ${source} 中有配置块不是合法 JSON，已跳过：${(err as Error).message}`);
    }
    match = CAPABILITY_BLOCK.exec(markdown);
  }
  return specs;
};

/**
 * 读取当前启用的说明书里声明的全部能力
 * @param {CapabilityDirection} [direction] - 只看某个方向
 * @returns {CapabilitySpec[]} 按能力名排序、去重后的列表
 * @description 每次调用都从技能快照重解析：管理页保存说明书后立即生效，不需要重启或缓存失效逻辑
 */
export const listCapabilities = (direction?: CapabilityDirection): CapabilitySpec[] => {
  const seen = new Set<string>();
  const specs: CapabilitySpec[] = [];
  listSkillDocs().forEach((doc) => {
    parseCapabilitySpecs(doc.body, doc.name).forEach((spec) => {
      if (direction && spec.direction !== direction) return;
      if (seen.has(spec.name)) return;
      seen.add(spec.name);
      specs.push(spec);
    });
  });
  return specs.sort((a, b) => a.name.localeCompare(b.name));
};

/**
 * 校验参数并生成替换后的值
 * @param {CapabilitySpec} spec - 能力规格
 * @param {Record<string, unknown>} supplied - 模型传入的 params
 * @returns {{ values: Record<string, unknown>; error?: string }}
 */
const resolveParams = (
  spec: CapabilitySpec,
  supplied: Record<string, unknown>,
): { values: Record<string, unknown>; error?: string } => {
  const values: Record<string, unknown> = {};
  for (const [key, def] of Object.entries(spec.params)) {
    const value = supplied[key];
    if (value === undefined || value === null || value === '') {
      if (def.required) return { values, error: `缺少必填参数 ${key}` };
      continue;
    }
    if (value !== null && typeof value === 'object') {
      const size = JSON.stringify(value).length;
      if (size > MAX_PARAM_JSON_CHARS) {
        return { values, error: `参数 ${key} 序列化后超过 ${MAX_PARAM_JSON_CHARS} 字符` };
      }
      values[key] = value;
      continue;
    }
    if (def.type && (def.type === 'object' || def.type === 'array')) {
      return { values, error: `参数 ${key} 应为 ${def.type}` };
    }
    if (def.type && typeof value !== def.type) return { values, error: `参数 ${key} 应为 ${def.type}` };
    if (typeof value === 'string' && value.length > MAX_PARAM_CHARS) {
      return { values, error: `参数 ${key} 超过 ${MAX_PARAM_CHARS} 字符` };
    }
    values[key] = value;
  }
  return { values };
};

/** 可选参数没传时，整个 {{param}} 占位符所在的键会被删掉，不给底层工具塞空值 */
const OMIT = Symbol('omit');

/**
 * 递归替换参数占位符
 * @param {unknown} node - 配置里的参数节点
 * @param {Record<string, unknown>} values - 已校验的参数值
 * @param {Set<string>} declared - 配置块里声明过的参数名（区分「可选没传」与「拼错」）
 * @returns {{ value: unknown; error?: string }}
 */
const substitute = (
  node: unknown,
  values: Record<string, unknown>,
  declared: Set<string>,
): { value: unknown; error?: string } => {
  if (typeof node === 'string') {
    const whole = node.match(/^\{\{([a-z0-9_]+)\}\}$/);
    if (whole) {
      const key = whole[1];
      if (key in values) return { value: values[key] };
      if (declared.has(key)) return { value: OMIT };
      return { value: node, error: `未声明的参数 ${key}` };
    }
    let error = '';
    const value = node.replace(/\{\{([a-z0-9_]+)\}\}/g, (_all, key: string) => {
      if (key in values) return String(values[key]);
      if (!declared.has(key)) {
        error = `未声明的参数 ${key}`;
        return '';
      }
      return '';
    });
    return error ? { value, error } : { value };
  }
  if (Array.isArray(node)) {
    const items: unknown[] = [];
    for (const item of node) {
      const r = substitute(item, values, declared);
      if (r.error) return r;
      if (r.value !== OMIT) items.push(r.value);
    }
    return { value: items };
  }
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(node)) {
      const r = substitute(item, values, declared);
      if (r.error) return r;
      if (r.value !== OMIT) out[key] = r.value;
    }
    return { value: out };
  }
  return { value: node };
};

/**
 * 执行一个数据驱动的能力
 * @param {CapabilityDirection} direction - 调用它的方向工具
 * @param {Record<string, unknown>} args - 工具入参（capability / params）
 * @param {ToolContext} ctx - 工具上下文
 * @returns {Promise<ToolResult>} 汇总结果
 */
export const runCapability = async (
  direction: CapabilityDirection,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolResult> => {
  // 与 load_skill 同一道护栏：无人值守场景只注入 read 说明书，通用入口也不能绕过
  const allowedEffects = ctx.allowedSkillEffects ?? [];
  if (allowedEffects.length > 0 && !allowedEffects.includes(DIRECTION_EFFECTS[direction])) {
    return {
      ok: false,
      data: `本场景只允许 read 类能力，${DIRECTION_TOOLS[direction]}（${DIRECTION_EFFECTS[direction]}）不可用`,
    };
  }
  const available = listCapabilities(direction);
  const name = typeof args.capability === 'string' ? args.capability.trim() : '';
  if (!name) {
    return {
      ok: true,
      data: {
        direction,
        capabilities: available.map((s) => ({
          name: s.name,
          description: s.description,
          params: s.params,
          source: s.source,
        })),
        total: available.length,
      },
      summary: available.length > 0
        ? `${DIRECTION_TOOLS[direction]} 可用能力 ${available.length} 个：${available.map((s) => s.name).join('、')}。按说明书传 capability 与 params。`
        : `本方向还没有声明能力：可在「技能说明书」页加一个 capability 配置块，无需改代码。`,
    };
  }

  const spec = available.find((s) => s.name === name);
  if (!spec) {
    // 名字存在但方向不对时给可恢复引导，避免模型换个入口乱试
    const elsewhere = listCapabilities().find((s) => s.name === name);
    if (elsewhere) {
      return {
        ok: false,
        data: `能力 ${name} 属于 ${elsewhere.direction} 方向，请改用 ${DIRECTION_TOOLS[elsewhere.direction]}`,
      };
    }
    return {
      ok: false,
      data: `未找到能力 "${name}"（${DIRECTION_TOOLS[direction]}）。可用：${available.map((s) => s.name).join('、') || '无'}`,
    };
  }

  const supplied = args.params && typeof args.params === 'object' && !Array.isArray(args.params)
    ? args.params as Record<string, unknown>
    : {};
  const resolved = resolveParams(spec, supplied);
  if (resolved.error) return { ok: false, data: resolved.error };

  // 底层工具必须存在，且只读方向禁止任何副作用 / 建单步骤
  const tools = spec.steps.map((step) => lookupTool(step.tool));
  const missing = spec.steps.filter((_s, i) => !tools[i]).map((s) => s.tool);
  if (missing.length > 0) {
    return { ok: false, data: `能力 ${name} 配置了未注册的工具：${missing.join('、')}；请检查说明书 ${spec.source}` };
  }
  if (direction === 'read' || direction === 'project') {
    const blocked = spec.steps.filter((s) => READ_BLOCKED_TOOLS.includes(s.tool)).map((s) => s.tool);
    if (blocked.length > 0) {
      return { ok: false, data: `只读方向不允许步骤 ${blocked.join('、')}；如需写操作请在 ${DIRECTION_TOOLS.write} / ${DIRECTION_TOOLS.action} 下声明` };
    }
  }

  // 权限一律由代码强制：说明书声明的只能额外收紧，底层工具的权限不会被覆盖
  const permissions = ctx.userPermissions ?? [];
  const lackDoc = spec.permissions.filter((p) => !permissions.includes(p));
  if (lackDoc.length > 0) return { ok: false, data: `当前用户缺少权限：${lackDoc.join('、')}` };
  for (let i = 0; i < spec.steps.length; i += 1) {
    const required = tools[i]?.requiredPermissions ?? [];
    if (required.length > 0 && !required.some((p) => permissions.includes(p))) {
      return { ok: false, data: `当前用户无权限执行步骤 ${spec.steps[i].tool}（需 ${required.join(' / ')}）` };
    }
  }

  // 严格模式下，动作方向里若含增删改步骤，必须走审批；审批通过后 ctx.viaApproval=true
  if (direction === 'action' && strictSideEffects() && ctx.viaApproval !== true
    && spec.steps.some((s) => MUTATION_TOOLS.includes(s.tool))) {
    return {
      ok: false,
      data: `严格模式下能力 ${name} 含增删改步骤，请先用 request_approval 建单（tool="action_run"），等超级管理员通过后再执行`,
    };
  }

  const results: Array<{ tool: string; ok: boolean; data: unknown }> = [];
  for (let i = 0; i < spec.steps.length; i += 1) {
    const step = spec.steps[i];
    const replaced = substitute(step.args ?? {}, resolved.values, new Set(Object.keys(spec.params)));
    if (replaced.error) return { ok: false, data: `能力 ${name} 第 ${i + 1} 步参数错误：${replaced.error}` };
    let data: unknown;
    let ok = true;
    try {
      const result = await tools[i]!.invoke(replaced.value as Record<string, unknown>, ctx);
      ok = result.ok;
      data = ok ? result.data : result.data;
    } catch (err) {
      ok = false;
      data = (err as Error).message;
    }
    results.push({ tool: step.tool, ok, data });
    if (!ok) {
      return { ok: false, data: `能力 ${name} 第 ${i + 1} 步 ${step.tool} 失败：${String(data).slice(0, 500)}` };
    }
  }

  let payload = JSON.stringify({ capability: name, direction, steps: results });
  if (payload.length > MAX_RESULT_CHARS) {
    payload = `${payload.slice(0, MAX_RESULT_CHARS)}…（结果已截断）`;
  }
  return {
    ok: true,
    data: payload,
    summary: `能力 ${name} 执行完成（${results.length} 步：${results.map((r) => r.tool).join(' → ')}）。请从 data 里提炼结论，不要整段贴 JSON。`,
  };
};

/**
 * 生成一个方向通用工具
 * @param {CapabilityDirection} direction - 方向
 * @param {string} description - 给 LLM 的工具说明
 * @returns {ToolImpl} 工具实现
 * @description 四个方向共用同一个执行器，区别只有方向常量——新增能力永远只改说明书配置
 */
export const createDirectionTool = (
  direction: CapabilityDirection,
  description: string,
): ToolImpl => ({
  name: DIRECTION_TOOLS[direction],
  description,
  parameters: {
    type: 'object',
    properties: {
      capability: {
        type: 'string',
        description: '能力名，来自技能说明书里 capability 配置块的 name；不传则返回本方向可用能力清单',
      },
      params: {
        type: 'object',
        description: '该能力声明的参数（对象），字段名必须与配置块的 params 一致；只传声明过的参数',
      },
    },
  },
  invoke: async (args, ctx): Promise<ToolResult> => runCapability(direction, args, ctx),
});
