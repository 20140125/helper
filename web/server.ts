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

import { setupTimestampLogger } from '@/utils/logger';
import { getLocalIp } from '@/utils/network';
import {
  PROJECT_DIR,
  verifyJwt, 
  attachUserInfo, 
  withPermission, 
  accessLogMiddleware, 
  returnResponse, 
  ErrorCode,
  handleCardImage,
  CARD_IMAGES_URL_PREFIX,
  ensureCardImageSchema,
} from '@/routes/utils';
import { AI_CHAT_SEND_BODY_LIMIT } from '@/types/ai-chat';
import { AI_CHAT_SKIN_BODY_LIMIT } from '@/types/ai-chat-skin';
import { ensureRbacSchema } from '@/utils/rbac/db';
import { loadApiPermissionRules } from '@/utils/rbac';
import { ensureEnvConfigSeed } from '@/utils/env-config';
import { ensureAiChatSkinSchema } from '@/utils/ai-chat/skin-store';
import { ensureUserAppearanceSchema } from '@/utils/user-appearance';
import { ensureNavigationSchema } from '@/utils/navigation';
import { ensureTriggerScriptSchema, flushTriggerRuns } from '@/utils/trigger';
import { ensureAppBackgroundSchema } from '@/utils/app-background';
import { initKnowledgeDocs } from '@/utils/knowledge';
import { initAiSkillDocs, startAiSkillDocsAutoRefresh } from '@/utils/ai-chat/skill-docs';
import { initAiPrompt, startAiPromptAutoRefresh, getAiPrompt } from '@/utils/ai-chat/persona-store';
import { initToolSchemas, startToolSchemasAutoRefresh } from '@/utils/ai-chat/tool-schemas';
import { ensureAiSkillMetaSchema } from '@/utils/database/ai-skill-meta';
import { ensureBackupScriptSchema } from '@/utils/database';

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
const PORT = Number(process.env.WEB_PORT) || 9527;
const DEV_MODE = process.env.NODE_ENV === 'development';
const VITE_PORT = Number(process.env.VITE_PORT) || 5173;

app.use(cors());
// AI Chat 发送接口会携带 base64 图片（数 MB 级），单独放宽 body 上限。
// 必须放在全局 express.json() 之前：body-parser 解析后置 req._body=true，
// 后续全局 parser 直接跳过，不会被默认的 100kb 上限截断成 413。
app.use('/api/ai-chat/send', express.json({ limit: AI_CHAT_SEND_BODY_LIMIT }));
// 皮肤配置里带背景图本体（data URL，最大约 7MB），同样要在全局 100kb 上限之前放宽
app.use('/api/ai-chat/skin', express.json({ limit: AI_CHAT_SKIN_BODY_LIMIT }));
app.use(express.json());

// uploads 目录始终提供静态文件访问（旧版背景文件保留，供兼容兜底）
app.use('/uploads', express.static(path.join(__dirname, 'public/uploads')));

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
      port: Number(VITE_PORT),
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
  app.listen(PORT, '0.0.0.0', () => {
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
    console.log('✅ Helper Web 管理界面已启动');
    console.log(`🌐 访问地址: http://${localIp}:${PORT}  (可通过服务器 IP 访问)`);
    console.log(`📁 项目目录: ${PROJECT_DIR}`);
    if (DEV_MODE) {
      console.log(`🔥 开发模式：前端请求代理到 Vite dev server (http://${localIp}:${VITE_PORT})`);
      console.log('   请同时运行：cd web/frontend && npm run dev');
    }
  });
};

// =================================================
// 启动前数据库初始化
// =================================================

/**
 * 执行单个启动初始化步骤
 * @param {() => Promise<void>} task - 该步骤要执行的初始化动作
 * @param {string} failureMessage - 失败时的告警前缀
 * @returns {Promise<void>}
 * @description 每步独立 try/catch：失败只告警，不阻断后续初始化与 Web 服务启动
 */
const runInitStep = async (task: () => Promise<void>, failureMessage: string): Promise<void> => {
  try {
    await task();
  } catch (err) {
    console.warn(failureMessage, (err as Error).message);
  }
};

/**
 * 初始化鉴权表结构与接口权限映射
 * @returns {Promise<void>}
 * @description 配置种子与接口映射都只载入内存快照，建表播种由 sql/ 下的种子脚本负责
 */
const initCoreSchemas = async (): Promise<void> => {
  await runInitStep(async () => {
    await ensureRbacSchema();
    await ensureEnvConfigSeed();
  }, '[DB] 鉴权表结构/配置种子初始化失败，数据库不可用请检查 DB_* 配置：');
  await runInitStep(async () => {
    const apiPermissionRuleCount = await loadApiPermissionRules();
    if (apiPermissionRuleCount === 0) {
      console.warn('[DB] hp_api_permissions 为空，请执行 SOURCE sql/rbac/07_api_permissions.sql；未登记映射的接口将拒绝放行');
    } else {
      console.log(`🔐 接口权限映射已加载 ${apiPermissionRuleCount} 条`);
    }
  }, '[DB] 接口权限映射加载失败（表不存在请执行 SOURCE sql/rbac/07_api_permissions.sql）：');
};

/**
 * 初始化外观相关表结构
 * @returns {Promise<void>}
 * @description 卡片图片必须先于系统背景建表，系统背景迁移要写入 hp_card_images
 */
const initAppearanceSchemas = async (): Promise<void> => {
  await runInitStep(async () => { await ensureAiChatSkinSchema(); }, '[DB] 皮肤表结构/预设种子初始化失败，皮肤将使用内置兜底：');
  await runInitStep(async () => { await ensureUserAppearanceSchema(); }, '[DB] 外观偏好表结构初始化失败，遮挡层将使用默认不透明度：');
  await runInitStep(async () => {
    const migrated = await ensureCardImageSchema();
    if (migrated > 0) console.log(`🖼️  已迁移 ${migrated} 张卡片图片到数据库`);
  }, '[DB] 卡片图片表初始化/旧图迁移失败，新图片将回退本地文件：');
  await runInitStep(async () => { await ensureAppBackgroundSchema(); }, '[DB] 系统背景表初始化/旧图迁移失败，背景将回退默认主题：');
};

/**
 * 初始化导航、触发脚本与备份脚本注册表
 * @returns {Promise<void>}
 * @description 导航表就绪后重载接口映射，让 super_admin_only 标记进入超管专属接口兜底快照
 */
const initRegistrySchemas = async (): Promise<void> => {
  await runInitStep(async () => {
    await ensureNavigationSchema();
    await loadApiPermissionRules();
  }, '[DB] 导航表结构初始化失败，菜单将回退到路由派生：');
  await runInitStep(async () => { await ensureTriggerScriptSchema(); }, '[DB] 触发脚本表结构初始化失败，手动触发相关接口将返回错误：');
  await runInitStep(async () => { await ensureBackupScriptSchema(); }, '[DB] 备份脚本表初始化失败，下载备份接口将返回错误：');
};

/**
 * 载入知识库、技能、人设与工具参数 Schema 的内存快照
 * @returns {Promise<void>}
 * @description 各真源表分别启动轮询兜底外部改库；人设为空时告警，不再回退内置正文
 */
const initAiSnapshots = async (): Promise<void> => {
  await runInitStep(async () => {
    const knowledgeDocCount = await initKnowledgeDocs();
    console.log(`📚 知识库文档已加载 ${knowledgeDocCount} 篇`);
  }, '[DB] 知识库初始化失败，相关接口将返回错误（不再降级读文件），请检查 DB_* 配置：');
  await runInitStep(async () => {
    await ensureAiSkillMetaSchema();
    console.log('🧰 技能表单选项就绪（等级字典 hp_ai_skill_dict，工具来自代码注册表）');
  }, '[DB] 技能下拉选项初始化失败，选项接口将返回错误：');
  await runInitStep(async () => {
    const aiSkillDocCount = await initAiSkillDocs();
    startAiSkillDocsAutoRefresh();
    console.log(`🧠 md 技能已加载 ${aiSkillDocCount} 个`);
  }, '[DB] md 技能初始化失败，贾维斯暂不注入技能索引（仍可正常对话），请检查 DB_* 配置：');
  await runInitStep(async () => {
    await initAiPrompt();
    startAiPromptAutoRefresh();
    const personaLength = getAiPrompt().trim().length;
    if (personaLength > 0) {
      console.log(`🧠 贾维斯人设已加载（hp_env_config.AI_PERSONA，${personaLength} 字）`);
    } else {
      console.warn('[DB] 贾维斯人设未配置：hp_env_config.AI_PERSONA 为空，请到 Web「贾维斯人设」页填写完整 system prompt');
    }
  }, '[DB] 贾维斯人设初始化失败，暂沿用上一次内存快照：');
  await runInitStep(async () => {
    const toolSchemaCount = await initToolSchemas();
    startToolSchemasAutoRefresh();
    console.log(`🧰 工具参数 Schema 已加载 ${toolSchemaCount} 份`);
  }, '[DB] 工具参数 Schema 初始化失败，工具定义将缺少参数，请检查 hp_ai_skill_docs.parameters：');
};

/**
 * 启动前补齐迁库所需的表结构与数据库配置种子
 * @returns {Promise<void>}
 * @description 按依赖顺序串行初始化，单步失败只告警；全部完成后启动 Web 服务
 */
const bootstrap = async (): Promise<void> => {
  await initCoreSchemas();
  await initAppearanceSchemas();
  await initRegistrySchemas();
  await initAiSnapshots();
  startWebServer();
};

void bootstrap();
