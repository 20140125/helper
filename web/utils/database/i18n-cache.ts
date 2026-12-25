/**
 * 语言包读缓存层
 * @description hp_i18n_messages 仍是唯一真源：运行时语言包与两个管理页列表统一走
 *   cachedQuery，管理员通过 updateI18nMessage / updateI18nPair 保存后失效 `i18n:` 前缀，
 *   外部直连改库或漏失效由 TTL 兜底（运行时语言包 5 分钟，管理页列表 60 秒）。
 */
import { cachedQuery } from '@/utils/query-cache';
import type {
  I18nMessageList,
  I18nMessageQuery,
  I18nPairList,
  I18nPairQuery,
  I18nTranslationsMap,
} from '@/types/i18n';
import {
  loadAllI18nTranslationsFromDb,
  listI18nMessagesFromDb,
  listI18nPairsFromDb,
} from './i18n';

/** 前端运行时语言包有效期：文案极少改，允许 5 分钟滞后 */
const TRANSLATIONS_TTL_MS = 5 * 60_000;

/**
 * 生成管理页列表的缓存 key
 * @param {I18nMessageQuery | I18nPairQuery} query - 命名空间、关键字与分页参数
 * @param {boolean} withLang - 是否包含语言字段
 * @returns {string} 同一查询条件稳定映射到同一 key
 * @description 缺省值统一补空串 / 0，避免等价条件产生多份缓存；key 上限由缓存层兜底
 */
const listKey = (query: I18nMessageQuery | I18nPairQuery, withLang: boolean): string =>
  JSON.stringify([
    withLang ? (query as I18nMessageQuery).lang ?? '' : '',
    query.namespace ?? '',
    query.keyword ?? '',
    query.limit ?? 0,
    query.offset ?? 0,
  ]);

/**
 * 读取前端运行时语言包（缓存）
 * @returns {Promise<I18nTranslationsMap>} 按语言分组的扁平文案
 * @description 首屏与登录页高频读取，命中内存不再查库
 */
export const readAllI18nTranslations = async (): Promise<I18nTranslationsMap> =>
  cachedQuery('i18n:translations', loadAllI18nTranslationsFromDb, { ttlMs: TRANSLATIONS_TTL_MS });

/**
 * 分页查询语言包条目（缓存）
 * @param {I18nMessageQuery} query - 语言、命名空间、关键字与分页参数
 * @returns {Promise<I18nMessageList>} 当前页记录、总数与命名空间清单
 * @description key 含全部查询条件；保存文案后由写函数失效 `i18n:` 前缀
 */
export const listI18nMessages = async (query: I18nMessageQuery): Promise<I18nMessageList> =>
  cachedQuery(`i18n:messages:${listKey(query, true)}`, () => listI18nMessagesFromDb(query));

/**
 * 中英对照分页查询（缓存）
 * @param {I18nPairQuery} query - 命名空间、关键字与分页参数
 * @returns {Promise<I18nPairList>} 配对后的当前页记录、总数与命名空间清单
 * @description key 含全部查询条件；保存文案后由写函数失效 `i18n:` 前缀
 */
export const listI18nPairs = async (query: I18nPairQuery): Promise<I18nPairList> =>
  cachedQuery(`i18n:pairs:${listKey(query, false)}`, () => listI18nPairsFromDb(query));
