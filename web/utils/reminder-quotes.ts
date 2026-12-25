import type { RowDataPacket } from 'mysql2';
import type {
  ReminderQuoteItem,
  ReminderQuotesBucket,
  ReminderQuotesFile,
} from '@/types/reminder-quotes';
import { REMINDER_QUOTES_BUCKETS } from '@/types/reminder-quotes';
import { cachedQuery, invalidateQueryCache } from '@/utils/query-cache';
import { getPool } from '@/utils/database/connection';

const MEAL_KEYS: Array<'breakfast' | 'lunch' | 'dinner'> = ['breakfast', 'lunch', 'dinner'];
const WEEKDAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'weekend'] as const;

const buildDefaultFile = (): ReminderQuotesFile => {
  const emptyNutrition = (): Record<string, string[]> =>
    WEEKDAY_KEYS.reduce<Record<string, string[]>>((acc, key) => {
      acc[key] = [];
      return acc;
    }, {});
  return {
    weekend: { description: '', messages: [] },
    workday_adjust: { description: '', advance_reminders: [], today_reminders: [] },
    quotes: { description: '', quotes: [] },
    breakfast: { description: '', tips: [], nutrition_advice: emptyNutrition() },
    lunch: { description: '', tips: [], nutrition_advice: emptyNutrition() },
    dinner: { description: '', tips: [], nutrition_advice: emptyNutrition() },
  };
};

/** 库字段 → 寄语桶名（与 hp_reminder_quotes 的 category / weekday 约定一致） */
const dbToBucket = (category: string, weekday: string): ReminderQuotesBucket | null => {
  if (category === 'weekend') return 'weekend.messages';
  if (category === 'workday_adjust_advance') return 'workday_adjust.advance_reminders';
  if (category === 'workday_adjust_today') return 'workday_adjust.today_reminders';
  if (category === 'quotes') return 'quotes.quotes';
  const meal = MEAL_KEYS.find((item) => category.startsWith(`${item}_`));
  if (!meal) return null;
  if (category === `${meal}_tips`) return `${meal}.tips` as ReminderQuotesBucket;
  return `${meal}.nutrition_advice.${weekday}` as ReminderQuotesBucket;
};

/** 寄语桶名 → 库字段 */
const bucketToDb = (bucket: string): { category: string; weekday: string } => {
  if (bucket === 'weekend.messages') return { category: 'weekend', weekday: '' };
  if (bucket === 'workday_adjust.advance_reminders') return { category: 'workday_adjust_advance', weekday: '' };
  if (bucket === 'workday_adjust.today_reminders') return { category: 'workday_adjust_today', weekday: '' };
  if (bucket === 'quotes.quotes') return { category: 'quotes', weekday: '' };
  const [meal, kind, day] = bucket.split('.');
  return kind === 'tips'
    ? { category: `${meal}_tips`, weekday: '' }
    : { category: `${meal}_nutrition`, weekday: day ?? '' };
};

/**
 * 从数据库读取寄语并还原嵌套结构（缓存加载器，缺字段补默认值）
 * @returns {Promise<ReminderQuotesFile>} 完整结构
 * @description 真源为 hp_reminder_quotes，ORDER BY id 保证各桶内数组顺序稳定
 */
const loadReminderQuotesFileFromDb = async (): Promise<ReminderQuotesFile> => {
  const rows = (await getPool().query<RowDataPacket[]>(
    'SELECT category, weekday, content FROM hp_reminder_quotes ORDER BY id',
  ))[0];
  const file = buildDefaultFile();
  for (const row of rows) {
    const bucket = dbToBucket(String(row.category), String(row.weekday ?? ''));
    if (!bucket) continue;
    const list = readBucket(file, bucket);
    if (Array.isArray(list)) list.push(String(row.content ?? ''));
  }
  return file;
};

/**
 * 读取寄语（缓存）
 * @returns {Promise<ReminderQuotesFile>} 完整结构
 * @description 寄语读多写少，命中内存不查库；写回后失效 `content:`，外部改库由 60 秒 TTL 兜底。
 *   返回副本，避免管理页读-改-写污染缓存
 */
export const readReminderQuotesFile = async (): Promise<ReminderQuotesFile> =>
  cachedQuery('content:quotes', loadReminderQuotesFileFromDb, { cloneOnRead: true });

/**
 * 写入寄语（事务内整表替换）
 * @param {ReminderQuotesFile} data - 完整文件结构
 * @returns {Promise<void>}
 * @description 按 REMINDER_QUOTES_BUCKETS 顺序展开成 category / weekday / content 行，
 *   与旧版 writeBusiness 的桶间顺序一致
 */
export const writeReminderQuotesFile = async (data: ReminderQuotesFile): Promise<void> => {
  const rows: Array<{ category: string; weekday: string; content: string }> = [];
  for (const bucket of REMINDER_QUOTES_BUCKETS) {
    const { category, weekday } = bucketToDb(bucket);
    for (const content of readBucket(data, bucket)) {
      rows.push({ category, weekday, content: String(content) });
    }
  }
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('DELETE FROM hp_reminder_quotes');
    for (let index = 0; index < rows.length; index += 40) {
      const chunk = rows.slice(index, index + 40);
      const placeholders = chunk.map(() => '(?, ?, ?)').join(', ');
      const values = chunk.flatMap((row) => [row.category, row.weekday, row.content]);
      await conn.execute(`INSERT INTO hp_reminder_quotes (category, weekday, content) VALUES ${placeholders}`, values);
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

/** 从指定 bucket 读出字符串数组 */
const readBucket = (file: ReminderQuotesFile, bucket: ReminderQuotesBucket): string[] => {
  if (bucket === 'weekend.messages') return file.weekend.messages;
  if (bucket === 'workday_adjust.advance_reminders') return file.workday_adjust.advance_reminders;
  if (bucket === 'workday_adjust.today_reminders') return file.workday_adjust.today_reminders;
  if (bucket === 'quotes.quotes') return file.quotes.quotes;
  for (const meal of MEAL_KEYS) {
    if (bucket === `${meal}.tips`) return file[meal].tips;
    for (const day of WEEKDAY_KEYS) {
      if (bucket === `${meal}.nutrition_advice.${day}`) {
        return file[meal].nutrition_advice[day] ?? [];
      }
    }
  }
  return [];
};

/** 将字符串数组写回指定 bucket */
const writeBucket = (file: ReminderQuotesFile, bucket: ReminderQuotesBucket, list: string[]): void => {
  if (bucket === 'weekend.messages') {
    file.weekend.messages = list;
    return;
  }
  if (bucket === 'workday_adjust.advance_reminders') {
    file.workday_adjust.advance_reminders = list;
    return;
  }
  if (bucket === 'workday_adjust.today_reminders') {
    file.workday_adjust.today_reminders = list;
    return;
  }
  if (bucket === 'quotes.quotes') {
    file.quotes.quotes = list;
    return;
  }
  for (const meal of MEAL_KEYS) {
    if (bucket === `${meal}.tips`) {
      file[meal].tips = list;
      return;
    }
    for (const day of WEEKDAY_KEYS) {
      if (bucket === `${meal}.nutrition_advice.${day}`) {
        file[meal].nutrition_advice[day] = list;
        return;
      }
    }
  }
};

/**
 * 展开为扁平化条目
 * @description ID 规则：`<bucket>::<index>`
 */
export const flattenReminderQuotes = (file: ReminderQuotesFile): ReminderQuoteItem[] => {
  const items: ReminderQuoteItem[] = [];
  for (const bucket of REMINDER_QUOTES_BUCKETS) {
    const list = readBucket(file, bucket);
    list.forEach((content, index) => {
      items.push({ id: `${bucket}::${index}`, bucket, content });
    });
  }
  return items;
};

/** 按条目列表重建原始结构 */
export const rebuildReminderQuotesFile = (items: ReminderQuoteItem[], base: ReminderQuotesFile): ReminderQuotesFile => {
  // 先清空所有受控桶，保留 description
  const buckets: Record<string, string[]> = {};
  for (const bucket of REMINDER_QUOTES_BUCKETS) {
    buckets[bucket] = [];
  }
  for (const item of items) {
    if (!REMINDER_QUOTES_BUCKETS.includes(item.bucket)) continue;
    buckets[item.bucket].push(item.content);
  }
  for (const bucket of REMINDER_QUOTES_BUCKETS) {
    writeBucket(base, bucket, buckets[bucket]);
  }
  return base;
};

/** 判断 bucket 是否合法 */
export const isValidReminderBucket = (bucket: string): bucket is ReminderQuotesBucket =>
  (REMINDER_QUOTES_BUCKETS as string[]).includes(bucket);

/**
 * 读取并展开为扁平化条目（路由层便捷使用）
 * @returns {Promise<ReminderQuoteItem[]>} 扁平化条目列表
 */
export const readReminderQuoteItems = async (): Promise<ReminderQuoteItem[]> =>
  flattenReminderQuotes(await readReminderQuotesFile());
