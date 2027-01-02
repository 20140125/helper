import type { RowDataPacket } from 'mysql2';
import { cachedQuery, invalidateQueryCache } from '@/utils/query-cache';
import { getPool } from '@/utils/database/connection';
import { formatDate } from '@/utils/script';
import { readEnvFile } from '@/utils/env';
import { PROJECT_DIR } from '@/utils/paths';
import { LEGACY_LLM_KEY_PREFIX } from '@/types/config';

/**
 * 由数据库管理的配置项键名：超级管理员默认验证码
 * @description 值为空表示关闭；可在「系统配置 → 邮件配置」里修改，保存后立即生效
 */
export const DEFAULT_AUTH_CODE_KEY = 'DEFAULT_AUTH_CODE';

/**
 * 由数据库管理的配置项键名：MySQL 全库服务器落盘备份时间
 * @description 值为空表示不执行（默认不设置）；可在「系统配置 → 定时任务调度」里填写 HH:mm 开启
 */
export const SCHED_BACKUP_TIME_KEY = 'SCHED_BACKUP_TIME';

/**
 * 由数据库管理的配置项键名：MySQL 全库服务器落盘备份保留天数
 * @description 默认 7 天（由 32 / 53 号种子写入）；可在「系统配置 → 系统任务调度」修改，
 *   backup_mysql.sh 与数据库管理页「备份与恢复」共用
 */
export const BACKUP_RETENTION_DAYS_KEY = 'BACKUP_RETENTION_DAYS';

/**
 * 由数据库管理的配置项键名：贾维斯完整 system prompt 正文
 * @description 多行文本只能存 hp_env_config.TEXT，不能写进 .env（.env 按行解析会被截断）；
 *   这是唯一真源，代码里不保留任何提示词正文，初始正文由 sql/config/32_env_config.sql 写入；
 *   正文为空时贾维斯没有 system prompt，可在 Web「贾维斯人设」页编辑，保存后下一次对话即时生效
 */
export const AI_PERSONA_KEY = 'AI_PERSONA';

/** 启动时补齐的空值配置行（不覆盖用户已设置的值） */
const ENV_CONFIG_SEEDS = [
  {
    key: DEFAULT_AUTH_CODE_KEY,
    group: '邮件/登录',
    description: '超级管理员默认验证码，留空即关闭',
    sortOrder: 90,
  },
  {
    key: SCHED_BACKUP_TIME_KEY,
    group: '定时任务',
    description: 'MySQL 全库服务器落盘备份时间（HH:mm）；留空即不执行，默认留空',
    sortOrder: 92,
  },
  {
    key: BACKUP_RETENTION_DAYS_KEY,
    group: '定时任务',
    description: 'MySQL 全库服务器落盘备份保留天数（1-365，默认 7）',
    sortOrder: 94,
  },
  {
    key: AI_PERSONA_KEY,
    group: 'AI/贾维斯',
    description: '贾维斯完整 system prompt；数据库为唯一真源，正文为空时请到人设页填写，保存后下一次对话即时生效',
    sortOrder: 93,
  },
  {
    key: 'AUTH_CODE_MAIL_SUBJECT',
    group: '邮件/登录',
    description: '登录验证码邮件主题；留空用「【智能提醒管理平台】登录验证码」',
    sortOrder: 95,
  },
  {
    key: 'AUTH_CODE_MAIL_BRAND',
    group: '邮件/登录',
    description: '登录验证码邮件标题（品牌名）；留空用「智能提醒管理平台」',
    sortOrder: 96,
  },
  {
    key: 'AUTH_CODE_MAIL_SUBTITLE',
    group: '邮件/登录',
    description: '登录验证码邮件副标题；留空用「登录验证码」',
    sortOrder: 97,
  },
  {
    key: 'AUTH_CODE_MAIL_CODE_LABEL',
    group: '邮件/登录',
    description: '验证码卡片内提示语；留空用「您的登录验证码为」',
    sortOrder: 98,
  },
  {
    key: 'AUTH_CODE_MAIL_EXPIRY_HINT',
    group: '邮件/登录',
    description: '有效期提示语，{minutes} 会替换为实际有效分钟数；留空用默认提示',
    sortOrder: 99,
  },
  {
    key: 'AUTH_CODE_MAIL_CODE_COLOR',
    group: '邮件/登录',
    description: '验证码颜色（#RRGGBB）；留空用 #2563eb',
    sortOrder: 100,
  },
  {
    key: 'AUTH_CODE_TTL_MINUTES',
    group: '邮件/登录',
    description: '验证码有效分钟数（1-60）；留空用 5 分钟',
    sortOrder: 101,
  },
];

/**
 * 确保 hp_env_config 中存在由数据库管理的配置项空值行
 * @returns {Promise<void>}
 * @description 存量库没有这些键时补一行空值种子，避免配置页无法保存；已有记录一律不动
 */
export const ensureEnvConfigSeed = async (): Promise<void> => {
  for (const seed of ENV_CONFIG_SEEDS) {
    await getPool().execute(
      `INSERT INTO hp_env_config (env_key, env_value, group_name, description, is_secret, sort_order, updated_at)
       VALUES (?, '', ?, ?, 0, ?, ?)
       ON DUPLICATE KEY UPDATE env_key = VALUES(env_key)`,
      [seed.key, seed.group, seed.description, seed.sortOrder, formatDate()],
    );
  }
  invalidateQueryCache('env:');
};

/**
 * 从数据库读取配置表为扁平对象（缓存加载器）
 * @returns {Promise<Record<string, string>>} 配置项键值对
 */
const loadEnvConfigMapFromDb = async (): Promise<Record<string, string>> => {
  const [rows] = await getPool().query<RowDataPacket[]>('SELECT env_key, env_value FROM hp_env_config');
  const result: Record<string, string> = {};
  for (const row of rows) {
    result[String(row.env_key)] = row.env_value === null ? '' : String(row.env_value);
  }
  return result;
};

/**
 * 读取数据库配置表为扁平对象（缓存）
 * @returns {Promise<Record<string, string>>} 配置项键值对
 * @description 命中内存不查库；`upsertEnvConfig` 保存后立即失效 `env:`，配置页与 AI 工具即时看到新值。
 *   刻意不回退旧值：数据库异常必须向上抛出，保持「默认验证码在库不可用时关闭」等安全语义
 */
export const readEnvConfigMap = async (): Promise<Record<string, string>> =>
  cachedQuery('env:config', loadEnvConfigMapFromDb, { staleOnError: false, cloneOnRead: true });

/**
 * 读取下发给前端的运行时配置
 * @returns {Promise<Record<string, string>>} 剔除 LLM_* 旧键、引导键与签名密钥并附加 PROJECT_DIR 的配置映射
 * @description 供 GET /api/config 与 /api/bootstrap 的 config 数据块复用，保证两处口径一致；
 *   引导连接由 web/.env 提供、JWT_SECRET 只在服务端注入 process.env，两者都不应出现在响应里；
 *   数据库不可用时回退读 web/.env，仍按同一口径过滤，让配置页有内容但不泄露引导凭据
 */
export const readPublicEnvConfig = async (): Promise<Record<string, string>> => {
  let config: Record<string, string>;
  try {
    config = await readEnvConfigMap();
  } catch (err) {
    console.warn('[config] 读取 hp_env_config 失败，回退 web/.env：', (err as Error).message);
    config = readEnvFile();
  }
  Object.keys(config).forEach((key) => {
    if (key.startsWith(LEGACY_LLM_KEY_PREFIX) || PUBLIC_CONFIG_HIDDEN_KEYS.has(key)) delete config[key];
  });
  config.PROJECT_DIR = PROJECT_DIR;
  return config;
};

/** 引导连接键与进程级变量：由 web/.env / 启动环境提供，不由数据库覆盖 */
const BOOTSTRAP_ENV_KEYS = new Set([
  'DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME',
  'NODE_ENV', 'PATH', 'HOME', 'USER', 'SHELL',
]);

/** 不下发到浏览器的键：引导连接 / 进程级变量，以及登录令牌签名密钥 */
const PUBLIC_CONFIG_HIDDEN_KEYS = new Set([...BOOTSTRAP_ENV_KEYS, 'JWT_SECRET']);

/** 可安全注入 process.env 的键名：大写字母、数字、下划线 */
const ENV_KEY_PATTERN = /^[A-Z0-9_]+$/;

/**
 * 把数据库运行时配置注入 process.env
 * @returns {Promise<number>} 注入的配置项数量
 * @description hp_env_config 是运行时配置的唯一真源，web/.env 只保留 DB_* 引导连接。
 *   多行正文（如 AI_PERSONA）不能放进程环境变量，跳过；DB_* 与进程级变量同样跳过，
 *   避免连接池在注入后与自身连接配置冲突。
 */
export const applyDbEnvConfig = async (): Promise<number> => {
  const map = await readEnvConfigMap();
  let count = 0;
  Object.entries(map).forEach(([key, value]) => {
    if (!ENV_KEY_PATTERN.test(key) || BOOTSTRAP_ENV_KEYS.has(key)) return;
    if (/[\r\n]/.test(value)) return;
    process.env[key] = value;
    count += 1;
  });
  return count;
};

/**
 * 写入数据库配置表
 * @param {Record<string, string>} updates - 待写入的配置项
 * @returns {Promise<void>}
 * @description 提交后失效 `env:`，下一次读取立即拿到新配置
 */
export const upsertEnvConfig = async (updates: Record<string, string>): Promise<void> => {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    for (const [key, value] of Object.entries(updates)) {
      await conn.execute(
        `INSERT INTO hp_env_config (env_key, env_value, updated_at) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE env_value = VALUES(env_value), updated_at = VALUES(updated_at)`,
        [key, value, formatDate()],
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  invalidateQueryCache('env:');
};

/**
 * 读取超级管理员默认验证码
 * @returns {Promise<string>} 配置值；数据库不可用时返回空串（关闭默认验证码）
 */
export const getDefaultAuthCode = async (): Promise<string> => {
  try {
    const map = await readEnvConfigMap();
    return map[DEFAULT_AUTH_CODE_KEY] ?? '';
  } catch {
    // 数据库不可用时回退到已加载的进程环境变量（需重启 Web 才生效）
    return process.env[DEFAULT_AUTH_CODE_KEY] ?? '';
  }
};
