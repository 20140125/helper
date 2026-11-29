import { createDirectionTool } from './_capability-runner';

/**
 * 方向通用入口：读数据
 * @description 具体查什么由「技能说明书」里的 capability 配置块声明，
 *   新增一个查询能力只需在管理页改说明书，不需要在 tools/ 下新增文件。
 */
export const dataReadTool = createDirectionTool(
  'read',
  '方向通用入口（读系统数据）。capability 指定技能说明书 data-read 里声明的能力名，params 按该能力的 params 声明传值；不传 capability 返回本方向可用能力清单。'
  + '新增「查某个东西」的技能只需在技能说明书里加一个 capability 配置块，不用改代码、不用加文件。'
  + '只执行只读步骤，任何写操作都会被拒绝；执行权限由底层工具在代码里校验。',
);
