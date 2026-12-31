import { createRouter, createWebHistory } from 'vue-router';
import Dashboard from '@/views/dashboard.vue';
import Config from '@/views/config.vue';
import Logs from '@/views/logs.vue';
import Rules from '@/views/rules.vue';
import RbacRoles from '@/views/rbac-roles.vue';
import RbacUsers from '@/views/rbac-users.vue';
import RbacPermissions from '@/views/rbac-permissions.vue';
import AutoFormPlayground from '@/views/auto-form-playground.vue';
import MessageTemplates from '@/views/message-templates.vue';
import ApiManagement from '@/views/api-management.vue';
import ApiCategories from '@/views/api-categories.vue';
import Greetings from '@/views/greetings.vue';
import ReminderQuotes from '@/views/reminder-quotes.vue';
import Approvals from '@/views/approvals.vue';
import PermissionRequests from '@/views/permission-requests.vue';
import AiCost from '@/views/ai-cost.vue';
import AiChatAdmin from '@/views/ai-chat-admin.vue';
import AiModels from '@/views/ai-models.vue';
import Knowledge from '@/views/knowledge.vue';
import AiChatShare from '@/views/ai-chat-share.vue';
import SkillStore from '@/views/skill-store.vue';
import AiMemory from '@/views/ai-memory.vue';
import AiPersona from '@/views/ai-persona.vue';
import Messages from '@/views/messages.vue';
import Database from '@/views/database.vue';
import I18nMessages from '@/views/i18n-messages.vue';
import ExternalData from '@/views/external-data.vue';
import AmapGeocode from '@/views/amap-geocode.vue';
import NavigationAdmin from '@/views/navigation-admin.vue';
import Forbidden from '@/views/forbidden.vue';
import { useAuthStore } from '@/stores/auth';
import { useBootstrapStore } from '@/stores/bootstrap';
import { useNavigationStore } from '@/stores/navigation';
import { usePermissionStore } from '@/stores/permission';
import type { Permission } from '@/types/permission';

export interface RouteMeta {
  label: string;
  icon?: string;
  /** 是否在侧边栏菜单中显示 */
  inMenu?: boolean;
  /** 侧边栏菜单分组名称（同名路由会归入同一分组） */
  menuGroup?: string;
}

// 扩展 vue-router 的 RouteMeta 类型，使 to.meta 自动包含自定义字段
// 访问权限与超管标记不再写在路由上：由 /api/navigation 下发的 routeRules 提供（hp_nav_items 为唯一真源）
declare module 'vue-router' {
  interface RouteMeta {
    label?: string;
    icon?: string;
    inMenu?: boolean;
    menuGroup?: string;
  }
}

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      redirect: '/dashboard',
    },
    // ---- 概览 ----
    {
      path: '/dashboard',
      name: 'dashboard',
      component: Dashboard,
      meta: { label: 'menu.dashboard', icon: 'dashboard', inMenu: true, menuGroup: 'overview' } satisfies RouteMeta,
    },
    // ---- 功能管理 ----
    // 注：以下路由贾维斯已能全闭环操作（query_* / manage_*），菜单入口收起，
    //     仅保留直连 URL 与仪表盘跳转的兜底，后续确认无依赖再整体删除
    {
      path: '/rules',
      name: 'rules',
      component: Rules,
      meta: { label: 'menu.rules', icon: 'filter', inMenu: false, menuGroup: 'features' } satisfies RouteMeta,
    },
    {
      path: '/logs',
      name: 'logs',
      component: Logs,
      meta: { label: 'menu.logs', icon: 'file-paste', inMenu: false, menuGroup: 'operations' } satisfies RouteMeta,
    },
    {
      path: '/config',
      name: 'config',
      component: Config,
      meta: { label: 'menu.config', icon: 'setting', inMenu: false, menuGroup: 'features' } satisfies RouteMeta,
    },
    {
      path: '/message-templates',
      name: 'message-templates',
      component: MessageTemplates,
      meta: { label: 'menu.messageTemplates', icon: 'chat', inMenu: false, menuGroup: 'features' } satisfies RouteMeta,
    },
    {
      path: '/interface-management',
      name: 'api-management',
      component: ApiManagement,
      meta: { label: 'menu.apiManagement', icon: 'api', inMenu: false, menuGroup: 'features' } satisfies RouteMeta,
    },
    {
      path: '/interface-categories',
      name: 'api-categories',
      component: ApiCategories,
      meta: { label: 'menu.apiCategories', icon: 'folder', inMenu: false, menuGroup: 'features' } satisfies RouteMeta,
    },
    {
      path: '/greetings',
      name: 'greetings',
      component: Greetings,
      meta: { label: 'menu.greetings', icon: 'gift', inMenu: false, menuGroup: 'features' } satisfies RouteMeta,
    },
    {
      path: '/reminder-quotes',
      name: 'reminder-quotes',
      component: ReminderQuotes,
      meta: { label: 'menu.reminderQuotes', icon: 'chat', inMenu: false, menuGroup: 'features' } satisfies RouteMeta,
    },
    {
      path: '/approvals',
      name: 'approvals',
      component: Approvals,
      meta: { label: 'menu.approvals', icon: 'check-circle', inMenu: true, menuGroup: 'features' } satisfies RouteMeta,
    },
    {
      path: '/ai-cost',
      name: 'ai-cost',
      component: AiCost,
      meta: { label: 'menu.aiCost', icon: 'chart-bubble', inMenu: true, menuGroup: 'operations' } satisfies RouteMeta,
    },
    {
      path: '/ai-chat-admin',
      name: 'ai-chat-admin',
      component: AiChatAdmin,
      meta: {
        label: 'menu.aiChatAdmin',
        icon: 'chat-message',
        inMenu: true,
        menuGroup: 'operations',
      } satisfies RouteMeta,
    },
    {
      path: '/ai-models',
      name: 'ai-models',
      component: AiModels,
      meta: {
        label: 'menu.aiModels',
        icon: 'robot',
        inMenu: true,
        menuGroup: 'features',
      } satisfies RouteMeta,
    },
    // 文档内容的创建/修改已落地贾维斯（manage_knowledge），菜单入口收起，仅保留直连 URL 兜底
    {
      path: '/knowledge',
      name: 'knowledge',
      component: Knowledge,
      meta: {
        label: 'menu.knowledgeBase',
        icon: 'book',
        inMenu: false,
        menuGroup: 'features',
      } satisfies RouteMeta,
    },
    {
      path: '/skill-store',
      name: 'skill-store',
      component: SkillStore,
      meta: {
        label: 'menu.skillStore',
        icon: 'app',
        inMenu: true,
        menuGroup: 'features',
      } satisfies RouteMeta,
    },
    {
      path: '/ai-memory',
      name: 'ai-memory',
      component: AiMemory,
      meta: {
        label: 'menu.aiMemory',
        icon: 'history',
        inMenu: true,
        menuGroup: 'features',
      } satisfies RouteMeta,
    },
    {
      path: '/ai-persona',
      name: 'ai-persona',
      component: AiPersona,
      meta: {
        label: 'menu.aiPersona',
        icon: 'user-talk',
        inMenu: true,
        menuGroup: 'features',
      } satisfies RouteMeta,
    },
    {
      path: '/messages',
      name: 'messages',
      component: Messages,
      meta: {
        label: 'menu.messages',
        icon: 'chat',
        inMenu: true,
        menuGroup: 'features',
      } satisfies RouteMeta,
    },
    // ---- 系统运维 ----
    {
      path: '/database',
      name: 'database',
      component: Database,
      meta: {
        label: 'menu.database',
        icon: 'server',
        inMenu: true,
        menuGroup: 'operations',
      } satisfies RouteMeta,
    },
    {
      path: '/i18n-messages',
      name: 'i18n-messages',
      component: I18nMessages,
      meta: {
        label: 'menu.i18nMessages',
        icon: 'file-code',
        inMenu: true,
        menuGroup: 'operations',
      } satisfies RouteMeta,
    },
    {
      path: '/external-data',
      name: 'external-data',
      component: ExternalData,
      meta: {
        label: 'menu.externalData',
        icon: 'server',
        inMenu: true,
        menuGroup: 'operations',
      } satisfies RouteMeta,
    },
    {
      path: '/amap-geocode',
      name: 'amap-geocode',
      component: AmapGeocode,
      meta: {
        label: 'menu.amapGeocode',
        icon: 'location',
        inMenu: true,
        menuGroup: 'operations',
      } satisfies RouteMeta,
    },
    {
      path: '/navigation-admin',
      name: 'navigation-admin',
      component: NavigationAdmin,
      meta: {
        label: 'menu.navigationAdmin',
        icon: 'menu',
        inMenu: true,
        menuGroup: 'operations',
      } satisfies RouteMeta,
    },
    // ---- 开发工具 ----
    {
      path: '/auto-form-playground',
      name: 'auto-form-playground',
      component: AutoFormPlayground,
      meta: { label: 'menu.playground', icon: 'form', inMenu: false, menuGroup: 'devtools' } satisfies RouteMeta,
    },
    // 贾维斯分享快照只读页：不在菜单中，凭随机 token 直连，无需页面权限码
    {
      path: '/share/:token',
      name: 'ai-chat-share',
      component: AiChatShare,
      meta: { label: 'menu.aiChatShare', inMenu: false } satisfies RouteMeta,
    },
    // ---- 权限管理 ----
    {
      path: '/rbac/roles',
      name: 'rbac-roles',
      component: RbacRoles,
      meta: { label: 'menu.rbacRoles', icon: 'user-setting', inMenu: false, menuGroup: 'rbac' } satisfies RouteMeta,
    },
    {
      path: '/rbac/users',
      name: 'rbac-users',
      component: RbacUsers,
      meta: { label: 'menu.rbacUsers', icon: 'user', inMenu: false, menuGroup: 'rbac' } satisfies RouteMeta,
    },
    {
      path: '/rbac/permissions',
      name: 'rbac-permissions',
      component: RbacPermissions,
      meta: { label: 'menu.rbacPermissions', icon: 'lock-on', inMenu: false, menuGroup: 'rbac' } satisfies RouteMeta,
    },
    {
      path: '/rbac/requests',
      name: 'permission-requests',
      component: PermissionRequests,
      meta: { label: 'menu.permissionRequests', icon: 'user-add', inMenu: false, menuGroup: 'rbac' } satisfies RouteMeta,
    },
    // ---- 无权限 ----
    {
      path: '/unauthorized',
      name: 'forbidden',
      component: Forbidden,
      meta: { label: 'menu.forbidden', inMenu: false } satisfies RouteMeta,
    },
  ],
});

// 全局前置路由守卫：确保在进入任何页面前先完成认证检查 + 启动全局状态轮询 + 路由规则校验
// 用「在途 Promise」而非布尔标志：标志若写在 await init() 之后，await 期间的并发导航
// （如 403 跳转）会再次执行 init，进而产生两条 verify-token / logout 请求
let authInitPromise: Promise<void> | null = null;

router.beforeEach(async (to, _from, next) => {
  // 首次导航立即缓存 Promise，后续并发导航共用同一份结果
  if (!authInitPromise) {
    authInitPromise = (async (): Promise<void> => {
      const authStore = useAuthStore();
      await authStore.init();

      // 认证通过后并发加载菜单/访问控制规则与首屏聚合数据；
      // 聚合结果会分发到 status/rules/playground/templates/webhooks 等 Store，
      // 必须在页面挂载前完成，否则各页 mounted 里的 fetch* 会在聚合返回前重复请求同一批数据。
      // load() 内部吞掉失败并降级，不会因聚合接口异常卡住导航
      if (authStore.isLoggedIn) {
        await Promise.all([useNavigationStore().load(), useBootstrapStore().load()]);
      }
    })();
  }
  await authInitPromise;

  const navStore = useNavigationStore();
  // 登录可能发生在首屏守卫之后（未登录 → 登录不产生导航，authInitPromise 已缓存），
  // 这里按当前登录态补加载一次，保证规则与菜单按新身份刷新
  if (useAuthStore().isLoggedIn && !navStore.loaded) {
    await navStore.load();
  }
  if (!navStore.loaded) {
    console.warn('[router] 路由访问控制规则未加载，页面级拦截降级为后端接口校验');
  }
  const rule = navStore.getRule(to.name);
  const permissionStore = usePermissionStore();

  // 内置客服角色没有仪表盘数据权限，登录后直接落在消息中心，避免进入空白仪表盘
  if (to.name === 'dashboard'
    && permissionStore.permissions.includes('messages:support')
    && !permissionStore.permissions.includes('dashboard:view')) {
    return next({ name: 'messages' });
  }

  // 超级管理员专属页面：即使权限码被误配给其他角色，也按身份直接拦截
  // 注意：forbidden(/403) 始终是兜底页面，避免重定向死循环
  if (rule?.superAdminOnly && to.name !== 'forbidden' && !useAuthStore().isAdmin) {
    return next({
      name: 'forbidden',
      query: { from: encodeURIComponent(to.fullPath), reason: 'route' },
    });
  }

  // 页面级权限校验：规则来自 hp_nav_items，dashboard 和 forbidden 始终允许访问
  const required = rule?.permissions ?? [];
  if (required.length > 0 && to.name !== 'dashboard' && to.name !== 'forbidden') {
    // 权限列表不为空时才做校验（为空说明还未加载或未登录，由 auth 逻辑处理）
    if (permissionStore.permissions.length > 0 && !permissionStore.hasAnyPermission(required as Permission[])) {
      // 无权限时跳转到 403 页面，携带来源路径和触发原因
      return next({
        name: 'forbidden',
        query: { from: encodeURIComponent(to.fullPath), reason: 'route' },
      });
    }
  }

  next();
});

export default router;
