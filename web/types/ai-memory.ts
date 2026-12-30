// ==============================
// AI 长期记忆管理（请求体）
// ==============================
// 记忆只能由贾维斯在对话结束后自动抽取沉淀（rememberFromTurn），
// 管理页只做查看、召回验证与删除/清空，因此这里只有只读接口的请求体。

/** 召回验证请求体 */
export interface RecallMemoryBody {
  /** 模拟本轮用户提问 */
  query: string;
  /** 目标用户邮箱；仅管理员可指定他人 */
  user?: string;
  /** 最多返回条数 */
  limit?: number;
}

/** 单条命中明细写入入参 */
export interface MemoryHitLogInput {
  /** 记忆 ID */
  memory_id: string;
  /** 所属用户邮箱 */
  user: string;
  /** 命中会话 ID */
  conversation_id: string;
  /** 运行追踪 ID */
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

/** 单条命中明细（库内行） */
export interface MemoryHitLog extends MemoryHitLogInput {
  /** 自增主键 */
  id: number;
}
