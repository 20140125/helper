import type { ToolImplementation, ToolContext, ToolResult } from '@/types/ai-chat';
import type { AiSkillDocRecord } from '@/types/ai-skill-doc';
import {
  getAiSkillDocRow,
  listAiSkillDocRows,
  setAiSkillDocEnabled,
} from '@/utils/database/ai-skill-docs';
import { refreshAiSkillDocs } from '@/utils/ai-chat/skill-docs';
import { isStrictSideEffects } from '@/utils/ai-chat/approval-store';

/** 会改库的动作：严格模式下必须先建审批单 */
const WRITE_ACTIONS = ['install', 'uninstall', 'publish'];

/** 合法 action 白名单 */
const VALID_ACTIONS = ['list', 'install', 'uninstall', 'publish'];

/** 归一化后的入参（模块内部使用，不对外暴露） */
type StoreParams = {
  action: string;
  name: string;
};

/**
 * 读取字符串参数
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串，字符串去首尾空白
 */
const paramText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 解析入参：action / name 去首尾空白
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {StoreParams} 归一化参数
 */
const parseStoreParams = (args: Record<string, unknown>): StoreParams => ({
  action: paramText(args.action),
  name: paramText(args.name),
});

/**
 * 校验 action 合法性 + 严格模式审批守卫
 * @param {string} action - 归一化后的 action
 * @param {ToolContext} ctx - 工具执行上下文
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateAction = (action: string, ctx: ToolContext): ToolResult | null => {
  if (!VALID_ACTIONS.includes(action)) {
    return { ok: false, data: 'action 只能是 list / install / uninstall / publish' };
  }
  // 严格模式下不当场改库：模型必须先 request_approval 建单，审批通过后 ctx.viaApproval=true
  if (WRITE_ACTIONS.includes(action) && isStrictSideEffects() && ctx.viaApproval !== true) {
    return {
      ok: false,
      data: `严格模式下 ${action} 需先建审批单：用 request_approval（tool="skill_store"，args 与本次调用一致，reason 说明用途），等超级管理员通过后由系统执行`,
    };
  }
  return null;
};

/**
 * 组装 list 模式结果（全部技能及安装状态）
 * @param {AiSkillDocRecord[]} docs - 技能文档行
 * @returns {ToolResult} 技能库清单
 */
const buildStoreListResult = (docs: AiSkillDocRecord[]): ToolResult => {
  const skills = docs.map((doc) => ({
    name: doc.name,
    description: doc.description,
    version: '1.0.0',
    author: doc.isSystem ? 'system' : 'web-admin',
    installed: doc.enabled,
    builtin: doc.isSystem,
    effect: doc.effect,
  }));
  return {
    ok: true,
    data: { total: skills.length, skills },
    summary: `技能库共 ${skills.length} 个技能，已安装 ${skills.filter((s) => s.installed).length} 个。用 install / uninstall 传 name 管理。`,
  };
};

/**
 * list：读取全部技能文档并组装清单
 * @returns {Promise<ToolResult>} 技能库清单
 */
const handleList = async (): Promise<ToolResult> => {
  const docs = await listAiSkillDocRows();
  return buildStoreListResult(docs);
};

/**
 * 列出可安装技能名（未安装且非内置）
 * @returns {Promise<string>} 顿号分隔的技能名列表，空时为「无」
 */
const listInstallableNames = async (): Promise<string> => {
  const installable = (await listAiSkillDocRows())
    .filter((item) => !item.isSystem && !item.enabled)
    .map((item) => item.name);
  return installable.join('、') || '无';
};

/**
 * install：启用说明书并刷新技能索引
 * @param {string} name - 技能名
 * @returns {Promise<ToolResult>} 安装结果
 */
const handleInstall = async (name: string): Promise<ToolResult> => {
  const doc = await getAiSkillDocRow(name);
  if (!doc) {
    const installable = await listInstallableNames();
    return { ok: false, data: `技能库里没有可安装的技能 "${name}"。可用：${installable}` };
  }
  if (doc.isSystem) {
    return { ok: false, data: `技能 ${name} 是内置说明书，不支持覆盖安装；改说明 / 正文用 manage_skill_docs 的 action=update` };
  }
  if (!doc.enabled) await setAiSkillDocEnabled(name, true);
  await refreshAiSkillDocs();
  return {
    ok: true,
    data: { name, installed: true },
    summary: `技能 ${name} 已安装并生效。贾维斯现在可以使用它；不需要重启。`,
  };
};

/**
 * uninstall：停用说明书并刷新技能索引
 * @param {string} name - 技能名
 * @returns {Promise<ToolResult>} 卸载结果
 */
const handleUninstall = async (name: string): Promise<ToolResult> => {
  const doc = await getAiSkillDocRow(name);
  if (!doc) return { ok: false, data: `没有找到技能 "${name}"` };
  if (doc.isSystem) {
    return { ok: false, data: `技能 ${name} 是内置说明书，不允许卸载或停用` };
  }
  if (doc.enabled) await setAiSkillDocEnabled(name, false);
  await refreshAiSkillDocs();
  return {
    ok: true,
    data: { name, installed: false },
    summary: `技能 ${name} 已卸载，技能索引与它声明的能力已移除；说明书仍在库里，可再次安装。`,
  };
};

// publish：说明书本身就是技能库条目，只做存在性确认，不再复制数据
/**
 * publish：确认说明书已登记在技能库（无需复制数据）
 * @param {string} name - 技能名
 * @returns {Promise<ToolResult>} 发布结果
 */
const handlePublish = async (name: string): Promise<ToolResult> => {
  const doc = await getAiSkillDocRow(name);
  if (!doc) return { ok: false, data: `没有找到技能说明书 "${name}"` };
  return {
    ok: true,
    data: { name, published: true },
    summary: `技能 ${name} 已在技能库中（说明书即技能库条目，无需复制）${doc.enabled ? '，当前已安装' : '，当前未安装，可用 install 安装'}。`,
  };
};

/** 需要 name 的 action → 处理函数 */
const NAME_ACTION_HANDLERS: Record<string, (name: string) => Promise<ToolResult>> = {
  install: handleInstall,
  uninstall: handleUninstall,
  publish: handlePublish,
};

/**
 * 技能库工具：列出 / 安装 / 卸载 / 发布技能
 * @description 技能库与 hp_ai_skill_docs 共用一份数据：未安装技能是 enabled=0 / is_system=0 的说明书行；
 *   安装 = 启用该行（技能索引随即生效），卸载 = 停用该行（技能与能力一起消失，仍可再装），
 *   发布 = 确认说明书已登记在技能库中（不再复制数据）。内置说明书不允许卸载。
 */
export const skillStoreTool: ToolImplementation = {
  invoke: async (args, ctx): Promise<ToolResult> => {
    const { action, name } = parseStoreParams(args);
    const invalid = validateAction(action, ctx);
    if (invalid) return invalid;
    if (action === 'list') return handleList();
    if (!name) return { ok: false, data: `${action} 必须传 name（技能名）` };
    return NAME_ACTION_HANDLERS[action](name);
  },
};
