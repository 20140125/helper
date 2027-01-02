import type { RowDataPacket } from 'mysql2';
import type { PoolConnection } from 'mysql2/promise';
import { Rule } from '@/types/rule';
import { Webhook } from '@/types/webhook';
import { formatDate } from './script';
import { getPool } from '@/utils/database/connection';
import { toDateText, normalizeDbDateTime } from '@/utils/database/datetime';
import { readTodayPushedRuleIds } from './messaging';

/**
 * 读取自定义规则列表
 * @returns {Promise<Rule[]>} 规则列表
 * @description 直连 hp_custom_rules，webhookIds 来自 hp_rule_webhooks 关联行；
 *   按 sort_order 返回拖拽排序后的展示顺序，同序号（含未排序的历史数据）按 id 兜底；
 *   pushedToday 由当天推送留档批量派生，供卡片区分「已推送 / 无需推送 / 待推送」
 */
export const readRules = async (): Promise<Rule[]> => {
  const rows = (await getPool().query<RowDataPacket[]>(
    `SELECT r.*, (SELECT GROUP_CONCAT(h.webhook_key) FROM hp_rule_webhooks w JOIN hp_webhooks h ON h.id = w.webhook_id WHERE w.rule_id = r.id) AS webhook_ids
     FROM hp_custom_rules r ORDER BY r.sort_order, r.id`,
  ))[0];
  const rules = rows.map((row) => ({
    id: String(row.rule_key), name: String(row.name ?? ''), type: String(row.type),
    condition: String(row.condition_value ?? ''), time: String(row.time ?? ''),
    message: String(row.message ?? ''), template_id: row.template_id ?? null,
    enabled: Number(row.enabled) === 1,
    custom_content: '', output_mode: '',
    webhookIds: String(row.webhook_ids ?? '').split(',').filter(Boolean),
    created_at: toDateText(row.created_at),
    updated_at: toDateText(row.updated_at),
    lastTriggeredAt: row.last_triggered_at ? toDateText(row.last_triggered_at) : null,
  })) as unknown as Rule[];
  const pushedIds = await readTodayPushedRuleIds(rules);
  return rules.map((rule) => ({ ...rule, pushedToday: pushedIds.has(rule.id) }));
};

/**
 * 按展示序号 UPSERT 单条规则
 * @param {PoolConnection} conn - 规则写入事务的连接
 * @param {Rule} rule - 快照中的单条规则
 * @param {number} sortOrder - 数组下标，即展示顺序
 * @returns {Promise<void>}
 * @description 时间字段经 normalizeDbDateTime 归一，空串与非法文本写 NULL，
 *   避免 MySQL 严格模式报 Incorrect datetime value；last_triggered_at 不回写
 */
const upsertRuleRow = async (conn: PoolConnection, rule: Rule, sortOrder: number): Promise<void> => {
  await conn.execute(
    `INSERT INTO hp_custom_rules
     (rule_key, name, type, condition_value, time, message, template_id, enabled,
      created_at, updated_at, last_triggered_at, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), type = VALUES(type),
       condition_value = VALUES(condition_value), time = VALUES(time),
       message = VALUES(message), template_id = VALUES(template_id),
       enabled = VALUES(enabled), updated_at = VALUES(updated_at),
       sort_order = VALUES(sort_order)`,
    [String(rule.id), String(rule.name ?? ''), String(rule.type ?? 'daily'),
      String(rule.condition ?? ''), String(rule.time ?? '09:00'), String(rule.message ?? ''),
      rule.template_id ?? null, rule.enabled === false ? 0 : 1,
      normalizeDbDateTime(rule.created_at) ?? formatDate(),
      normalizeDbDateTime(rule.updated_at) ?? formatDate(),
      normalizeDbDateTime(rule.lastTriggeredAt), sortOrder],
  );
};

/**
 * 按快照顺序写入全部规则行
 * @param {PoolConnection} conn - 规则写入事务的连接
 * @param {Rule[]} list - 规则完整快照
 * @returns {Promise<void>}
 * @description 无 id 的规则跳过，其余按数组下标作 sort_order
 */
const upsertRuleRows = async (conn: PoolConnection, list: Rule[]): Promise<void> => {
  for (const [sortOrder, rule] of list.entries()) {
    if (!rule?.id) continue;
    await upsertRuleRow(conn, rule, sortOrder);
  }
};

/**
 * 删除不在快照里的规则；空数组表示清空。关联行由 fk_rw_rule ON DELETE CASCADE 清理
 * @param {PoolConnection} conn - 规则写入事务的连接
 * @param {Rule[]} list - 规则完整快照
 * @returns {Promise<void>}
 */
const deleteStaleRules = async (conn: PoolConnection, list: Rule[]): Promise<void> => {
  const keys = list.map((rule) => String(rule.id)).filter(Boolean);
  if (keys.length === 0) {
    await conn.query('DELETE FROM hp_custom_rules');
  } else {
    await conn.query('DELETE FROM hp_custom_rules WHERE rule_key NOT IN (?)', [keys]);
  }
};

/**
 * 按 webhook_key 重建关联表（先删该规则旧关联，再用子查询解析数字外键）
 * @param {PoolConnection} conn - 规则写入事务的连接
 * @param {Rule[]} list - 规则完整快照
 * @returns {Promise<void>}
 * @description webhookIds 去重后按 webhook_key 解析成数字外键
 */
const rebuildRuleWebhooks = async (conn: PoolConnection, list: Rule[]): Promise<void> => {
  for (const rule of list) {
    if (!rule?.id) continue;
    await conn.execute(
      'DELETE FROM hp_rule_webhooks WHERE rule_id = (SELECT id FROM hp_custom_rules WHERE rule_key = ?)',
      [String(rule.id)],
    );
    for (const key of Array.from(new Set((rule.webhookIds ?? []).map(String)))) {
      if (!key.trim()) continue;
      await conn.execute(
        `INSERT INTO hp_rule_webhooks (rule_id, webhook_id)
         SELECT cr.id, w.id FROM hp_custom_rules cr, hp_webhooks w
         WHERE cr.rule_key = ? AND w.webhook_key = ?`,
        [String(rule.id), String(key)],
      );
    }
  }
};

/**
 * 写入自定义规则列表（事务内整份覆盖）
 * @param {Rule[]} rules - 规则列表，**必须是 readRules() 的完整快照**
 * @returns {Promise<void>}
 * @description 不在快照里的规则会被删除（hp_rule_webhooks 由外键级联清理）；
 *   webhookIds 按 webhook_key 解析成数字外键重建 hp_rule_webhooks；
 *   last_triggered_at 只由守护进程的单条 UPDATE 维护，整份覆盖不回写，避免防重失效；
 *   created_at / updated_at / last_triggered_at 经 normalizeDbDateTime 归一，空串与非法文本写 NULL，
 *   避免 MySQL 严格模式报 Incorrect datetime value。
 *   调用方若传入局部数组会删掉其它规则，请勿传增量；
 *   数组顺序即展示顺序，按下标写入 sort_order，拖拽排序因此可跨刷新保留。
 */
export const writeRules = async (rules: Rule[]): Promise<void> => {
  const list = Array.isArray(rules) ? rules : [];
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    await upsertRuleRows(conn, list);

    // 删除不在快照里的规则；空数组表示清空。关联行由 fk_rw_rule ON DELETE CASCADE 清理
    await deleteStaleRules(conn, list);

    // 按 webhook_key 重建关联表（先删该规则旧关联，再用子查询解析数字外键）
    await rebuildRuleWebhooks(conn, list);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

/**
 * 从数据库读取 Webhook 列表
 * @returns {Promise<Webhook[]>} Webhook 列表
 * @description 库中唯一键为 webhook_key，映射回业务层的 id
 */
const readWebhooksFromDb = async (): Promise<Webhook[]> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT webhook_key, name, url, style, created_at, updated_at FROM hp_webhooks ORDER BY id',
  );
  return rows.map((row) => ({
    id: String(row.webhook_key),
    name: String(row.name),
    url: String(row.url),
    style: row.style === null ? '' : String(row.style),
    created_at: toDateText(row.created_at),
    updated_at: toDateText(row.updated_at),
  }));
};

/**
 * 把 Webhook 全量同步到数据库
 * @param {Webhook[]} webhooks - Webhook 列表
 * @returns {Promise<void>}
 * @description 与旧版整份覆盖语义一致：UPSERT 现存项并删除列表外的机器人
 */
const writeWebhooksToDb = async (webhooks: Webhook[]): Promise<void> => {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    for (const webhook of webhooks) {
      await conn.execute(
        `INSERT INTO hp_webhooks (webhook_key, name, url, style, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE name = VALUES(name), url = VALUES(url),
           style = VALUES(style), updated_at = VALUES(updated_at)`,
        [webhook.id, webhook.name, webhook.url, webhook.style ?? '',
          normalizeDbDateTime(webhook.created_at) ?? formatDate(),
          normalizeDbDateTime(webhook.updated_at) ?? formatDate()],
      );
    }
    const keys = webhooks.map((webhook) => webhook.id);
    if (keys.length === 0) {
      await conn.query('DELETE FROM hp_webhooks');
    } else {
      await conn.query('DELETE FROM hp_webhooks WHERE webhook_key NOT IN (?)', [keys]);
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

/**
 * 读取 Webhook 列表
 * @returns {Promise<Webhook[]>} Webhook 列表
 * @description 直接查库；数据库异常由路由层捕获并转成 500
 */
export const readWebhooks = async (): Promise<Webhook[]> => readWebhooksFromDb();

/**
 * 读取下发给前端的脱敏 Webhook 列表
 * @returns {Promise<Webhook[]>} url 中 key 只保留后 8 位的列表
 * @description 供 GET /api/webhooks 与 /api/bootstrap 的 webhooks 数据块复用，
 *   聚合接口同样不能把机器人 key 明文下发；只输出规范字段，剔除历史残留
 */
export const readMaskedWebhooks = async (): Promise<Webhook[]> => {
  const webhooks = await readWebhooks();
  return webhooks.map((w) => ({
    id: w.id,
    name: w.name,
    url: w.url.replace(
      /(key=)([^&]+)/,
      (_match: string, prefix: string, key: string) =>
        `${prefix}${'*'.repeat(Math.max(0, key.length - 8))}${key.slice(-8)}`,
    ),
    style: w.style,
    created_at: w.created_at,
    updated_at: w.updated_at,
  }));
};

/**
 * 写入 Webhook 列表
 * @param {Webhook[]} webhooks - Webhook 列表
 * @returns {Promise<void>}
 * @description hp_webhooks 是唯一真源，Web 与 shell 都直连该表；数据库异常由路由层捕获并转成 500
 */
export const writeWebhooks = async (webhooks: Webhook[]): Promise<void> => {
  await writeWebhooksToDb(webhooks);
};
