/**
 * 五级行政区划数据导入脚本（一次性运维工具）
 * @description 从公开数据源 Administrative-divisions-of-China 下载省 / 市 / 区县 / 乡镇街道 / 村居社区
 *   五级 JSON，转成 hp_city_areas 的 level + parent_code 邻接结构后批量写入。
 *   数据下载到系统临时目录并复用缓存，不进入代码仓库；重复执行只补缺失行（INSERT IGNORE）。
 *
 * 用法（在 web 目录执行）：
 *   npx ts-node -r tsconfig-paths/register scripts/import-city-areas.ts
 *   npx ts-node -r tsconfig-paths/register scripts/import-city-areas.ts --refresh  # 强制重新下载
 *   npx ts-node -r tsconfig-paths/register scripts/import-city-areas.ts --dir=/path/to/json
 */
import fs from 'fs';
import path from 'path';
import os from 'os';
import dotenv from 'dotenv';
import { getPool } from '@/utils/database/connection';

dotenv.config({ path: path.join(__dirname, '../.env') });

const BASE_URL = 'https://raw.githubusercontent.com/modood/Administrative-divisions-of-China/master/dist';
const CACHE_DIR = path.join(os.tmpdir(), 'helper-city-areas');
const BATCH_SIZE = 1000;

/** 单层数据源定义 */
interface LevelSource {
  /** 远端 JSON 文件名 */
  file: string;
  /** 层级：1 省 / 2 市 / 3 区县 / 4 乡镇街道 / 5 村居社区 */
  level: number;
  /** JSON 中表示上级 code 的字段，省级为空 */
  parentKey: 'provinceCode' | 'cityCode' | 'areaCode' | 'streetCode' | '';
}

const SOURCES: LevelSource[] = [
  { file: 'provinces.json', level: 1, parentKey: '' },
  { file: 'cities.json', level: 2, parentKey: 'provinceCode' },
  { file: 'areas.json', level: 3, parentKey: 'cityCode' },
  { file: 'streets.json', level: 4, parentKey: 'areaCode' },
  { file: 'villages.json', level: 5, parentKey: 'streetCode' },
];

/** JSON 中单条行政区划记录 */
type AreaRow = Record<string, string> & { code: string; name: string };

/** 解析命令行参数 */
const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const dirArg = args.find((arg) => arg.startsWith('--dir='));
const dataDir = dirArg ? dirArg.slice('--dir='.length) : CACHE_DIR;

/**
 * 下载（或复用缓存的）单层数据文件
 * @param {string} file - JSON 文件名
 * @returns {Promise<string>} 本地文件路径
 */
const ensureFile = async (file: string): Promise<string> => {
  const local = path.join(dataDir, file);
  if (fs.existsSync(local) && !refresh) return local;
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  const response = await fetch(`${BASE_URL}/${file}`);
  if (!response.ok) throw new Error(`下载失败 ${file}: HTTP ${response.status}`);
  fs.writeFileSync(local, Buffer.from(await response.arrayBuffer()));
  return local;
};

/**
 * 批量写入单层数据
 * @param {AreaRow[]} rows - 该层全量记录
 * @param {LevelSource} source - 层级定义
 * @returns {Promise<number>} 实际写入行数
 */
const insertLevel = async (rows: AreaRow[], source: LevelSource): Promise<number> => {
  const pool = getPool();
  let inserted = 0;
  for (let offset = 0; offset < rows.length; offset += BATCH_SIZE) {
    const batch = rows.slice(offset, offset + BATCH_SIZE);
    const values: Array<string | number> = [];
    for (const row of batch) {
      values.push(row.code, row.name, source.level, source.parentKey ? row[source.parentKey] ?? '' : '');
    }
    const placeholders = batch.map(() => '(?, ?, ?, ?)').join(', ');
    await pool.query(
      `INSERT IGNORE INTO hp_city_areas (code, name, level, parent_code) VALUES ${placeholders}`,
      values,
    );
    inserted += batch.length;
    if ((offset / BATCH_SIZE) % 100 === 0) {
      console.log(`  level ${source.level}: ${inserted}/${rows.length}`);
    }
  }
  return inserted;
};

/** 导入入口 */
const main = async (): Promise<void> => {
  const pool = getPool();
  let total = 0;
  for (const source of SOURCES) {
    const local = await ensureFile(source.file);
    const rows = JSON.parse(fs.readFileSync(local, 'utf8')) as AreaRow[];
    if (!Array.isArray(rows)) throw new Error(`${source.file} 不是数组`);
    const count = await insertLevel(rows, source);
    total += count;
    console.log(`level ${source.level} (${source.file}): ${count} 行`);
  }
  const [levelRows] = await pool.query(
    'SELECT level, COUNT(*) AS total FROM hp_city_areas GROUP BY level ORDER BY level',
  );
  console.log('库内各层级行数:', levelRows);
  console.log(`✅ 导入完成，本次处理 ${total} 行`);
  await pool.end();
};

main().catch((err: Error) => {
  console.error('导入失败:', err.message);
  process.exitCode = 1;
});
