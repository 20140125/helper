import type { RowDataPacket } from 'mysql2';
import { getPool } from '@/utils/database/connection';
import { readCacheBody, writeCacheBody } from '@/utils/database/cache-tables';

/** 模板全文键：hp_kv_state 保真 /raw 写入的额外字段（description / metadata / placeholders 等） */
const TEMPLATES_KEY = 'message_templates.json';

/** 三张业务表的写入列 */
const TEMPLATE_COLUMNS = ['template_key', 'style', 'content', 'version'] as const;
const STYLE_COLUMNS = ['style_key', 'name', 'description', 'target'] as const;
const NAME_COLUMNS = ['template_key', 'display_name'] as const;

/** 从三张表还原结构化配置（字段与旧 readBusiness 一致） */
const readFromTables = async (): Promise<Record<string, unknown>> => {
  const pool = getPool();
  const templates = (await pool.query<RowDataPacket[]>(
    'SELECT template_key, style, content, version FROM hp_message_templates ORDER BY id',
  ))[0];
  const styles = (await pool.query<RowDataPacket[]>(
    'SELECT style_key, name, description, target FROM hp_template_styles ORDER BY id',
  ))[0];
  const names = (await pool.query<RowDataPacket[]>(
    'SELECT template_key, display_name FROM hp_template_names ORDER BY id',
  ))[0];
  const body: Record<string, Record<string, string>> = {};
  for (const row of templates) {
    const key = String(row.template_key);
    const group = body[key] ?? {};
    group[String(row.style)] = String(row.content ?? '');
    body[key] = group;
  }
  const styleMap: Record<string, unknown> = {};
  for (const row of styles) {
    styleMap[String(row.style_key)] = {
      name: String(row.name ?? ''), description: String(row.description ?? ''), target: String(row.target ?? ''),
    };
  }
  const nameMap: Record<string, string> = {};
  for (const row of names) nameMap[String(row.template_key)] = String(row.display_name ?? '');
  return {
    version: templates[0] ? String(templates[0].version ?? '1.0.0') : '1.0.0',
    description: 'Helper 智能提醒系统消息模板配置',
    templates: body, styles: styleMap, template_names: nameMap,
    metadata: { author: 'helper', version: '1.0.0' },
  };
};

/** 把配置展开写入三张表（事务内整表替换，与旧 writeBusiness 一致） */
const writeToTables = async (doc: Record<string, unknown>): Promise<void> => {
  const version = String(doc.version ?? '1.0.0');
  const templates: Array<Record<string, unknown>> = Object.entries(doc.templates ?? {}).flatMap(([key, styles]) =>
    Object.entries((styles ?? {}) as Record<string, unknown>).map(([style, content]) => ({
      template_key: key, style, content: String(content), version,
    })));
  const styles: Array<Record<string, unknown>> = Object.entries(doc.styles ?? {}).map(([key, value]) => {
    const item = (value ?? {}) as Record<string, unknown>;
    return {
      style_key: key, name: String(item.name ?? ''),
      description: String(item.description ?? ''), target: String(item.target ?? ''),
    };
  });
  const names: Array<Record<string, unknown>> = Object.entries(doc.template_names ?? {}).map(([key, displayName]) => ({
    template_key: key, display_name: String(displayName),
  }));
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('DELETE FROM hp_message_templates');
    await conn.execute('DELETE FROM hp_template_styles');
    await conn.execute('DELETE FROM hp_template_names');
    const batches: Array<[string, readonly string[], Array<Record<string, unknown>>]> = [
      ['hp_message_templates', TEMPLATE_COLUMNS, templates],
      ['hp_template_styles', STYLE_COLUMNS, styles],
      ['hp_template_names', NAME_COLUMNS, names],
    ];
    for (const [table, columns, rows] of batches) {
      for (let index = 0; index < rows.length; index += 40) {
        const chunk = rows.slice(index, index + 40);
        const placeholders = chunk.map(() => `(${columns.map(() => '?').join(', ')})`).join(', ');
        const values = chunk.flatMap((row) => columns.map(
          (column) => (row[column] ?? null) as string | number | null,
        ));
        await conn.execute(
          `INSERT INTO \`${table}\` (${columns.map((c) => `\`${c}\``).join(', ')}) VALUES ${placeholders}`,
          values,
        );
      }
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
 * 读取模板配置对象
 * @returns {Promise<Record<string, unknown>>} 三张表结构 + hp_kv_state 里的额外字段
 * @description 三表字段优先覆盖全文，避免 /raw 里的旧结构遮蔽业务表真源
 */
export const readTemplates = async (): Promise<Record<string, unknown>> => {
  const synth = await readFromTables();
  const raw = await readCacheBody(TEMPLATES_KEY);
  let extra: Record<string, unknown> = {};
  if (raw) {
    try { extra = JSON.parse(raw) as Record<string, unknown>; } catch { /* 全文损坏时忽略 */ }
  }
  return { ...extra, ...synth };
};

/** 写入模板配置：全文保真 + 同步三张表 */
export const writeTemplates = async (templates: Record<string, unknown>): Promise<void> => {
  await writeCacheBody(TEMPLATES_KEY, JSON.stringify(templates, null, 2));
  await writeToTables(templates);
};

/** 读取 /raw 编辑器的原始全文；hp_kv_state 无该键时回退三表合成结果 */
export const readRawTemplates = async (): Promise<string> => {
  const raw = await readCacheBody(TEMPLATES_KEY);
  return raw ?? JSON.stringify(await readFromTables(), null, 2);
};

/** 写入 /raw 原始全文：原样保真 + 同步三张表 */
export const writeRawTemplates = async (content: string): Promise<void> => {
  const doc = JSON.parse(content) as Record<string, unknown>;
  await writeCacheBody(TEMPLATES_KEY, content);
  await writeToTables(doc);
};

/**
 * 渲染模板：将占位符替换为实际值
 * @param {string} template - 模板字符串
 * @param {Record<string, string>} placeholders - 占位符填充数据
 * @returns {{ rendered: string; unresolved: string[] }} 渲染结果和未解析占位符列表
 */
export const renderTemplate = (
  template: string,
  placeholders: Record<string, string>,
): { rendered: string; unresolved: string[] } => {
  let rendered = template;
  for (const [key, value] of Object.entries(placeholders)) {
    const regex = new RegExp(`\\{${key}\\}`, 'g');
    rendered = rendered.replace(regex, String(value));
  }
  const unresolved = rendered.match(/\{[^}]+\}/g) ?? [];
  return { rendered, unresolved };
};
