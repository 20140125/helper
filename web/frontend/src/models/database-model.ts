import { computed, onMounted, onBeforeUnmount, ref, type Ref, type ComputedRef } from 'vue';
import { DialogPlugin, MessagePlugin } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { DatabaseService } from '@/services/database-service';
import {
  DATABASE_PREVIEW_LIMIT,
  DATABASE_AUDIT_PAGE_LIMIT,
  DATABASE_SQL_HISTORY_KEY,
  DATABASE_SQL_HISTORY_LIMIT,
} from '@/constants/database';
import { buildResultColumns, buildResultRows, exportResultCsv } from '@/utils/database';
import { writeClipboard } from '@/utils/clipboard';
import type { TableColumn } from '@/types/table';
import type { AutoFormField } from '@/types/auto-form';
import type {
  DatabaseStatus,
  DatabaseTable,
  DatabaseTableSchema,
  DatabaseScriptFile,
  DatabaseAuditLog,
  DatabaseBackupStatus,
  DatabaseBackupVerifyResult,
  SqlExecution,
} from '@/types/database';

/**
 * 数据库管理页面数据模型类
 * @description 管理连接状态、库表浏览、SQL 控制台、建表脚本查看与高危初始化操作
 */
export class DatabaseModel extends BaseModel {
  // ==============================
  // 依赖注入（service、store）
  // ==============================

  /**
   * 数据库管理服务实例
   * @type {DatabaseService}
   * @description 封装所有数据库管理相关 HTTP 接口
   */
  service: DatabaseService = new DatabaseService();

  /**
   * 表详情请求序列号
   * @type {number}
   * @description 快速切换表时丢弃过期响应，避免旧结果覆盖新选中表
   */
  private tableSeq = 0;

  /**
   * 脚本内容请求序列号
   * @type {number}
   * @description 快速切换脚本时丢弃过期响应
   */
  private scriptSeq = 0;

  // ==============================
  // 状态变量（ref）
  // ==============================

  /**
   * 数据库连接状态
   * @type {Ref<DatabaseStatus | null>}
   * @description null 表示尚未加载完成
   */
  status: Ref<DatabaseStatus | null> = ref(null);

  /**
   * 库表清单
   * @type {Ref<DatabaseTable[]>}
   * @description 当前库的全部表与视图
   */
  tables: Ref<DatabaseTable[]> = ref([]);

  /**
   * 表清单排序方式
   * @type {Ref<'name' | 'size'>}
   * @description name 按表名升序，size 按数据+索引体积降序（快速定位大表）
   */
  tableSort: Ref<'name' | 'size'> = ref('name');

  /**
   * 表名搜索关键字
   * @type {Ref<string>}
   * @description 用于左侧列表本地过滤
   */
  tableKeyword: Ref<string> = ref('');

  /**
   * 当前选中的表名
   * @type {Ref<string>}
   * @description 空串表示尚未选中任何表
   */
  selectedTable: Ref<string> = ref('');

  /**
   * 当前选中表的结构
   * @type {Ref<DatabaseTableSchema | null>}
   * @description 含字段、索引与建表语句
   */
  schema: Ref<DatabaseTableSchema | null> = ref(null);

  /**
   * 当前选中表的数据预览
   * @type {Ref<SqlExecution | null>}
   * @description 按页返回的前 100 行数据
   */
  preview: Ref<SqlExecution | null> = ref(null);

  /**
   * 数据预览偏移量
   * @type {Ref<number>}
   * @description 翻页时按每页行数递增或递减
   */
  previewOffset: Ref<number> = ref(0);

  /**
   * 右侧详情当前标签页
   * @type {Ref<string>}
   * @description 取值为 schema / rows / ddl
   */
  activeTab: Ref<string> = ref('schema');

  /**
   * 建表脚本清单
   * @type {Ref<DatabaseScriptFile[]>}
   * @description helper_database.sql 与 sql/ 目录下的全部脚本
   */
  scripts: Ref<DatabaseScriptFile[]> = ref([]);

  /**
   * 建表脚本搜索关键字
   * @type {Ref<string>}
   * @description 用于左侧脚本列表本地模糊过滤
   */
  scriptKeyword: Ref<string> = ref('');

  /**
   * 当前查看的脚本路径
   * @type {Ref<string>}
   * @description 相对项目根的路径
   */
  selectedScript: Ref<string> = ref('');

  /**
   * 当前查看的脚本正文
   * @type {Ref<string>}
   * @description 只读展示，不允许在页面编辑
   */
  scriptContent: Ref<string> = ref('');

  /**
   * SQL 控制台输入内容
   * @type {Ref<string>}
   * @description 用户输入的单条 SQL 语句
   */
  sqlText: Ref<string> = ref('');

  /**
   * SQL 执行结果
   * @type {Ref<SqlExecution | null>}
   * @description 最近一次只读查询或写 SQL 的结果
   */
  queryResult: Ref<SqlExecution | null> = ref(null);

  /**
   * SQL 执行中标记
   * @type {Ref<boolean>}
   * @description 防止重复提交
   */
  running: Ref<boolean> = ref(false);

  /**
   * 当前执行中的 SQL 标识
   * @type {Ref<string>}
   * @description 传给后端按 CONNECTION_ID 取消查询，空串表示当前无执行中的语句
   */
  activeRequestId: Ref<string> = ref('');

  /**
   * 最近执行过的 SQL 语句
   * @type {Ref<string[]>}
   * @description 本地持久化，最近 20 条，点击可回填编辑器
   */
  sqlHistory: Ref<string[]> = ref([]);

  /**
   * 数据库操作审计当前页
   * @type {Ref<DatabaseAuditLog[]>}
   * @description 按时间倒序，记录 SQL 与高危操作的执行人、结果与耗时
   */
  audits: Ref<DatabaseAuditLog[]> = ref([]);

  /**
   * 审计记录总条数
   * @type {Ref<number>}
   * @description 用于分页边界判断
   */
  auditTotal: Ref<number> = ref(0);

  /**
   * 审计列表偏移量
   * @type {Ref<number>}
   * @description 翻页时按每页行数递增或递减
   */
  auditOffset: Ref<number> = ref(0);

  /**
   * 审计列表加载中标记
   * @type {Ref<boolean>}
   * @description 控制刷新按钮 loading，避免重复点击
   */
  auditsLoading: Ref<boolean> = ref(false);

  /**
   * 近期是否已有成功全库备份
   * @type {Ref<boolean>}
   * @description 由 /database/backup-status 的 hasRecentBackup 推导，与后端 30 分钟窗口硬门控同源；不再依赖本会话内存
   */
  backupReady: Ref<boolean> = ref(false);

  /**
   * 备份状态查询中标记
   * @type {Ref<boolean>}
   * @description 打开初始化抽屉或核验门控时显示加载反馈，避免重复提交
   */
  backupStatusLoading: Ref<boolean> = ref(false);

  /**
   * 备份状态查询失败标记
   * @type {Ref<boolean>}
   * @description 查询失败时抽屉内显示可重试提示，同时由 showError 弹出接口错误
   */
  backupStatusError: Ref<boolean> = ref(false);

  /**
   * 定时备份配置与落盘备份清单
   * @type {Ref<DatabaseBackupStatus | null>}
   * @description null 表示尚未加载完成
   */
  backupStatus: Ref<DatabaseBackupStatus | null> = ref(null);

  /**
   * 正在校验的备份文件名
   * @type {Ref<string>}
   * @description 空串表示当前无校验任务
   */
  verifyingName: Ref<string> = ref('');

  /**
   * 最近一次备份完整性校验结果
   * @type {Ref<DatabaseBackupVerifyResult | null>}
   * @description 展示 gzip 是否完整、解压体积与内容签名
   */
  verifyResult: Ref<DatabaseBackupVerifyResult | null> = ref(null);

  /**
   * 初始化确认抽屉显隐
   * @type {Ref<boolean>}
   * @description 高危操作，需输入库名二次确认
   */
  initDrawerVisible: Ref<boolean> = ref(false);

  /**
   * 初始化提交中标记
   * @type {Ref<boolean>}
   * @description 建表脚本可能耗时较久，按钮显示 loading
   */
  initLoading: Ref<boolean> = ref(false);

  /**
   * 初始化确认表单数据
   * @type {Ref<Record<string, unknown>>}
   * @description 与 auto-form 的 modelValue 契约对齐，仅需填写当前数据库名
   */
  initFormData: Ref<Record<string, unknown>> = ref({ confirmName: '' });

  /**
   * 备份下载中标记
   * @type {Ref<boolean>}
   * @description 控制「备份数据库」按钮 loading，防止重复触发导出
   */
  backupLoading: Ref<boolean> = ref(false);

  // ==============================
  // 计算属性（get）
  // ==============================

  /**
   * 按关键字过滤后的表清单
   * @type {ComputedRef<DatabaseTable[]>}
   * @description 本地过滤与排序，不触发接口请求；按体积排序时大表置顶
   */
  filteredTables: ComputedRef<DatabaseTable[]> = computed(() => {
    const keyword = this.tableKeyword.value.trim().toLowerCase();
    const matched = keyword
      ? this.tables.value.filter((table) => table.name.toLowerCase().includes(keyword))
      : [...this.tables.value];
    if (this.tableSort.value === 'size') {
      return matched.sort((a, b) => (b.dataSize + b.indexSize) - (a.dataSize + a.indexSize));
    }
    return matched.sort((a, b) => a.name.localeCompare(b.name));
  });

  /**
   * 按关键字过滤后的脚本清单
   * @type {ComputedRef<DatabaseScriptFile[]>}
   * @description 空格分隔多词按 AND 匹配路径与模块名，仅本地过滤，不触发接口请求
   */
  filteredScripts: ComputedRef<DatabaseScriptFile[]> = computed(() => {
    const terms = this.scriptKeyword.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return this.scripts.value;
    return this.scripts.value.filter((script) => {
      const text = `${script.path} ${script.module}`.toLowerCase();
      return terms.every((term) => text.includes(term));
    });
  });

  /**
   * 当前数据库名
   * @type {ComputedRef<string>}
   * @description 未加载状态时返回空串
   */
  databaseName: ComputedRef<string> = computed(() => this.status.value?.database ?? '');

  /**
   * 当前选中表的估算总行数
   * @type {ComputedRef<number>}
   * @description 来自 information_schema.TABLE_ROWS（InnoDB 为采样估计值），用于分页区展示量级
   */
  estimatedRows: ComputedRef<number> = computed(() =>
    this.tables.value.find((table) => table.name === this.selectedTable.value)?.rows ?? 0);

  /**
   * 恢复演练命令模板
   * @type {ComputedRef<string>}
   * @description 只提供指引，不在页面执行恢复（恢复会覆盖现有数据）
   */
  restoreCommand: ComputedRef<string> = computed(() =>
    this.localeStore.t.database.restoreCommand(this.databaseName.value || '<database>'));

  /**
   * 结构标签页的字段列配置
   * @type {ComputedRef<TableColumn[]>}
   * @description 跟随语言切换刷新列标题
   */
  schemaColumns: ComputedRef<TableColumn[]> = computed(() => {
    const { t } = this.localeStore;
    return [
      { colKey: 'field', title: t.database.colField, width: 180 },
      { colKey: 'type', title: t.database.colType, width: 170 },
      { colKey: 'nullable', title: t.database.colNullable, width: 90 },
      { colKey: 'key', title: t.database.colKey, width: 90 },
      { colKey: 'default', title: t.database.colDefault, width: 140, ellipsis: true },
      { colKey: 'extra', title: t.database.colExtra, width: 130 },
      { colKey: 'comment', title: t.database.colComment, ellipsis: true },
    ];
  });

  /**
   * 索引表格列配置
   * @type {ComputedRef<TableColumn[]>}
   * @description 跟随语言切换刷新列标题
   */
  indexColumns: ComputedRef<TableColumn[]> = computed(() => {
    const { t } = this.localeStore;
    return [
      { colKey: 'name', title: t.database.colIndexName, width: 180 },
      { colKey: 'column', title: t.database.colIndexColumn, width: 180 },
      { colKey: 'unique', title: t.database.colIndexUnique, width: 90 },
      { colKey: 'seq', title: t.database.colIndexSeq, width: 90 },
    ];
  });

  /**
   * 索引表格行数据
   * @type {ComputedRef<Array<Record<string, unknown>>>}
   * @description 把唯一标记转换为本地化的是/否文本
   */
  indexRows: ComputedRef<Array<Record<string, unknown>>> = computed(() => {
    const { t } = this.localeStore;
    return (this.schema.value?.indexes ?? []).map((item) => ({
      name: item.name,
      column: item.column,
      unique: item.unique ? t.common.yes : t.common.no,
      seq: item.seq,
    }));
  });

  /**
   * 数据预览列配置
   * @type {ComputedRef<TableColumn[]>}
   * @description 由结果集列名动态生成
   */
  previewColumns: ComputedRef<TableColumn[]> = computed(() => buildResultColumns(this.preview.value));

  /**
   * 数据预览行数据
   * @type {ComputedRef<Array<Record<string, unknown>>>}
   * @description 由结果集二维行数组转换为表格行对象
   */
  previewRows: ComputedRef<Array<Record<string, unknown>>> = computed(() => buildResultRows(this.preview.value));

  /**
   * SQL 结果列配置
   * @type {ComputedRef<TableColumn[]>}
   * @description 由结果集列名动态生成
   */
  queryColumns: ComputedRef<TableColumn[]> = computed(() => buildResultColumns(this.queryResult.value));

  /**
   * SQL 结果行数据
   * @type {ComputedRef<Array<Record<string, unknown>>>}
   * @description 由结果集二维行数组转换为表格行对象
   */
  queryRows: ComputedRef<Array<Record<string, unknown>>> = computed(() => buildResultRows(this.queryResult.value));

  /**
   * 初始化确认表单字段
   * @type {ComputedRef<AutoFormField[]>}
   * @description 仅一个必填的输入框，提交时校验库名是否匹配
   */
  initFields: ComputedRef<AutoFormField[]> = computed(() => {
    const { t } = this.localeStore;
    const field: AutoFormField = {
      name: 'confirmName',
      label: t.database.initConfirmLabel,
      type: 'input',
      placeholder: t.database.initConfirmPlaceholder,
      help: t.database.initConfirmHelp(this.databaseName.value),
    };
    return [field];
  });

  /**
   * 初始化影响面摘要
   * @type {ComputedRef<string>}
   * @description 基于已加载的表清单，展示将被删除重建的表数、行数与体积
   */
  initImpact: ComputedRef<string> = computed(() => {
    const tables = this.tables.value;
    const rows = tables.reduce((sum, table) => sum + table.rows, 0);
    const size = tables.reduce((sum, table) => sum + table.dataSize + table.indexSize, 0);
    return this.localeStore.t.database.initImpactInfo(tables.length, rows, (size / 1024 / 1024).toFixed(1));
  });

  /**
   * 审计表格行数据
   * @type {ComputedRef<Array<Record<string, unknown>>>}
   * @description 状态本地化、SQL 压成单行摘要；完整原文与错误放 detail 供展开查看
   */
  auditRows: ComputedRef<Array<Record<string, unknown>>> = computed(() => {
    const { t } = this.localeStore;
    return this.audits.value.map((log) => ({
      id: log.id,
      time: log.createdAt,
      actor: log.actor || '-',
      action: log.action,
      status: log.status === 'failed' ? t.database.auditStatusFailed : t.database.auditStatusSuccess,
      elapsed: `${log.elapsedMs} ms`,
      affected: log.affectedRows,
      statement: (log.statement || log.error || '-').replace(/\s+/g, ' ').slice(0, 160),
      detail: log.status === 'failed' && log.error
        ? `${log.statement}\n\n${log.error}`
        : log.statement,
    }));
  });

  /**
   * 审计表格列配置
   * @type {ComputedRef<TableColumn[]>}
   * @description 点击整行展开 SQL 原文，跟随语言切换刷新列标题
   */
  auditColumns: ComputedRef<TableColumn[]> = computed(() => {
    const { t } = this.localeStore;
    return [
      { colKey: 'time', title: t.database.auditColTime, width: 165 },
      { colKey: 'actor', title: t.database.auditColActor, width: 190, ellipsis: true },
      { colKey: 'action', title: t.database.auditColAction, width: 90 },
      { colKey: 'status', title: t.database.auditColStatus, width: 90 },
      { colKey: 'elapsed', title: t.database.auditColElapsed, width: 90 },
      { colKey: 'affected', title: t.database.auditColRows, width: 90 },
      { colKey: 'statement', title: t.database.auditColStatement, ellipsis: true },
    ];
  });

  // ==============================
  // 公共方法
  // ==============================

  /**
   * 统一展示接口错误信息
   * @param {unknown} err - 捕获的异常
   * @description 优先展示后端 returnResponse 的 message，回退到异常文本
   */
  private showError = (err: unknown): void => {
    const apiError = err as { response?: { data?: { message?: string } }; message?: string };
    const message = apiError?.response?.data?.message
      ?? apiError?.message
      ?? this.localeStore.t.common.operationFailedRetry;
    MessagePlugin.error(message);
  };

  /**
   * 加载数据库连接状态
   * @description 失败时状态由后端返回 connected=false，不额外弹提示
   */
  loadStatus = async (): Promise<void> => {
    try {
      const res = await this.service.fetchStatus();
      this.status.value = res.data.status;
    } catch (err) {
      this.showError(err);
    }
  };

  /**
   * 切换表清单排序方式
   * @description 在表名升序与体积降序之间切换，用于快速定位大表
   */
  toggleTableSort = (): void => {
    this.tableSort.value = this.tableSort.value === 'name' ? 'size' : 'name';
  };

  /**
   * 加载库表清单
   * @description 首次加载或选中表失效时自动选中第一张表
   */
  loadTables = async (): Promise<void> => {
    try {
      const res = await this.service.fetchTables();
      const tables = res.data.tables;
      this.tables.value = tables;
      const stillExists = tables.some((table) => table.name === this.selectedTable.value);
      if (tables.length > 0 && !stillExists) {
        await this.selectTable(tables[0].name);
      }
    } catch (err) {
      this.showError(err);
    }
  };

  /**
   * 选中一张表并加载结构与数据
   * @param {string} name - 表名或视图名
   * @description 重置分页偏移量，并行拉取结构与首页数据
   */
  selectTable = async (name: string): Promise<void> => {
    const seq = ++this.tableSeq;
    this.selectedTable.value = name;
    this.previewOffset.value = 0;
    await Promise.all([this.loadSchema(name, seq), this.loadPreview(seq)]);
  };

  /**
   * 加载当前选中表的结构
   * @param {string} name - 表名或视图名
   * @param {number} seq - 发起时的表详情序列号，过期则丢弃响应
   */
  private loadSchema = async (name: string, seq = this.tableSeq): Promise<void> => {
    try {
      const res = await this.service.fetchTableSchema(name);
      if (seq !== this.tableSeq) return;
      this.schema.value = res.data.schema;
    } catch (err) {
      this.showError(err);
    }
  };

  /**
   * 加载当前选中表的数据预览
   * @param {number} seq - 发起时的表详情序列号，过期则丢弃响应
   * @description 使用当前偏移量按页拉取
   */
  loadPreview = async (seq = this.tableSeq): Promise<void> => {
    if (!this.selectedTable.value) return;
    const table = this.selectedTable.value;
    const offset = this.previewOffset.value;
    try {
      const res = await this.service.fetchTableRows(table, DATABASE_PREVIEW_LIMIT, offset);
      if (seq !== this.tableSeq) return;
      this.preview.value = res.data.result;
    } catch (err) {
      this.showError(err);
    }
  };

  /**
   * 数据预览翻页
   * @param {number} delta - 1 表示下一页，-1 表示上一页
   * @description 偏移量不会小于 0
   */
  changePage = async (delta: number): Promise<void> => {
    const next = Math.max(0, this.previewOffset.value + delta * DATABASE_PREVIEW_LIMIT);
    if (next === this.previewOffset.value) return;
    this.previewOffset.value = next;
    await this.loadPreview();
  };

  /**
   * 加载建表脚本清单
   * @description 默认展开入口聚合脚本 helper_database.sql
   */
  loadScripts = async (): Promise<void> => {
    try {
      const res = await this.service.fetchScripts();
      this.scripts.value = res.data.scripts;
      if (!this.selectedScript.value && res.data.scripts.length > 0) {
        await this.selectScript(res.data.scripts[0].path);
      }
    } catch (err) {
      this.showError(err);
    }
  };

  /**
   * 加载数据库操作审计记录
   * @description 按当前偏移量分页读取，失败时展示接口错误
   */
  loadAudits = async (): Promise<void> => {
    this.auditsLoading.value = true;
    try {
      const res = await this.service.fetchAudits(DATABASE_AUDIT_PAGE_LIMIT, this.auditOffset.value);
      this.audits.value = res.data.logs;
      this.auditTotal.value = res.data.total;
    } catch (err) {
      this.showError(err);
    } finally {
      this.auditsLoading.value = false;
    }
  };

  /**
   * 审计记录翻页
   * @param {number} delta - 1 表示下一页，-1 表示上一页
   * @description 偏移量不会小于 0，也不会越过总条数
   */
  changeAuditPage = async (delta: number): Promise<void> => {
    const next = Math.max(0, this.auditOffset.value + delta * DATABASE_AUDIT_PAGE_LIMIT);
    if (next === this.auditOffset.value || next >= this.auditTotal.value) return;
    this.auditOffset.value = next;
    await this.loadAudits();
  };

  /**
   * 查看单个建表脚本内容
   * @param {string} scriptPath - 相对项目根的脚本路径
   */
  selectScript = async (scriptPath: string): Promise<void> => {
    const seq = ++this.scriptSeq;
    try {
      const res = await this.service.fetchScript(scriptPath);
      if (seq !== this.scriptSeq) return;
      this.selectedScript.value = res.data.path;
      this.scriptContent.value = res.data.content;
    } catch (err) {
      this.showError(err);
    }
  };

  /**
   * 载入本地 SQL 执行历史
   * @description 存储损坏或条数异常时安全回退为空列表
   */
  loadSqlHistory = (): void => {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(DATABASE_SQL_HISTORY_KEY) ?? '[]');
      this.sqlHistory.value = Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string').slice(0, DATABASE_SQL_HISTORY_LIMIT)
        : [];
    } catch {
      this.sqlHistory.value = [];
    }
  };

  /**
   * 记录一条执行过的 SQL
   * @param {string} sql - 本次提交的语句
   * @description 去重后置于队首，最多保留 DATABASE_SQL_HISTORY_LIMIT 条
   */
  private pushSqlHistory = (sql: string): void => {
    const next = [sql, ...this.sqlHistory.value.filter((item) => item !== sql)]
      .slice(0, DATABASE_SQL_HISTORY_LIMIT);
    this.sqlHistory.value = next;
    try {
      localStorage.setItem(DATABASE_SQL_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // 隐私模式 / 配额不足时只保留内存中的历史
    }
  };

  /**
   * 回填一条历史 SQL 到编辑器
   * @param {string} sql - 历史语句
   */
  applySqlHistory = (sql: string): void => {
    this.sqlText.value = sql;
  };

  /** 清空本地 SQL 执行历史 */
  clearSqlHistory = (): void => {
    this.sqlHistory.value = [];
    try {
      localStorage.removeItem(DATABASE_SQL_HISTORY_KEY);
    } catch {
      // 隐私模式下无本地存储，内存已清空即可
    }
  };

  /**
   * 查看当前 SELECT 的执行计划
   * @description 用 EXPLAIN 前缀走只读通道，不改动编辑器内容；后端只读会话仍会生效
   */
  explainQuery = async (): Promise<void> => {
    const sql = this.sqlText.value.trim();
    const { t } = this.localeStore;
    if (!sql) {
      MessagePlugin.warning(t.database.sqlRequired);
      return;
    }
    if (!/^(select|with)\b/i.test(sql)) {
      MessagePlugin.warning(t.database.explainOnlySelect);
      return;
    }
    await this.runQuery(`EXPLAIN ${sql}`);
  };

  /** 导出最近一次查询结果 CSV */
  exportQueryCsv = (): void => {
    if (!this.queryResult.value?.rows.length) {
      MessagePlugin.warning(this.localeStore.t.database.exportEmpty);
      return;
    }
    exportResultCsv(this.queryResult.value, 'query_result');
  };

  /** 导出当前表预览结果 CSV */
  exportPreviewCsv = (): void => {
    if (!this.preview.value?.rows.length) {
      MessagePlugin.warning(this.localeStore.t.database.exportEmpty);
      return;
    }
    exportResultCsv(this.preview.value, this.selectedTable.value || 'table_rows');
  };

  /**
   * 执行 SQL（只读查询或写语句）
   * @param {'query' | 'execute'} mode - query 走只读接口，execute 走写接口
   * @param {boolean} confirmed - 写操作的页面二次确认标记（后端强制校验）
   * @param {string} statement - 覆盖编辑器内容的语句（EXPLAIN 快捷入口用）
   * @description 写语句执行成功后刷新表清单与审计记录，便于立即看到 DDL 变更与留痕
   */
  private runSql = async (mode: 'query' | 'execute', confirmed = false, statement?: string): Promise<void> => {
    const sql = (statement ?? this.sqlText.value).trim();
    if (!sql) {
      MessagePlugin.warning(this.localeStore.t.database.sqlRequired);
      return;
    }
    this.pushSqlHistory(sql);
    if (!sql) {
      MessagePlugin.warning(this.localeStore.t.database.sqlRequired);
      return;
    }
    const requestId = `db-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    this.activeRequestId.value = requestId;
    this.running.value = true;
    try {
      const res = mode === 'query'
        ? await this.service.runQuery(sql, requestId)
        : await this.service.executeSql(sql, requestId, confirmed);
      this.queryResult.value = res.data.result;
      if (mode === 'execute') {
        void this.loadTables();
        void this.loadAudits();
      }
    } catch (err) {
      this.showError(err);
    } finally {
      this.running.value = false;
      this.activeRequestId.value = '';
    }
  };

  /**
   * 取消当前正在执行的 SQL
   * @description 通过 requestId 让后端执行 KILL QUERY，执行接口随后返回错误提示
   */
  cancelQuery = async (): Promise<void> => {
    const requestId = this.activeRequestId.value;
    if (!requestId) return;
    try {
      await this.service.cancelQuery(requestId);
      MessagePlugin.success(this.localeStore.t.database.cancelSuccess);
    } catch (err) {
      this.showError(err);
    }
  };

  /**
   * 执行只读查询
   * @param {string} statement - 可选覆盖语句，不传则用编辑器内容
   * @description 调用 /database/query，按 view 权限放行
   */
  runQuery = async (statement?: string): Promise<void> => {
    await this.runSql('query', false, statement);
  };

  /**
   * 执行写 SQL（先二次确认）
   * @description 写操作直接改库且 DDL 不可回滚；确认框展示 SQL 原文，确认后才带 confirmed 调后端
   */
  executeSql = (): void => {
    const t = this.localeStore.t.database;
    const sql = this.sqlText.value.trim();
    if (!sql) {
      MessagePlugin.warning(t.sqlRequired);
      return;
    }
    const dialog = DialogPlugin.confirm({
      header: t.executeConfirmTitle,
      body: `${t.executeRiskHint}\n\n${t.executeConfirmBody(sql)}`,
      confirmBtn: { theme: 'danger', content: t.executeConfirmBtn },
      cancelBtn: this.localeStore.t.common.cancel,
      onConfirm: () => {
        dialog.destroy();
        void this.runSql('execute', true);
      },
      onClose: () => { dialog.destroy(); },
    });
  };

  /**
   * 打开初始化确认抽屉
   * @description 每次打开都清空上次输入，并向后端核验近期成功备份，避免刷新页面后重复下载
   */
  openInitDrawer = (): void => {
    this.initFormData.value = { confirmName: '' };
    this.initDrawerVisible.value = true;
    void this.loadBackupStatus();
  };

  /**
   * 提交数据库初始化
   * @description 先向后端核验近期成功备份作为前端门控，再校验库名完全一致并执行 helper_database.sql
   */
  submitInit = async (): Promise<void> => {
    const { t } = this.localeStore;
    if (!(await this.loadBackupStatus())) return;
    const confirmName = String(this.initFormData.value.confirmName ?? '').trim();
    if (!this.backupReady.value) {
      MessagePlugin.warning(t.database.initBackupRequired);
      return;
    }
    if (!confirmName) {
      MessagePlugin.warning(t.database.initNameRequired);
      return;
    }
    if (confirmName !== this.databaseName.value) {
      MessagePlugin.warning(t.database.initNameMismatch);
      return;
    }
    this.initLoading.value = true;
    try {
      const res = await this.service.initialize(confirmName);
      const { files, elapsedMs } = res.data.result;
      MessagePlugin.success(t.database.initSuccess(files, elapsedMs));
      this.initDrawerVisible.value = false;
      await this.refreshAll();
    } catch (err) {
      this.showError(err);
    } finally {
      this.initLoading.value = false;
    }
  };

  /**
   * 加载定时备份配置与落盘备份清单
   * @description 同时用后端推导的 hasRecentBackup 同步初始化门控；未启用定时备份时目录不存在，后端返回空清单；返回是否查询成功
   */
  loadBackupStatus = async (): Promise<boolean> => {
    this.backupStatusLoading.value = true;
    this.backupStatusError.value = false;
    try {
      const res = await this.service.fetchBackupStatus();
      this.backupStatus.value = res.data.status;
      this.backupReady.value = res.data.status.hasRecentBackup === true;
      return true;
    } catch (err) {
      this.backupStatusError.value = true;
      this.backupReady.value = false;
      this.showError(err);
      return false;
    } finally {
      this.backupStatusLoading.value = false;
    }
  };

  /**
   * 校验一份落盘备份的完整性
   * @param {string} name - 备份文件名
   * @description 校验结果写操作审计，不实际解压落盘
   */
  verifyBackup = async (name: string): Promise<void> => {
    if (this.verifyingName.value) return;
    this.verifyingName.value = name;
    this.verifyResult.value = null;
    try {
      const res = await this.service.verifyBackup(name);
      this.verifyResult.value = res.data.result;
      void this.loadAudits();
    } catch (err) {
      this.showError(err);
    } finally {
      this.verifyingName.value = '';
    }
  };

  /** 复制恢复演练命令到剪贴板 */
  copyRestoreCommand = async (): Promise<void> => {
    const ok = await writeClipboard(this.restoreCommand.value);
    const { t } = this.localeStore;
    if (ok) MessagePlugin.success(t.database.restoreCopySuccess);
    else MessagePlugin.warning(t.database.restoreCopyFailed);
  };

  /**
   * 下载全库备份
   * @description 仅超管可触发；后端执行库内备份脚本并流式返回 dump，浏览器直接保存为 .sql.gz
   */
  downloadBackup = async (): Promise<void> => {
    if (!this.authStore.isAdmin || this.backupLoading.value) return;
    this.backupLoading.value = true;
    try {
      const { blob, filename } = await this.service.downloadBackup();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      MessagePlugin.success(this.localeStore.t.database.backupSuccess);
      void this.loadAudits();
      void this.loadBackupStatus();
    } catch (err) {
      this.showError(err);
    } finally {
      this.backupLoading.value = false;
    }
  };

  /**
   * 刷新页面全部数据
   * @description 并行加载连接状态、表清单、脚本清单与操作审计
   */
  refreshAll = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      await Promise.all([
        this.loadStatus(),
        this.loadTables(),
        this.loadScripts(),
        this.loadAudits(),
        this.loadBackupStatus(),
      ]);
    } finally {
      this.pageLoading.value = false;
    }
  };

  // ==============================
  // 生命周期
  // ==============================

  /**
   * 组件挂载时加载全部概览数据
   */
  mounted = (): void => {
    this.loadSqlHistory();
    void this.refreshAll();
  };

  /**
   * 组件卸载时清理状态（当前无定时器）
   */
  beforeUnmount = (): void => {};
}

/**
 * Composition API 包装函数
 * @description 将 DatabaseModel 类包装为 Composition API 可用的函数
 */
export const useDatabaseModel = () => {
  const model = new DatabaseModel();
  onMounted(() => model.mounted());
  onBeforeUnmount(() => model.beforeUnmount());
  return { ...model };
};
