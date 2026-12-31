import {
  DEFAULT_MAX_TOKENS,
  type LlmModelOption,
  type LlmProvider,
} from '@/types/ai-chat';
import { buildModelKey, parseModelKey, readAiModelGroups } from '@/utils/ai-model-config';
import type { AiModelEntry, AiModelGroup } from '@/types/ai-model-config';

/** 单个 provider 的运行配置 */
export interface ProviderConfig {
  /** OpenAI 兼容端点 base URL */
  baseUrl: string;
  /** Bearer Token（直接放 Authorization: Bearer ${apiKey}） */
  apiKey: string;
  /** 默认模型 ID（取首个配置组的首个模型；无配置组时为空） */
  model: string;
  /** 单次响应最大 token 数 */
  maxTokens: number;
}

/**
 * 定位全局默认模型及其所属配置组
 * @returns {Promise<{ group: AiModelGroup; entry: AiModelEntry } | undefined>} 默认模型；无配置组时返回 undefined
 * @description 优先取配置页标记的「默认模型」，没有标记时回退到首个配置组的首个模型
 */
const findDefaultModel = async (): Promise<{ group: AiModelGroup; entry: AiModelEntry } | undefined> => {
  const groups = await readAiModelGroups();
  for (const group of groups) {
    const entry = group.models.find((m) => m.isDefault);
    if (entry) return { group, entry };
  }
  const first = groups[0];
  const entry = first?.models[0];
  return first && entry ? { group: first, entry } : undefined;
};

/**
 * 取默认模型所在配置组作为默认 provider
 * @returns {Promise<ProviderConfig>} 默认配置
 * @description 端点、Key、模型唯一来源均为数据库 已有业务表（hp_ai_model_configs 表），每次调用现读、保存后热生效；
 *   没有配置组时返回空值，由 validateLlmConfig 提示去配置页新增；model 始终是上游真实模型 ID
 */
const getFirstGroupConfig = async (): Promise<ProviderConfig> => {
  const selected = await findDefaultModel();
  return {
    baseUrl: selected?.group.baseUrl || '',
    apiKey: selected?.group.apiKey || '',
    model: selected?.entry.id || '',
    maxTokens: selected?.group.maxTokens || DEFAULT_MAX_TOKENS,
  };
};

/**
 * 按模型选择键解析所属配置组与模型条目
 * @param {string | undefined} modelKey - 模型选择键（组 ID :: 模型 ID）或旧版纯模型 ID
 * @returns {Promise<{ group: AiModelGroup; entry: AiModelEntry } | undefined>} 命中的配置组模型
 * @description 唯一来源是数据库 已有业务表（hp_ai_model_configs 表）里已导入配置的模型；
 *   带组 ID 时只在该组内查找，保证不同平台的同名模型命中各自的端点与 Key；
 *   旧版纯模型 ID 仍按原有顺序回退到首个匹配组
 */
const resolveModel = async (
  modelKey: string | undefined,
): Promise<{ group: AiModelGroup; entry: AiModelEntry } | undefined> => {
  if (!modelKey) return undefined;
  const { modelId, groupId } = parseModelKey(modelKey);
  const groups = await readAiModelGroups();
  for (const group of groups) {
    if (groupId !== undefined && group.id !== groupId) continue;
    const entry = group.models.find((m) => m.id === modelId);
    if (entry) return { group, entry };
  }
  return undefined;
};

/**
 * 按模型选择键解析对应 provider 的运行配置（每次调用都重读数据库配置，便于热更新）
 * @param {string | undefined} modelId - 模型选择键或旧版纯模型 ID；命中配置组时使用其端点与 Key
 * @returns {Promise<ProviderConfig & { provider: LlmProvider }>} provider 配置 + provider 名（model 为上游真实模型 ID）
 */
export const getLlmConfigForModel = async (
  modelId: string | undefined,
): Promise<ProviderConfig & { provider: LlmProvider }> => {
  const custom = await resolveModel(modelId);
  if (custom) {
    return {
      baseUrl: custom.group.baseUrl,
      apiKey: custom.group.apiKey,
      model: custom.entry.id,
      maxTokens: custom.group.maxTokens || DEFAULT_MAX_TOKENS,
      provider: 'custom',
    };
  }
  return { ...(await getFirstGroupConfig()), provider: 'zhipu' };
};

/**
 * 校验 LLM 配置是否完整
 * @param {string} [modelId] - 可选模型 ID
 * @returns {Promise<string | null>} 错误描述，null 表示配置完整
 */
export const validateLlmConfig = async (modelId?: string): Promise<string | null> => {
  const cfg = await getLlmConfigForModel(modelId);
  if (!cfg.apiKey) {
    if (cfg.provider === 'custom') {
      return `模型 ${parseModelKey(modelId).modelId} 未配置 API Key，请到「系统配置 → AI 模型与记忆」补全`;
    }
    return '尚未添加模型配置，请到「系统配置 → AI 模型与记忆」新增一组配置';
  }
  return null;
};

/**
 * 获取可用的模型列表
 * @returns {Promise<{ models: LlmModelOption[]; default: string }>} 模型列表与默认模型选择键
 * @description 只返回数据库 已有业务表（hp_ai_model_configs 表）里已导入配置的模型，并带上所属配置组供下拉分组展示；
 *   接口 /models 拉取到的模型需先在配置页导入才会出现，不做运行时自动发现；
 *   id 为「配置组 ID :: 模型 ID」选择键，不同平台同名模型各有独立选项，modelId 保留上游真实模型 ID；
 *   默认模型取全局默认标记（缺省时首个配置组的首个模型），若不在列表中会临时补一项保证选中态存在；
 *   没有配置组时 default 为空字符串，不补空项；
 *   配置页勾选「隐藏」的模型（测试不可用等）在此统一过滤，不出现在贾维斯窗口
 */
export const getAvailableModels = async (): Promise<{ models: LlmModelOption[]; default: string }> => {
  const fallback = await getFirstGroupConfig();
  const models: LlmModelOption[] = (await readAiModelGroups()).flatMap((group) =>
    group.models.filter((entry) => !entry.hidden).map((entry) => ({
      id: buildModelKey(group.id, entry.id),
      modelId: entry.id,
      label: entry.label,
      description: entry.description,
      free: entry.free,
      streamable: entry.streamable,
      vision: entry.vision,
      provider: 'custom' as const,
      groupId: group.id,
      groupName: group.name || group.id,
    })),
  );

  // 默认选中项也用选择键，避免同名模型在不同组时选中态落到错误的平台
  const selected = await findDefaultModel();
  const defaultModel = selected
    ? buildModelKey(selected.group.id, selected.entry.id)
    : fallback.model;
  // 若默认模型不在列表中，补一项以保证选中态存在；无配置组时不补空项
  const exists = !defaultModel || models.some((m) => m.id === defaultModel);
  return {
    models: exists
      ? models
      : [{ id: defaultModel, modelId: fallback.model, label: fallback.model } as LlmModelOption, ...models],
    default: defaultModel,
  };
};

/**
 * 检查指定模型是否支持 SSE 流式调用
 * @param {string} modelId - 模型 ID
 * @returns {Promise<boolean>} 是否支持流式（默认 true）
 * @description CogView（文生图）和 CogVideo（文生视频）类模型不支持 stream 模式
 */
export const isModelStreamable = async (modelId: string): Promise<boolean> => {
  return (await resolveModel(modelId))?.entry.streamable ?? true;
};

/**
 * 检查指定模型是否支持图片理解（多模态输入）
 * @param {string} [modelId] - 模型 ID
 * @returns {Promise<boolean>} 支持看图返回 true；未知模型按不支持处理
 */
export const isVisionModel = async (modelId?: string): Promise<boolean> => {
  if (!modelId) return false;
  return (await resolveModel(modelId))?.entry.vision ?? false;
};

/**
 * 检查指定模型是否为视频生成模型（用于决定是否走异步任务流程）
 * @param {string} modelId - 模型 ID
 * @returns {boolean} 是否为视频生成模型
 */
export const isVideoModel = (modelId: string): boolean => {
  return /cogvideox/i.test(modelId);
};
