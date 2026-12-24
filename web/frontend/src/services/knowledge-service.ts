import { BaseService } from './base-service';
import type {
  KnowledgeOverviewResponse,
  KnowledgeDocResponse,
  KnowledgeDocContentResponse,
  KnowledgeImportResponse,
  KnowledgeReindexResponse,
  KnowledgeSearchResponse,
  KnowledgeDocFormData,
} from '@/types/knowledge';

// ==============================
// Service 类
// ==============================

/**
 * 知识库管理服务类
 * @description 封装知识库文档的增删改查、索引重建与检索测试接口
 */
export class KnowledgeService extends BaseService {
  /**
   * 获取知识库概览
   * @returns {Promise<KnowledgeOverviewResponse>} 全部知识文档列表
   * @description 一次性拉取管理页所需的全部初始数据
   */
  fetchOverview = async (): Promise<KnowledgeOverviewResponse> => {
    return this.get<KnowledgeOverviewResponse>('/knowledge');
  };

  /**
   * 读取知识文档正文
   * @param {string} docPath - 文档相对路径（系统文档与用户文档均可读）
   * @returns {Promise<KnowledgeDocContentResponse>} 文档正文响应
   * @description 编辑抽屉打开前读取完整正文，避免仅凭列表元信息回填
   */
  fetchDocContent = async (docPath: string): Promise<KnowledgeDocContentResponse> => {
    return this.get<KnowledgeDocContentResponse>(`/knowledge/docs/${encodeURIComponent(docPath)}`);
  };

  /**
   * 导入系统文档：原地改为可编辑状态
   * @param {string} docPath - 系统文档相对路径
   * @returns {Promise<KnowledgeImportResponse>} 状态变更后的文档
   * @description 只更新 is_system 标志，不复制正文、不新增记录
   */
  importDoc = async (docPath: string): Promise<KnowledgeImportResponse> => {
    return this.post<KnowledgeImportResponse>(`/knowledge/docs/${encodeURIComponent(docPath)}/import`);
  };

  /**
   * 新建知识文档
   * @param {{ name: string; content: string }} payload - 文档名与 Markdown 正文
   * @returns {Promise<KnowledgeDocResponse>} 新建文档响应
   * @description 文档写入用户知识目录后自动触发索引失效
   */
  createDoc = async (payload: KnowledgeDocFormData): Promise<KnowledgeDocResponse> => {
    return this.post<KnowledgeDocResponse>('/knowledge/docs', payload);
  };

  /**
   * 更新可编辑知识文档
   * @param {string} docPath - 可编辑文档相对路径
   * @param {{ content: string }} payload - 新的 Markdown 正文
   * @returns {Promise<KnowledgeDocResponse>} 更新后的文档响应
   * @description 覆盖写入指定文档并触发索引失效；只读系统文档由后端拒绝修改
   */
  updateDoc = async (docPath: string, payload: { content: string }): Promise<KnowledgeDocResponse> => {
    return this.put<KnowledgeDocResponse>(`/knowledge/docs/${encodeURIComponent(docPath)}`, payload);
  };

  /**
   * 删除可编辑知识文档
   * @param {string} docPath - 可编辑文档相对路径
   * @returns {Promise<KnowledgeDocResponse>} 删除操作响应
   * @description 删除指定文档并触发索引失效；只读系统文档由后端拒绝删除
   */
  deleteDoc = async (docPath: string): Promise<KnowledgeDocResponse> => {
    return this.del<KnowledgeDocResponse>(`/knowledge/docs/${encodeURIComponent(docPath)}`);
  };

  /**
   * 重建知识索引
   * @returns {Promise<KnowledgeReindexResponse>} 索引片段数与来源文件数
   * @description 刷新数据库快照并全量重建内存索引
   */
  reindex = async (): Promise<KnowledgeReindexResponse> => {
    return this.post<KnowledgeReindexResponse>('/knowledge/reindex');
  };

  /**
   * 检索测试
   * @param {string} query - 检索关键词
   * @param {number} [topK] - 返回片段数，默认 3
   * @returns {Promise<KnowledgeSearchResponse>} 命中片段列表
   * @description 与贾维斯 query_knowledge 工具共用同一个检索函数，用于验证文档效果
   */
  search = async (query: string, topK: number = 3): Promise<KnowledgeSearchResponse> => {
    return this.post<KnowledgeSearchResponse>('/knowledge/search', { query, top_k: topK });
  };
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建知识库服务实例的工厂函数
 * @description 提供 KnowledgeService 类的实例，确保服务实例的一致性
 * @returns {KnowledgeService} 知识库服务实例
 */
export const createKnowledgeService = (): KnowledgeService => new KnowledgeService();

/**
 * 默认导出的知识库服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createKnowledgeService 工厂函数
 */
export default createKnowledgeService();
