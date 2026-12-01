/** 用户文档在库内的路径前缀（source_dir / doc_path 第一段） */
export const KNOWLEDGE_USER_DIR = 'knowledge';

/** 单个文档最大字节数（2MB） */
export const KNOWLEDGE_MAX_DOC_BYTES = 2 * 1024 * 1024;

/**
 * 知识文档元信息
 */
export interface KnowledgeDoc {
  /** 文件名（含 .md 后缀） */
  name: string;
  /** 相对项目根的路径（唯一标识，供读取/编辑/删除使用） */
  path: string;
  /** 文档分组（source_dir，如 docs / knowledge） */
  source_dir: string;
  /** 是否只读系统文档（来自非 knowledge/ 目录，不可编辑或删除） */
  readonly: boolean;
  /** 文件字节数 */
  size: number;
  /** 最近修改时间（YYYY-MM-DD HH:mm:ss） */
  updated_at: string;
}

/**
 * 新建知识文档请求体
 */
export interface CreateKnowledgeDocBody {
  /** 文档名（可省略 .md 后缀） */
  name: string;
  /** Markdown 正文 */
  content: string;
}

/**
 * 更新知识文档请求体
 */
export interface UpdateKnowledgeDocBody {
  /** Markdown 正文 */
  content: string;
}

/**
 * 检索测试请求体
 */
export interface SearchKnowledgeBody {
  /** 检索关键词 */
  query: string;
  /** 返回片段数（1~10） */
  top_k?: number;
}

/** 知识文档入库表名 */
export const KNOWLEDGE_DOCS_TABLE = 'hp_knowledge_docs';

/**
 * 知识文档入库列（种子 SQL 与运行时 UPSERT 共用）
 * @description 不包含自增 id、由 source_dir + name 派生的 doc_path，
 *   以及数据库维护的 created_at / updated_at
 */
export const KNOWLEDGE_DOCS_COLUMNS =
  '(`name`, `source_dir`, `is_system`, `content`, `content_hash`, `size_bytes`, `file_mtime`)';



/**
 * 知识文档数据库记录
 * @description doc_path 由 SELECT 派生，不是数据库列；file_mtime / updated_at 为 MySQL DATETIME 文本
 */
export interface KnowledgeDocRecord {
  /** 相对项目根的文档路径（由 source_dir + name 派生） */
  doc_path: string;
  /** 文件名（含 .md） */
  name: string;
  /** 文档分组 */
  source_dir: string;
  /** 1=系统文档 / 0=用户文档 */
  is_system: number;
  /** Markdown 全文 */
  content: string;
  /** 正文 SHA-256 */
  content_hash: string;
  /** 正文 UTF-8 字节数 */
  size_bytes: number;
  /** 最近同步的源文件修改时间 */
  file_mtime: string | null;
  /** 数据库最近更新时间 */
  updated_at: string;
}

/**
 * 供 BM25 索引使用的文档条目
 */
export interface KnowledgeDocEntry {
  /** 相对项目根的文档路径 */
  path: string;
  /** Markdown 全文 */
  content: string;
}
