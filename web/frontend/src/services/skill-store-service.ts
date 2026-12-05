import { BaseService } from './base-service';
import type {
  SkillStoreListResponse,
  SkillStoreMutationResponse,
  SkillStoreTextPayload,
  SkillStoreDraftPayload,
  SkillStoreDraftResponse,
} from '@/types/skill-store';

// ==============================
// Service 类
// ==============================

/**
 * 技能库管理服务类
 * @description 封装技能列表、安装、卸载、发布与快照重载接口；写操作由后端刷新贾维斯内存快照后即时生效
 */
export class SkillStoreService extends BaseService {
  /**
   * 获取技能库清单
   * @returns {Promise<SkillStoreListResponse>} 全部技能包及其安装状态
   * @description 一次性返回管理页所需数据，正文随列表返回以便直接打开详情抽屉
   */
  fetchList = async (): Promise<SkillStoreListResponse> => {
    return this.get<SkillStoreListResponse>('/skill-store');
  };

  /**
   * 安装技能
   * @param {string} name - 技能名
   * @returns {Promise<SkillStoreMutationResponse>} 安装结果与当前启用数量
   * @description 安装后该技能立即进入贾维斯技能索引，说明书里的能力随之可用
   */
  install = async (name: string): Promise<SkillStoreMutationResponse> => {
    return this.post<SkillStoreMutationResponse>('/skill-store/install', { name });
  };

  /**
   * 卸载技能
   * @param {string} name - 技能名
   * @returns {Promise<SkillStoreMutationResponse>} 卸载结果与当前启用数量
   * @description 只停用用户安装的说明书，技能包模板保留可再次安装
   */
  uninstall = async (name: string): Promise<SkillStoreMutationResponse> => {
    return this.post<SkillStoreMutationResponse>('/skill-store/uninstall', { name });
  };

  /**
   * 发布技能
   * @param {string} name - 技能名
   * @returns {Promise<SkillStoreMutationResponse>} 发布结果
   * @description 把现有说明书登记为技能包；新增一份说明书就是一个技能
   */
  publish = async (name: string): Promise<SkillStoreMutationResponse> => {
    return this.post<SkillStoreMutationResponse>('/skill-store/publish', { name });
  };

  /**
   * 编辑技能说明
   * @param {SkillStoreTextPayload} payload - 技能名、说明与正文
   * @returns {Promise<SkillStoreMutationResponse>} 更新结果
   * @description 只提交 description / content，后端不会改动工具定义依赖的其它字段
   */
  updateText = async (payload: SkillStoreTextPayload): Promise<SkillStoreMutationResponse> => {
    return this.post<SkillStoreMutationResponse>('/skill-store/update', payload);
  };

  /**
   * AI 帮写技能说明草稿
   * @param {SkillStoreDraftPayload} payload - 技能名与当前说明、正文
   * @returns {Promise<SkillStoreDraftResponse>} 建议草稿
   * @description 只返回建议文本、不写库，用户在编辑抽屉确认后再调用 updateText 保存
   */
  aiDraft = async (payload: SkillStoreDraftPayload): Promise<SkillStoreDraftResponse> => {
    return this.post<SkillStoreDraftResponse>('/skill-store/ai-draft', payload);
  };

  /**
   * 手动重载技能快照
   * @returns {Promise<SkillStoreMutationResponse>} 重载后的启用技能数量
   * @description 外部直连数据库改动后使用；管理页自身写入会自动刷新
   */
  reload = async (): Promise<SkillStoreMutationResponse> => {
    return this.post<SkillStoreMutationResponse>('/skill-store/reload');
  };
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建技能库服务实例的工厂函数
 * @description 提供 SkillStoreService 类的实例，确保服务实例的一致性
 * @returns {SkillStoreService} 服务实例
 */
export const createSkillStoreService = (): SkillStoreService => new SkillStoreService();

/**
 * 默认导出的技能库服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createSkillStoreService 工厂函数
 */
export default createSkillStoreService();
