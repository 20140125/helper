// ==============================
// 外部数据管理（hp_external_batch / hp_external_item）相关类型与常量
// @description 管理端按批次检索外部数据条目，并按 (source, channel, slot) 删除整批数据；
//   字段命名与数据库保持一致，响应类型含 code: number 与 returnResponse 对齐
// ==============================

/** 列表默认每页条数 */
export const EXTERNAL_DATA_PAGE_SIZE = 20;

/** 列表每页上限 */
export const EXTERNAL_DATA_MAX_PAGE_SIZE = 100;

/** source 最大长度（与 DDL VARCHAR(64) 一致） */
export const EXTERNAL_DATA_SOURCE_MAX_LENGTH = 64;

/** channel 最大长度（与 DDL VARCHAR(64) 一致） */
export const EXTERNAL_DATA_CHANNEL_MAX_LENGTH = 64;

/** slot 最大长度（与 DDL VARCHAR(32) 一致） */
export const EXTERNAL_DATA_SLOT_MAX_LENGTH = 32;

/** 时间槽日期筛选长度（YYYY-MM-DD） */
export const EXTERNAL_DATA_SLOT_DATE_LENGTH = 10;

/** 关键字最大长度 */
export const EXTERNAL_DATA_KEYWORD_MAX_LENGTH = 128;

/** 批次列表查询参数 */
export interface ExternalBatchQuery {
  /** 数据源精确筛选，空表示全部 */
  source?: string;
  /** 榜单 / 子分类精确筛选，空表示全部 */
  channel?: string;
  /** 时间槽日期（YYYY-MM-DD），前缀匹配该日全部小时槽，空表示全部 */
  slotDate?: string;
  /** 模糊匹配 source / channel / slot */
  keyword?: string;
  /** 每页条数 */
  limit?: number;
  /** 偏移量 */
  offset?: number;
}

/** 批次列表中的一条记录 */
export interface ExternalBatchItem {
  /** 数据源 key */
  source: string;
  /** 榜单 / 子分类，无子分类为空串 */
  channel: string;
  /** 抓取时间槽 */
  slot: string;
  /** 实际抓取时间（yyyy-MM-dd HH:mm:ss） */
  fetched_at: string;
  /** 本批次最终落库条目数 */
  item_count: number;
}

/** 批次列表结果 */
export interface ExternalBatchList {
  /** 当前页批次 */
  items: ExternalBatchItem[];
  /** 过滤后的批次总数 */
  total: number;
  /** 去重后的数据源下拉选项（全量，不受分页影响） */
  sources: string[];
  /** 去重后的榜单下拉选项（全量，不受分页影响） */
  channels: string[];
}

/** GET /api/external-data/batches 响应 */
export interface ExternalBatchListResponse {
  /** 业务状态码 */
  code: number;
  /** 响应数据 */
  data: ExternalBatchList;
  /** 响应消息 */
  message: string;
}

/** 条目列表查询参数 */
export interface ExternalItemQuery {
  /** 数据源（必填） */
  source: string;
  /** 榜单 / 子分类（必填，无子分类传空串） */
  channel: string;
  /** 抓取时间槽（必填） */
  slot: string;
  /** 模糊匹配 title / subtitle */
  keyword?: string;
  /** 每页条数 */
  limit?: number;
  /** 偏移量 */
  offset?: number;
}

/** 外部数据条目（hp_external_item 全部字段，extra_json 保留数据库原文） */
export interface ExternalItem {
  /** 自增主键 */
  id: number;
  /** 数据源 key */
  source: string;
  /** 榜单 / 子分类 */
  channel: string;
  /** 抓取时间槽 */
  slot: string;
  /** 名次 / 顺序 */
  rank_no: number;
  /** 主标题 */
  title: string | null;
  /** 副标题 / 描述 */
  subtitle: string | null;
  /** 展示值文本 */
  value_text: string | null;
  /** 数值型展示值（DECIMAL 原文，避免精度丢失） */
  value_num: string | null;
  /** 趋势：-1 降 / 0 平 / 1 升 */
  trend: number | null;
  /** 内容 ID */
  item_id: string | null;
  /** 内容类型 */
  item_type: string | null;
  /** 跳转链接 */
  item_url: string | null;
  /** 封面 / 图标 */
  image_url: string | null;
  /** 完整原生字段 JSON 原文，未解析成对象 */
  extra_json: string | null;
  /** 创建时间（yyyy-MM-dd HH:mm:ss） */
  created_at: string;
}

/** 条目列表结果 */
export interface ExternalItemList {
  /** 当前页条目 */
  items: ExternalItem[];
  /** 过滤后的条目总数 */
  total: number;
}

/** GET /api/external-data/items 响应 */
export interface ExternalItemListResponse {
  /** 业务状态码 */
  code: number;
  /** 响应数据 */
  data: ExternalItemList;
  /** 响应消息 */
  message: string;
}

/** 删除批次请求参数（Query） */
export interface ExternalBatchDeleteQuery {
  /** 数据源（必填） */
  source: string;
  /** 榜单 / 子分类（必填，无子分类传空串） */
  channel: string;
  /** 抓取时间槽（必填） */
  slot: string;
}

/** 删除批次结果 */
export interface ExternalBatchDeleteResult {
  /** 事务内两次 DELETE 的影响行数之和（条目行数 + 批次行数） */
  affectedRows: number;
}

/** DELETE /api/external-data/batch 响应 */
export interface ExternalBatchDeleteResponse {
  /** 业务状态码 */
  code: number;
  /** 响应数据 */
  data: ExternalBatchDeleteResult;
  /** 响应消息 */
  message: string;
}
