import { AI_PERSONA_KEY } from '@/types/ai-persona';
import { BaseService } from './base-service';
import type { AiPersonaResult, AiPersonaSaveResult } from '@/types/ai-persona';

// ==============================
// Service 类
// ==============================

/**
 * 贾维斯人设服务类
 * @description 复用系统配置接口读写 hp_env_config.AI_PERSONA（唯一真源，代码里无内置默认提示词），
 *   写库后后端会刷新内存快照，下一次对话立即生效，无需重启服务
 */
export class AiPersonaService extends BaseService {
  /**
   * 读取当前生效的完整提示词正文
   * @returns {Promise<AiPersonaResult>} 系统配置响应
   * @description 后端直接返回 hp_env_config.AI_PERSONA 的库值，不做任何回退
   */
  fetchPrompt = async (): Promise<AiPersonaResult> => {
    return this.get<AiPersonaResult>('/config');
  };

  /**
   * 保存完整提示词正文
   * @param {string} prompt - 页面编辑后的整段文本；不允许为空，后端会拒绝空值
   * @returns {Promise<AiPersonaSaveResult>} 保存结果响应
   * @description 多行文本强制走数据库配置表，不会写入 .env
   */
  savePrompt = async (prompt: string): Promise<AiPersonaSaveResult> => {
    return this.post<AiPersonaSaveResult>('/config', { updates: { [AI_PERSONA_KEY]: prompt } });
  };
}

// ==============================
// 工厂函数和默认导出
// ==============================

/**
 * 创建贾维斯人设服务实例的工厂函数
 * @description 提供 AiPersonaService 类的实例，确保服务实例的一致性
 * @returns {AiPersonaService} 贾维斯人设服务实例
 */
export const createAiPersonaService = (): AiPersonaService => new AiPersonaService();

/**
 * 默认导出的贾维斯人设服务实例
 * @description 为向后兼容性保留的默认导出，推荐使用 createAiPersonaService 工厂函数
 */
export default createAiPersonaService();
