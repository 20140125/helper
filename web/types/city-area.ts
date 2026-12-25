/**
 * 五级行政区划节点
 * @description 对应 hp_city_areas 一行，level 为 1 省 / 2 市 / 3 区县 / 4 乡镇街道 / 5 村居社区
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

/** 地名搜索结果（附带从省级到自身的完整链路） */
export interface CityAreaSearchItem extends CityArea {
  /** 从一级到当前级的祖先节点（含自身），按 level 升序 */
  path: CityArea[];
}

/** 行政区划查询参数 */
export interface CityAreaQuery {
  /** 直接子级的父级 code，不传或空字符串表示省级 */
  parent?: string;
  /** 一次性返回层级 <= maxLevel 的全部节点（仅允许 1~3 级，供前端初始化前三级） */
  maxLevel?: number;
}
