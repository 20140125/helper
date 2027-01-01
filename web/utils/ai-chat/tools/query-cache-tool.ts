import { isAdminEmail } from '@/utils/auth';
import { getPool } from '@/utils/database/connection';
import type { RowDataPacket } from 'mysql2';
import type { ToolImplementation, ToolResult, ToolContext } from '@/types/ai-chat';

// ──────────────────────────
// query_cache 工具实现：库内业务表查询的唯一入口（会话 / 日志 / 文档 / 脚本取数走各自专用工具）
// 触发示例（仅供维护者参考，不会发送给 LLM）：
//   - "库里有哪些表我能查？"                       → {}（清单模式，返回按权限裁剪的表清单）
//   - "看一下 hp_holiday_data 表的数据"             → { table: 'hp_holiday_data', limit: 50 }
//   - "角色权限配置"                               → { table: 'hp_role_permissions' }
//   - "有哪些祝福语提到了立春"                      → { table: 'hp_greetings', keyword: '立春' }
// ──────────────────────────

/** 合法表名：仅字母、数字、下划线，避免拼接 SQL 时注入（与 database/schema.ts 同口径） */
const TABLE_NAME_PATTERN = /^[A-Za-z0-9_]+$/;

/** 单次返回行数上限与默认值 */
const TABLE_MAX_ROWS = 100;
const TABLE_DEFAULT_ROWS = 20;

/** 单次返回行数据的体积上限（字符）；超出按行截断并用 next_offset 续查 */
const MAX_PAGE_CHARS = 6000;

/** columns 参数允许的最大列数 */
const MAX_SELECTED_COLUMNS = 10;

/** 列名校验：与表名同口径，避免拼接 SQL 时注入 */
const COLUMN_NAME_PATTERN = /^[A-Za-z0-9_]+$/;

/** offset 上限，避免超大偏移拖慢查询 */
const MAX_OFFSET = 100_000;

/** 单个单元格最大字符数，超长截断以免撑爆模型上下文 */
const MAX_CELL_CHARS = 3000;

/** 未显式映射的表统一按数据库管理页权限放行 */
const DEFAULT_TABLE_PERMISSION = 'database:view';

/** 清单里表示「只需登录态、无需权限码」的标识 */
const LOGIN_ONLY_PERMISSION = 'login';

/**
 * 表 → 所需权限码白名单
 * @description 按业务模块对齐 Web 页面权限码，超级管理员不受此表约束；
 *              未登记的表回落到 `database:view`（数据库管理页权限）。
 */
const TABLE_PERMISSION_MAP: Record<string, string> = {
  // 身份与个人偏好（只需登录态，行数据收敛到本人）
  hp_v_user_info: LOGIN_ONLY_PERMISSION,
  hp_ai_chat_skins: LOGIN_ONLY_PERMISSION,
  hp_user_appearance: LOGIN_ONLY_PERMISSION,
  // 权限体系
  hp_permissions: 'rbac:permissions:view',
  hp_roles: 'rbac:roles:view',
  hp_role_permissions: 'rbac:roles:view',
  hp_user_roles: 'rbac:users:view',
  hp_users: 'rbac:users:view',
  hp_permission_requests: 'rbac:requests:view',
  // 系统配置（密钥值按行脱敏）
  hp_env_config: 'config:view',
  // 消息中心与人工客服
  hp_announcements: 'messages:view',
  hp_user_push_preferences: 'messages:view',
  hp_support_seats: 'messages:support',
  // 界面与表单配置
  hp_playground_templates: 'playground:view',
  hp_ai_chat_skin_presets: 'ai-chat:view',
  // API 与分类
  hp_api_items: 'api-management:view',
  hp_api_permissions: 'api-management:view',
  hp_api_categories: 'api-category:view',
  // 内容、模板与祝福语
  hp_greetings: 'greetings:view',
  hp_message_templates: 'templates:view',
  hp_template_names: 'templates:view',
  hp_template_styles: 'templates:view',
  hp_reminder_quotes: 'reminder-quotes:view',
  hp_knowledge_docs: 'knowledge-base:view',
  // 规则、触发器与日志
  hp_custom_rules: 'rules:view',
  hp_rule_push_logs: 'rules:view',
  hp_rule_webhooks: 'rules:view',
  hp_webhooks: 'webhook:view',
  hp_trigger_runs: 'trigger:view',
  hp_trigger_scripts: 'trigger:view',
  hp_run_logs: 'logs:view',
  // AI 配置与运行数据
  hp_ai_skill_docs: 'ai-skill-docs:view',
  hp_ai_skill_dict: 'ai-skill-docs:view',
  hp_ai_model_configs: 'ai-models:view',
  hp_ai_run_traces: 'ai-chat:view',
  hp_ai_inspection_state: 'ai-chat:view',
  // 缓存与日历数据（卡片图片本体为二进制，只回元数据）
  hp_card_images: 'cache:view',
  hp_external_batch: 'cache:view',
  hp_external_item: 'cache:view',
  hp_cache_amap_geocode: 'cache:view',
  hp_cache_dailyword_library: 'cache:view',
  hp_daily_data: 'cache:view',
  hp_holiday_data: 'cache:view',
  hp_month_config: 'cache:view',
  hp_daemon_sent_state: 'cache:view',
  hp_runtime_state: 'cache:view',
  // 数据库运维
  hp_database_audit_logs: 'database:view',
  hp_database_backup_scripts: 'database:view',
};

/**
 * 禁止访问的高敏表
 * @description 验证码、会话/消息正文、长期记忆与审批单等个人数据不进可查清单，
 *              超级管理员也不例外；要看这些能力请用各自专用工具。
 */
const EXCLUDED_TABLES = new Set([
  'hp_verification_codes',
  'hp_ai_approvals',
  'hp_ai_conversations',
  'hp_ai_messages',
  'hp_ai_chat_shares',
  'hp_ai_memory_items',
  'hp_ai_memory_hits',
  'hp_chat_conversations',
  'hp_chat_messages',
  'hp_support_sessions',
  'hp_user_messages',
]);

/** 按登录身份收敛行数据的表：表名 → 用户标识列（非超管只暴露本人行） */
const SELF_FILTER_COLUMNS: Record<string, string> = {
  hp_v_user_info: 'email',
  hp_ai_chat_skins: 'user',
  hp_user_appearance: 'user',
  hp_user_push_preferences: 'user_email',
  hp_ai_run_traces: 'user',
};

/**
 * 敏感列名特征：命中即返回脱敏占位符，绝不明文返回给 LLM / 会话
 * @description key / token / secret 用 (^|_)...(_|$) 边界写法，避免误伤 max_tokens、date_key 等非敏感列
 */
const SENSITIVE_COLUMN_PATTERN = /password|passwd|cookie|credential|api_?key|private_key|verification_code|auth_code|session_id|webhook|dsn|(^|_)(key|token|secret)(_|$)/i;

/** 敏感配置键名特征（与系统配置页同口径：命中即脱敏 env_value） */
const SENSITIVE_CONFIG_KEY_PATTERN = /SECRET|PASSWORD|PASSWD|PASS(_|$)|CREDENTIAL|COOKIE|DSN|WEBHOOK|AUTH|SIGN|(^|_)(KEY|TOKEN)(_|$)/i;

/** 列名不含敏感特征、但值可能带凭据的列（按表登记） */
const CREDENTIAL_COLUMNS_BY_TABLE: Record<string, string[]> = {
  hp_webhooks: ['url'],
};

/** 标志列：不脱敏，便于模型识别哪些值被隐藏 */
const NEVER_MASK_COLUMNS = new Set(['is_secret']);

/** 脱敏占位符（与系统配置页同口径） */
const MASKED = '***（已脱敏）';

/** information_schema 读到的一张表/视图 */
interface DbTableInfo {
  name: string;
  type: 'table' | 'view';
  comment: string;
  approx_rows: number;
}

/** 清单模式对外暴露的一张可查表：只留选表必需字段，避免整包表元数据挤占上下文 */
type VisibleTable = Pick<DbTableInfo, 'name' | 'comment'> & { required_permission: string };

/** 读取当前连接库的全部表与视图（新增表无需改代码即自动纳入清单） */
const readDatabaseTables = async (): Promise<DbTableInfo[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT TABLE_NAME, TABLE_TYPE, TABLE_COMMENT, TABLE_ROWS
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME`,
  );
  return rows.map((row) => ({
    name: String(row.TABLE_NAME ?? row.table_name ?? ''),
    type: row.TABLE_TYPE === 'VIEW' ? 'view' : 'table',
    comment: String(row.TABLE_COMMENT ?? row.table_comment ?? ''),
    approx_rows: Number(row.TABLE_ROWS ?? row.table_rows ?? 0),
  }));
};

/** 查某张表所需的权限码 */
const requiredPermissionFor = (name: string): string =>
  TABLE_PERMISSION_MAP[name] ?? DEFAULT_TABLE_PERMISSION;

/**
 * 判断当前管理员能否查某张表
 * @description 超级管理员全放开；其余管理员按 `ctx.userPermissions` 命中表所需权限码，
 *              身份视图只需登录态（行数据另行收敛到本人）
 */
const canViewTable = (name: string, ctx: ToolContext): boolean =>
  isAdminEmail(ctx.userEmail ?? '')
  || requiredPermissionFor(name) === LOGIN_ONLY_PERMISSION
  || (ctx.userPermissions ?? []).includes(requiredPermissionFor(name));

/** 按权限裁剪并标注所需权限码，同时去掉高敏表 */
const buildVisibleTables = (tables: DbTableInfo[], ctx: ToolContext): VisibleTable[] => tables
  .filter((item) => !EXCLUDED_TABLES.has(item.name) && canViewTable(item.name, ctx))
  .map((item) => ({
    name: item.name,
    comment: item.comment,
    required_permission: requiredPermissionFor(item.name),
  }));

/** 读取一张表的合法列名（列裁剪的校验白名单，同时返回给模型供下一轮精确选列） */
const readTableColumns = async (name: string): Promise<string[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`, [name],
  );
  return rows.map((row) => String(row.COLUMN_NAME ?? row.column_name ?? ''));
};

/** 解析 columns 参数：兼容数组与逗号分隔字符串，去重后返回列名 */
const parseSelectedColumns = (value: unknown): string[] => {
  const list = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : typeof value === 'string' ? value.split(',') : [];
  return [...new Set(list.map((item) => item.trim()).filter(Boolean))];
};

/** 结构化后的行数据及本次命中情况 */
interface SanitizedRows {
  rows: Record<string, unknown>[];
  maskedColumns: string[];
  truncatedColumns: string[];
}

/**
 * 脱敏 + 截断行数据
 * @description 配置表按 is_secret / 键名特征隐藏 env_value；敏感列与凭据列一律隐藏；
 *              超长文本截断、二进制列只回字节数，避免图片本体等大字段撑爆上下文
 */
const sanitizeRows = (rows: RowDataPacket[], tableName: string): SanitizedRows => {
  const maskedColumns = new Set<string>();
  const truncatedColumns = new Set<string>();
  const credentialColumns = new Set(CREDENTIAL_COLUMNS_BY_TABLE[tableName] ?? []);
  const isConfigTable = tableName === 'hp_env_config';
  const result = rows.map((row) => {
    const secretConfig = isConfigTable
      && (Number(row.is_secret) === 1 || SENSITIVE_CONFIG_KEY_PATTERN.test(String(row.env_key ?? '')));
    const out: Record<string, unknown> = {};
    Object.entries(row).forEach(([column, value]) => {
      const shouldMask = (isConfigTable && column === 'env_value' && secretConfig)
        || (!isConfigTable && !NEVER_MASK_COLUMNS.has(column)
          && (credentialColumns.has(column) || SENSITIVE_COLUMN_PATTERN.test(column)));
      if (shouldMask && value !== null && value !== undefined) {
        out[column] = MASKED;
        maskedColumns.add(column);
      } else if (Buffer.isBuffer(value)) {
        out[column] = `（二进制数据 ${value.length} 字节，已隐藏）`;
        truncatedColumns.add(column);
      } else if (typeof value === 'string' && value.length > MAX_CELL_CHARS) {
        out[column] = `${value.slice(0, MAX_CELL_CHARS)}…（已截断）`;
        truncatedColumns.add(column);
      } else {
        out[column] = value;
      }
    });
    return out;
  });
  return { rows: result, maskedColumns: [...maskedColumns], truncatedColumns: [...truncatedColumns] };
};

/** keyword 仅对本页行的字符串值做大小写不敏感子串过滤 */
const filterRows = (rows: Record<string, unknown>[], keyword: string): Record<string, unknown>[] => {
  if (!keyword) return rows;
  return rows.filter((row) => Object.values(row).some(
    (value) => typeof value === 'string' && value.toLowerCase().includes(keyword),
  ));
};

/**
 * 按体积预算裁剪本页行数据
 * @param {Record<string, unknown>[]} rows - 脱敏后的行数据
 * @returns {{ rows: Record<string, unknown>[]; truncated: boolean }} 实际返回行与是否发生裁剪
 * @description 逐行累加 JSON 长度，超出 MAX_PAGE_CHARS 就停止；至少返回一行，避免翻页游标原地不动
 */
const clipRowsByBudget = (rows: Record<string, unknown>[]): { rows: Record<string, unknown>[]; truncated: boolean } => {
  let used = 0;
  let kept = 0;
  for (const row of rows) {
    const size = JSON.stringify(row).length;
    if (kept > 0 && used + size > MAX_PAGE_CHARS) break;
    used += size;
    kept += 1;
  }
  return { rows: rows.slice(0, kept), truncated: kept < rows.length };
};

/** 解析 limit（默认 20，上限 100） */
const parseTableLimit = (value: unknown): number =>
  Math.min(Math.max(Math.trunc(Number(value)) || TABLE_DEFAULT_ROWS, 1), TABLE_MAX_ROWS);

/** 解析 offset（默认 0，上限 100000） */
const parseTableOffset = (value: unknown): number =>
  Math.min(Math.max(Math.trunc(Number(value)) || 0, 0), MAX_OFFSET);

/** 查表前置校验通过后的上下文 */
interface TableAccess {
  name: string;
  info: DbTableInfo;
  requiredPermission: string;
}

/** 解析并校验后的查询入参与 SQL（表名、列名均已过白名单，可安全拼接） */
interface QueryPlan {
  limit: number;
  offset: number;
  keyword: string;
  requestedColumns: string[];
  availableColumns: string[];
  helperColumns: string[];
  selfOnly: boolean;
  sql: string;
  params: string[];
}

/** 本次查询的统计与提示信息 */
interface QueryOutcome {
  fetched: number;
  returned: number;
  hasMore: boolean;
  nextOffset: number;
  truncatedByBudget: boolean;
  maskedColumns: string[];
  truncatedColumns: string[];
  hint: string;
}

/** 分步校验结果：失败时只带 error，成功时为对应阶段的上下文 */
type Prepared<T> = { error: string } | T;

/**
 * 校验表名、存在性、高敏表与权限
 * @description 把全部「不可查询」分支收敛在此，主流程只需处理一次失败判定
 */
const resolveTableAccess = async (
  args: Record<string, unknown>, ctx: ToolContext,
): Promise<Prepared<TableAccess>> => {
  const name = typeof args.table === 'string' ? args.table.trim() : '';
  if (!TABLE_NAME_PATTERN.test(name)) {
    return { error: '表名不合法：仅支持字母、数字与下划线，且必须是当前库的表或视图' };
  }
  const tables = await readDatabaseTables();
  const visibleNames = buildVisibleTables(tables, ctx).map((table) => table.name).join('、');
  const info = tables.find((item) => item.name === name);
  if (!info) {
    return { error: `表 "${name}" 不存在于当前数据库。可用表：${visibleNames}` };
  }
  if (EXCLUDED_TABLES.has(name)) {
    return { error: `表 "${name}" 涉及验证码 / 会话消息 / 审批单等敏感数据，不通过本工具查询；可查表见清单模式（不传 table）` };
  }
  const requiredPermission = requiredPermissionFor(name);
  if (!canViewTable(name, ctx)) {
    return { error: `无权查询 ${name}（需 ${requiredPermission} 权限码）。当前可查表：${visibleNames}` };
  }
  return { name, info, requiredPermission };
};

/** 解析 limit / offset / keyword / columns，并拼出本次查询 SQL */
const resolveQueryPlan = (
  args: Record<string, unknown>, ctx: ToolContext, name: string, availableColumns: string[],
): Prepared<QueryPlan> => {
  const requestedColumns = parseSelectedColumns(args.columns);
  if (requestedColumns.length > MAX_SELECTED_COLUMNS) {
    return { error: `columns 最多 ${MAX_SELECTED_COLUMNS} 列，请只选回答所需的列` };
  }
  const invalidColumns = requestedColumns.filter(
    (column) => !COLUMN_NAME_PATTERN.test(column) || !availableColumns.includes(column),
  );
  if (invalidColumns.length > 0) {
    return { error: `列名不存在或不合法：${invalidColumns.join('、')}。可用列：${availableColumns.join('、')}` };
  }
  // hp_env_config 的脱敏判定依赖 env_key / is_secret，列裁剪时补进查询、返回前剔除
  const helperColumns = requestedColumns.length > 0 && name === 'hp_env_config'
    ? ['env_key', 'is_secret'].filter((column) => availableColumns.includes(column) && !requestedColumns.includes(column))
    : [];
  const projection = requestedColumns.length > 0
    ? [...requestedColumns, ...helperColumns].map((column) => `\`${column}\``).join(', ')
    : '*';
  const selfColumn = SELF_FILTER_COLUMNS[name];
  const selfOnly = Boolean(selfColumn) && !isAdminEmail(ctx.userEmail ?? '');
  // 按用户标识列收敛到本人；多取一行判断 has_more，返回时截回 limit
  const where = selfOnly ? ` WHERE \`${selfColumn}\` = ?` : '';
  const limit = parseTableLimit(args.limit);
  const offset = parseTableOffset(args.offset);
  return {
    limit,
    offset,
    keyword: typeof args.keyword === 'string' ? args.keyword.toLowerCase().trim() : '',
    requestedColumns,
    availableColumns,
    helperColumns,
    selfOnly,
    sql: `SELECT ${projection} FROM \`${name}\`${where} LIMIT ${limit + 1} OFFSET ${offset}`,
    params: selfOnly ? [ctx.userEmail ?? ''] : [],
  };
};

/** 返回前剔除仅为脱敏判定补查的辅助列 */
const dropHelperColumns = (
  rows: Record<string, unknown>[], columns: string[],
): Record<string, unknown>[] => {
  if (columns.length === 0) return rows;
  return rows.map((row) => {
    const out = { ...row };
    columns.forEach((column) => delete out[column]);
    return out;
  });
};

/** 生成本次查询的可恢复提示（无本人记录 / 本页无匹配 / 体积截断） */
const buildQueryHint = (
  plan: QueryPlan, ctx: ToolContext, fetched: number, returned: number,
  nextOffset: number, truncatedByBudget: boolean,
): string => {
  const baseHint = plan.selfOnly && fetched === 0
    ? `；当前登录邮箱 ${ctx.userEmail || '未知'} 在该表中没有本人记录`
    : plan.keyword && returned === 0
      ? '；本页无匹配，可加大 limit 或用 next_offset 翻页继续找'
      : '';
  return `${baseHint}${truncatedByBudget
    ? `；结果超过单次体积上限，已按行截断；可用 columns 只取需要的列，或用 next_offset=${nextOffset} 续查`
    : ''}`.replace(/^；/, '');
};

/** 生成前端展示摘要：把各状态片段按固定顺序拼接，避免主流程堆条件 */
const buildQuerySummary = (name: string, plan: QueryPlan, outcome: QueryOutcome): string =>
  `${name} 取回 ${outcome.fetched} 行、返回 ${outcome.returned} 行（limit=${plan.limit}, offset=${plan.offset}）`
    + `${plan.requestedColumns.length > 0 ? `，按 columns 只取 ${plan.requestedColumns.length} 列` : ''}`
    + `${plan.keyword ? `，keyword 仅在本页过滤` : ''}`
    + `${plan.selfOnly ? '，已按当前登录身份收敛到本人' : ''}`
    + `${outcome.hasMore ? `，还有更多数据可用 next_offset=${outcome.nextOffset} 翻页` : '，已到末页'}`
    + `${outcome.truncatedByBudget ? '，已按体积上限截断，可用 columns 缩小列' : ''}`
    + `${outcome.maskedColumns.length ? `，已脱敏字段：${outcome.maskedColumns.join('、')}` : ''}`
    + `${outcome.truncatedColumns.length ? `，已截断字段：${outcome.truncatedColumns.join('、')}` : ''}`
    + (outcome.hint ? `；${outcome.hint}` : '');

/** 脱敏、体积裁剪、keyword 过滤后组装最终返回体 */
const buildQueryResult = (
  access: TableAccess, plan: QueryPlan, raw: RowDataPacket[], ctx: ToolContext,
): ToolResult => {
  const { rows: sanitized, maskedColumns, truncatedColumns } = sanitizeRows(raw.slice(0, plan.limit), access.name);
  // 体积预算作用于脱敏后的数据；next_offset 指向未返回的第一行，保证翻页不重不漏
  const budget = clipRowsByBudget(dropHelperColumns(sanitized, plan.helperColumns));
  const rows = filterRows(budget.rows, plan.keyword);
  const nextOffset = plan.offset + budget.rows.length;
  const hasMore = raw.length > plan.limit || budget.truncated;
  const outcome: QueryOutcome = {
    fetched: budget.rows.length,
    returned: rows.length,
    hasMore,
    nextOffset,
    truncatedByBudget: budget.truncated,
    maskedColumns,
    truncatedColumns,
    hint: buildQueryHint(plan, ctx, budget.rows.length, rows.length, nextOffset, budget.truncated),
  };
  return {
    ok: true,
    data: {
      table: access.name,
      table_type: access.info.type,
      table_comment: access.info.comment,
      required_permission: access.requiredPermission,
      self_only: plan.selfOnly,
      columns: plan.requestedColumns.length > 0 ? plan.requestedColumns : plan.availableColumns,
      available_columns: plan.availableColumns,
      rows,
      fetched: outcome.fetched,
      returned: outcome.returned,
      keyword: plan.keyword,
      limit: plan.limit,
      offset: plan.offset,
      has_more: hasMore,
      next_offset: hasMore ? nextOffset : null,
      truncated_by_budget: budget.truncated,
      masked_columns: maskedColumns,
      truncated_columns: truncatedColumns,
      hint: outcome.hint,
    },
    summary: buildQuerySummary(access.name, plan, outcome),
  };
};

/** 按表名返回分页行数据（唯一查询路径）：校验 → 解析 → 查询 → 组装，各步独立 */
const handleTableQuery = async (args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> => {
  const access = await resolveTableAccess(args, ctx);
  if ('error' in access) return { ok: false, data: access.error };

  const plan = resolveQueryPlan(args, ctx, access.name, await readTableColumns(access.name));
  if ('error' in plan) return { ok: false, data: plan.error };

  const [raw] = await getPool().query<RowDataPacket[]>(plan.sql, plan.params);
  return buildQueryResult(access, plan, raw, ctx);
};

/**
 * 构建清单模式结果：按权限裁剪的精简表清单 + 用法与边界
 * @param {VisibleTable[]} visibleTables - 当前权限可见的全部表
 * @param {ToolContext} ctx - 调用上下文
 * @param {string} keyword - 按表名 / 注释筛选清单的关键词（空串表示不过滤）
 * @returns {ToolResult} 清单结果
 * @description keyword 只影响清单展示，total_visible_tables 始终给出可见总数，避免模型误判库里只有几张表
 */
const buildListResult = (visibleTables: VisibleTable[], ctx: ToolContext, keyword: string): ToolResult => {
  const matched = keyword
    ? visibleTables.filter((table) => `${table.name} ${table.comment} ${table.required_permission}`.toLowerCase().includes(keyword))
    : visibleTables;
  return {
    ok: true,
    data: {
      available_tables: matched,
      table_count: matched.length,
      total_visible_tables: visibleTables.length,
      list_keyword: keyword,
      permission_scope: {
        is_admin: isAdminEmail(ctx.userEmail ?? ''),
        // 不再整包回传权限码列表：清单已按权限裁剪且逐表标注 required_permission，只给数量即可
        permission_count: (ctx.userPermissions ?? []).length,
        default_permission: DEFAULT_TABLE_PERMISSION,
      },
      table_usage: {
        table: '传 table 指定 available_tables 里的表名查行数据；不传 table 才返回本清单',
        keyword: '清单模式按表名 / 注释 / 权限码筛选表；查表模式只对当前页行的字符串值做子串过滤，不跨页',
        columns: '查表时传 columns 只取需要的列（最多 10 列），可用列名见结果的 available_columns',
        limit_offset: 'limit 默认 20、上限 100；offset 默认 0、上限 100000；has_more=true 时用 next_offset 续查',
        budget: '单次结果按体积上限裁剪，truncated_by_budget=true 时用 columns 缩小列或 next_offset 续查',
        permission: '每项标注 required_permission；超级管理员可查全部，其他管理员需持有对应权限码，未映射表需 database:view，login 表示只需登录态',
        sensitive: '验证码 / 会话消息 / 审批单等高敏表已从清单排除；password / token / secret / webhook 等敏感列与配置密钥值一律脱敏；超长正文截断、二进制列只回字节数；按用户的表非超管只暴露本人行',
      },
      hint: keyword && matched.length === 0 ? `没有表匹配 "${keyword}"，去掉 keyword 看完整清单` : '',
    },
    summary: keyword
      ? `当前可查 ${visibleTables.length} 张表，按 keyword=${keyword} 列出 ${matched.length} 张；传 table 指定表名查数据`
      : `当前可查 ${visibleTables.length} 张数据表（按当前管理员权限裁剪），传 table 指定表名查数据，或用 keyword 缩小清单`,
  };
};

export const queryCacheTool: ToolImplementation = {
  invoke: async (args, ctx): Promise<ToolResult> => {
    const table = typeof args.table === 'string' ? args.table.trim() : '';
    const listKeyword = typeof args.keyword === 'string' ? args.keyword.toLowerCase().trim() : '';
    try {
      return table
        ? await handleTableQuery(args, ctx)
        : buildListResult(buildVisibleTables(await readDatabaseTables(), ctx), ctx, listKeyword);
    } catch (err) {
      return { ok: false, data: `查询数据表失败：${(err as Error).message}` };
    }
  },
};
