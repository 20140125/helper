import type { ConfigResult, ConfigSaveResult } from './config';

// ==============================
// 类型定义
// ==============================

/**
 * 贾维斯完整 system prompt 在 hp_env_config 中的键名
 * @description 多行正文由数据库配置表维护，不写进 .env；与后端 AI_PERSONA_KEY 保持一致
 */
export const AI_PERSONA_KEY = 'AI_PERSONA';

/**
 * 读取人设的响应
 * @description 复用 /api/config 的返回结构，正文位于 config.AI_PERSONA
 */
export type AiPersonaResult = ConfigResult;

/**
 * 保存人设的响应
 * @description 复用 /api/config 的保存响应（无数据返回）
 */
export type AiPersonaSaveResult = ConfigSaveResult;
