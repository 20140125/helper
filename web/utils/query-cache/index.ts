/**
 * 低时效数据查询的进程内缓存
 * @description 数据库仍是唯一真源，这里只放读多写少、允许短暂滞后的查询结果：
 *   命中未过期直接返回内存值；过期后由下一次请求懒刷新（同一 key 并发只跑一次加载器）；
 *   写操作成功后按命名空间前缀失效；外部直连改库由 TTL 兜底自动收敛。
 *   刷新失败且有旧值时短暂延长旧值有效期，避免数据库抖动把错误放大到每个请求。
 */
import type { QueryCacheOptions, QueryCacheStats } from '@/types/query-cache';

/** 单条缓存 */
interface CacheEntry {
  /** 上次成功加载的值 */
  value: unknown;
  /** 过期时间戳（毫秒） */
  expiresAt: number;
  /** 正在执行的加载器，供并发请求复用 */
  pending: Promise<unknown> | null;
  /** 本轮刷新序号，失效后旧加载器不得回写 */
  token: number;
}

/** 默认有效期：60 秒 */
const DEFAULT_TTL_MS = 60_000;

/** 刷新失败时旧值的宽限期上限 */
const STALE_GRACE_MS = 10_000;

/** 缓存条目上限，防止带查询参数的 key 无限增长 */
const MAX_ENTRIES = 500;

/** 按 key 存放的进程内缓存 */
const entries = new Map<string, CacheEntry>();

/** 命中次数 */
let hits = 0;

/** 未命中次数 */
let misses = 0;

/** 加载器执行次数 */
let loads = 0;

/** 手动失效次数 */
let invalidations = 0;

/**
 * 超限时先清过期项，仍超限再按插入顺序淘汰最旧项
 * @returns {void}
 * @description 只在写入新 key 时调用，正常规模下不会触发
 */
const evictIfNeeded = (): void => {
  if (entries.size <= MAX_ENTRIES) return;
  const now = Date.now();
  for (const [key, entry] of entries) {
    if (entries.size <= MAX_ENTRIES) break;
    if (!entry.pending && entry.expiresAt <= now) entries.delete(key);
  }
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    entries.delete(oldest);
  }
};

/**
 * 带 TTL 的查询缓存读取
 * @param {string} key - 命名空间前缀 + 查询特征，如 `i18n:translations`
 * @param {() => Promise<T>} loader - 缓存未命中时的查库函数
 * @param {QueryCacheOptions} options - 有效期、故障回退与读取副本选项
 * @returns {Promise<T>} 缓存值或加载器结果
 * @description 相同 key 的并发请求复用同一个 Promise；失效后旧加载器完成也不回写，
 *   保证写操作之后的第一次读一定拿到新库内容；`cloneOnRead` 供读-改-写型结果使用
 */
export const cachedQuery = async <T>(
  key: string,
  loader: () => Promise<T>,
  options: QueryCacheOptions = {},
): Promise<T> => {
  const ttlMs = Math.max(1000, options.ttlMs ?? DEFAULT_TTL_MS);
  const staleOnError = options.staleOnError ?? true;
  const current = entries.get(key);
  // 缓存值均为纯 JSON 结构；读-改-写调用方需要副本，避免就地修改污染后续请求
  const deliver = (value: T): T =>
    (options.cloneOnRead ? JSON.parse(JSON.stringify(value)) as T : value);

  if (current?.pending) {
    hits += 1;
    return deliver(await current.pending as T);
  }
  if (current && current.expiresAt > Date.now()) {
    hits += 1;
    return deliver(current.value as T);
  }

  misses += 1;
  loads += 1;
  const token = (current?.token ?? 0) + 1;
  const pending = (async (): Promise<T> => {
    try {
      const value = await loader();
      if (entries.get(key)?.token === token) {
        entries.set(key, { value, expiresAt: Date.now() + ttlMs, pending: null, token });
      }
      return value;
    } catch (err) {
      const stale = entries.get(key);
      if (stale?.token === token && staleOnError && stale.value !== undefined) {
        entries.set(key, {
          value: stale.value,
          expiresAt: Date.now() + Math.min(ttlMs, STALE_GRACE_MS),
          pending: null,
          token,
        });
        return stale.value as T;
      }
      if (stale?.token === token) entries.delete(key);
      throw err;
    }
  })();

  entries.set(key, {
    value: current?.value,
    expiresAt: current?.expiresAt ?? 0,
    pending,
    token,
  });
  evictIfNeeded();
  return deliver(await pending);
};

/**
 * 按 key 前缀失效缓存（写操作成功后调用）
 * @param {string} prefix - 命名空间前缀，如 `i18n:`；传空串清空全部
 * @returns {number} 被删除的条目数
 * @description 正在刷新的加载器因 token 不匹配不会回写旧值，下一次读会重新查库
 */
export const invalidateQueryCache = (prefix = ''): number => {
  invalidations += 1;
  if (!prefix) {
    const count = entries.size;
    entries.clear();
    return count;
  }
  let count = 0;
  for (const key of entries.keys()) {
    if (!key.startsWith(prefix)) continue;
    entries.delete(key);
    count += 1;
  }
  return count;
};

/**
 * 读取缓存运行统计
 * @returns {QueryCacheStats} 条目数与命中 / 加载 / 失效计数
 */
export const getQueryCacheStats = (): QueryCacheStats => ({
  size: entries.size,
  hits,
  misses,
  loads,
  invalidations,
});
