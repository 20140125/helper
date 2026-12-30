/**
 * 长期记忆读写（直连业务表）
 * @description 真源为 hp_ai_memory_items，不再经由缓存键 JSON 适配层；
 *   一个用户一组条目、按用户整体覆盖，UserMemory.updated_at 由条目最大值还原。
 */
import type { RowDataPacket } from 'mysql2';
import {
  MAX_MEMORY_ITEMS,
  type MemoryItem,
  type UserMemory,
} from '@/types/ai-chat';
import { getPool } from '@/utils/database/connection';
import { recordMemoryHits } from './memory-hits';
import { planMemoryRecall } from './memory-recall';

/**
 * 读取用户长期记忆（无记录时返回空集合）
 * @param {string} userEmail - 用户邮箱
 * @returns {Promise<UserMemory>} 记忆集合
 */
export const readMemory = async (userEmail: string): Promise<UserMemory> => {
  const empty = (): UserMemory => ({ user: userEmail, items: [], updated_at: 0 });
  try {
    const rows = (await getPool().query<RowDataPacket[]>(
      'SELECT memory_id, content, source, created_at, updated_at, hits FROM hp_ai_memory_items WHERE `user` = ? ORDER BY id',
      [userEmail],
    ))[0];
    if (rows.length === 0) return empty();
    const items: MemoryItem[] = rows.map((row) => ({
      id: String(row.memory_id),
      content: String(row.content ?? ''),
      source: String(row.source ?? ''),
      created_at: Number(row.created_at ?? 0),
      updated_at: Number(row.updated_at ?? 0),
      hits: Number(row.hits ?? 0),
    }));
    return {
      user: userEmail,
      items,
      updated_at: Math.max(...items.map((item) => item.updated_at)),
    };
  } catch (err) {
    console.warn(`[ai-memory] 读取失败：${(err as Error).message}`);
    return empty();
  }
};

/**
 * 写入用户长期记忆
 * @param {UserMemory} memory - 记忆集合
 * @returns {Promise<void>}
 * @description 事务内按用户整组覆盖；memory.updated_at 由各条目的 updated_at 还原，不单独落列
 */
export const writeMemory = async (memory: UserMemory): Promise<void> => {
  try {
    memory.updated_at = Date.now();
    const conn = await getPool().getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute('DELETE FROM hp_ai_memory_items WHERE `user` = ?', [memory.user]);
      for (const item of memory.items) {
        await conn.execute(
          `INSERT INTO hp_ai_memory_items
           (memory_id, \`user\`, content, source, created_at, updated_at, hits)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [item.id, memory.user, item.content, item.source,
            item.created_at, item.updated_at, item.hits],
        );
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.warn(`[ai-memory] 写入失败：${(err as Error).message}`);
  }
};

/**
 * 淘汰超出上限的记忆
 * @param {MemoryItem[]} items - 记忆条目
 * @returns {MemoryItem[]} 保留下来的条目
 * @description 淘汰策略：先按 hits（被注入次数）升序，再按 updated_at 升序，删最「没人用且最旧」的。
 *   纯按时间淘汰会把高频使用但很早建立的记忆误删，故把 hits 放在第一优先级。
 */
export const pruneMemoryItems = (items: MemoryItem[]): MemoryItem[] => {
  if (items.length <= MAX_MEMORY_ITEMS) return items;
  return [...items]
    .sort((a, b) => a.hits - b.hits || a.updated_at - b.updated_at)
    .slice(items.length - MAX_MEMORY_ITEMS);
};

/**
 * 追加记忆条目（自动去重 + 淘汰）
 * @param {string} userEmail - 用户邮箱
 * @param {string[]} contents - 新增记忆正文列表
 * @param {string} source - 来源会话 ID
 * @returns {Promise<MemoryItem[]>} 追加后的全部记忆条目
 * @description 去重按正文精确匹配：内容相同则只刷新 updated_at，避免同一事实反复堆积。
 */
export const addMemoryItems = async (
  userEmail: string,
  contents: string[],
  source: string,
): Promise<MemoryItem[]> => {
  const memory = await readMemory(userEmail);
  const now = Date.now();
  const existing = new Map(memory.items.map((i) => [i.content, i]));

  for (const raw of contents) {
    const content = raw.trim();
    if (!content) continue;
    const hit = existing.get(content);
    if (hit) {
      hit.updated_at = now;
      continue;
    }
    const item: MemoryItem = {
      id: `mem_${now}_${Math.random().toString(36).slice(2, 8)}`,
      content,
      source,
      created_at: now,
      updated_at: now,
      hits: 0,
    };
    existing.set(content, item);
    memory.items.unshift(item);
  }

  memory.items = pruneMemoryItems(memory.items);
  await writeMemory(memory);
  return memory.items;
};

/**
 * 清空用户长期记忆
 * @param {string} userEmail - 用户邮箱
 * @returns {Promise<boolean>} 是否删除成功（原本没有记忆记录返回 false）
 */
export const clearMemory = async (userEmail: string): Promise<boolean> => {
  const pool = getPool();
  const rows = (await pool.query<RowDataPacket[]>(
    'SELECT memory_id FROM hp_ai_memory_items WHERE `user` = ? LIMIT 1',
    [userEmail],
  ))[0];
  if (rows.length === 0) return false;
  await pool.execute('DELETE FROM hp_ai_memory_items WHERE `user` = ?', [userEmail]);
  return true;
};

/**
 * 取用于注入提示词的记忆正文（按本轮提问的相关度选取）
 * @param {string} userEmail - 用户邮箱
 * @param {string} [query] - 本轮用户提问；为空时回退到按热度取前 N 条
 * @param {number} [limit] - 最多注入条数
 * @param {string} [conversationId] - 命中会话 ID，用于写召回明细
 * @param {string} [runId] - 运行追踪 ID，用于关联本轮 trace
 * @returns {Promise<string[]>} 记忆正文列表
 * @description 相关命中优先，再补少量常驻条目（用户画像兜底）；query 为空时保留旧的
 *   按热度排序行为，供未传提问的调用方平滑过渡。注入是「读取」也算一次命中：
 *   hits 反映「它出现过多少轮」，是淘汰策略的输入；同时把本轮每条命中的
 *   得分 / 词元 / 入选原因 / 会话与提问写入 hp_ai_memory_hits 供管理页回溯。
 */
export const pickMemoryForPrompt = async (
  userEmail: string,
  query = '',
  limit = 10,
  conversationId = '',
  runId = '',
): Promise<string[]> => {
  const memory = await readMemory(userEmail);
  if (memory.items.length === 0) return [];
  const now = Date.now();
  const plan = query.trim() ? planMemoryRecall(memory.items, query, limit) : null;
  const ids = plan
    ? plan.ids
    : [...memory.items]
      .sort((a, b) => b.hits - a.hits || b.updated_at - a.updated_at)
      .slice(0, limit)
      .map((i) => i.id);
  const byId = new Map(memory.items.map((i) => [i.id, i]));
  const picked = ids
    .map((id) => byId.get(id))
    .filter((i): i is MemoryItem => Boolean(i));
  picked.forEach((i) => { i.hits += 1; i.updated_at = now; });
  await writeMemory(memory);
  const hitById = new Map((plan?.hits ?? []).map((hit) => [hit.id, hit]));
  await recordMemoryHits(picked.map((item) => ({
    memory_id: item.id,
    user: userEmail,
    conversation_id: conversationId,
    run_id: runId,
    query: query.slice(0, 1000),
    score: hitById.get(item.id)?.score ?? 0,
    matched: hitById.get(item.id)?.matched ?? [],
    reason: hitById.get(item.id)?.reason ?? 'heat',
    hit_at: now,
  })));
  return picked.map((i) => i.content);
};
