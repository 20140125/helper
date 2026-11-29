/**
 * 已有业务表 CLI（供 scripts/cache_db.sh 调用）
 * @description shell 通道的 stdout 是数据通道，除 read / list / mtime / query 外不产生任何输出；
 *   exec 从 stdin 读一组参数化写语句，在单事务内执行，专供 shell 直连业务表写入
 */
import fs from 'fs';
import path from 'path';
import type { RowDataPacket } from 'mysql2';
import dotenv from 'dotenv';
import { getPool } from '@/utils/database/connection';
import {
  deleteTableKey,
  listTableEntries,
  readTableBody,
  tableKeyExists,
  tableKeyMtime,
  writeTableBody,
} from '@/utils/database/cache-tables';

dotenv.config({ path: path.join(__dirname, '../.env') });

const [op, key = ''] = process.argv.slice(2);

/**
 * 只读 SQL 校验
 * @description shell 传入的查询只允许单条 SELECT 且必须落在 hp_* 业务表上，
 *   防止误把写语句、多语句或注入带进只读通道。
 */
const assertReadOnlyQuery = (sql: string): void => {
  const normalized = sql.trim().replace(/\s+/g, ' ');
  if (!/^SELECT\s/i.test(normalized)) throw new Error('仅支持 SELECT 查询');
  if (normalized.includes(';')) throw new Error('不接受分号或多语句');
  if (/-{2}|\/\*|\*\//.test(normalized)) throw new Error('不接受 SQL 注释');
  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|TRUNCATE|SET|CALL|LOAD_FILE|OUTFILE|DUMPFILE)\b/i.test(normalized)) {
    throw new Error('仅支持只读查询');
  }
  if (!/\bFROM\s+`?hp_[a-z0-9_]+`?/i.test(normalized)) throw new Error('仅允许查询 hp_ 业务表');
};

/** 单条写语句 + 参数 */
interface WriteStatement {
  sql: string;
  params?: unknown[];
}

/**
 * 直连写 SQL 校验
 * @description 只允许对 hp_* 业务表做单条 INSERT / UPDATE / DELETE，禁注释与多语句，
 *   并校验占位符个数与参数个数一致，避免 shell 拼错参数导致静默写坏数据。
 */
const assertWriteStatement = (item: WriteStatement): void => {
  const normalized = item.sql.trim().replace(/\s+/g, ' ');
  if (!/^(INSERT|UPDATE|DELETE)\s/i.test(normalized)) throw new Error('仅支持 INSERT / UPDATE / DELETE');
  if (normalized.includes(';')) throw new Error('不接受分号或多语句');
  if (/-{2}|\/\*|\*\//.test(normalized)) throw new Error('不接受 SQL 注释');
  if (/\b(SELECT|DROP|ALTER|CREATE|TRUNCATE|CALL|LOAD_FILE|OUTFILE|DUMPFILE|REPLACE)\b/i.test(normalized)) {
    throw new Error('仅支持对单表的数据写入');
  }
  if (!/^(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+`?hp_[a-z0-9_]+`?/i.test(normalized)) {
    throw new Error('仅允许写 hp_ 业务表');
  }
  const params = item.params ?? [];
  const placeholders = (item.sql.match(/\?/g) ?? []).length;
  if (placeholders !== params.length) {
    throw new Error(`参数个数不匹配：${placeholders} 个占位符 / ${params.length} 个参数`);
  }
};

/** 命令入口 */
const main = async (): Promise<void> => {
  switch (op) {
    case 'read': {
      const body = await readTableBody(key);
      if (body !== null) process.stdout.write(body);
      break;
    }
    case 'write': {
      if (!key) throw new Error('缺少缓存键');
      await writeTableBody(key, fs.readFileSync(0, 'utf-8'));
      break;
    }
    case 'exists': {
      if (!(await tableKeyExists(key))) process.exitCode = 1;
      break;
    }
    case 'delete': {
      await deleteTableKey(key);
      break;
    }
    case 'list': {
      const keys = (await listTableEntries())
        .map((item) => item.key)
        .filter((item) => item.startsWith(key))
        .sort();
      if (keys.length > 0) process.stdout.write(`${keys.join('\n')}\n`);
      break;
    }
    case 'mtime': {
      process.stdout.write(String(await tableKeyMtime(key)));
      break;
    }
    case 'query': {
      // query 操作时第二个参数为只读 SQL，输出平表行 JSON 数组
      assertReadOnlyQuery(key);
      const rows = (await getPool().query<RowDataPacket[]>(key))[0];
      process.stdout.write(JSON.stringify(rows));
      break;
    }
    case 'exec': {
      // exec 从 stdin 读 [{ sql, params }]，全部校验后在单事务内执行
      const raw = fs.readFileSync(0, 'utf-8').trim();
      const statements: WriteStatement[] = raw ? JSON.parse(raw) as WriteStatement[] : [];
      if (!Array.isArray(statements) || statements.length === 0) throw new Error('缺少写入语句');
      if (statements.length > 20) throw new Error('单次写入语句过多');
      statements.forEach(assertWriteStatement);
      const conn = await getPool().getConnection();
      try {
        await conn.beginTransaction();
        for (const item of statements) {
          await conn.execute(item.sql, (item.params ?? []) as never[]);
        }
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
      break;
    }
    default:
      throw new Error(`未知操作：${op}`);
  }
};

main()
  .catch((err: unknown) => {
    process.stderr.write(`缓存访问失败：${(err as Error).message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await getPool().end();
    } catch {
      // 连接池未初始化时忽略，避免覆盖原始错误
    }
  });
