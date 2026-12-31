/**
 * SQL 结果集导出 CSV
 * @description 列名与单元格统一加引号转义，带 UTF-8 BOM 便于 Excel 打开；
 *              对公式型文本做注入防护，避免导出文件在表格软件里被执行
 */

import type { SqlExecution } from '@/types/database';

/** 两位补零 */
const pad2 = (value: number): string => String(value).padStart(2, '0');

/**
 * 转义 CSV 单元格
 * @param value - 已序列化的单元格文本
 */
const escapeCell = (value: string | null): string => {
  const text = value ?? '';
  // 纯负数 / 小数保持原样，其余以 = + - @ 开头的文本加单引号防公式注入
  const isNumber = /^-?\d+(\.\d+)?$/.test(text);
  const guarded = !isNumber && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${guarded.replace(/"/g, '""')}"`;
};

/**
 * 把结果集下载为 CSV 文件
 * @param result - 查询结果（列名 + 二维数组）
 * @param name - 文件名前缀
 * @description 只导出当前页 / 当前结果集的行，与页面展示内容一致；不落服务器磁盘
 */
export const exportResultCsv = (result: SqlExecution | null, name: string): void => {
  if (!result || result.rows.length === 0) return;
  const lines = [
    result.columns.map(escapeCell).join(','),
    ...result.rows.map((row) => row.map(escapeCell).join(',')),
  ];
  const blob = new Blob(['\ufeff', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const now = new Date();
  const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`
    + `${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}_${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
