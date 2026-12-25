/**
 * 高德地图选点配置全局状态
 * @description 跨组件共享 /api/skill-map/amap-config 结果；同一页面多个 map-picker 挂载时复用同一份配置与在途请求
 */
import { ref } from 'vue';
import { defineStore } from 'pinia';
import skillMapService from '@/services/skill-map-service';
import type { AmapJsConfig } from '@/types/skill-map';

export const useSkillMapStore = defineStore('skill-map', () => {
  /** 高德 JS API 配置，null 表示尚未加载成功 */
  const config = ref<AmapJsConfig | null>(null);
  /** 在途配置请求，多个组件并发挂载时复用 */
  let loadPromise: Promise<void> | null = null;

  /**
   * 加载高德地图选点配置
   * @returns {Promise<void>} 配置就绪（或请求失败）后完成
   * @description 命中缓存直接返回，有在途请求则复用同一个 Promise；失败时清空缓存，允许下次挂载重试
   */
  const load = async (): Promise<void> => {
    if (config.value) return;
    if (loadPromise) return loadPromise;
    loadPromise = (async (): Promise<void> => {
      try {
        const res = await skillMapService.fetchAmapConfig();
        if (res.code === 0 && res.data) config.value = res.data;
      } catch {
        // 拉取失败不阻断表单：保持纯输入可用
      } finally {
        loadPromise = null;
      }
    })();
    return loadPromise;
  };

  /**
   * 写入聚合接口返回的高德配置
   * @param {AmapJsConfig} amapConfig - 高德 JS API 配置
   * @returns {void}
   * @description 供 /api/bootstrap 的 amapConfig 数据块复用；写入后组件 load() 命中缓存，不再重复请求
   */
  const hydrate = (amapConfig: AmapJsConfig): void => {
    config.value = amapConfig;
  };

  /**
   * 清空配置缓存
   * @returns {void} 无返回值
   * @description 配置页保存高德相关配置后调用，下次挂载选点组件时重新拉取最新 Key
   */
  const reset = (): void => {
    loadPromise = null;
    config.value = null;
  };

  return { config, load, hydrate, reset };
});
