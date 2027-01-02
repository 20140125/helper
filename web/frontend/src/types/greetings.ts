/** 节日祝福语分组 key */
export type GreetingsGroup = 'solar_terms' | 'holidays' | 'lunar_festivals' | 'special_days' | 'birthday';

/** 扯平化祝福语条目 */
export interface GreetingItem {
  /** 唯一 ID */
  id: string;
  /** 所属分组 */
  group: GreetingsGroup;
  /** 条目名称（可选，为空串时列表显示“未命名”） */
  name: string;
  /** 祝福语内容（Markdown） */
  content: string;
  /** 节日日期规则：公历 MM-DD（special_days）、农历 lunar:MM-DD（lunar_festivals），其它分组为空 */
  date_rule?: string;
}
// ── 响应类型 ──

/** 获取祝福语列表响应 */
export interface GreetingsListResponse {
  /** 业务状态码 */
  code: number;
  /** 响应负载 */
  data: { items: GreetingItem[] };
  /** 响应描述 */
  message: string;
}

/** 单个祝福语响应（删除） */
export interface GreetingResponse {
  /** 业务状态码 */
  code: number;
  /** 响应负载，可能不含 item（如删除后） */
  data: { item?: GreetingItem };
  /** 响应描述 */
  message: string;
}

