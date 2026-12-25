import type { Permission } from '@/types/permission';
import os from 'os';
import path from 'path';
import { PROJECT_DIR } from '@/utils/paths';
import { formatDate } from '@/utils/script';
import {
  getOsRelease,
  getMemoryInfo,
  getDiskInfo,
  getSystemUptime,
  readDaemonPidInfo,
  readAnnualPid,
} from '@/utils/system';
import { readRules, readMaskedWebhooks } from '@/utils/storage';
import { readPublicEnvConfig } from '@/utils/env-config';
import { readTemplates } from '@/utils/templates';
import { listTemplates } from '@/utils/playground';
import { getAmapJsConfig } from '@/utils/skill-map';
import { getRbacRolesView } from '@/utils/rbac';
import { readApiCategories } from '@/utils/api-categories';
import { readApiItems } from '@/utils/api-management';
import { listLogSources } from '@/utils/logs';
import { readWebServiceStatus } from '@/utils/web-service';
import type { WebServiceStatus } from '@/types/web-service';
import type { BootstrapData, BootstrapDataKey, SystemStatusSnapshot } from '@/types/bootstrap';

/**
 * 读取系统状态快照
 * @returns {Promise<SystemStatusSnapshot>} 与 GET /api/system 一致的系统状态
 * @description 抽成公共函数供 /api/system 与 /api/bootstrap 复用，避免两处重复构造
 */
export const getSystemStatus = async (): Promise<SystemStatusSnapshot> => {
  const daemonPidFile = path.join(PROJECT_DIR, 'scripts/reminder_daemon.pid');
  const annualPidFile = path.join(PROJECT_DIR, 'scripts/annual_scheduler.pid');
  const { pid: daemonPid, isRunning: daemonRunning, startTime: daemonStartTime } = readDaemonPidInfo(daemonPidFile);
  const annualPid = readAnnualPid(annualPidFile);

  return {
    projectDir: PROJECT_DIR,
    daemonRunning,
    daemonPid,
    daemonStartTime,
    annualPid,
    serverTime: formatDate(),
    hostname: os.hostname(),
    osRelease: getOsRelease(),
    kernelVersion: os.release(),
    cpuCores: os.cpus().length,
    memory: getMemoryInfo(),
    disk: getDiskInfo(),
    systemUptime: getSystemUptime(),
    nodeVersion: process.version,
  };
};

/**
 * 以 Promise 形式读取 Web 服务状态
 * @returns {Promise<WebServiceStatus>} Web 服务运行状态
 * @description 底层工具是回调式异步，这里包装一层以便聚合接口并发等待
 */
const readWebServiceStatusAsync = (): Promise<WebServiceStatus> =>
  new Promise((resolve) => {
    readWebServiceStatus(resolve);
  });

/**
 * 解析 only 查询参数
 * @param {unknown} raw - express 原始查询值
 * @returns {BootstrapDataKey[] | null | undefined} undefined 表示按默认首屏数据块构造；null 表示参数非法
 * @description 按逗号切分并校验白名单，去重后交给聚合函数跳过不需要的数据块
 */
export const parseBootstrapOnly = (raw: unknown): BootstrapDataKey[] | null | undefined => {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') return null;
  const supportedKeys: BootstrapDataKey[] = [
    'system', 'webService', 'rules', 'logs',
    'config', 'webhooks', 'templates', 'playground', 'amapConfig',
    'rbacRoles', 'apiCategories', 'apiItems',
  ];
  const keys = raw.split(',').map((item) => item.trim()).filter(Boolean);
  if (keys.length === 0 || keys.some((key) => !supportedKeys.includes(key as BootstrapDataKey))) return null;
  return [...new Set(keys)] as BootstrapDataKey[];
};

/**
 * 安全读取单个数据块
 * @param {() => Promise<T>} loader - 数据块加载函数
 * @returns {Promise<T | undefined>} 加载结果，失败时返回 undefined
 * @description 配置页数据块彼此独立；单块失败只让前端对该块降级到原接口，不拖垮整份聚合响应
 */
const safeBlock = async <T>(loader: () => Promise<T>): Promise<T | undefined> => {
  try {
    return await loader();
  } catch {
    return undefined;
  }
};

/**
 * 构建首屏聚合数据
 * @param {Permission[]} permissions - 当前登录用户的权限码列表
 * @param {BootstrapDataKey[]} [only] - 只构造指定的数据块，缺省时只构造首页首屏 4 块
 * @returns {Promise<BootstrapData>} 按权限与 only 裁剪后的聚合数据
 * @description 每一块沿用原接口的权限码；系统状态需查库，Web 服务状态与日志并发获取避免串行等待；
 *   默认下发首页 4 块 + 跨页共享的 playground/templates/webhooks 3 块，其余配置/页面专属块按 only 显式拉取
 */
export const buildBootstrapData = async (
  permissions: Permission[],
  only?: BootstrapDataKey[],
): Promise<BootstrapData> => {
  const can = (permission: Permission): boolean => permissions.includes(permission);
  // 表单字段模板、消息模板字典与 Webhook 列表被多数页面复用，随全站首屏一次下发后由各 Store 缓存
  const defaultKeys: BootstrapDataKey[] = [
    'system', 'webService', 'rules', 'logs', 'playground', 'templates', 'webhooks',
  ];
  const wanted = only ?? defaultKeys;
  const wants = (key: BootstrapDataKey): boolean => wanted.includes(key);
  const data: BootstrapData = {};

  if (wants('system') && can('dashboard:view')) data.system = await getSystemStatus();
  if (wants('rules') && can('rules:view')) data.rules = await readRules();

  const [webService, logs, config, webhooks, templates, playground, amapConfig,
    rbacRoles, apiCategories, apiItems] = await Promise.all([
      wants('webService') && can('web-service:view') ? readWebServiceStatusAsync() : Promise.resolve(undefined),
      wants('logs') && can('logs:view') ? listLogSources() : Promise.resolve(undefined),
      wants('config') && can('config:view')
        ? safeBlock(async () => ({ config: await readPublicEnvConfig() })) : Promise.resolve(undefined),
      wants('webhooks') && can('config:view')
        ? safeBlock(async () => ({ webhooks: await readMaskedWebhooks() })) : Promise.resolve(undefined),
      wants('templates') && can('templates:view') ? safeBlock(readTemplates) : Promise.resolve(undefined),
      wants('playground') && can('playground:view')
        ? safeBlock(async () => ({ data: await listTemplates() })) : Promise.resolve(undefined),
      wants('amapConfig') && can('skill-map:view') ? safeBlock(getAmapJsConfig) : Promise.resolve(undefined),
      wants('rbacRoles') && can('rbac:roles:view') ? safeBlock(getRbacRolesView) : Promise.resolve(undefined),
      wants('apiCategories') && can('api-category:view')
        ? safeBlock(async () => ({ categories: await readApiCategories() })) : Promise.resolve(undefined),
      wants('apiItems') && can('api-management:view')
        ? safeBlock(async () => ({ items: await readApiItems() })) : Promise.resolve(undefined),
    ]);
  if (webService) data.webService = webService;
  if (logs) data.logs = logs;
  if (config) data.config = config;
  if (webhooks) data.webhooks = webhooks;
  if (templates) data.templates = templates;
  if (playground) data.playground = playground;
  if (amapConfig) data.amapConfig = amapConfig;
  if (rbacRoles) data.rbacRoles = rbacRoles;
  if (apiCategories) data.apiCategories = apiCategories;
  if (apiItems) data.apiItems = apiItems;

  return data;
};
