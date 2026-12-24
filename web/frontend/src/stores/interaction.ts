import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { defineStore } from 'pinia';

/**
 * 全局交互遮罩状态
 * @description 统计在途的交互型请求，驱动覆盖整个视口的全屏遮罩；
 *   交互期间整页不可点击，避免并发操作引发状态冲突。计数方式保证并发请求全部结束才解除。
 */
export const useInteractionStore = defineStore('interaction', () => {
  /**
   * 在途交互请求数
   * @type {Ref<number>}
   */
  const pending: Ref<number> = ref(0);

  /**
   * 是否有交互正在进行
   * @type {ComputedRef<boolean>}
   */
  const busy: ComputedRef<boolean> = computed(() => pending.value > 0);

  /** 交互开始，累加在途计数 */
  const begin = (): void => {
    pending.value += 1;
  };

  /** 交互结束，释放计数（下限 0 兜底，防止重复释放把计数打负） */
  const end = (): void => {
    pending.value = Math.max(0, pending.value - 1);
  };

  return { pending, busy, begin, end };
});
