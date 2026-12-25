import { ref } from 'vue';
import { defineStore } from 'pinia';
import { BootstrapService } from '@/services/bootstrap-service';
import { useStatusStore } from '@/stores/status';
import { useRulesStore } from '@/stores/rules';
import { usePlaygroundStore } from '@/stores/playground';
import { useTemplatesStore } from '@/stores/templates';
import { useWebhooksStore } from '@/stores/webhooks';
import { SYSTEM_STATUS_POLL_MS } from '@/constants/polling';
import type { LogSourceInfo } from '@/types/log';
import type { BootstrapData } from '@/types/bootstrap';

/** 各页面 only 白名单对应的在途聚合请求（模块级，不暴露为 Store 状态） */
const pagePromises = new Map<string, Promise<BootstrapData>>();

/**
 * 首屏聚合数据 Store 类
 * @description 一次请求拉取首屏状态、规则、日志与跨页共享字典，并分发到各业务 Store；
 *   页面专属数据块由 loadPage(only) 按需拉取
 */
export class BootstrapStore {
  /**
   * 日志来源列表
   * @type {Ref<LogSourceInfo[]>}
   * @description 聚合响应到达后写入，保留供兼容入口使用
   */
  logs = ref<LogSourceInfo[]>([]);

  /**
   * 聚合数据是否已就绪
   * @type {Ref<boolean>}
   * @description 为 true 时仪表盘不再重复请求规则
   */
  loaded = ref(false);

  /**
   * 聚合请求加载状态
   * @type {Ref<boolean>}
   * @description 供调用方展示加载态
   */
  loading = ref(false);

  /**
   * 在途聚合请求
   * @type {Promise<void> | null}
   * @description 多个入口并发调用时复用同一份结果
   */
  private loadPromise: Promise<void> | null = null;

  /**
   * 首屏聚合服务实例
   * @type {BootstrapService}
   * @description 用于请求 /api/bootstrap
   */
  private bootstrapService: BootstrapService = new BootstrapService();

  /**
   * 加载并分发首屏聚合数据
   * @returns {Promise<void>}
   * @description 路由守卫与登录成功后共用；聚合结果分发到状态、规则、表单模板、
   *   消息模板与 Webhook Store，成功后只启动状态轮询（统一 30s 周期），
   *   失败时降级为原有的两个状态请求，让各页面按旧路径兜底拉取
   */
  load = async (): Promise<void> => {
    if (this.loaded.value) {
      useStatusStore().startPolling();
      return;
    }
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = (async (): Promise<void> => {
      this.loading.value = true;
      const statusStore = useStatusStore();
      const rulesStore = useRulesStore();
      try {
        const { data } = await this.bootstrapService.fetchBootstrap();
        if (data.system) statusStore.hydrateSystem(data.system);
        if (data.webService) statusStore.hydrateWebService(data.webService);
        if (data.rules) rulesStore.hydrateRules(data.rules);
        // 跨页共享的表单字典与 Webhook 列表随首屏一次分发，后续页面命中各自 Store 缓存不再发请求
        if (data.playground) usePlaygroundStore().setTemplates(data.playground.data);
        if (data.templates) useTemplatesStore().hydrateConfig(data.templates);
        if (data.webhooks) useWebhooksStore().hydrateWebhooks(data.webhooks.webhooks);
        this.setLogs(data.logs ?? []);
        this.loaded.value = true;
        statusStore.startPolling();
      } catch {
        // 聚合接口不可用时降级：立即拉一次状态，仪表盘 init 会兜底拉规则
        this.loaded.value = false;
        statusStore.startPolling(SYSTEM_STATUS_POLL_MS, true);
      } finally {
        this.loading.value = false;
        this.loadPromise = null;
      }
    })();
    return this.loadPromise;
  };

  /**
   * 按数据块白名单加载页面首屏聚合数据
   * @param {string} only - 逗号分隔的数据块白名单，取自 constants/bootstrap.ts
   * @returns {Promise<BootstrapData>} 按权限裁剪后的数据块，请求失败时返回空对象
   * @description 同一白名单的并发调用复用在途 Promise；不缓存响应，重新进页面会拿到最新数据。
   *   空对象或缺失的数据块由调用方降级到原单接口
   */
  loadPage = async (only: string): Promise<BootstrapData> => {
    const pending = pagePromises.get(only);
    if (pending) return pending;
    const task = (async (): Promise<BootstrapData> => {
      try {
        const { data } = await this.bootstrapService.fetchPage(only);
        return data ?? {};
      } catch {
        return {};
      } finally {
        pagePromises.delete(only);
      }
    })();
    pagePromises.set(only, task);
    return task;
  };

  /**
   * 写入日志来源列表
   * @param {LogSourceInfo[]} logs - 按 hp_run_logs.source 聚合出的来源列表
   * @returns {void}
   * @description 写入聚合响应中的日志来源，避免切回首页时被旧快照覆盖
   */
  setLogs = (logs: LogSourceInfo[]): void => {
    this.logs.value = logs;
  };

  /**
   * 重置聚合数据
   * @returns {void}
   * @description 重新登录时清空缓存，强制按新身份重新拉取
   */
  reset = (): void => {
    this.loadPromise = null;
    this.loaded.value = false;
    this.logs.value = [];
    pagePromises.clear();
  };
}

/**
 * 创建首屏聚合 Store 实例的工厂函数
 * @description 将 BootstrapStore 类包装为 Pinia 可用的 Store
 */
export const useBootstrapStore = defineStore('bootstrap', () => {
  const store = new BootstrapStore();

  return {
    ...store,
  };
});
