import type {
  AiSkillDocsResponse,
  AiSkillDocMutationResponse,
  AiSkillDocOptionsResponse,
  AiSkillDocFormData,
} from '@/types/ai-skill-doc';
import { BaseService } from './base-service';

// ==============================
// Service 类
// ==============================

/**
 * md 技能说明书管理服务类
 * @description 封装技能文档的增删改查、导入与快照重载接口；所有写操作由后端刷新内存快照后即时生效
 */
export class AiSkillDocService extends BaseService {
  /**
   * 获取技能文档列表
   * @returns {Promise<AiSkillDocsResponse>} 全部技能（含停用项）与变更签名
   * @description 一次性返回管理页所需数据，正文随列表返回以便直接打开编辑抽屉
   */
  fetchList = async (): Promise<AiSkillDocsResponse> => {
    return this.get<AiSkillDocsResponse>('/ai-skill-docs');
  };

  /**
   * 获取表单下拉选项
   * @returns {Promise<AiSkillDocOptionsResponse>} 等级 / 特殊项 / 权限码 / 工具四组选项
   * @description 全部来自数据库（hp_ai_skill_dict / hp_permissions / hp_ai_tools），前端不硬编码选项
   */
  fetchOptions = async (): Promise<AiSkillDocOptionsResponse> => {
    return this.get<AiSkillDocOptionsResponse>('/ai-skill-docs/options');
  };

  /**
   * 编辑技能文档
   * @param {string} name - 技能名（业务主键，不可改名）
   * @param {AiSkillDocFormData} payload - 表单数据
   * @returns {Promise<AiSkillDocMutationResponse>} 更新结果
   * @description 保存后下一次对话即使用新正文，无需重启服务
   */
  updateDoc = async (name: string, payload: AiSkillDocFormData): Promise<AiSkillDocMutationResponse> => {
    return this.put<AiSkillDocMutationResponse>(`/ai-skill-docs/${encodeURIComponent(name)}`, payload);
  };

  /**
   * 删除技能文档
   * @param {string} name - 技能名
   * @returns {Promise<AiSkillDocMutationResponse>} 删除结果
   * @description 删除后贾维斯不再注入该技能索引
   */
  deleteDoc = async (name: string): Promise<AiSkillDocMutationResponse> => {
    return this.del<AiSkillDocMutationResponse>(`/ai-skill-docs/${encodeURIComponent(name)}`);
  };

  /**
   * 手动重载技能快照
   * @returns {Promise<AiSkillDocMutationResponse>} 重载后的启用技能数量
   * @description 外部直连数据库改动后使用；管理页自身写入会自动刷新
   */
  reload = async (): Promise<AiSkillDocMutationResponse> => {
    return this.post<AiSkillDocMutationResponse>('/ai-skill-docs/reload');
  };
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建技能说明书服务实例的工厂函数
 * @description 提供 AiSkillDocService 类的实例，确保服务实例的一致性
 * @returns {AiSkillDocService} 服务实例
 */
export const createAiSkillDocService = (): AiSkillDocService => new AiSkillDocService();

/**
 * 默认导出的技能说明书服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createAiSkillDocService 工厂函数
 */
export default createAiSkillDocService();
