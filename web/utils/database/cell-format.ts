/**
 * mysql2 单元格序列化
 * @description 把 Buffer / Date / BigInt / JSON 等特殊返回类型统一转成可安全 JSON 化的文本，
 *              二进制只给类型与体积占位，避免 MB 级内容塞进接口响应
 */

/** mysql2 字段类型：DATE（DATETIME / TIMESTAMP 分别是 12 / 7，仍带时分秒） */
const MYSQL_TYPE_DATE = 10;

/** 数字补零到两位 */
const pad2 = (value: number): string => String(value).padStart(2, '0');

/**
 * 按本地时间格式化 Date，不用 toISOString
 * @param {Date} value - mysql2 返回的日期单元格
 * @param {boolean} withTime - 是否带时分秒
 * @returns {string} YYYY-MM-DD 或 YYYY-MM-DD HH:mm:ss
 * @description mysql2 把 DATE 构造成服务器本地午夜，toISOString() 会转成 UTC：
 *   东八区的 2027-01-01 会显示成 2026-12-31T16:00:00.000Z，数据预览像「日期少一天」
 */
const formatLocalDate = (value: Date, withTime: boolean): string => {
  const date = `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
  return withTime
    ? `${date} ${pad2(value.getHours())}:${pad2(value.getMinutes())}:${pad2(value.getSeconds())}`
    : date;
};

/**
 * 把二进制单元格转成可读占位
 * @param {Buffer} value - mysql2 返回的 LONGBLOB / BLOB 值
 * @returns {string} 形如「[图片 JPEG · 922 KB]」
 */
const describeBinaryCell = (value: Buffer): string => {
  const head = value.subarray(0, 12);
  let label = '二进制数据';
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) label = '图片 JPEG';
  else if (head.subarray(1, 4).toString('ascii') === 'PNG') label = '图片 PNG';
  else if (head.subarray(0, 3).toString('ascii') === 'GIF') label = '图片 GIF';
  else if (head.subarray(0, 4).toString('ascii') === 'RIFF'
    && head.subarray(8, 12).toString('ascii') === 'WEBP') label = '图片 WEBP';
  const size = value.length >= 1024 * 1024
    ? `${(value.length / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(value.length / 1024))} KB`;
  return `[${label} · ${size}]`;
};

/**
 * 把数据库单元格序列化为可安全 JSON 化的文本
 * @param {unknown} value - mysql2 返回的单元格值
 * @param {number} [columnType] - 字段类型码，用于区分 DATE 与带时间的类型
 * @returns {string | null} 可 JSON 化的文本
 */
export const serializeCell = (value: unknown, columnType?: number): string | null => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return formatLocalDate(value, columnType !== MYSQL_TYPE_DATE);
  if (Buffer.isBuffer(value)) return describeBinaryCell(value);
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};
