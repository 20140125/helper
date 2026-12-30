/**
 * 长期记忆召回命中明细（直连业务表）
 * @description 真源为 hp_ai_memory_hits，与 hp_ai_memory_items.hits 的累计次数配套：
 *   每轮注入 system prompt 时按命中的记忆逐条落库，管理页按 memory_id 回溯明细。
 *   明细写入失败只告警、不阻断对话（与 memory-store 的写入策略一致）。
 */
import type { RowDataPacket } from 'mysql2';
import type { MemoryHitLog, MemoryHitLogInput } from '@/types/ai-memory';
import { getPool } from '@/utils/database/connection';

/**
 * 批量记录本轮命中的记忆
 * @param {MemoryHitLogInput[]} rows - 本轮命中明细（每条记忆一行）
 * @returns {Promise<void>}
 * @description 一次多行 INSERT，避免逐条往返；query / matched 已在调用方清洗过长度与结构
 */
export const recordMemoryHits = async (rows: MemoryHitLogInput[]): Promise<void> => {
  if (rows.length === 0) return;
  const columns = '(`memory_id`, `user`, `conversation_id`, `run_id`, `query`, `score`, `matched`, `reason`, `hit_at`)';
  const placeholders = rows.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
  const values = rows.flatMap((row) => [
    row.memory_id, row.user, row.conversation_id, row.run_id || null, row.query,
    row.score, JSON.stringify(row.matched), row.reason, row.hit_at,
  ]);
  try {
    await getPool().execute(
      `INSERT INTO hp_ai_memory_hits ${columns} VALUES ${placeholders}`,
      values,
    );
  } catch (err) {
    console.warn(`[ai-memory] 命中明细写入失败：${(err as Error).message}`);
  }
};

/**
 * 读取某条记忆的命中明细
 * @param {string} userEmail - 所属用户邮箱
 * @param {string} memoryId - 记忆 ID
 * @param {number} [limit] - 最多返回条数
 * @returns {Promise<MemoryHitLog[]>} 按命中时间倒序的明细
 * @description 只读审计查询；数据库异常时返回空数组，不影响页面其它功能
 */
export const listMemoryHits = async (
  userEmail: string,
  memoryId: string,
  limit = 50,
): Promise<MemoryHitLog[]> => {
  try {
    const rows = (await getPool().query<RowDataPacket[]>(
      `SELECT id, memory_id, \`user\`, conversation_id, run_id, \`query\`, score, matched, reason, hit_at
       FROM hp_ai_memory_hits WHERE \`user\` = ? AND memory_id = ? ORDER BY hit_at DESC, id DESC LIMIT ?`,
      [userEmail, memoryId, limit],
    ))[0];
    return rows.map((row): MemoryHitLog => {
      let matched: string[] = [];
      const raw = row.matched;
      try {
        const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (Array.isArray(parsed)) matched = parsed.map(String);
      } catch { /* 非 JSON 的历史值按空词元处理 */ }
      return {
        id: Number(row.id),
        memory_id: String(row.memory_id),
        user: String(row.user ?? ''),
        conversation_id: String(row.conversation_id ?? ''),
        run_id: row.run_id === null ? '' : String(row.run_id),
        query: String(row.query ?? ''),
        score: Number(row.score ?? 0),
        matched,
        reason: String(row.reason ?? ''),
        hit_at: Number(row.hit_at ?? 0),
      };
    });
  } catch (err) {
    console.warn(`[ai-memory] 命中明细读取失败：${(err as Error).message}`);
    return [];
  }
};
