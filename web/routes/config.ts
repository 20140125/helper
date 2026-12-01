import { Router } from 'express';
import {
  PROJECT_DIR,
  readEnvFile,
  writeEnvFile,
  formatEnvValue,
  readEnvConfigMap,
  upsertEnvConfig,
  AI_PERSONA_KEY,
  refreshAiPrompt,
  returnResponse,
  ErrorCode,
} from './utils';
import { UpdateConfigBody, FORBIDDEN_KEYS, LEGACY_LLM_KEY_PREFIX } from '@/types/config';

const router = Router();

/**
 * 获取当前配置
 * @route GET /api/config
 * @returns 返回 .env 与 hp_env_config 合并后的配置项，并附加 PROJECT_DIR
 * @description 数据库表里的运行时配置（如默认验证码）优先覆盖 .env 同名键；
 *   LLM_* 旧键一律剔除，避免 API Key 明文出现在响应里；AI_PERSONA 直接返回 hp_env_config 里的原值，
 *   不做任何内置回退，页面看到的就是注入 system prompt 的正文
 */
router.get('/', async (_req, res) => {
  const env = readEnvFile();
  Object.keys(env).forEach((key) => {
    if (key.startsWith(LEGACY_LLM_KEY_PREFIX)) delete env[key];
  });

  let dbConfig: Record<string, string> = {};
  try {
    dbConfig = await readEnvConfigMap();
  } catch (err) {
    console.warn('[config] 读取 hp_env_config 失败，仅返回 .env：', (err as Error).message);
  }

  const config: Record<string, string> = { ...env, ...dbConfig, PROJECT_DIR };
  return returnResponse(res, ErrorCode.SUCCESS, { config }, 'success');
});

/**
 * 更新配置项
 * @route POST /api/config
 * @body {UpdateConfigBody} updates - 需要更新的键值对，禁止修改系统环境变量
 * @description 已在 hp_env_config 登记的配置项写库并立即生效，其余仍写 .env（需重启 Web）；
 *   AI_PERSONA 是多行提示词正文，强制走数据库，写库后刷新内存快照让下一次对话立即生效；
 *   没有内置默认提示词，因此拒绝把 AI_PERSONA 保存为空
 */
router.post('/', async (req, res) => {
  const { updates } = req.body as UpdateConfigBody;
  if (!updates || typeof updates !== 'object') {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '参数错误：需要 updates 对象');
  }
  if (AI_PERSONA_KEY in updates && !String(updates[AI_PERSONA_KEY] ?? '').trim()) {
    return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '贾维斯人设正文不能为空：没有内置默认提示词，请填写完整 system prompt');
  }
  const hasForbidden = Object.keys(updates).some((k) => FORBIDDEN_KEYS.includes(k));
  if (hasForbidden) {
    return returnResponse(res, ErrorCode.FORBIDDEN, {}, '不允许修改系统环境变量');
  }

  let dbKeys = new Set<string>();
  try {
    dbKeys = new Set(Object.keys(await readEnvConfigMap()));
  } catch (err) {
    console.warn('[config] 读取 hp_env_config 失败，本次全部写入 .env：', (err as Error).message);
  }

  const envUpdates: Record<string, string> = {};
  const dbUpdates: Record<string, string> = {};
  Object.entries(updates).forEach(([key, value]) => {
    if (key.startsWith(LEGACY_LLM_KEY_PREFIX)) return;
    const text = String(value ?? '');
    // 多行文本不能进 .env（按行解析会被截断），无论种子是否补齐都强制写库
    if (key === AI_PERSONA_KEY || dbKeys.has(key)) {
      dbUpdates[key] = text;
    } else {
      // 值含空格或 | & $ 等字符时补引号，否则脚本 source .env 会被拆成命令
      envUpdates[key] = formatEnvValue(text);
    }
  });

  try {
    if (Object.keys(dbUpdates).length > 0) await upsertEnvConfig(dbUpdates);
    if (Object.keys(envUpdates).length > 0) writeEnvFile(envUpdates);
    if (AI_PERSONA_KEY in dbUpdates) await refreshAiPrompt();
    const tip = Object.keys(dbUpdates).length > 0 && Object.keys(envUpdates).length > 0
      ? '配置已保存（数据库项立即生效，.env 项需重启 Web）'
      : '配置已保存';
    return returnResponse(res, ErrorCode.SUCCESS, {}, tip);
  } catch (err) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, (err as Error).message);
  }
});

export default router;
