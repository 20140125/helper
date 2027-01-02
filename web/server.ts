import dotenv from 'dotenv';
import path from 'path';

// 加载环境变量（必须在所有业务 import 之前）
// 顺序：web/.env 优先，缺失时回退 scripts/.env（dotenv 不覆盖已加载的键，故 web/.env 优先生效）
dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config({ path: path.resolve(__dirname, '../scripts/.env') });

import express from 'express';
import cors from 'cors';
import http from 'http';
import { EnvHttpProxyAgent, setGlobalDispatcher } from 'undici';

import {
  setupTimestampLogger,
  getLocalIp,
  PROJECT_DIR,
  verifyJwt,
  attachUserInfo,
  withPermission,
  accessLogMiddleware,
  returnResponse,
  ErrorCode,
  handleCardImage,
  CARD_IMAGES_URL_PREFIX,
  errorHandler,
} from '@/routes/utils';
import { AI_CHAT_SEND_BODY_LIMIT } from '@/types/ai-chat';
import { AI_CHAT_SKIN_BODY_LIMIT } from '@/types/ai-chat-skin';
import { syncSuperAdminFromEnv } from '@/utils/rbac/db';
import { loadApiPermissionRules } from '@/utils/rbac';
import { applyDbEnvConfig, ensureEnvConfigSeed } from '@/utils/env-config';
import { flushTriggerRuns } from '@/utils/trigger';
import { initKnowledgeDocs } from '@/utils/knowledge';
import { refreshAiSkillDocs, startAiSkillDocsAutoRefresh } from '@/utils/ai-chat/skill-docs';
import { initAiPrompt, startAiPromptAutoRefresh, getAiPrompt } from '@/utils/ai-chat/persona-store';
import { initToolSchemas, startToolSchemasAutoRefresh } from '@/utils/ai-chat/tool-schemas';

setupTimestampLogger();
import systemRouter from '@/routes/system';
import bootstrapRouter from '@/routes/bootstrap';
import configRouter from '@/routes/config';
import appBackgroundRouter from '@/routes/app-background';
import userAppearanceRouter from '@/routes/user-appearance';
import navigationRouter from '@/routes/navigation';
import aiModelConfigsRouter from '@/routes/ai-model-configs';
import logsRouter from '@/routes/logs';
import daemonRouter from '@/routes/daemon';
import externalDataRouter from '@/routes/external-data';
import amapGeocodeRouter from '@/routes/amap-geocode';
import rulesRouter from '@/routes/rules';
import webhooksRouter from '@/routes/webhooks';
import webServiceRouter from '@/routes/web-service';
import authRouter from '@/routes/auth';
import launcherRouter from '@/routes/launcher';
import uploadRouter from '@/routes/upload';
import playgroundRouter from '@/routes/playground';
import templatesRouter from '@/routes/templates';
import rbacRolesRouter from '@/routes/rbac-roles';
import rbacUsersRouter from '@/routes/rbac-users';
import rbacPermissionsRouter from '@/routes/rbac-permissions';
import permissionApplyRouter from '@/routes/permission-apply';
import apiCategoriesRouter from '@/routes/api-categories';
import apiManagementRouter from '@/routes/api-management';
import greetingsRouter from '@/routes/greetings';
import reminderQuotesRouter from '@/routes/reminder-quotes';
import skillMapRouter from '@/routes/skill-map';
import aiChatRouter, { aiWebhookRouter } from '@/routes/ai-chat';
import aiChatAdminRouter from '@/routes/ai-chat-admin';
import aiMemoryRouter from '@/routes/ai-memory';
import knowledgeRouter from '@/routes/knowledge';
import aiSkillDocsRouter from '@/routes/ai-skill-docs';
import skillStoreRouter from '@/routes/skill-store';
import databaseRouter from '@/routes/database';
import amapRouter from '@/routes/amap';
import i18nRouter from '@/routes/i18n';
import cityAreasRouter from '@/routes/city-areas';
import {
  TOOLS_IMAGES_DIR,
  TOOLS_IMAGES_URL_PREFIX,
  pruneRunTraces,
  flushRunTraces,
  purgeExpiredRunLogs,
  flushRunLogs,
  getLogRetentionDays,
} from '@/routes/utils';
import { startInspectionScheduler } from '@/utils/ai-chat';
import messagesRouter from '@/routes/messages';
import { startRulePushDispatcher } from '@/utils/messaging';
import { getAuthToken } from './utils/permission';

// Node 内置 fetch 不读取 HTTP(S)_PROXY，外部模型接口必须经代理才能连通。
// EnvHttpProxyAgent 按 NO_PROXY 放行本地/内网地址；connect 超时放宽，避免代理握手慢被误判为失败。
const outboundProxy = process.env.HTTPS_PROXY ?? process.env.https_proxy
  ?? process.env.HTTP_PROXY ?? process.env.http_proxy;
if (outboundProxy) {
  // 无论 NO_PROXY 怎么配，本机地址都强制直连，避免本地回调被代理吞掉
  const noProxy = [process.env.NO_PROXY ?? process.env.no_proxy, '127.0.0.1', 'localhost', '::1']
    .filter(Boolean).join(',');
  setGlobalDispatcher(new EnvHttpProxyAgent({
    noProxy,
    connect: { timeout: 30_000 },
  }));
}

const app = express();
// 端口与运行时配置由 hp_env_config 在 bootstrap 阶段注入，故在启动时才读取，不能固化成顶层常量
const DEV_MODE = process.env.NODE_ENV === 'development';

app.use(cors());
// AI Chat 发送接口会携带 base64 图片（数 MB 级），单独放宽 body 上限。
// 必须放在全局 express.json() 之前：body-parser 解析后置 req._body=true，
// 后续全局 parser 直接跳过，不会被默认的 100kb 上限截断成 413。
app.use('/api/ai-chat/send', express.json({ limit: AI_CHAT_SEND_BODY_LIMIT }));
// 皮肤配置里带背景图本体（data URL，最大约 7MB），同样要在全局 100kb 上限之前放宽
app.use('/api/ai-chat/skin', express.json({ limit: AI_CHAT_SKIN_BODY_LIMIT }));
// 会话分享快照提交的是导出的 Markdown 全文（中文按 UTF-8 计字节），单独放宽到 2mb
app.use('/api/ai-chat/shares', express.json({ limit: '2mb' }));
app.use(express.json());

// uploads 目录始终提供静态文件访问（旧版背景文件保留，供兼容兜底）
// 即便历史文件里残留 HTML / SVG，也用 nosniff + CSP sandbox 阻断同源脚本执行
app.use('/uploads', express.static(path.join(__dirname, 'public/uploads'), {
  dotfiles: 'deny',
  index: false,
  setHeaders: (res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  },
}));

// 技能卡片图片：图片本体已入库，优先由 handleCardImage 动态输出。
// /card-images 是新地址，/skill-images 保留旧链接兼容；两者都在 /api 之外，无需登录态。
app.get(`${CARD_IMAGES_URL_PREFIX}/:assetKey`, handleCardImage);
app.get(`${TOOLS_IMAGES_URL_PREFIX}/:assetKey`, handleCardImage);
// 数据库不可用时若还留有本地 PNG，用静态文件兜底（正常情况下目录为空）
app.use(TOOLS_IMAGES_URL_PREFIX, express.static(TOOLS_IMAGES_DIR, {
  etag: false,
  lastModified: false,
  setHeaders(res) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  },
}));

if (!DEV_MODE) {
  // 构建产物文件名带内容 hash，内容不变则 URL 不变，可长缓存；
  // index.html 走下面的 no-store，保证每次发布都能拿到最新的资源引用
  app.use(
    '/assets',
    express.static(path.join(__dirname, 'public/assets'), {
      etag: false,
      lastModified: false,
      setHeaders(res) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      },
    }),
  );
  app.use(
    express.static(path.join(__dirname, 'public'), {
      etag: false,
      lastModified: false,
      setHeaders(res) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      },
    }),
  );
}

// =================================================
// JWT 鉴权中间件（保护所有非 /api/auth 路由）
// =================================================

app.use('/api', async (req, res, next) => {
  // 所有 API 请求（含免鉴权路径）先挂载用户上下文，供访问日志与业务读取。
  // attachUserInfo 在无 token / token 无效时直接返回，不会阻断免鉴权接口；
  // RBAC 查询异常先记下，仅对需要鉴权的接口返回 500，避免影响登录态校验等放行路径。
  let attachError: unknown = null;
  try {
    await attachUserInfo(req);
  } catch (err) {
    attachError = err;
  }

  // 仅处理真正的 /api/ 路径
  if (!req.path.startsWith('/')) {
    return next();
  }

  // /api/auth/* 路由不需要鉴权
  if (req.path.startsWith('/auth/')) {
    return next();
  }

  // /api/ai-chat/webhook 为外部渠道入口（无登录态），由路由内的 AI_CHAT_WEBHOOK_TOKEN 令牌把关
  // 必须精确匹配：startsWith 会让 /ai-chat/webhook/../health 这类路径绕过 JWT 校验进入业务路由
  if (req.path === '/ai-chat/webhook') {
    return next();
  }

  // /api/i18n/translations 为前端运行时语言包（登录弹框与首屏都要用），一次返回 zh / en 两份文案
  // 精确路径放行，避免 /i18n/translations/../messages 之类的路径绕过 JWT 校验
  if (req.path === '/i18n/translations') {
    return next();
  }

  // 系统背景配置：登录页与首屏也要显示背景，只放行精确 GET；
  // 写操作（POST/PUT/DELETE）仍必须走 JWT 与 CONFIG_EDIT 校验
  if (req.method === 'GET' && req.path === '/app-background') {
    return next();
  }

  // 侧边栏导航数据：登录页与首屏都要用，只放行精确 GET；
  // 写操作仍需 JWT 与 CONFIG_EDIT 校验
  if (req.method === 'GET' && req.path === '/navigation') {
    return next();
  }

  // 获取 token
  const token = getAuthToken(req);

  if (!token) {
    res.status(401).json({ code: 401, data: {}, message: '未登录，请先登录' });
    return;
  }

  const payload = verifyJwt(token);
  if (!payload) {
    res.status(401).json({ code: 401, data: {}, message: 'Token 无效或已过期，请重新登录' });
    return;
  }

  // 用户信息已在中间件开头挂载，RBAC 查询失败时仅拦截需要鉴权的接口
  if (attachError) {
    const reason = attachError instanceof Error ? attachError.message : String(attachError);
    return returnResponse(res, ErrorCode.INTERNAL_SERVER_ERROR, {}, `读取用户权限失败：${reason}`);
  }
  return next();
});

// =================================================
// Access Log 中间件（记录所有 API 请求的用户、方法、路径、状态码和响应体）
// =================================================

app.use('/api', (req, res, next) => {
  // 仅处理真正的 /api/ 路径
  if (!req.path.startsWith('/')) {
    return next();
  }
  return accessLogMiddleware(req, res, next);
});

// =================================================
// 路由注册（withPermission 按请求地址查 hp_api_permissions，再比对用户权限）
// =================================================

// 系统相关路由
app.use('/api/system', ...withPermission(systemRouter));

// 实时消息中心（SSE 长连接 / 公告 / 规则提醒 / 用户沟通）
app.use('/api/messages', ...withPermission(messagesRouter));

// 首页首屏聚合：全局 JWT 中间件已保证登录态，各数据块按原接口权限码在 utils 内裁剪。
// 不设整路由权限基线，避免低权限用户被 403 拦截后首屏导航被挂起。
app.use('/api/bootstrap', bootstrapRouter);

// 配置相关路由
app.use('/api/config', ...withPermission(configRouter));

// 系统背景图：按登录用户隔离，写操作只需登录态（全局 JWT 中间件已保证）；
// GET 在 JWT 白名单中放行，供登录页首屏调用，未登录时返回默认主题
app.use('/api/app-background', appBackgroundRouter);

// 按用户外观偏好：全局 JWT 已保证登录态，读写按 req.userEmail 隔离，不额外要求权限码
app.use('/api/user-appearance', userAppearanceRouter);

// 侧边栏导航与页面注册表：GET 按当前用户权限裁剪，写操作需 CONFIG_EDIT
app.use('/api/navigation', ...withPermission(navigationRouter));

// 自定义 AI 模型配置：ai-models:* 只绑给 super_admin 角色，由权限配置限定访问
// /test-model 只做连通性探测、不修改配置，按只读权限放行
app.use('/api/ai-model-configs', ...withPermission(aiModelConfigsRouter));

// 日志相关路由
app.use('/api/logs', ...withPermission(logsRouter));

// 守护进程相关路由（仅 POST 操作）
app.use('/api/daemon', ...withPermission(daemonRouter));

// 外部数据管理页（按批次检索 hp_external_batch / hp_external_item，删除整批数据）
app.use('/api/external-data', ...withPermission(externalDataRouter));

// 高德地理编码缓存独立页（地址 → 经纬度）
app.use('/api/amap-geocode', ...withPermission(amapGeocodeRouter));

// 规则相关路由
app.use('/api/rules', ...withPermission(rulesRouter));

// Webhooks 相关路由
app.use('/api/webhooks', ...withPermission(webhooksRouter));

// Web Service 相关路由
app.use('/api/web-service', ...withPermission(webServiceRouter));

// Launcher 相关路由
app.use('/api/launcher', ...withPermission(launcherRouter));

// Auth 相关路由
app.use('/api/auth', authRouter);

// 权限申请相关路由
// 各接口鉴权级别不同，在路由文件内各自配置 requirePermission
app.use('/api/permission-apply', permissionApplyRouter);

// 上传相关路由
app.use('/api/upload', ...withPermission(uploadRouter));

// 表单调试相关路由
app.use('/api/playground', ...withPermission(playgroundRouter));

// 消息模板相关路由
app.use('/api/templates', ...withPermission(templatesRouter));

// RBAC 角色相关路由
app.use('/api/rbac/roles', ...withPermission(rbacRolesRouter));

// RBAC 用户相关路由
app.use('/api/rbac/users', ...withPermission(rbacUsersRouter));

// RBAC 权限相关路由
app.use('/api/rbac/permissions', ...withPermission(rbacPermissionsRouter));

// 接口分类相关路由
app.use('/api/api-management/categories', ...withPermission(apiCategoriesRouter));

// API 条目相关路由（/execute 视为只读操作）
app.use('/api/api-management/items', ...withPermission(apiManagementRouter));

// 节日祝福语管理
app.use('/api/greetings', ...withPermission(greetingsRouter));

// 提醒寄语库管理
app.use('/api/reminder-quotes', ...withPermission(reminderQuotesRouter));

// 技能地图（GET 列表只需 VIEW；POST 执行在路由内部额外校验 SKILL_MAP_EDIT）
app.use('/api/skill-map', ...withPermission(skillMapRouter));

// AI 智能助手对话路由
// /send 是流式接口（POST，但视为读：只产生对话不修改业务数据）；/conversations 增删读统一按 view 鉴权
// 外部渠道入口必须注册在带权限的 aiChatRouter 之前：它没有登录态，靠令牌自证
app.use('/api/ai-chat', aiWebhookRouter);
app.use('/api/ai-chat', ...withPermission(aiChatRouter));

// AI 回话管理页：只读运行追踪与消息流水，普通用户在路由内限定为本人数据
app.use('/api/ai-chat-admin', ...withPermission(aiChatAdminRouter));

// AI 长期记忆管理：记忆由对话自动沉淀，无写入正文接口；查看与召回验证按 view，删除/清空按 edit
app.use('/api/ai-memory', ...withPermission(aiMemoryRouter));

// 知识库管理：文档维护与索引重建按 edit 权限；检索测试只是读操作，按 view 放行
app.use('/api/knowledge', ...withPermission(knowledgeRouter));

// md 技能说明书：列表按 view，增删改 / 导入 / 重载按 edit；写库后立即刷新贾维斯内存快照
app.use('/api/ai-skill-docs', ...withPermission(aiSkillDocsRouter));

// 技能库：查看按 view，安装 / 卸载 / 发布 / 重载按 edit；复用技能说明书的权限码
app.use('/api/skill-store', ...withPermission(skillStoreRouter));

// 数据库管理：database:* 只绑给 super_admin 角色、导航项 super_admin_only=1（可执行任意 SQL、初始化会重建全表）
// /query 是只读 SQL 查询，按 view 权限放行；/execute 与 /init 按 edit 权限校验
app.use('/api/database', ...withPermission(databaseRouter));

// i18n 语言包：读文案公开（登录页用），管理页列表/编辑在路由内逐接口校验 database:view/edit
app.use('/api/i18n', i18nRouter);

// 高德静态地图代理（给贾维斯 / 前端出图；Key 只留在服务端）
app.use('/api/amap-static-map', ...withPermission(amapRouter));

// 五级行政区划：配置页天气城市联动的只读数据源
app.use('/api/city-areas', ...withPermission(cityAreasRouter));

// =================================================
// 前端路由（SPA fallback / 开发模式代理）
// =================================================

// 未匹配的 /api/* 请求统一返回 JSON 404，避免被 SPA fallback 吞成 index.html
// 触发场景：路径不存在、方法不匹配（如 GET /api/auth/verify-token，实际只接受 POST）
app.use('/api', (req, res) => {
  return returnResponse(
    res,
    ErrorCode.NOT_FOUND,
    {},
    `接口不存在或方法不允许：${req.method} ${req.originalUrl}`,
  );
});

if (DEV_MODE) {
  // 开发模式：将所有非 API 请求代理到 Vite dev server（支持 HMR）
  app.use('*', (req, res) => {
    const options: http.RequestOptions = {
      hostname: 'localhost',
      port: Number(process.env.VITE_PORT) || 5173,
      path: req.originalUrl,
      method: req.method,
      headers: req.headers,
    };
    const proxy = http.request(options, (proxyRes) => {
      res.writeHead(proxyRes.statusCode ?? 200, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    });
    proxy.on('error', () => {
      res.status(502).send('Vite dev server 未启动，请先运行：cd web/frontend && npm run dev');
      console.error('Vite dev server 未启动，请先运行：cd web/frontend && npm run dev');
    });
    req.pipe(proxy, { end: true });
  });
} else {
  // 生产模式：所有非 API 的 GET 请求返回 SPA index.html，由前端路由接管
  app.get('*', (_req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });
}

// =================================================
// 全局错误中间件（必须在所有路由与 SPA fallback 之后注册）
// =================================================
// 路由内已有 try/catch 的接口保持原响应与审计不变；无 catch 的异步接口经
// asyncHandler 包装后统一走这里，按 ErrorCode / returnResponse 约定输出错误响应。
app.use(errorHandler);

// =================================================
// 启动服务
// =================================================

// 日志按保留天数清理：启动跑一次，之后每 24 小时一次（失败不影响服务）
const purgeLogs = (): void => {
  void purgeExpiredRunLogs()
    .then((removed) => {
      if (removed > 0) {
        console.log(`🧹 已清理过期日志 ${removed} 条（保留 ${getLogRetentionDays()} 天）`);
      }
    })
    .catch(() => undefined);
};
const logPurgeTimer = setInterval(purgeLogs, 24 * 60 * 60 * 1000);
logPurgeTimer.unref();

// 进程退出前排空在途日志写入，避免重启时丢掉最后几条
const gracefulExit = (): void => {
  void Promise.all([flushRunLogs(), flushTriggerRuns(), flushRunTraces()]).finally(() => process.exit(0));
};
process.on('SIGTERM', gracefulExit);
process.on('SIGINT', gracefulExit);

/**
 * 启动 Web 服务
 * @description 监听端口并启动日志清理、AI Trace 清理与定时巡检
 */
const startWebServer = (): void => {
  const port = Number(process.env.WEB_PORT) || 9527;
  const vitePort = Number(process.env.VITE_PORT) || 5173;
  app.listen(port, '0.0.0.0', () => {
    const localIp = getLocalIp();
    purgeLogs();
    // 启动时清理过期的 AI Trace 库记录（只保留最近 N 个月，失败不影响启动）
    void pruneRunTraces()
      .then((removed) => {
        if (removed > 0) console.log(`🧹 已清理过期 AI Trace 记录：${removed} 条`);
      })
      .catch(() => undefined);
    // 启动 AI 定时巡检调度器（AI_INSPECTOR_ENABLED=true 时生效）
    startInspectionScheduler();
    // 把 shell 写入的规则提醒正文分发到 SSE 长连接
    startRulePushDispatcher();
    console.log('✅ Helper Web 管理界面已启动');
    console.log(`🌐 访问地址: http://${localIp}:${port}  (可通过服务器 IP 访问)`);
    console.log(`📁 项目目录: ${PROJECT_DIR}`);
    if (DEV_MODE) {
      console.log(`🔥 开发模式：前端请求代理到 Vite dev server (http://${localIp}:${vitePort})`);
      console.log('   请同时运行：cd web/frontend && npm run dev');
    }
  });
};

// =================================================
// 启动前初始化
// =================================================
// 表结构、字典与种子数据由 sql/ 下的建表脚本一次性初始化，运行时不再做 DDL 自检与历史迁移。
// 这里只做进程重启后必须重新完成的事：加载内存快照、对齐超管身份、补齐配置种子行。

/**
 * 单个启动初始化步骤
 */
interface InitStep {
  /** 该步骤要执行的初始化动作 */
  task: () => Promise<void>;
  /** 失败时的告警前缀 */
  failureMessage: string;
}

/**
 * 执行单个启动初始化步骤
 * @param {InitStep} step - 待执行的步骤
 * @returns {Promise<void>}
 * @description 每步独立 try/catch：失败只告警，不阻断同批其它步骤与 Web 服务启动
 */
const runInitStep = async (step: InitStep): Promise<void> => {
  try {
    await step.task();
  } catch (err) {
    console.warn(step.failureMessage, (err as Error).message);
  }
};

/**
 * 并发执行运行时状态初始化
 * @param {InitStep[]} steps - 步骤清单
 * @returns {Promise<void>}
 * @description 各步骤互不依赖，单个失败不会让 Promise.all 短路
 */
const runInitWave = async (steps: InitStep[]): Promise<void> => {
  await Promise.all(steps.map((step) => runInitStep(step)));
};

/**
 * 载入运行时状态
 * @returns {Promise<void>}
 * @description 六项互不依赖、全部并发；接口权限映射只加载一次，导航表已由 41 号脚本建好，
 *   首次加载即可读到 super_admin_only，无需二次重载
 */
const initRuntimeState = async (): Promise<void> => {
  await runInitWave([
    {
      task: async () => {
        await syncSuperAdminFromEnv();
        await ensureEnvConfigSeed();
      },
      failureMessage: '[DB] 超级管理员身份对齐/配置种子初始化失败，请检查 DB_* 配置：',
    },
    {
      task: async () => {
        const apiPermissionRuleCount = await loadApiPermissionRules();
        if (apiPermissionRuleCount === 0) {
          console.warn('[DB] hp_api_permissions 为空，请执行 SOURCE sql/rbac/07_api_permissions.sql；未登记映射的接口将拒绝放行');
        } else {
          console.log(`🔐 接口权限映射已加载 ${apiPermissionRuleCount} 条`);
        }
      },
      failureMessage: '[DB] 接口权限映射加载失败（表不存在请执行 SOURCE sql/rbac/07_api_permissions.sql）：',
    },
    {
      task: async () => {
        const knowledgeDocCount = await initKnowledgeDocs();
        console.log(`📚 知识库文档已加载 ${knowledgeDocCount} 篇`);
      },
      failureMessage: '[DB] 知识库初始化失败，相关接口将返回错误（不再降级读文件），请检查 DB_* 配置：',
    },
    {
      task: async () => {
        const aiSkillDocCount = await refreshAiSkillDocs();
        startAiSkillDocsAutoRefresh();
        console.log(`🧠 md 技能已加载 ${aiSkillDocCount} 个`);
      },
      failureMessage: '[DB] md 技能初始化失败，贾维斯暂不注入技能索引（仍可正常对话），请检查 DB_* 配置：',
    },
    {
      task: async () => {
        await initAiPrompt();
        startAiPromptAutoRefresh();
        const personaLength = getAiPrompt().trim().length;
        if (personaLength > 0) {
          console.log(`🧠 贾维斯人设已加载（hp_env_config.AI_PERSONA，${personaLength} 字）`);
        } else {
          console.warn('[DB] 贾维斯人设未配置：hp_env_config.AI_PERSONA 为空，请到 Web「贾维斯人设」页填写完整 system prompt');
        }
      },
      failureMessage: '[DB] 贾维斯人设初始化失败，暂沿用上一次内存快照：',
    },
    {
      task: async () => {
        const toolSchemaCount = await initToolSchemas();
        startToolSchemasAutoRefresh();
        console.log(`🧰 工具参数 Schema 已加载 ${toolSchemaCount} 份`);
      },
      failureMessage: '[DB] 工具参数 Schema 初始化失败，工具定义将缺少参数，请检查 hp_ai_skill_docs.parameters：',
    },
  ]);
};

/**
 * 启动入口
 * @returns {Promise<void>}
 * @description 运行时状态就绪后监听端口；若某环境缺表缺列，请单独执行 sql/ 下对应建表脚本，
 *   不要执行 helper_database.sql 全量初始化（会 DROP 所有表）
 */
const bootstrap = async (): Promise<void> => {
  try {
    const count = await applyDbEnvConfig();
    console.log(`⚙️  运行时配置已从 hp_env_config 加载 ${count} 项`);
  } catch (err) {
    console.warn('[DB] 加载 hp_env_config 失败，本次仅使用 web/.env 的引导连接配置：', (err as Error).message);
  }
  await initRuntimeState();
  startWebServer();
};

void bootstrap();
