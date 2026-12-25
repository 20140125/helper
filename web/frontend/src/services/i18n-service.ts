import { BaseService } from './base-service';
import type {
  I18nPairQuery,
  I18nPairsResponse,
  I18nTranslationsResponse,
  UpdateI18nPairResponse,
} from '@/types/i18n';

/**
 * 为语言包请求加超时保护
 * @param {Promise<T>} request - 原始请求
 * @param {number} ms - 超时毫秒数
 * @returns {Promise<T>} 超时后 reject 的请求
 * @description http 拦截器对 401 会返回永不 resolve 的 Promise，axios timeout 对此无效；
 *   用 Promise.race 保证启动加载与管理页保存后的 reload 一定会结束并降级
 */
const withTimeout = <T>(request: Promise<T>, ms: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`语言包请求超时（${ms}ms）`)), ms);
  });
  return Promise.race([request, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
};

// ==============================
// Service 类
// ==============================

/**
 * i18n 语言包服务类
 * @description 封装运行时语言包读取、管理页中英对照查询与保存接口
 */
export class I18nService extends BaseService {
  /**
   * 一次读取全部语言的完整文案
   * @returns {Promise<I18nTranslationsResponse>} 按 zh / en 分组的扁平语言包记录
   * @description 公开接口，登录页与首屏启动时只发一次请求；设置超时避免鉴权异常时请求永久挂起，失败由调用方降级
   */
  fetchTranslations = (): Promise<I18nTranslationsResponse> =>
    withTimeout(this.get<I18nTranslationsResponse>('/i18n/translations', { timeout: 8000 }), 8000);

  /**
   * 分页读取中英对照文案
   * @param {I18nPairQuery} query - 命名空间、关键字与分页参数
   * @returns {Promise<I18nPairsResponse>} 按 key 配对后的列表响应
   * @description 中英文放在同一行，避免只改一种语言
   */
  fetchPairs = (query: I18nPairQuery): Promise<I18nPairsResponse> =>
    this.get<I18nPairsResponse>('/i18n/pairs', { params: query });

  /**
   * 一次保存同一 key 的中英文两条文案
   * @param {string} keyPath - 键路径
   * @param {string} zh - 中文文案
   * @param {string} en - 英文文案
   * @returns {Promise<UpdateI18nPairResponse>} 保存结果
   */
  savePair = (keyPath: string, zh: string, en: string): Promise<UpdateI18nPairResponse> =>
    this.put<UpdateI18nPairResponse>(`/i18n/pairs/${encodeURIComponent(keyPath)}`, { zh, en });
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建 i18n 语言包服务实例的工厂函数
 * @description 提供 I18nService 类的实例，确保服务实例的一致性
 * @returns {I18nService} i18n 语言包服务实例
 */
export const createI18nService = (): I18nService => new I18nService();

/**
 * 默认导出的 i18n 语言包服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createI18nService 工厂函数
 */
export default createI18nService();
