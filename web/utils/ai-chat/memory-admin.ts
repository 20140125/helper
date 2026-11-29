import type { RowDataPacket } from 'mysql2';
import type { MemoryRecallHit } from '@/types/ai-chat';
import { getPool } from '@/utils/database/connection';
import { planMemoryRecall } from './memory-recall';
import { readMemory, writeMemory } from './memory-store';

/**
 * 长期记忆管理（AI 记忆页的只读与清除工具）
 * @description 记忆由贾维斯在对话结束后用 LLM 自动抽取沉淀，管理页不允许新增或改写正文，
 *   只提供召回预演、单条删除与清空。删除同样复用 memory-store 的 KV 读写，
 *   由 cache-tables 统一同步到 hp_ai_memory_items，避免 KV 与业务表不一致。
 */

/**
 * 删除单条记忆
 * @param {string} userEmail - 目标用户邮箱
 * @param {string} id - 记忆 ID
 * @returns {Promise<boolean>} 是否命中并删除
 * @description 用户有权清除模型记住的某条事实，但不提供改写正文的能力
 */
export const removeMemoryItem = async (userEmail: string, id: string): Promise<boolean> => {
  const memory = await readMemory(userEmail);
  const kept = memory.items.filter((item) => item.id !== id);
  if (kept.length === memory.items.length) return false;
  memory.items = kept;
  await writeMemory(memory);
  return true;
};

/**
 * 预演本轮记忆召回
 * @param {string} userEmail - 目标用户邮箱
 * @param {string} query - 模拟的用户提问
 * @param {number} [limit] - 最多返回条数
 * @returns {Promise<MemoryRecallHit[]>} 会被注入的记忆明细（相关命中 + 常驻兜底）
 * @description 只读，不递增 hits；与 pickMemoryForPrompt 共用同一个规划函数，
 *   因此管理页看到的顺序就是主聊天里实际注入的顺序。
 */
export const previewMemoryRecall = async (
  userEmail: string,
  query: string,
  limit = 10,
): Promise<MemoryRecallHit[]> => {
  const memory = await readMemory(userEmail);
  return planMemoryRecall(memory.items, query, limit).hits;
};

/**
 * 列出已有长期记忆的用户
 * @returns {Promise<string[]>} 用户邮箱列表；数据库不可用时返回空数组
 * @description 供管理员切换查看对象，查询失败不影响页面其它功能。
 */
export const listMemoryUsers = async (): Promise<string[]> => {
  try {
    const [rows] = await getPool().query<RowDataPacket[]>(
      'SELECT DISTINCT `user` FROM `hp_ai_memory_items` ORDER BY `user`',
    );
    return rows.map((row) => String(row.user)).filter(Boolean);
  } catch (err) {
    console.warn(`[ai-memory] 用户列表读取失败：${(err as Error).message}`);
    return [];
  }
};
