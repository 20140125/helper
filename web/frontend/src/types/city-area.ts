/**
 * 五级行政区划节点
 * @description 对应后端 /api/city-areas 返回的节点，level 为 1 省 / 2 市 / 3 区县 / 4 乡镇街道 / 5 村居社区
 */
export interface CityArea {
  /** 行政区划代码（2/4/6/9/12 位） */
  code: string;
  /** 行政区名称 */
  name: string;
  /** 层级（1~5） */
  level: number;
  /** 上级代码，省级为空字符串 */
  parentCode: string;
}

/** 前三级数据的 localStorage 缓存结构 */
export interface CityAreaInitialCache {
  /** 缓存结构版本，结构变更时让旧缓存自动失效 */
  version: number;
  /** 写入时间戳（毫秒），用于判断是否后台静默刷新 */
  savedAt: number;
  /** 前三级全量节点 */
  items: CityArea[];
}

/** 地名搜索结果（附带从省级到自身的完整链路） */
export interface CityAreaSearchItem extends CityArea {
  /** 从一级到当前级的节点（含自身），按 level 升序 */
  path: CityArea[];
}

/** 天气城市远程搜索下拉选项 */
export interface CityAreaSelectOption {
  /** 天气城市名（同时作为选中值与显示文案） */
  value: string;
  /** 选中后显示的城市名 */
  label: string;
  /** 悬浮提示：从省级到匹配节点的完整路径 */
  title: string;
  /** 下拉中展示的明细文本（匹配节点名 + 完整路径），不传时显示 label */
  content?: string;
}

/** 行政区划列表响应 */
export interface CityAreaListResult {
  /** 响应码，0 表示成功 */
  code: number;
  /** 响应数据 */
  data: { items: CityArea[] };
  /** 响应消息 */
  message: string;
}

/** 地名搜索响应 */
export interface CityAreaSearchResult {
  /** 响应码，0 表示成功 */
  code: number;
  /** 响应数据 */
  data: { items: CityAreaSearchItem[] };
  /** 响应消息 */
  message: string;
}
