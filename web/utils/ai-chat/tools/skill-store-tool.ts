import type { ToolImpl, ToolResult } from '@/types/ai-chat';
import {
  getAiSkillDocRow,
  listAiSkillDocRows,
  setAiSkillDocEnabled,
} from '@/utils/database/ai-skill-docs';
import { refreshAiSkillDocs } from '@/utils/ai-chat/skill-docs';
import { isStrictSideEffects } from '@/utils/ai-chat/approval-store';
import { listCapabilities } from './_capability-runner';

/** 会改库的动作：严格模式下必须先建审批单 */
const WRITE_ACTIONS = ['install', 'uninstall', 'publish'];

/**
 * 技能库工具：列出 / 安装 / 卸载 / 发布技能
 * @description 技能库与 hp_ai_skill_docs 共用一份数据：未安装技能是 enabled=0 / is_system=0 的说明书行；
 *   安装 = 启用该行（技能索引与四个方向通用入口随即生效），卸载 = 停用该行（技能与能力一起消失，仍可再装），
 *   发布 = 确认说明书已登记在技能库中（不再复制数据）。内置说明书不允许卸载。
 */
export const skillStoreTool: ToolImpl = {
  name: 'skill_store',
  description:
    '技能库（安装 / 卸载 / 列出 / 发布技能）。action=list 不传 name，返回全部技能及其安装状态；'
    + 'action=install 传 name 安装技能，安装后贾维斯立即可以使用该技能（技能索引 + data_read / data_write / project_read / action_run 的能力）；'
    + 'action=uninstall 传 name 卸载用户安装的技能，卸载后该技能及其能力一并消失，仍可再次安装；'
    + 'action=publish 传 name 确认说明书已登记在技能库（技能与说明书共用一张表，无需复制）。'
    + '内置说明书（is_system=1）不允许卸载；严格模式下写动作需先用 request_approval 建单（tool="skill_store"）。',
  parameters: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'install', 'uninstall', 'publish'],
        description: 'list 列出 / install 安装 / uninstall 卸载 / publish 发布',
      },
      name: {
        type: 'string',
        description: '技能名（技能库清单里的 name）；list 时不必传',
      },
    },
    required: ['action'],
  },
  requiredPermissions: ['ai-skill-docs:edit'],
  invoke: async (args, ctx): Promise<ToolResult> => {
    const action = typeof args.action === 'string' ? args.action.trim() : '';
    const name = typeof args.name === 'string' ? args.name.trim() : '';
    if (!['list', 'install', 'uninstall', 'publish'].includes(action)) {
      return { ok: false, data: 'action 只能是 list / install / uninstall / publish' };
    }

    // 严格模式下不当场改库：模型必须先 request_approval 建单，审批通过后 ctx.viaApproval=true
    if (WRITE_ACTIONS.includes(action) && isStrictSideEffects() && ctx.viaApproval !== true) {
      return {
        ok: false,
        data: `严格模式下 ${action} 需先建审批单：用 request_approval（tool="skill_store"，args 与本次调用一致，reason 说明用途），等超级管理员通过后由系统执行`,
      };
    }

    if (action === 'list') {
      const docs = await listAiSkillDocRows();
      const skills = docs.map((doc) => ({
        name: doc.name,
        description: doc.description,
        version: '1.0.0',
        author: doc.isSystem ? 'system' : 'web-admin',
        available: !doc.isSystem,
        installed: doc.enabled,
        builtin: doc.isSystem,
        effect: doc.effect,
      }));
      return {
        ok: true,
        data: { total: skills.length, skills },
        summary: `技能库共 ${skills.length} 个技能，已安装 ${skills.filter((s) => s.installed).length} 个。用 install / uninstall 传 name 管理。`,
      };
    }

    if (!name) return { ok: false, data: `${action} 必须传 name（技能名）` };

    if (action === 'install') {
      const doc = await getAiSkillDocRow(name);
      if (!doc) {
        const installable = (await listAiSkillDocRows())
          .filter((item) => !item.isSystem && !item.enabled)
          .map((item) => item.name);
        return { ok: false, data: `技能库里没有可安装的技能 "${name}"。可用：${installable.join('、') || '无'}` };
      }
      if (doc.isSystem) {
        return { ok: false, data: `技能 ${name} 是内置说明书，不支持覆盖安装；请到「技能说明书」页编辑` };
      }
      if (!doc.enabled) await setAiSkillDocEnabled(name, true);
      await refreshAiSkillDocs();
      const caps = listCapabilities().filter((c) => c.source === name).map((c) => c.name);
      return {
        ok: true,
        data: { name, installed: true, capabilities: caps },
        summary: `技能 ${name} 已安装并生效${caps.length > 0 ? `，新增能力：${caps.join('、')}` : ''}。贾维斯现在可以使用它；不需要重启。`,
      };
    }

    if (action === 'uninstall') {
      const doc = await getAiSkillDocRow(name);
      if (!doc) return { ok: false, data: `没有找到技能 "${name}"` };
      if (doc.isSystem) {
        return { ok: false, data: `技能 ${name} 是内置说明书，不允许卸载；可在「技能说明书」页停用` };
      }
      if (doc.enabled) await setAiSkillDocEnabled(name, false);
      await refreshAiSkillDocs();
      return {
        ok: true,
        data: { name, installed: false },
        summary: `技能 ${name} 已卸载，技能索引与它声明的能力已移除；说明书仍在库里，可再次安装。`,
      };
    }

    // publish：说明书本身就是技能库条目，只做存在性确认，不再复制数据
    const doc = await getAiSkillDocRow(name);
    if (!doc) return { ok: false, data: `没有找到技能说明书 "${name}"` };
    return {
      ok: true,
      data: { name, published: true },
      summary: `技能 ${name} 已在技能库中（说明书即技能库条目，无需复制）${doc.enabled ? '，当前已安装' : '，当前未安装，可用 install 安装'}。`,
    };
  },
};
