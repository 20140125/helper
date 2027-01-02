import { BaseService } from './base-service';
import type { RulePayload, RulesResponse, RuleResponse, RuleResult, RuleTestResult, RuleTodayPushResponse, RuleTodayPreviewResponse, RuleFeedbackResponse } from '@/types/rule';

// ==============================
// Service 类
// ==============================

/**
 * 规则服务管理类
 * @description 封装规则相关的API接口，提供规则列表、启停、删除、排序、详情正文与测试功能；新增由贾维斯 create_rule 承接
 */
export class RuleService extends BaseService {
  /**
   * 获取规则列表
   * @returns {Promise<RulesResponse>} 规则列表响应
   * @description 从服务端获取所有规则的列表信息
   * @example
   * const service = new RuleService();
   * const result = await service.fetchRules();
   * console.log('规则列表:', result.rules);
   */
  fetchRules = async (): Promise<RulesResponse> => {
    return this.get<RulesResponse>('/rules');
  };

  /**
   * 更新规则
   * @param {string} id - 规则ID
   * @param {Partial<RulePayload>} payload - 规则更新参数
   * @returns {Promise<RuleResponse>} 更新后的规则响应
   * @description 根据规则ID更新指定规则的数据
   * @example
   * const service = new RuleService();
   * const result = await service.updateRule('rule-id', { name: '更新后的规则' });
   * console.log('更新后的规则:', result.rule);
   */
  updateRule = async (id: string, payload: Partial<RulePayload>): Promise<RuleResponse> => {
    return this.put<RuleResponse>(`/rules/${id}`, payload);
  };

  /**
   * 批量更新规则显示顺序
   * @param {string[]} ids - 按目标顺序排列的规则 ID 列表
   * @returns {Promise<RulesResponse>} 重排后的完整规则列表响应
   * @description 拖拽排序后整体持久化，服务端按 ids 顺序重排并返回完整列表
   * @example
   * const service = new RuleService();
   * const result = await service.updateRuleOrder(['rule_b', 'rule_a']);
   * console.log('重排后列表:', result.data.rules);
   */
  updateRuleOrder = async (ids: string[]): Promise<RulesResponse> => {
    return this.put<RulesResponse>('/rules/order', { ids });
  };

  /**
   * 删除规则
   * @param {string} id - 规则ID
   * @returns {Promise<RuleResult>} 删除操作结果
   * @description 根据规则ID删除指定规则
   * @example
   * const service = new RuleService();
   * const result = await service.deleteRule('rule-id');
   * if (result.code === 0) {
   *   console.log('删除成功:', result.message);
   * }
   */
  deleteRule = async (id: string): Promise<RuleResult> => {
    return this.del<RuleResult>(`/rules/${id}`);
  };

  /**
   * 获取规则今日推送内容
   * @param {string} id - 规则ID
   * @returns {Promise<RuleTodayPushResponse>} 今日最近一次推送的正文与时间
   * @description 读取服务端规则推送留档，无记录时 content / pushedAt 均为空串
   * @example
   * const service = new RuleService();
   * const result = await service.fetchTodayPush('rule-id');
   * console.log('今日推送正文:', result.data.content);
   */
  fetchTodayPush = async (id: string): Promise<RuleTodayPushResponse> => {
    return this.get<RuleTodayPushResponse>(`/rules/${id}/push-content`);
  };

  /**
   * 预览规则按当天状态会推送的模板与正文
   * @param {string} id - 规则ID
   * @returns {Promise<RuleTodayPreviewResponse>} 当天对应的模板 key 与渲染正文，非触发日均为空串
   * @description 后端以预览模式跑一次委托链，不发送也不写推送留档
   * @example
   * const service = new RuleService();
   * const result = await service.fetchTodayPreview('rule-id');
   * console.log('今日模板:', result.data.templateId);
   */
  fetchTodayPreview = async (id: string): Promise<RuleTodayPreviewResponse> => {
    return this.get<RuleTodayPreviewResponse>(`/rules/${id}/preview`);
  };

  /**
   * 获取规则模板内容的反馈统计
   * @param {string} id - 规则 ID
   * @returns {Promise<RuleFeedbackResponse>} 累计票数与本人当天投票
   * @description 供规则详情抽屉展示内容效果反馈
   */
  fetchFeedback = async (id: string): Promise<RuleFeedbackResponse> => {
    return this.get<RuleFeedbackResponse>(`/rules/${id}/feedback`);
  };

  /**
   * 提交规则模板内容反馈
   * @param {string} id - 规则 ID
   * @param {string} vote - 反馈取值（useful / needs_work）
   * @param {string} templateKey - 当天预览或推送的模板 key
   * @returns {Promise<RuleFeedbackResponse>} 写入后的最新统计
   * @description 每人每天每规则一票，重复提交覆盖
   */
  submitFeedback = async (id: string, vote: string, templateKey: string): Promise<RuleFeedbackResponse> => {
    return this.post<RuleFeedbackResponse>(`/rules/${id}/feedback`, { vote, templateKey });
  };

  /**
   * 测试规则
   * @param {string} id - 规则ID
   * @returns {Promise<RuleTestResult>} 规则测试结果
   * @description 触发指定规则的测试执行，返回执行输出
   * @example
   * const service = new RuleService();
   * const result = await service.testRule('rule-id');
   * console.log('标准输出:', result.stdout);
   * console.log('错误输出:', result.stderr);
   */
  testRule = async (id: string): Promise<RuleTestResult> => {
    return this.post<RuleTestResult>(`/rules/${id}/test`);
  };
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建规则服务实例的工厂函数
 * @description 提供RuleService类的实例，确保服务实例的一致性
 * @returns {RuleService} 规则服务实例
 */
export const createRuleService = (): RuleService => {
  return new RuleService();
};

/**
 * 默认导出的规则服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用createRuleService工厂函数
 */
export default createRuleService();
