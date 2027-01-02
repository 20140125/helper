import type { ApiResponse } from './api';

// ==============================
// 类型定义
// ==============================

/** auto-form validate 方法返回值类型 */
export type AutoFormRef = { validate: () => Promise<boolean | Record<string, unknown>> } | null;

/**
 * 配置获取结果接口
 * @description 描述获取配置的返回结果
 */
export type ConfigResult = ApiResponse<{ config: Record<string, string> }>;

/** 农历生日换算预览项 */
export interface BirthdayLunarPreview {
  /** 当年对应的公历日期 YYYY-MM-DD */
  solarDate: string;
  /** 距下次生日的天数 */
  daysLeft: number;
}

/** 生日列表预览结果：以 `姓名|lunar:MM-DD` 为键 */
export type BirthdayPreviewResult = ApiResponse<{ preview: Record<string, BirthdayLunarPreview> }>;

/**
 * 配置保存结果接口
 * @description 描述保存配置的返回结果（无数据返回）
 */
export type ConfigSaveResult = ApiResponse;

/** 运行时数据概览的只读条目 */
export interface RuntimeOverviewItem {
  /** 配置键名 */
  key: string;
  /** 用途说明（未登记时回退为键名） */
  label: string;
  /** 维护入口说明 */
  sourceLabel: string;
  /** 是否未配置 */
  empty: boolean;
  /** 已配置 / 未配置 */
  status: string;
  /** 安全的值摘要（行数 / 字符数 / 短值原文） */
  summary: string;
  /** 完整展示数据（JSON 美化 / 多行原文；敏感键为空串） */
  data: string;
  /** 表格用的单行数据预览（脱敏后） */
  preview: string;
}

/** 运行时数据概览顶部专属维护入口（不再重复出现在只读状态表） */
export interface RuntimeOverviewEntryItem extends RuntimeOverviewItem {
  /** 专属维护页路由 */
  route: string;
}

export interface ConfigWebHook extends Record<string, unknown> {
  id?: string;
  name: string;
  url: string;
  style: string;
}

/**
 * Webhook 行内表单数据类型
 * @description 用于 Webhook 行内新增/编辑表单的 v-model 绑定值
 */
export interface IWebhookInlineFormData {
  name: string;
  url: string;
  style: string;
}
