import { readEnvConfigMap, upsertEnvConfig } from '@/utils/env-config';
import { validateRuntimeData, syncRuntimeDataSeed } from '@/utils/runtime-data';
import type { ToolImplementation, ToolResult } from '@/types/ai-chat';

/** 命中即视为敏感值（回显时脱敏，不把密钥原文写进会话上下文） */
const SENSITIVE_PATTERN = /KEY|SECRET|TOKEN|PASSWORD|WEBHOOK|DSN/i;

/**
 * 对敏感值做脱敏
 * @param {string} value - 原始值
 * @returns {string} 脱敏后的值
 */
const maskValue = (value: string): string => {
  if (!value) return '（空）';
  if (value.length <= 8) return '****';
  return `${value.slice(0, 4)}****${value.slice(-2)}`;
};

/** 归一化后的入参 */
type ConfigParams = { key: string; value: string };

/**
 * 读取原始字符串参数（非字符串返回空串，不做 trim）
 * @param {unknown} value - 原始参数
 * @returns {string} 字符串原值或空串
 */
const paramText = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * 解析入参：key 与 value 均去首尾空白
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {ConfigParams} 归一化参数
 */
const parseParams = (args: Record<string, unknown>): ConfigParams => ({
  key: paramText(args.key).trim(),
  value: paramText(args.value).trim(),
});

/**
 * 校验 key（非空 + 字符集合法）
 * @param {string} key - 归一化后的 key
 * @returns {ToolResult | null} 非法时返回错误结果，合法返回 null
 */
const validateKey = (key: string): ToolResult | null => {
  if (!key) return { ok: false, data: 'key 不能为空：先用 query_cache 查 hp_env_config 表确认配置键' };
  if (!/^[A-Za-z0-9_]+$/.test(key)) {
    return { ok: false, data: `key 只能包含字母数字下划线，当前为 ${key}` };
  }
  return null;
};

/**
 * 校验配置中是否存在该键且值有变化（读 hp_env_config 之后）
 * @param {Record<string, string>} env - 现有配置
 * @param {string} key - 归一化后的 key
 * @param {string} value - 归一化后的新值
 * @returns {ToolResult | null} 校验不通过时返回错误结果，通过返回 null
 */
const validateEnv = (env: Record<string, string>, key: string, value: string): ToolResult | null => {
  if (!(key in env)) {
    const available = Object.keys(env).slice(0, 20).join('、');
    return {
      ok: false,
      data: `配置里不存在键 ${key}，不允许新增。现有键（前 20 个）：${available || '（配置为空）'}`,
    };
  }
  if (env[key] === value) {
    return { ok: false, data: `${key} 的新值与当前值相同，无需修改` };
  }
  return null;
};

/**
 * 按是否敏感决定是否脱敏
 * @param {boolean} sensitive - 是否为敏感键
 * @param {string} text - 原始值
 * @returns {string} 脱敏值或原值
 */
const maybeMask = (sensitive: boolean, text: string): string => (sensitive ? maskValue(text) : text);

/**
 * 组装写入成功后的结果
 * @param {string} key - 配置键
 * @param {string} before - 旧值
 * @param {string} value - 新值
 * @param {boolean} sensitive - 是否为敏感键
 * @returns {ToolResult} 工具结果
 */
const buildResult = (key: string, before: string, value: string, sensitive: boolean): ToolResult => ({
  ok: true,
  data: {
    key,
    changed: true,
    before: maybeMask(sensitive, before),
    after: maybeMask(sensitive, value),
    sensitive,
    restart_hint: '配置写入 hp_env_config 后立即生效；巡检/调度类键在下一轮循环（60 秒内）刷新',
  },
  summary: `已更新配置 ${key}${sensitive ? '（值已脱敏）' : ''}，写入数据库后立即生效`,
});

/**
 * update_config 工具实现（配置写能力）
 * @description 改系统配置（hp_env_config）。配置写错会让整个系统起不来，因此只放开「改已有键」，
 *   不允许凭空新增键；并纳入副作用白名单——严格模式下先建审批单，由超级管理员通过后生效。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "把企微机器人地址换一下"      → { key: 'WECOM_WEBHOOK', value: 'https://...' }
 *   - "高德 Key 换成 xxx"          → { key: 'AMAP_KEY', value: 'xxx' }
 */
export const updateConfigTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const { key, value } = parseParams(args);
    const invalid = validateKey(key);
    if (invalid) return invalid;

    const env = await readEnvConfigMap();
    const rejected = validateEnv(env, key, value);
    if (rejected) return rejected;
    // 脚本直读的运行时数据与配置页共用格式校验，写坏 JSON / 清单会让取数脚本直接失效
    const formatError = validateRuntimeData(key, value);
    if (formatError) return { ok: false, data: formatError };

    const before = env[key];
    // 同配置页：直接写库，值原样保存，不需要为 shell source 补引号
    await upsertEnvConfig({ [key]: value });
    syncRuntimeDataSeed(key, value);

    const sensitive = SENSITIVE_PATTERN.test(key);
    return buildResult(key, before, value, sensitive);
  },
};
