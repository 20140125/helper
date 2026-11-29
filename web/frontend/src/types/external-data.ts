// ==============================
// 外部数据管理页相关类型
// @description 与后端 /api/external-data 的响应结构保持一致
// ==============================

/** 一个定时抓取批次（最终结果表按来源 / 渠道 / 槽位聚合） */
export interface ExternalDataBatch {
  /** 数据来源 */
  source: string;
  /** 抓取渠道 */
  channel: string;
  /** 批次槽位 */
  slot: string;
  /** 抓取时间 */
  fetched_at: string | number;
  /** 该批次条目数 */
  item_count: number;
}

/** 批次内的一条结果（与 hp_external_item 字段保持一致） */
export interface ExternalDataItem {
  /** 自增主键 */
  id?: number;
  /** 数据来源 */
  source?: string;
  /** 抓取渠道 */
  channel?: string;
  /** 批次槽位 */
  slot?: string;
  /** 名次 / 顺序 */
  rank_no?: number;
  /** 主标题 */
  title?: string | null;
  /** 副标题 / 描述 */
  subtitle?: string | null;
  /** 展示值文本 */
  value_text?: string | null;
  /** 数值型展示值 */
  value_num?: string | null;
  /** 趋势：-1 降 / 0 平 / 1 升 */
  trend?: number | null;
  /** 内容 ID */
  item_id?: string | null;
  /** 内容类型 */
  item_type?: string | null;
  /** 跳转链接 */
  item_url?: string | null;
  /** 封面 / 图标 */
  image_url?: string | null;
  /** 完整原生字段 JSON 原文 */
  extra_json?: string | null;
  /** 创建时间 */
  created_at?: string;
  /** 其余列由最终结果表决定 */
  [key: string]: unknown;
}

/** 批次列表查询结果 */
export interface ExternalDataBatchList {
  /** 当前页批次 */
  items: ExternalDataBatch[];
  /** 过滤后的总条数 */
  total: number;
  /** 可选来源清单 */
  sources: string[];
  /** 可选渠道清单 */
  channels: string[];
}

/** 条目列表查询结果 */
export interface ExternalDataItemList {
  /** 当前批次条目 */
  items: ExternalDataItem[];
  /** 过滤后的总条数 */
  total: number;
}

/** 批次列表查询参数 */
export interface ExternalDataBatchQuery {
  /** 数据来源 */
  source?: string;
  /** 抓取渠道 */
  channel?: string;
  /** 关键字 */
  keyword?: string;
  /** 每页条数 */
  limit?: number;
  /** 偏移量 */
  offset?: number;
}

/** 条目列表查询参数 */
export interface ExternalDataItemQuery extends ExternalDataBatchQuery {
  /** 批次槽位 */
  slot?: string;
}

/** 批次定位参数（删除 / 查看时使用） */
export interface ExternalDataBatchKey {
  /** 数据来源 */
  source: string;
  /** 抓取渠道 */
  channel: string;
  /** 批次槽位 */
  slot: string;
}

/** 批次列表响应 */
export interface ExternalDataBatchesResponse {
  /** 业务状态码 */
  code: number;
  /** 响应数据 */
  data: ExternalDataBatchList;
  /** 提示信息 */
  message: string;
}

/** 条目列表响应 */
export interface ExternalDataItemsResponse {
  /** 业务状态码 */
  code: number;
  /** 响应数据 */
  data: ExternalDataItemList;
  /** 提示信息 */
  message: string;
}

/** 删除批次响应 */
export interface ExternalDataDeleteResponse {
  /** 业务状态码 */
  code: number;
  /** 响应数据 */
  data: { affectedRows: number };
  /** 提示信息 */
  message: string;
}

/** 表格列定义（由 Model 的 computed 产出，交给子组件渲染） */
export interface ExternalDataColumn {
  /** 列字段名 */
  colKey: string;
  /** 列标题（来自 i18n） */
  title: string;
  /** 列宽 */
  width?: number;
  /** 超长是否省略 */
  ellipsis?: boolean;
}

/**
 * 外部数据页文案（对应 i18n namespace externalData）
 * @description 静态类型由 npm run i18n:types 从数据库导出；本接口只声明已登记的 key，
 *              运行时仍从 useLocaleStore().t.externalData 读取，不内置任何文案
 */
export interface ExternalDataMessages {
  /** 页面标题 */
  pageTitle: string;
  /** 页面副标题 */
  subtitle: string;
  /** 批次列表标题 */
  listTitle: string;
  /** 总数标签 */
  totalLabel: string;
  /** 来源筛选标签 */
  filterSource: string;
  /** 渠道筛选标签 */
  filterChannel: string;
  /** 关键字筛选标签 */
  filterKeyword: string;
  /** 关键字输入占位符 */
  keywordPlaceholder: string;
  /** 搜索按钮 */
  searchBtn: string;
  /** 重置按钮 */
  resetBtn: string;
  /** 来源列 */
  colSource: string;
  /** 渠道列 */
  colChannel: string;
  /** 槽位列 */
  colSlot: string;
  /** 抓取时间列 */
  colFetchedAt: string;
  /** 条目数列 */
  colItemCount: string;
  /** 排名列 */
  colRank: string;
  /** 标题列 */
  colTitle: string;
  /** 副标题列 */
  colSubtitle: string;
  /** 数值列 */
  colValue: string;
  /** 趋势列 */
  colTrend: string;
  /** 操作列 */
  colActions: string;
  /** 查看按钮 */
  viewBtn: string;
  /** 删除按钮 */
  deleteBtn: string;
  /** 删除确认文案 */
  deleteConfirm: string;
  /** 删除成功提示 */
  deleteSuccess: string;
  /** 空态文案 */
  empty: string;
  /** 条目列表标题 */
  itemListTitle: string;
  /** 详情抽屉标题 */
  detailTitle: string;
  /** 原生字段区块标题 */
  extraJsonLabel: string;
  /** 返回按钮 */
  backBtn: string;
  /** 封面图列 */
  colImage: string;
  /** 原生字段 JSON 源码标签 */
  tabJson: string;
  /** 原生字段 Markdown 预览标签 */
  tabMarkdown: string;
  /** 原生字段非法 JSON 提示 */
  previewNotJson: string;
  /** Markdown 预览内容截断提示 */
  truncatedHint: string;
}
