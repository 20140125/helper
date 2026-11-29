/** 批次列表每页条数（与后端分页参数 limit 对齐） */
export const EXTERNAL_DATA_PAGE_SIZE = 20;

/** 条目详情每页条数（抽屉内一次展示完一个批次） */
export const EXTERNAL_DATA_ITEM_PAGE_SIZE = 50;

/** 详情展开区补充字段（表格列已覆盖的字段不再重复展示） */
export const EXTERNAL_DATA_DETAIL_FIELDS = [
  'item_id', 'item_type', 'item_url', 'source', 'channel', 'slot', 'created_at',
] as const;
