/**
 * 低时效数据库查询的内存缓存选项
 * @description 命中未过期直接返回内存值；到期后由下一次请求触发刷新，写操作可主动失效
 */
export interface QueryCacheOptions {
  /** 缓存有效期（毫秒），缺省 60 秒，下限 1 秒 */
  ttlMs?: number;
  /** 刷新失败时是否回退到上次成功的值，缺省 true */
  staleOnError?: boolean;
  /** 每次读取是否返回独立副本，缺省 false；读-改-写型调用方必须开启以免污染缓存 */
  cloneOnRead?: boolean;
}

/**
 * 查询缓存运行统计
 * @description 供运行日志与排查使用，不新增对外接口
 */
export interface QueryCacheStats {
  /** 当前缓存条目数 */
  size: number;
  /** 命中次数（含复用进行中的刷新） */
  hits: number;
  /** 未命中次数（含过期） */
  misses: number;
  /** 实际执行加载器的次数 */
  loads: number;
  /** 手动失效次数 */
  invalidations: number;
}
