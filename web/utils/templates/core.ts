import type { RowDataPacket } from 'mysql2';
import { cachedQuery, invalidateQueryCache } from '@/utils/query-cache';
import { getPool } from '@/utils/database/connection';

/** /raw 全文由三张业务表合成，文档级说明固定由代码给出 */
const DOC_DESCRIPTION = 'Helper 智能提醒系统消息模板配置';
const DOC_METADATA = { author: 'helper', version: '1.0.0' };

/** 三张业务表的写入列 */
const TEMPLATE_COLUMNS = ['template_key', 'style', 'content', 'version'] as const;
const STYLE_COLUMNS = ['style_key', 'name', 'description', 'target'] as const;
const NAME_COLUMNS = ['template_key', 'display_name'] as const;

/**
 * 从三张业务表还原完整模板配置
 * @returns {Promise<Record<string, unknown>>} 模板配置文档
 * @description /raw 全文是三表的合成视图，没有独立的元数据表或 KV 通道
 */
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
    description: DOC_DESCRIPTION,
    templates: body, styles: styleMap, template_names: nameMap,
    metadata: DOC_METADATA,
  };
};

/**
 * 把配置展开写入三张表（事务内整表替换）
 * @param {Record<string, unknown>} doc - 模板配置文档
 * @returns {Promise<void>}
 * @description 只落三表承载的字段；/raw 里的其它自定义字段不保留
 */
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
 * 读取模板配置对象（缓存）
 * @returns {Promise<Record<string, unknown>>} 三张业务表合成的完整配置
 * @description 模板在每次消息渲染时都要读，命中内存不查库；写回后失效 `content:`，
 *   外部改库由 60 秒 TTL 兜底。返回副本避免读-改-写污染缓存
 */
export const readTemplates = async (): Promise<Record<string, unknown>> =>
  cachedQuery('content:templates', readFromTables, { cloneOnRead: true });

/**
 * 写入模板配置：展开到三张业务表
 * @param {Record<string, unknown>} templates - 模板配置对象
 * @returns {Promise<void>}
 * @description 成功后失效内容缓存，下一次渲染立即拿到新模板
 */
export const writeTemplates = async (templates: Record<string, unknown>): Promise<void> => {
  await writeToTables(templates);
  invalidateQueryCache('content:');
};

/**
 * 读取 /raw 编辑器的原始全文
 * @returns {Promise<string>} 三张业务表合成的 JSON 全文
 */
export const readRawTemplates = async (): Promise<string> =>
  JSON.stringify(await readTemplates(), null, 2);

/**
 * 写入 /raw 原始全文：解析后展开到三张业务表
 * @param {string} content - 完整 JSON 字符串
 * @returns {Promise<void>}
 */
export const writeRawTemplates = async (content: string): Promise<void> => {
  const doc = JSON.parse(content) as Record<string, unknown>;
  await writeTemplates(doc);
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
  // 可选占位符为空时折叠多余空行，避免消息里留出空白块（脚本侧 renderer.sh 同口径）
  rendered = rendered.replace(/\n{3,}/g, '\n\n');
  const unresolved = rendered.match(/\{[^}]+\}/g) ?? [];
  return { rendered, unresolved };
};
