import { createDirectionTool } from './_capability-runner';

/**
 * 方向通用入口：写数据
 * @description 具体改什么由「技能说明书」里的 capability 配置块声明，
 *   底层工具的 requiredPermissions 与严格模式审批仍由代码强制。
 */
export const dataWriteTool = createDirectionTool(
  'write',
  '方向通用入口（写系统数据）。capability 指定技能说明书 data-write 里声明的能力名，params 按该能力的 params 声明传值；不传 capability 返回本方向可用能力清单。'
  + '严格模式下本工具的调用会自动建审批单，等超级管理员通过后执行；执行权限按每个步骤底层工具在代码里校验。'
  + '动手前先说明影响面，新增写能力只需在技能说明书里加 capability 配置块。',
);
