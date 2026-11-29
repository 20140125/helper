import { createDirectionTool } from './_capability-runner';

/**
 * 方向通用入口：读项目内容
 * @description 具体读哪篇文档 / 哪个文件由「技能说明书」里的 capability 配置块声明。
 */
export const projectReadTool = createDirectionTool(
  'project',
  '方向通用入口（读项目内容：知识库文档、目录结构、源码文件）。capability 指定技能说明书 project-read 里声明的能力名，params 按该能力的 params 声明传值；不传 capability 返回本方向可用能力清单。'
  + '新增一种项目内容读法只需在技能说明书里加 capability 配置块，不用改代码、不用加文件。'
  + '只执行只读步骤，路径白名单与权限仍由底层工具在代码里校验。',
);
