<template>
  <!--
    快捷示例 chips 行：常驻显示在输入框上方
    -----------------------------------------------------------------
    设计要点（v2 产品视角调整）：
    1) 去卡片化：本组件本质是「输入框的预输入提示」，而非独立功能区。
       去掉外层卡片底色 / 边框 / 阴影后，整体重量降到「标签云」级别，
       与下方输入框形成「母子关系」而非两块割裂的兄弟控件。
    2) 引导前缀：左侧常驻一个不滚动的 "✨ 试试" 小标签，
       告诉用户这些文字的含义是「建议你试试」，避免被误认为系统状态。
    3) chip 视觉降级：默认胶囊形 + 浅灰背景 + 无边框，
       hover 才用品牌色（accent-green）高亮，引导点击但不抢视觉。
    4) 常驻细滚动条 + 鼠标纵向滚轮映射为横向滚动 + 触控板原生横滑，
       保证桌面端也能看到后面的 chips；两侧渐变遮罩按滚动位置分别显隐，
       颜色用抽屉底色（--ai-chat-surface / --bg-primary）与抽屉无缝融合。
    5) 示例问题仍走 emit('select-example', text)；「联系人工客服」是独立动作，
       emit('contact-support') 由抽屉收起后跳转消息中心，不往 AI 会话里塞任何内容。
    -----------------------------------------------------------------
  -->
  <div class="ai-chat-quick-examples">
    <!--
      左侧引导前缀：固定不滚动，给整行 chips 提供语义。
      使用 t-icon 而不是 emoji 避免不同平台显示差异。
    -->
    <div class="ai-chat-quick-examples__hint" aria-hidden="true">
      <t-icon name="lightbulb" size="14px" />
      <span class="ai-chat-quick-examples__hint-text">{{ t.aiChat.quickExamplesHint }}</span>
    </div>

    <!--
      .__viewport 负责把宽度收缩到抽屉内（min-width: 0），
      内层 .__scroll 才因此真正产生横向滚动；遮罩放在 viewport 上，
      滚动时固定在两端，不会跟着 chips 一起被卷走。
    -->
    <div class="ai-chat-quick-examples__viewport">
      <div
        ref="scrollEl"
        class="ai-chat-quick-examples__scroll"
        role="list"
        @scroll.passive="checkOverflow"
        @wheel="onWheel"
      >
        <button
          v-if="showSupport"
          type="button"
          class="ai-chat-quick-examples__chip ai-chat-quick-examples__chip--support"
          role="listitem"
          :disabled="streaming"
          :title="t.aiChat.humanSupport"
          @click="emit('contact-support')"
        >
          <t-icon name="service" size="13px" />
          {{ t.aiChat.humanSupport }}
        </button>
        <button
          v-for="(ex, i) in examples"
          :key="i"
          type="button"
          class="ai-chat-quick-examples__chip"
          :class="{ 'is-context': i === contextIndex }"
          role="listitem"
          :disabled="streaming"
          :title="ex"
          @click="emit('select-example', ex)"
        >
          {{ ex }}
        </button>
      </div>

      <!-- 两侧渐变提示"还有内容"，只在对应方向还能滚动时出现 -->
      <span
        v-if="canScrollLeft"
        class="ai-chat-quick-examples__fade ai-chat-quick-examples__fade--left"
        aria-hidden="true"
      />
      <span
        v-if="canScrollRight"
        class="ai-chat-quick-examples__fade ai-chat-quick-examples__fade--right"
        aria-hidden="true"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, nextTick, watch } from 'vue';
import type { Locale } from '@/types/locale';

const props = withDefaults(defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 示例问题列表（由 model.welcomeExamples 提供） */
  examples: string[];
  /** 首个与当前页面相关的示例下标，-1 表示无匹配 */
  contextIndex?: number;
  /** 是否展示「联系人工客服」入口（客服坐席账号隐藏） */
  showSupport?: boolean;
  /** 是否正在流式响应中，用于禁止点击 */
  streaming: boolean;
}>(), { contextIndex: -1, showSupport: true });

const emit = defineEmits<{
  /** 选中某条示例问题，参数为问题文本；父组件接到后执行 sendExample */
  (e: 'select-example', text: string): void;
  /** 联系人工客服：父层收起抽屉并跳转消息中心，不进入 AI 会话 */
  (e: 'contact-support'): void;
}>();

// ============================================================
// 滚动状态：按 scrollLeft 分别判断左右是否还有内容，
// 只在对应方向显示渐变遮罩，滚到尽头后遮罩自动消失。
// ============================================================
const scrollEl = ref<HTMLElement | null>(null);
const canScrollLeft = ref(false);
const canScrollRight = ref(false);

/** 刷新两侧遮罩状态。+1 是为了避开亚像素抖动。 */
function checkOverflow() {
  const el = scrollEl.value;
  if (!el) return;
  const max = el.scrollWidth - el.clientWidth;
  canScrollLeft.value = el.scrollLeft > 1;
  canScrollRight.value = max > 1 && el.scrollLeft < max - 1;
}

/**
 * 把桌面鼠标的纵向滚轮映射为横向滚动
 * @param {WheelEvent} event - 滚轮事件
 * @returns {void}
 * @description 触控板自带 deltaX，交给浏览器原生处理；滚到两端后不再拦截事件，
 *   避免鼠标停在这行时把页面的纵向滚动一并锁死。
 */
function onWheel(event: WheelEvent) {
  const el = scrollEl.value;
  if (!el || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
  const max = el.scrollWidth - el.clientWidth;
  if (max <= 1) return;
  const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
  const next = Math.min(max, Math.max(0, el.scrollLeft + delta));
  if (next === el.scrollLeft) return;
  el.scrollLeft = next;
  // 立即刷新遮罩，不依赖浏览器派发 scroll 事件的时机（后台标签页可能被节流）
  checkOverflow();
  event.preventDefault();
}

let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  checkOverflow();
  // 用 ResizeObserver 监听抽屉宽度变化（用户拖动 / 折叠侧栏）
  if (typeof ResizeObserver !== 'undefined' && scrollEl.value) {
    resizeObserver = new ResizeObserver(() => checkOverflow());
    resizeObserver.observe(scrollEl.value);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
});

// 示例列表变化（i18n 切换）后重新计算
watch(
  () => props.examples,
  () => nextTick(checkOverflow),
  { deep: true },
);
</script>

<style scoped>
@import "@/styles/components/ai-chat/chat-quick-examples.css";
</style>
