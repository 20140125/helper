import { BaseService } from './base-service';
import type {
  ExternalDataBatchKey,
  ExternalDataBatchQuery,
  ExternalDataBatchesResponse,
  ExternalDataDeleteResponse,
  ExternalDataItemQuery,
  ExternalDataItemsResponse,
} from '@/types/external-data';

// ==============================
// Service 类
// ==============================

/**
 * 外部数据管理服务类
 * @description 封装定时抓取最终结果表的批次分页检索、条目查看与批次删除接口
 */
export class ExternalDataService extends BaseService {
  /**
   * 分页检索抓取批次
   * @param {ExternalDataBatchQuery} query - 来源、渠道、时间槽日期、关键字与分页参数
   * @returns {Promise<ExternalDataBatchesResponse>} 当前页批次、总数与可选来源 / 渠道
   * @description 列表接口一并返回筛选下拉所需的来源与渠道清单
   */
  fetchBatches = (query: ExternalDataBatchQuery): Promise<ExternalDataBatchesResponse> =>
    this.get<ExternalDataBatchesResponse>('/external-data/batches', { params: query });

  /**
   * 读取某个批次的条目
   * @param {ExternalDataItemQuery} query - 来源、渠道、槽位、关键字与分页参数
   * @returns {Promise<ExternalDataItemsResponse>} 当前批次条目与总数
   * @description 条目字段随最终结果表变化，extra_json 由前端在详情抽屉里完整展示
   */
  fetchItems = (query: ExternalDataItemQuery): Promise<ExternalDataItemsResponse> =>
    this.get<ExternalDataItemsResponse>('/external-data/items', { params: query });

  /**
   * 删除一个抓取批次
   * @param {ExternalDataBatchKey} key - 来源、渠道与槽位
   * @returns {Promise<ExternalDataDeleteResponse>} 删除影响行数
   * @description 按来源 / 渠道 / 槽位整批删除，响应带回 affectedRows
   */
  deleteBatch = (key: ExternalDataBatchKey): Promise<ExternalDataDeleteResponse> =>
    this.del<ExternalDataDeleteResponse>('/external-data/batch', { params: key });
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建外部数据管理服务实例的工厂函数
 * @description 提供 ExternalDataService 类的实例，确保服务实例的一致性
 * @returns {ExternalDataService} 外部数据管理服务实例
 */
export const createExternalDataService = (): ExternalDataService => new ExternalDataService();

/**
 * 默认导出的外部数据管理服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createExternalDataService 工厂函数
 */
export default createExternalDataService();
