import { ref, type Ref } from 'vue';
import { defineStore } from 'pinia';
import { MOBILE_BREAKPOINT, NARROW_BREAKPOINT, TABLET_BREAKPOINT } from '@/constants/layout';

/**
 * 全局视口状态
 * @description 全站唯一的断点判定真源：Model、表单抽屉、auto-form、页内锚点等共用同一份状态，
 *   避免各组件分别注册 resize 监听、或把 768 硬编码在模板与 matchMedia 里。
 *   由 main.ts 在挂载前调用 start() 注册一次监听，应用卸载时无需手动 stop（与页面同生命周期）。
 */
export const useViewportStore = defineStore('viewport', () => {
  /**
   * 当前视口宽度
   * @type {Ref<number>}
   */
  const width: Ref<number> = ref(typeof window === 'undefined' ? MOBILE_BREAKPOINT + 1 : window.innerWidth);

  /**
   * 是否移动端（<= 768px）
   * @type {Ref<boolean>}
   */
  const isMobile: Ref<boolean> = ref(width.value <= MOBILE_BREAKPOINT);

  /**
   * 是否平板/中屏（769px ~ 900px）
   * @type {Ref<boolean>}
   */
  const isTablet: Ref<boolean> = ref(width.value > MOBILE_BREAKPOINT && width.value <= TABLET_BREAKPOINT);

  /**
   * 是否窄屏（<= 480px）
   * @type {Ref<boolean>}
   */
  const isNarrow: Ref<boolean> = ref(width.value <= NARROW_BREAKPOINT);

  /** 按当前窗口尺寸同步全部断点状态（resize / orientationchange 调用，重复调用幂等） */
  const sync = (): void => {
    width.value = window.innerWidth;
    isMobile.value = width.value <= MOBILE_BREAKPOINT;
    isTablet.value = width.value > MOBILE_BREAKPOINT && width.value <= TABLET_BREAKPOINT;
    isNarrow.value = width.value <= NARROW_BREAKPOINT;
  };

  /** 是否已注册全局监听，防止重复调用 start() 叠加事件 */
  let listening = false;

  /** 注册全局视口监听（main.ts 调用一次） */
  const start = (): void => {
    if (listening || typeof window === 'undefined') return;
    listening = true;
    sync();
    window.addEventListener('resize', sync, { passive: true });
    // iOS 旋转后 innerWidth 有时晚于 resize 事件更新，补一次同步
    window.addEventListener('orientationchange', sync);
  };

  /** 移除全局视口监听（供测试或热重载场景使用） */
  const stop = (): void => {
    if (!listening) return;
    listening = false;
    window.removeEventListener('resize', sync);
    window.removeEventListener('orientationchange', sync);
  };

  return { width, isMobile, isTablet, isNarrow, sync, start, stop };
});
