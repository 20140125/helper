<template>
  <t-header class="topbar">
    <div class="topbar-left">
      <!-- 移动端汉堡菜单按钮 -->
      <t-button
        v-if="isMobile"
        variant="text"
        class="menu-btn app-icon-btn app-icon-btn--bordered"
        @click="emit('open-sidebar')"
      >
        <template #icon><t-icon name="view-list" size="18px" /></template>
      </t-button>
      <div class="breadcrumb">
        <t-icon v-if="!isMobile" name="home" size="13px" style="color: var(--text-muted);" />
        <span v-if="!isMobile" class="breadcrumb-sep">/</span>
        <span v-if="!isMobile && currentPageGroup" class="breadcrumb-parent">{{ currentPageGroup }}</span>
        <span v-if="!isMobile && currentPageGroup" class="breadcrumb-sep">/</span>
        <span class="breadcrumb-current">{{ currentPageTitle }}</span>
      </div>
    </div>
    <div class="topbar-right">
      <!-- 站内未读已包含聊天未读（chatUnread 是 unread 的子集），相加会重复计数 -->
      <t-badge :count="realtimeStore.unread" :offset="[-4, 2]" size="small">
        <t-button
          variant="text"
          class="app-icon-btn app-icon-btn--bordered"
          :title="t.messages.pageTitle"
          @click="goMessages"
        >
          <template #icon><t-icon name="chat" size="18px" /></template>
        </t-button>
      </t-badge>
      <div
        class="status-badge"
        :class="statusStore.daemonRunning ? 'status-running' : 'status-stopped'"
      >
        <span class="status-dot" />
        <span class="status-text">{{ statusStore.daemonRunning ? t.topbar.daemonRunning : t.topbar.daemonStopped }}</span>
      </div>
      <!-- 主题选择器 -->
      <div class="theme-selector" ref="themeSelectorRef">
        <t-button
          variant="text"
          class="theme-selector-btn app-pill-btn app-pill-btn--lg"
          ref="themeBtnRef"
          :title="t.common.switchTheme"
          @click="toggleThemeMenu"
        >
          <span class="theme-preview-dot" :style="{ background: currentThemePreview }" />
          <span v-if="!isMobile" class="theme-label">{{ currentThemeLabel }}</span>
          <t-icon :name="themeMenuOpen ? 'chevron-up' : 'chevron-down'" size="12px" />
        </t-button>
      </div>

      <!-- 下拉菜单 teleport 到 body，避免被 overflow:hidden 裁剪 -->
      <teleport to="body">
        <transition name="theme-menu">
          <div
            v-if="themeMenuOpen"
            ref="themeMenuRef"
            class="theme-menu"
            :style="menuPosition"
          >
            <template v-for="style in themeStyles" :key="style.id">
              <!-- 非自定义主题：普通选项 -->
              <div
                v-if="style.id !== 'custom'"
                class="theme-menu-item"
                :class="{ active: currentStyleId === style.id }"
                @click="selectTheme(style.id)"
              >
                <span class="theme-menu-dot" :style="{ background: style.preview }" />
                <span class="theme-menu-icon">{{ style.icon }}</span>
                <span class="theme-menu-label flex-1">{{ style.label }}</span>
                <t-icon v-if="currentStyleId === style.id" name="check" size="14px" class="theme-menu-check" />
              </div>
              <!-- 自定义主题：合并颜色选择器 -->
              <label
                v-else
                class="theme-menu-item theme-menu-custom-item"
                :class="{ active: currentStyleId === 'custom' }"
                @click.self="selectTheme('custom')"
              >
                <span class="theme-menu-dot" :style="{ background: accentPrimary }" />
                <span class="theme-menu-icon">{{ style.icon }}</span>
                <span class="theme-menu-label flex-1">{{ style.label }}</span>
                <t-icon v-if="currentStyleId === 'custom'" name="check" size="14px" class="theme-menu-check" />
                <input
                  ref="colorPickerRef"
                  type="color"
                  class="color-picker-input"
                  :value="accentPrimary"
                  @change="emit('color-change', $event)"
                />
              </label>
            </template>

            <div v-if="isAutoTheme" class="theme-menu-auto">
              <div class="auto-title">{{ t.topbar.autoThemeTimeTitle }}</div>
              <label class="auto-time-row">
                <span>{{ t.topbar.lightMode }}</span>
                <input
                  type="time"
                  class="auto-time-input"
                  :value="lightTime"
                  @change="handleLightTimeChange"
                >
              </label>
              <label class="auto-time-row">
                <span>{{ t.topbar.darkMode }}</span>
                <input
                  type="time"
                  class="auto-time-input"
                  :value="darkTime"
                  @change="handleDarkTimeChange"
                >
              </label>
            </div>

            <!-- 系统背景图遮挡层不透明度：按用户保存，仅设置过背景图时显示 -->
            <div v-if="background.url" class="theme-menu-surface">
              <div class="surface-title">
                <span>{{ t.topbar.backgroundSurfaceOpacity }}</span>
                <span class="surface-value">{{ appearance.surfaceOpacity }}%</span>
              </div>
              <input
                type="range"
                class="surface-slider"
                :min="USER_APPEARANCE_SURFACE_OPACITY_MIN"
                :max="USER_APPEARANCE_SURFACE_OPACITY_MAX"
                step="1"
                :value="appearance.surfaceOpacity"
                @input="handleSurfaceOpacityInput"
                @change="handleSurfaceOpacityChange"
              >
              <div class="surface-hint">{{ t.topbar.backgroundSurfaceOpacityHint }}</div>
            </div>
          </div>
        </transition>
      </teleport>

      <!-- 亮/暗模式切换 -->
      <div class="theme-mode-toggle">
        <t-button
          variant="text"
          class="theme-mode-btn app-mode-btn"
          :class="{ 'app-mode-btn--active': isAutoTheme }"
          :title="t.topbar.autoTheme"
          :aria-label="t.topbar.autoTheme"
          @click="emit('auto-toggle', $event)"
        >
          <template #icon><t-icon name="time" size="14px" /></template>
        </t-button>
        <t-button
          variant="text"
          class="theme-mode-btn app-mode-btn"
          :class="{ 'app-mode-btn--active': isCurrentThemeLight }"
          :title="t.topbar.lightMode"
          :aria-label="t.topbar.lightMode"
          @click="!isCurrentThemeLight && emit('color-mode-toggle', $event)"
        >
          <template #icon><t-icon name="sunny" size="14px" /></template>
        </t-button>
        <t-button
          variant="text"
          class="theme-mode-btn app-mode-btn"
          :class="{ 'app-mode-btn--active': !isCurrentThemeLight }"
          :title="t.topbar.darkMode"
          :aria-label="t.topbar.darkMode"
          @click="isCurrentThemeLight && emit('color-mode-toggle', $event)"
        >
          <template #icon><t-icon name="moon" size="14px" /></template>
        </t-button>
      </div>

      <!-- 语言切换 -->
      <t-tooltip :content="t.topbar.switchLang" placement="bottom">
        <t-button
          variant="text"
          class="lang-btn app-icon-btn app-icon-btn--bordered"
          :aria-label="t.topbar.switchLang"
          @click="emit('lang-toggle')"
        >
          <template #icon><span class="lang-btn__emoji">🌐</span></template>
        </t-button>
      </t-tooltip>

      <!-- 退出登录 -->
      <t-tooltip :content="t.topbar.logout" placement="bottom">
        <t-button
          variant="text"
          class="logout-btn app-icon-btn app-icon-btn--bordered app-icon-btn--danger"
          :aria-label="t.topbar.logout"
          @click="emit('logout')"
        >
          <template #icon><t-icon name="poweroff" size="14px" /></template>
        </t-button>
      </t-tooltip>
    </div>
  </t-header>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { useStatusStore } from '@/stores/status';
import { useAppBackgroundStore } from '@/stores/app-background';
import { useUserAppearanceStore } from '@/stores/user-appearance';
import { getThemeStyles } from '@/constants/theme';
import {
  USER_APPEARANCE_SURFACE_OPACITY_MAX,
  USER_APPEARANCE_SURFACE_OPACITY_MIN,
} from '@/constants/user-appearance';
import type { Locale } from '@/types/locale';
import type { ThemeStyle } from '@/types/theme';
import { useRouter } from 'vue-router';
import { useRealtimeStore } from '@/stores/realtime';

const statusStore = useStatusStore();
/** 全局系统背景状态，用于判断遮挡层设置项是否需要显示 */
const background = useAppBackgroundStore();
/** 按用户的遮挡层不透明度状态 */
const appearance = useUserAppearanceStore();
const router = useRouter();
/** 全局长连接状态，用于顶栏未读红点 */
const realtimeStore = useRealtimeStore();
/** 跳转消息中心 */
/**
 * 顶栏消息入口：未读全部来自聊天时直达「用户沟通」，避免落在收件箱后还要再点一次
 * @returns {void}
 */
const goMessages = (): void => {
  const tab = realtimeStore.chatUnread > 0 && realtimeStore.unread === realtimeStore.chatUnread
    ? 'chat' : 'inbox';
  void router.push({ path: '/messages', query: { tab } });
};

const props = defineProps<{
  /** i18n 完整文案对象（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 是否为移动端状态（控制背饰、面包屑、主题文案是否隐藏等） */
  isMobile: boolean;
  /** 当前页面标题（渲染面包屑末端） */
  currentPageTitle: string;
  /** 当前页面所属的上级菜单分组名（面包屑中间层级，空则不显示） */
  currentPageGroup: string;
  /** 当前主色（变量 --accent-primary，用于颜色选择器默认值） */
  accentPrimary: string;
  /** 当前是否为亮色主题 */
  isCurrentThemeLight: boolean;
  /** 当前主题风格 id（用于高亮下拉选中项） */
  currentStyleId: ThemeStyle;
  /** 当前主题名称（高亮显示于主题选择器按钮上） */
  currentThemeLabel: string;
  /** 当前主题预览色（圆点颜色，高亮按钮上） */
  currentThemePreview: string;
  /** 是否启用按时间自动切换亮暗主题 */
  isAutoTheme: boolean;
  /** 自动切到亮色的时间（HH:mm） */
  lightTime: string;
  /** 自动切到暗色的时间（HH:mm） */
  darkTime: string;
}>();

// 主题风格列表：getThemeStyles 内部读取当前语言，用 computed 保证切换语言后菜单标签同步更新
const themeStyles = computed(() => getThemeStyles());

const colorPickerRef = ref<HTMLInputElement | null>(null);
const themeSelectorRef = ref<HTMLDivElement | null>(null);
// 注意：t-button 上的 ref 拿到的是组件实例（ComponentPublicInstance），
// 需要通过 $el 取到真实根 DOM；这里联合「DOM 元素」与「带 $el 的组件实例」两种情况。
const themeBtnRef = ref<HTMLElement | { $el?: HTMLElement } | null>(null);
const themeMenuRef = ref<HTMLDivElement | null>(null);
const themeMenuOpen = ref(false);

/** 从 ref 中安全取出根 DOM 元素，兼容原生元素和组件实例 */
const resolveBtnEl = (): HTMLElement | null => {
  const r = themeBtnRef.value as HTMLElement | { $el?: HTMLElement } | null;
  if (!r) return null;
  if (r instanceof HTMLElement) return r;
  return (r as { $el?: HTMLElement }).$el ?? null;
};

/** 动态计算菜单位置，使其跟随按钮 */
const menuPosition = computed(() => {
  // 依赖 themeMenuOpen，确保打开时重新计算（避免首屏 0,0 缓存）
  if (!themeMenuOpen.value) return {};
  const el = resolveBtnEl();
  if (!el) return {};
  const rect = el.getBoundingClientRect();
  return {
    position: 'fixed' as const,
    top: `${rect.bottom + 6}px`,
    right: `${window.innerWidth - rect.right}px`,
  };
});

const toggleThemeMenu = () => {
  themeMenuOpen.value = !themeMenuOpen.value;
};

const selectTheme = (id: ThemeStyle) => {
  emit('theme-change', id);
  if (id !== 'custom') {
    themeMenuOpen.value = false;
  }
};

/** 点击外部关闭下拉菜单（同时排除按钮和菜单区域） */
const handleClickOutside = (event: MouseEvent) => {
  const target = event.target as Node;
  const inSelector = themeSelectorRef.value?.contains(target);
  const inMenu = themeMenuRef.value?.contains(target);
  if (!inSelector && !inMenu) {
    themeMenuOpen.value = false;
  }
};

onMounted(() => {
  document.addEventListener('click', handleClickOutside);
  // 顶栏只在登录后渲染，此处读取当前用户保存在数据库中的遮挡层不透明度
  void appearance.load();
});

onBeforeUnmount(() => {
  document.removeEventListener('click', handleClickOutside);
});

const emit = defineEmits<{
  /** 点击汉堡菜单打开侧边栏（移动端） */
  (e: 'open-sidebar'): void;
  /** 颜色选择器选色事件（自定义主题调色） */
  (e: 'color-change', event: Event): void;
  /** 切换亮/暗色模式 */
  (e: 'color-mode-toggle', event: MouseEvent): void;
  /** 开启/关闭按时间自动切换主题 */
  (e: 'auto-toggle', event: MouseEvent): void;
  /** 修改自动切换时间 */
  (e: 'auto-time-change', times: { lightTime: string; darkTime: string }): void;
  /** 选择主题风格，参数为主题 id */
  (e: 'theme-change', id: ThemeStyle): void;
  /** 退出登录 */
  (e: 'logout'): void;
  /** 切换语言 */
  (e: 'lang-toggle'): void;
}>();

/**
 * 处理亮色时间变更
 * @param {Event} event - input 变更事件
 */
const handleLightTimeChange = (event: Event): void => {
  const value = (event.target as HTMLInputElement).value;
  emit('auto-time-change', { lightTime: value, darkTime: props.darkTime });
};

/**
 * 处理暗色时间变更
 * @param {Event} event - input 变更事件
 */
const handleDarkTimeChange = (event: Event): void => {
  const value = (event.target as HTMLInputElement).value;
  emit('auto-time-change', { lightTime: props.lightTime, darkTime: value });
};

/**
 * 拖动滑杆时即时预览遮挡层不透明度
 * @param {Event} event - input 事件
 * @returns {void} 无返回值
 * @description 只更新本地 CSS 变量，不写库，避免拖动过程中频繁请求
 */
const handleSurfaceOpacityInput = (event: Event): void => {
  appearance.setSurfaceOpacity(Number((event.target as HTMLInputElement).value));
};

/**
 * 松开滑杆后按用户持久化遮挡层不透明度
 * @returns {void} 无返回值
 * @description change 事件在释放滑杆时触发，一次拖动只发一次 PUT
 */
const handleSurfaceOpacityChange = (): void => {
  void appearance.save();
};

defineExpose({ colorPickerRef });
</script>

<style scoped>
@import "@/styles/components/layout/app-topbar-scoped.css";
</style>

<!-- 非 scoped 样式：Teleport 到 body 的下拉菜单 -->
<style>
@import "@/styles/components/layout/app-topbar-global.css";
</style>
