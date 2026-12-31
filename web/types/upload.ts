// ==============================
// 文件上传模块：类型与常量
// @description 运行时逻辑放 web/utils/upload/，常量与响应契约放本文件
// ==============================

/** 通用上传允许的扩展名（小写，含点） */
export const UPLOAD_ALLOWED_EXTENSIONS = [
  '.md', '.markdown', '.txt', '.csv', '.json', '.pdf',
  '.png', '.jpg', '.jpeg', '.webp', '.gif',
] as const;

/** 明确拒绝的脚本 / 可执行 / 富文本扩展名（即便不在白名单也给出清晰报错） */
export const UPLOAD_DANGEROUS_EXTENSIONS = [
  '.html', '.htm', '.xhtml', '.svg', '.xml', '.js', '.mjs', '.cjs', '.ts',
  '.php', '.jsp', '.asp', '.aspx', '.sh', '.bash', '.py', '.pl', '.rb',
  '.exe', '.dll', '.bat', '.cmd', '.htaccess', '.swf',
] as const;

/** 允许附带的可疑 MIME 片段（命中即拒绝，与扩展名双重校验） */
export const UPLOAD_DANGEROUS_MIME_PATTERNS = [
  'text/html', 'application/xhtml', 'image/svg', 'javascript', 'php', 'shell',
] as const;

