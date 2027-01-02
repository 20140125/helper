import { Router } from 'express';
import {
  readPublicEnvConfig,
  upsertEnvConfig,
  AI_PERSONA_KEY,
  refreshAiPrompt,
  returnResponse,
  ErrorCode,
  getBirthdayPreview,
} from './utils';
import { UpdateConfigBody, FORBIDDEN_KEYS, LEGACY_LLM_KEY_PREFIX } from '@/types/config';
import { validateRuntimeData, syncRuntimeDataSeed } from '@/utils/runtime-data';

const router = Router();

/**
 * 获取当前配置
 * @route GET /api/config
 * @returns 返回 hp_env_config 里的配置项，并附加 PROJECT_DIR
 * @description hp_env_config 是运行时配置唯一真源（web/.env 只保留 DB_* 引导连接）；
 *   数据库不可用时回退读 web/.env，保证配置页仍有内容；LLM_* 旧键一律剔除，
 *   避免 API Key 明文出现在响应里；AI_PERSONA 直接返回库里的原值，不做任何内置回退
 */
router.get('/', async (_req, res) => {
  const config = await readPublicEnvConfig();
  return returnResponse(res, ErrorCode.SUCCESS, { config }, 'success');
});

/**
 * 生日列表浏览态预览
 * @route GET /api/config/birthday-preview
 * @description 复用 scripts/date_utils.py 的 lunar_python 换算，返回每条农历生日当年公历日期与剩余天数；
 *   换算失败或 Python 依赖缺失时返回空对象，由界面回退到「每年自动换算」说明，不影响配置页
 */
router.get('/birthday-preview', async (_req, res) => {
  try {
    const preview = await getBirthdayPreview();
    return returnResponse(res, ErrorCode.SUCCESS, { preview } as Record<string, unknown>, 'success');
  } catch (err) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, { preview: {} }, (err as Error).message);
  }
});

/**
 * 更新配置项
 * @route POST /api/config
 * @body {UpdateConfigBody} updates - 需要更新的键值对，禁止修改系统环境变量与 DB_* 引导连接
 * @description 配置项一律写 hp_env_config 并立即生效，不再回写 web/.env；
 *   AI_PERSONA 是多行提示词正文，写库后刷新内存快照让下一次对话立即生效；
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

  const dbUpdates: Record<string, string> = {};
  Object.entries(updates).forEach(([key, value]) => {
    if (key.startsWith(LEGACY_LLM_KEY_PREFIX)) return;
    dbUpdates[key] = String(value ?? '');
  });
  // 脚本直读的运行时数据先按 key 校验格式，避免写坏 JSON / 清单让取数与展示立即失效
  for (const [key, value] of Object.entries(dbUpdates)) {
    const invalid = validateRuntimeData(key, value);
    if (invalid) return returnResponse(res, ErrorCode.BAD_REQUEST, {}, invalid);
  }

  try {
    if (Object.keys(dbUpdates).length > 0) await upsertEnvConfig(dbUpdates);
    Object.entries(dbUpdates).forEach(([key, value]) => syncRuntimeDataSeed(key, value));
    if (AI_PERSONA_KEY in dbUpdates) await refreshAiPrompt();
    return returnResponse(res, ErrorCode.SUCCESS, {}, '配置已保存到数据库，立即生效');
  } catch (err) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, (err as Error).message);
  }
});

export default router;
