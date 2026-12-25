/**
 * 将 UTC 时间戳格式化为服务器时区（Asia/Hong_Kong，UTC+8）的时间字符串
 * 与电脑本地时区无关，保证显示的始终是服务器真实时间
 * @param {number} timestamp - UTC 时间戳（毫秒）
 * @returns {string} 格式化后的时间字符串（如 "2026/03/13 09:42:28"）
 */
export const formatServerTime = (timestamp: number): string => new Date(timestamp).toLocaleString('zh-CN', {
  timeZone: 'Asia/Hong_Kong',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

/**
 * 把 UTC 时间戳格式化为服务器时区（Asia/Hong_Kong，UTC+8）的日期
 * @param {number} timestamp - UTC 时间戳（毫秒）
 * @returns {string} 形如 2026-12-25 的日期
 * @description 与电脑本地时区无关，用 formatToParts 逐段拼接避免区域格式差异
 */
export const formatServerDate = (timestamp: number): string => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(timestamp));
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

/**
 * 格式化聊天消息时间戳为紧凑格式
 * 与电脑本地时区无关，始终使用服务器时区（Asia/Hong_Kong，UTC+8）
 * @param {number} timestamp - UTC 时间戳（毫秒）
 * @returns {string} 格式化后的时间字符串（今天显示 HH:mm，否则显示 MM-DD HH:mm）
 */
export const formatChatTime = (timestamp: number): string => {
  const d = new Date(timestamp);
  const now = new Date();
  
  const timeStr = formatServerTime(timestamp);

  const dDate = new Date(d.toLocaleString('en-US', { timeZone: 'Asia/Hong_Kong' }));
  const nowDate = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Hong_Kong' }));
  const isToday = dDate.getFullYear() === nowDate.getFullYear()
    && dDate.getMonth() === nowDate.getMonth()
    && dDate.getDate() === nowDate.getDate();

  if (isToday) return timeStr;

  const monthNum = String(dDate.getMonth() + 1).padStart(2, '0');
  const dayNum = String(dDate.getDate()).padStart(2, '0');
  return `${monthNum}-${dayNum} ${timeStr}`;
};

/**
 * 格式化文件大小
 * @param {number} bytes - 文件字节数
 * @returns {string} 格式化后的文件大小字符串（如 "1.2 KB"、"3.4 MB"）
 */
export const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

/**
 * 格式化耗时（毫秒转秒）
 * @param {number} ms - 毫秒数
 * @returns {string} 大于等于 1 秒显示秒文本，否则显示毫秒文本
 */
export const formatDuration = (ms: number): string => ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;

/**
 * 格式化数字为带千分位的文本
 * @param {number} value - 原始数值
 * @returns {string} 带千分位的文本
 */
export const formatNumber = (value: number): string => Number(value ?? 0).toLocaleString();

/**
 * 把 0~1 比率格式化为百分比文本
 * @param {number} rate - 0~1 的比率
 * @returns {string} 保留一位小数的百分比文本
 */
export const formatPercent = (rate: number): string => `${(Number(rate ?? 0) * 100).toFixed(1)}%`;

/**
 * 把整段文本解析成 JSON 并缩进排版
 * @param {string} text - 待解析文本
 * @returns {string | null} 排版后的 JSON；解析失败返回 null，由调用方决定兜底
 */
export const prettifyJson = (text: string): string | null => {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return null;
  }
};

/**
 * 将已用/总量字节数格式化为 "X.X GB / Y.Y GB (Z%)"（i18n 无关）
 * @param {number} used - 已使用字节数
 * @param {number} total - 总字节数
 * @returns {string} 格式化后的占用字符串
 */
export const formatBytesUsage = (used: number, total: number): string => {
  if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) return '未知';
  const toGB = (bytes: number): string => (bytes / 1024 / 1024 / 1024).toFixed(1);
  const percent = Math.round((used / total) * 100);
  return `${toGB(used)} GB / ${toGB(total)} GB (${percent}%)`;
};


/**
 * 将可能包含子目录的文件名编码为安全的 URL 路径
 * @description 仅对每个路径段调用 encodeURIComponent，保留 / 分隔符以匹配后端通配符路由
 * @param filename - 原始文件名（可能包含子目录路径，如 api_responses/foo.json）
 * @returns 编码后的 URL 路径段
 */
export const encodeFilenamePath = (filename: string): string =>
  filename.split('/').map(encodeURIComponent).join('/');

/**
 * 统一日志时间显示为秒级
 * @description 列表与详情接口都用 DATE_FORMAT 返回 YYYY-MM-DD HH:mm:ss；
 *              这里兜底去掉可能残留的毫秒尾巴，表格列与日志详情共用。
 *              毫秒精度不丢，由详情面板的 ts_ms 字段承载
 * @param {string} loggedAt - 日志时间字符串
 * @returns {string} 形如 2026-11-28 17:04:51 的时间
 */
export const formatLogTime = (loggedAt: string): string => {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec(loggedAt);
  return match ? `${match[1]} ${match[2]}` : loggedAt;
};

/**
 * 外部数据时间槽展示为日期
 * @description slot 形如 YYYY-MM-DD 或 YYYY-MM-DDTHH，T 后的小时槽只用于批次去重与最新批次判定；
 *              列表列与批次详情共用此函数，接口参数仍传原始 slot
 * @param {string} slot - 原始时间槽
 * @returns {string} 形如 2026-12-23 的日期
 */
export const formatExternalSlot = (slot: string): string => String(slot ?? '').split('T')[0];
