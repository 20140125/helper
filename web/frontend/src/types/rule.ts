import type { ApiResponse } from './api';

/** 规则类型枚举 */
export enum RuleType {
  Date = 'date',
  Weekday = 'weekday',
  LunarDate = 'lunar_date',
  Countdown = 'countdown',
  Monthly = 'monthly',
  Daily = 'daily',
  Workday = 'workday',
}

/** 规则类型选项 */
export interface RuleTypeOption {
  /** 类型值 */
  value: RuleType;
  /** 显示标签 */
  label: string;
  /** 图标 */
  icon: string;
  /** 描述 */
  desc: string;
}

/** 自定义规则 */
export interface Rule {
  id: string;
  name: string;
  type: RuleType;
  condition: string;
  time: string;
  message: string;
  /** 消息模板类型 */
  template_id?: string;
  /** 是否使用自定义内容（true 用 message，false 用 template_id） */
  custom_content?: boolean;
  /** trigger_script 的输出形态：text=数据文本（默认）/ card=图片卡片 */
  output_mode?: 'text' | 'card';
  enabled: boolean;
  webhookIds: string[];
  created_at: string;
  updated_at: string;
  /** 最后触发时间（YYYY-MM-DDTHH:mm:ss，由执行脚本写入） */
  /** 最近触发时间，未触发过为 null */
  lastTriggeredAt: string | null;
  /** 今天是否实际推送过消息（由当日推送留档派生，不参与表单提交） */
  pushedToday?: boolean;
}

/** 创建/更新规则的请求体 */
export type RulePayload = Omit<Rule, 'id' | 'created_at' | 'updated_at' | 'lastTriggeredAt' | 'pushedToday'>;

/** 规则列表响应 */
export type RulesResponse = ApiResponse<{ rules: Rule[] }>;

/** 单条规则响应 */
export type RuleResponse = ApiResponse<{ rule: Rule }>;

/** 规则操作结果（无数据返回） */
export type RuleResult = ApiResponse;

/** 规则测试结果 */
export type RuleTestResult = ApiResponse<{ stdout: string; stderr: string }>;

/** 规则今日推送内容响应 */
export type RuleTodayPushResponse = ApiResponse<{ content: string; pushedAt: string }>;

/** 规则今日模板预览响应 */
export type RuleTodayPreviewResponse = ApiResponse<{ templateId: string; content: string }>;

/** 规则模板内容反馈统计响应 */
export type RuleFeedbackResponse = ApiResponse<{ useful: number; needsWork: number; myVote: string }>;


