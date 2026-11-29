import { Router } from 'express';
import {
  listTriggerScripts,
  getTriggerScriptByKey,
  getExecutableScript,
  runScript,
  returnResponse,
  ErrorCode,
} from './utils';

const router = Router();

/**
 * 获取当前用户可见的脚本列表（按 view 权限过滤）
 * @route GET /trigger
 * @returns {{ ok: boolean, scripts: ScriptItem[] }}
 * @description 脚本清单来自 hp_trigger_scripts，前端不再硬编码脚本列表
 */
router.get('/', async (req, res) => {
  const permissions = req.userPermissions ?? [];
  try {
    const metas = await listTriggerScripts();
    const scripts = metas
      .filter((m) => permissions.includes(m.viewPermission))
      .map((m) => ({
        key: m.key,
        icon: m.icon,
        category: m.category,
        canEdit: permissions.includes(m.editPermission),
        scriptName: m.scriptName,
      }));
    return returnResponse(res, ErrorCode.SUCCESS, { scripts }, 'success');
  } catch (err) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, (err as Error).message);
  }
});

/**
 * 触发单条自定义规则
 * @route POST /trigger/custom_rules/:ruleId
 * @param ruleId - 规则 ID
 * @returns 脚本执行的 stdout / stderr
 * @description 必须注册在 /:script 路由之前，避免被通用路由拦截
 */
router.post('/custom_rules/:ruleId', async (req, res) => {
  const { ruleId } = req.params;
  try {
    const meta = await getTriggerScriptByKey('custom_rules');
    if (!meta) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '脚本不存在');
    }

    // 检查 custom_rules 执行权限
    const permissions = req.userPermissions ?? [];
    if (!permissions.includes(meta.editPermission)) {
      return returnResponse(res, ErrorCode.FORBIDDEN, { requiredPermission: meta.editPermission }, '权限不足，无法执行此操作');
    }
    if (!ruleId) {
      return returnResponse(res, ErrorCode.BAD_REQUEST, {}, '缺少 ruleId 参数');
    }

    const args = ['test', ruleId];
    const result = await runScript(meta.scriptPath, args, {}, 30000, {
      scriptKey: meta.key,
      triggerSource: 'manual',
      triggeredBy: req.userEmail ?? null,
    });
    return returnResponse(res, ErrorCode.SUCCESS, { stdout: result.stdout, stderr: result.stderr }, 'success');
  } catch (err) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, (err as Error).message);
  }
});

/**
 * 触发指定脚本
 * @route POST /trigger/:script
 * @param script - 脚本标识符，必须在 hp_trigger_scripts 中登记且列表可见
 * @returns 脚本执行的 stdout / stderr
 * @description 数据库配置为可执行脚本白名单，防止任意命令执行；
 *              执行记录由 runScript 统一写入 hp_trigger_runs
 */
router.post('/:script', async (req, res) => {
  const { script } = req.params;
  try {
    const meta = await getExecutableScript(script);
    if (!meta) {
      return returnResponse(res, ErrorCode.NOT_FOUND, {}, '不允许触发该脚本');
    }

    // 细粒度权限检查
    const permissions = req.userPermissions ?? [];
    if (!permissions.includes(meta.editPermission)) {
      return returnResponse(res, ErrorCode.FORBIDDEN, { requiredPermission: meta.editPermission }, '权限不足，无法执行此操作');
    }

    const args = meta.args;
    const result = await runScript(meta.scriptPath, args, {}, 30000, {
      scriptKey: meta.key,
      triggerSource: 'manual',
      triggeredBy: req.userEmail ?? null,
    });
    return returnResponse(res, ErrorCode.SUCCESS, { stdout: result.stdout, stderr: result.stderr }, 'success');
  } catch (err) {
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, (err as Error).message);
  }
});

export default router;
