/** 单条长期记忆（由贾维斯在对话结束后自动抽取沉淀） */
export interface AiMemoryItem {
  /** 记忆 ID */
  id: string;
  /** 记忆正文 */
  content: string;
  /** 来源会话 ID */
  source: string;
  /** 创建时间戳（ms） */
  created_at: number;
  /** 最近命中时间戳（ms） */
  updated_at: number;
  /** 累计被注入次数 */
  hits: number;
}

/** 某个用户的记忆集合 */
export interface AiUserMemory {
  /** 用户邮箱 */
  user: string;
  /** 记忆条目 */
  items: AiMemoryItem[];
  /** 最近更新时间戳（ms） */
  updated_at: number;
}

/** 召回验证命中明细 */
export interface AiMemoryRecallHit {
  /** 记忆 ID */
  id: string;
  /** 记忆正文 */
  content: string;
  /** 相关度得分（0 为常驻兜底） */
  score: number;
  /** 命中的查询词元 */
  matched: string[];
  /** 入选原因 */
  reason: 'relevance' | 'fallback';
}

/** 表格行（在列表数据上补一列格式化后的时间文本） */
export interface AiMemoryRow extends AiMemoryItem {
  /** 最近命中时间的可读文本 */
  updatedText: string;
}

/** 记忆列表响应 */
export interface AiMemoryListResponse {
  code: number;
  data: { memory: AiUserMemory };
  message: string;
}

/** 通用操作响应 */
export interface AiMemoryActionResponse {
  code: number;
  data: Record<string, unknown>;
  message: string;
}

/** 用户列表响应 */
export interface AiMemoryUsersResponse {
  code: number;
  data: { users: string[] };
  message: string;
}

/** 召回验证响应 */
export interface AiMemoryRecallResponse {
  code: number;
  data: { hits: AiMemoryRecallHit[] };
  message: string;
}

/** 单条召回命中明细（hp_ai_memory_hits 库内行） */
export interface AiMemoryHitLog {
  /** 自增主键 */
  id: number;
  /** 记忆 ID */
  memory_id: string;
  /** 所属用户邮箱 */
  user: string;
  /** 命中会话 ID */
  conversation_id: string;
  /** 运行追踪 ID（暂留空） */
  run_id: string;
  /** 本轮用户提问 */
  query: string;
  /** 相关度得分 */
  score: number;
  /** 命中的查询词元 */
  matched: string[];
  /** 入选原因：relevance / fallback / heat */
  reason: string;
  /** 命中时间戳（ms） */
  hit_at: number;
}

/** 命中明细响应 */
export interface AiMemoryHitsResponse {
  code: number;
  data: { hits: AiMemoryHitLog[] };
  message: string;
}
