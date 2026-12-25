import type { RowDataPacket } from 'mysql2';
import type { GreetingItem, GreetingsFile, GreetingsGroup } from '@/types/greetings';
import { cachedQuery, invalidateQueryCache } from '@/utils/query-cache';
import { getPool } from '@/utils/database/connection';

/** 写入 hp_greetings 的命名型分组 */
const GREETING_GROUPS: Array<Exclude<GreetingsGroup, 'birthday'>> = [
  'solar_terms', 'holidays', 'lunar_festivals', 'special_days',
];

/**
 * 从数据库读取祝福语并还原为嵌套结构（缓存加载器）
 * @returns {Promise<GreetingsFile>} 原始嵌套结构；表为空时返回默认结构
 * @description 真源为 hp_greetings，birthday 按 id 顺序收集模板，保持哈希取模结果稳定
 */
const loadGreetingsFileFromDb = async (): Promise<GreetingsFile> => {
  const rows = (await getPool().query<RowDataPacket[]>(
    'SELECT category, name, content FROM hp_greetings ORDER BY id',
  ))[0];
  const file: GreetingsFile = {
    solar_terms: {}, holidays: {}, lunar_festivals: {}, special_days: {},
    birthday: { templates: [] },
  };
  for (const row of rows) {
    const category = String(row.category);
    const content = String(row.content ?? '');
    if (category === 'birthday') {
      file.birthday.templates.push(content);
    } else if (GREETING_GROUPS.includes(category as Exclude<GreetingsGroup, 'birthday'>)) {
      (file[category as Exclude<GreetingsGroup, 'birthday'>] as Record<string, string>)[String(row.name)] = content;
    }
  }
  return file;
};

/**
 * 读取祝福语（缓存）
 * @returns {Promise<GreetingsFile>} 原始嵌套结构
 * @description 祝福语读多写少，命中内存不查库；写回后失效 `content:`，外部改库由 60 秒 TTL 兜底。
 *   返回副本，避免管理页读-改-写污染缓存
 */
export const readGreetingsFile = async (): Promise<GreetingsFile> =>
  cachedQuery('content:greetings', loadGreetingsFileFromDb, { cloneOnRead: true });

/**
 * 写入祝福语（事务内整表替换）
 * @param {GreetingsFile} data - 完整文件结构
 * @returns {Promise<void>}
 * @description 与原 writeBusiness 一致：命名型分组按 category/name 落行，birthday 按 template_N 编号
 */
export const writeGreetingsFile = async (data: GreetingsFile): Promise<void> => {
  const rows: Array<{ category: string; name: string; content: string }> = [];
  for (const group of GREETING_GROUPS) {
    for (const [name, content] of Object.entries(data[group] ?? {})) {
      rows.push({ category: group, name, content: String(content) });
    }
  }
  (data.birthday?.templates ?? []).forEach((content, index) => {
    rows.push({ category: 'birthday', name: `template_${index + 1}`, content: String(content) });
  });
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('DELETE FROM hp_greetings');
    for (let index = 0; index < rows.length; index += 40) {
      const chunk = rows.slice(index, index + 40);
      const placeholders = chunk.map(() => '(?, ?, ?)').join(', ');
      const values = chunk.flatMap((row) => [row.category, row.name, row.content]);
      await conn.execute(`INSERT INTO hp_greetings (category, name, content) VALUES ${placeholders}`, values);
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  invalidateQueryCache('content:');
};

/**
 * 将原始嵌套结构展开为扁平化条目数组
 * @description ID 规则：
 *   - 命名型分组（solar_terms / holidays / lunar_festivals / special_days）：`<group>::<name>`
 *   - 生日模板（birthday）：`birthday::<index>`
 */
export const flattenGreetings = (file: GreetingsFile): GreetingItem[] => {
  const items: GreetingItem[] = [];
  const namedGroups: Array<Exclude<GreetingsGroup, 'birthday'>> = [
    'solar_terms',
    'holidays',
    'lunar_festivals',
    'special_days',
  ];
  for (const group of namedGroups) {
    const record = file[group] ?? {};
    for (const [name, content] of Object.entries(record)) {
      items.push({ id: `${group}::${name}`, group, name, content });
    }
  }
  file.birthday.templates.forEach((content, index) => {
    items.push({ id: `birthday::${index}`, group: 'birthday', name: '', content });
  });
  return items;
};

/**
 * 按扁平化条目列表回写原始嵌套结构
 * @description 命名型分组使用 name 作为 key；birthday 按出现顺序收集 content
 */
export const rebuildGreetingsFile = (items: GreetingItem[]): GreetingsFile => {
  const file: GreetingsFile = {
    solar_terms: {},
    holidays: {},
    lunar_festivals: {},
    special_days: {},
    birthday: { templates: [] },
  };
  for (const item of items) {
    if (item.group === 'birthday') {
      file.birthday.templates.push(item.content);
    } else {
      if (!item.name) continue;
      file[item.group][item.name] = item.content;
    }
  }
  return file;
};

/**
 * 读取并展开为扁平化条目列表（路由层便捷使用）
 * @returns {Promise<GreetingItem[]>} 扁平化条目列表
 */
export const readGreetingItems = async (): Promise<GreetingItem[]> =>
  flattenGreetings(await readGreetingsFile());
