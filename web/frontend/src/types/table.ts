/**
 * 通用表格列描述（TDesign t-table columns 的最小公共形状）
 * @description 各 Model 的 columns 与表格组件 props 统一使用此类型；
 *              索引签名用于容纳 cell / minWidth 等 TDesign 支持的额外列配置
 */
export interface TableColumn {
  /** 列字段名 */
  colKey: string;
  /** 列标题（来自 i18n） */
  title: string;
  /** 列宽 */
  width?: number;
  /** 超长是否省略 */
  ellipsis?: boolean;
  /** 固定列位置 */
  fixed?: 'left' | 'right';
  /** 是否支持排序 */
  sorter?: boolean;
  /** 其它 TDesign 列配置（cell / minWidth 等） */
  [key: string]: unknown;
}
