import { onMounted, onBeforeUnmount, ref, type Ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { AiPersonaService } from '@/services/ai-persona-service';
import { AI_PERSONA_KEY } from '@/types/ai-persona';

/**
 * 贾维斯人设修改页面数据模型类
 * @description 一个完整文本字段代替代码里写死的全部静态提示词；正文由 hp_env_config.AI_PERSONA
 *   维护，保存后后端刷新内存快照，下一次对话即时生效。运行时动态段（工具清单 / 技能索引 /
 *   长期记忆）由后端按会话追加，不在本页编辑
 */
export class AiPersonaModel extends BaseModel {
  // ==============================
  // 依赖注入（service、store）
  // ==============================

  /**
   * 贾维斯人设服务实例
   * @type {AiPersonaService}
   * @description 复用 /api/config 读写人设正文的唯一入口
   */
  service: AiPersonaService = new AiPersonaService();

  // ==============================
  // 状态变量（ref）
  // ==============================

  /**
   * 编辑器中的完整提示词正文
   * @type {Ref<string>}
   * @description 与 markdown-editor 双向绑定；加载或恢复默认时整体替换
   */
  promptBody: Ref<string> = ref('');

  /**
   * 保存请求进行中
   * @type {Ref<boolean>}
   * @description 防止重复提交
   */
  saving: Ref<boolean> = ref(false);

  // ==============================
  // 公共方法
  // ==============================

  /**
   * 加载当前生效的提示词正文
   * @description 后端在配置留空时返回内置默认全文，因此页面打开即可看到实际生效内容
   */
  loadPrompt = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      const res = await this.service.fetchPrompt();
      this.promptBody.value = res.data.config[AI_PERSONA_KEY] ?? '';
    } catch {
      MessagePlugin.error(this.localeStore.t.common.operationFailedRetry);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 提交正文并重新加载
   * @param {string} text - 待写入的完整正文；空串表示恢复内置默认提示词
   * @description 保存成功后重新拉取，确保页面展示的是后端实际生效的文本
   */
  private submitPrompt = async (text: string): Promise<void> => {
    this.saving.value = true;
    try {
      await this.service.savePrompt(text);
      MessagePlugin.success(this.localeStore.t.common.saveSuccess);
      await this.loadPrompt();
    } catch {
      MessagePlugin.error(this.localeStore.t.common.saveFailed);
    } finally {
      this.saving.value = false;
    }
  };

  /**
   * 保存编辑器中的正文
   */
  savePrompt = async (): Promise<void> => {
    await this.submitPrompt(this.promptBody.value);
  };

  /**
   * 恢复内置默认提示词
   * @description 提交空串，后端快照回退到默认全文；下次加载会显示默认内容
   */
  resetToDefault = async (): Promise<void> => {
    await this.submitPrompt('');
  };

  // ==============================
  // 生命周期
  // ==============================

  /** 页面挂载时加载当前生效的提示词正文 */
  mounted = (): void => {
    void this.loadPrompt();
  };

  /** 页面卸载钩子（本页无定时器，保留以对齐 BaseModel 生命周期约定） */
  beforeUnmount = (): void => {};
}

/**
 * Composition API 包装函数
 * @description 将 AiPersonaModel 类包装为 Composition API 可用的函数
 */
export const useAiPersonaModel = () => {
  const model = new AiPersonaModel();
  onMounted(() => model.mounted());
  onBeforeUnmount(() => model.beforeUnmount());
  return {
    ...model,
  };
};
