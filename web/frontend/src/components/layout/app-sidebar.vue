<template>
  <!-- 移动端遮罩层 -->
  <div
    v-if="isMobile && sidebarOpen"
    class="sidebar-overlay"
    @click="emit('close')"
  />

  <!-- 侧边栏 -->
  <t-aside
    class="sidebar"
    :class="{ 'sidebar--mobile-open': isMobile && sidebarOpen, 'sidebar--mobile-hidden': isMobile && !sidebarOpen }"
    :style="isMobile ? {} : { width: collapsed ? '68px' : '244px' }"
  >
    <div class="sidebar-inner">
      <!-- 品牌区：米色纸感底 + 金色描线铃铛 + HELPER 字标 + 定位语 -->
      <div class="sidebar-logo">
        <div class="logo-icon">
          <t-icon name="notification" size="20px" />
        </div>
        <transition name="fade">
          <div v-if="!isMobile ? !collapsed : true" class="logo-brand">
            <span class="logo-text" :title="t.sidebar.appName">{{ t.brand.wordmark }}</span>
            <span class="logo-tagline">{{ t.brand.tagline }}</span>
          </div>
        </transition>
        <!-- 移动端关闭按钮 -->
        <t-button
          v-if="isMobile"
          variant="text"
          class="sidebar-close-btn app-icon-btn app-icon-btn--xs"
          :aria-label="t.common.close"
          @click="emit('close')"
        >
          <template #icon><t-icon name="close" size="16px" /></template>
        </t-button>
      </div>

      <!-- 导航菜单 -->
      <nav class="sidebar-nav">
        <template v-for="group in menuGroups" :key="group.group">
          <!-- === 折叠状态：分隔线 + tooltip 图标 === -->
          <template v-if="!isMobile && collapsed">
            <div class="nav-group-divider" />
            <template v-for="item in group.items" :key="item.value">
              <t-tooltip :content="isForbidden ? t.sidebar.forbiddenTip : item.label" placement="right">
                <!-- pointer-events wrapper：确保 forbidden 状态下 tooltip 仍可触发 -->
                <div style="pointer-events: auto;">
                  <div
                    class="nav-item collapsed"
                    :class="{ active: activeRoute === item.value, 'nav-item--disabled': webRestarting || isForbidden }"
                    @click="emit('menu-change', item.value)"
                  >
                    <div class="nav-icon">
                      <t-icon :name="item.icon" size="17px" />
                    </div>
                  </div>
                </div>
              </t-tooltip>
            </template>
          </template>

          <!-- === 展开状态：可折叠分组 === -->
          <template v-else>
            <!-- 分组标题（点击折叠/展开） -->
            <div
              class="nav-group-header"
              :class="{
                'nav-group-header--collapsed': collapsedGroups.has(group.group),
                'nav-group-header--active': activeGroup === group.group,
                'nav-group-header--disabled': isForbidden,
              }"
              @click="!isForbidden && toggleGroup(group.group)"
            >
              <t-icon :name="group.icon" size="15px" class="nav-group-icon" />
              <span class="nav-group-label">{{ group.group }}</span>
              <t-icon
                name="chevron-down"
                size="14px"
                class="nav-group-arrow"
                :class="{ 'nav-group-arrow--collapsed': collapsedGroups.has(group.group) }"
              />
            </div>

            <!-- 分组内容（带过渡动画） -->
            <div
              class="nav-group-body"
              :class="{ 'nav-group-body--collapsed': collapsedGroups.has(group.group) }"
            >
              <div
                v-for="item in group.items"
                :key="item.value"
                class="nav-item"
                :class="{ active: activeRoute === item.value, 'nav-item--disabled': webRestarting || isForbidden }"
                @click="emit('menu-change', item.value)"
              >
                <div class="nav-icon">
                  <t-icon :name="item.icon" size="17px" />
                </div>
                <span class="nav-label">{{ item.label }}</span>
                <div v-if="activeRoute === item.value" class="nav-active-bar" />
              </div>
            </div>
          </template>
        </template>
      </nav>

      <!-- 底部折叠按钮（仅桌面端显示） -->
      <div v-if="!isMobile" class="sidebar-footer">
        <t-button
          variant="text"
          class="collapse-btn app-collapse-btn"
          @click="emit('toggle-collapsed')"
        >
          <template #icon><t-icon :name="collapsed ? 'chevron-right' : 'chevron-left'" size="15px" /></template>
        </t-button>
      </div>
    </div>
  </t-aside>
</template>

<script setup lang="ts">
import { reactive, computed } from 'vue';
import type { MenuItem, MenuGroup } from '@/types/home';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 翻译函数 - 侧边栏部分（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 是否为移动端状态（决定是否采用抽屉式侧边栏） */
  isMobile: boolean;
  /** 移动端侧边栏是否处于展开状态 */
  sidebarOpen: boolean;
  /** 桌面端是否折叠（展示迷你导航） */
  collapsed: boolean;
  /** 菜单项扯平列表（供 activeRoute 查找当前项使用） */
  menuItems: MenuItem[];
  /** 菜单分组定义（渲染分组标题 + 子项） */
  menuGroups: MenuGroup[];
  /** 当前激活路由 name */
  activeRoute: string;
  /** Web 服务重启中（重启期间禁用菜单项点击） */
  webRestarting: boolean;
  /** 当前是否处于无权限页面，true 时所有导航项禁用且显示 tooltip 提示 */
  isForbidden: boolean;
}>();

/** 当前激活路由所属的分组名称 */
const activeGroup = computed(() => {
  for (const group of props.menuGroups) {
    if (group.items.some((item) => item.value === props.activeRoute)) {
      return group.group;
    }
  }
  return '';


});

const emit = defineEmits<{
  /** 关闭侧边栏（移动端点击遮罩 / 关闭按钮） */
  (e: 'close'): void;
  /** 切换桌面端折叠/展开状态 */
  (e: 'toggle-collapsed'): void;
  /** 选中某个菜单项，参数为菜单 value（路由 name） */
  (e: 'menu-change', value: string): void;
}>();
/** 已折叠的分组名称集合 */
const collapsedGroups = reactive(new Set<string>());

/** 切换分组展开/折叠 */
const toggleGroup = (group: string) => {
  if (collapsedGroups.has(group)) {
    collapsedGroups.delete(group);
  } else {
    collapsedGroups.add(group);
  }
};
</script>

<style scoped>
@import "@/styles/components/layout/app-sidebar.css";
</style>
