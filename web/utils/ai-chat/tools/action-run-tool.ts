import { createDirectionTool } from './_capability-runner';

/**
 * 方向通用入口：动作执行
 * @description 具体推什么 / 跑哪个脚本由「技能说明书」里的 capability 配置块声明，
 *   consent 短语由底层工具校验，严格模式下含增删改步骤的能力需先走审批。
 */
export const actionRunTool = createDirectionTool(
  'action',
  '方向通用入口（动作执行：推送、跑脚本、启停服务）。capability 指定技能说明书 actions 里声明的能力名，params 按该能力的 params 声明传值；不传 capability 返回本方向可用能力清单。'
  + '需要 user_consent_phrase 的动作必须把用户原话摘录作为参数传入，由底层工具校验；'
  + '用户说「先别执行 / 走审批」时改用 request_approval（tool="action_run"）。'
  + '新增动作只需在技能说明书里加 capability 配置块，不用改代码、不用加文件。',
);
