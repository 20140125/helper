/**
 * manage_greetings 的入参解析与写入演算（内部模块，不被目录扫描注册成工具）
 * @description 与 Web「节日祝福语」页共用同一套扁平条目结构：命名分组 id 为 `<group>::<name>`，
 *              birthday 为 `birthday::<index>`；演算只改内存数组，落库由工具入口负责。
 */

import { GREETINGS_GROUPS } from '@/types/greetings';
import type { GreetingItem, GreetingsGroup } from '@/types/greetings';
import type { ToolResult } from '@/types/ai-chat';

/** 支持的写动作 */
export const GREETING_ACTIONS = ['upsert', 'create', 'update', 'delete'] as const;
/** 写动作类型 */
export type GreetingAction = typeof GREETING_ACTIONS[number];
/** 单批最多条目数，防止一次调用把整库冲掉 */
export const MAX_ITEMS = 50;
/** items 元素可从顶层继承的字段（单条批量时等价于顶层单条写法） */
const INHERITABLE_KEYS = ['id', 'group', 'name', 'content', 'new_name', 'new_group', 'date_rule'] as const;
/** 多条批量时只共享定位类字段，避免把同一正文 / 名称误写到每一条 */
const SHARED_KEYS = ['group'] as const;
/** 名称最大长度，与 hp_greetings.name 的 VARCHAR(100) 一致 */
const MAX_NAME_LENGTH = 100;
/** 单条正文最大字节数（hp_greetings.content 为 MEDIUMTEXT，这里留足 Markdown 空间） */
const MAX_CONTENT_BYTES = 64 * 1024;
/** date_rule 格式：空串（清除）、公历 MM-DD 或农历 lunar:MM-DD，与 Web CRUD 校验一致 */
const DATE_RULE_PATTERN = /^(\d{2}-\d{2}|lunar:\d{2}-\d{2})$/;
const DATE_RULE_HINT = 'date_rule 只能是空串、公历 MM-DD 或农历 lunar:MM-DD';

/** 归一化后的一条写入请求 */
export interface GreetingWrite {
  /** 写动作 */
  action: GreetingAction;
  /** 指定条目 id（query_cache 查 hp_greetings 返回），可代替 group + name 定位 */
  id: string;
  /** 目标分组 */
  group: GreetingsGroup;
  /** 目标名称（birthday 为空串） */
  name: string;
  /** 新正文，空串表示不改动（改名 / 改组 / 新建时另行校验） */
  content: string;
  /** 改名后的名称 */
  newName: string;
  /** 改组后的分组 */
  newGroup: GreetingsGroup | '';
  /** 节日日期规则（hp_greetings.date_rule），空串表示清除 */
  dateRule: string;
  /** 是否显式给了 date_rule（未给时 update 沿用原值） */
  dateRuleProvided: boolean;
}

/** 单条变更记录 */
export interface GreetingChange {
  /** 实际发生的动作 */
  action: 'created' | 'updated' | 'deleted';
  /** 条目 id */
  id: string;
  /** 分组 */
  group: GreetingsGroup;
  /** 名称 */
  name: string;
}

/** 通用判定结果：成功携带数据，失败携带工具错误结果 */
type Verdict<T> = { ok: true; value: T } | { ok: false; result: ToolResult };

/** 入参解析结果 */
export type WritesVerdict = Verdict<{ action: GreetingAction; writes: GreetingWrite[] }>;

/** 演算结果 */
export type ApplyVerdict = Verdict<{ items: GreetingItem[]; changes: GreetingChange[] }>;

/**
 * 组装错误工具结果
 * @param {string} message - 错误说明（带可恢复的下一步引导）
 * @returns {ToolResult} 错误结果
 */
const fail = (message: string): ToolResult => ({ ok: false, data: message });

/**
 * 读取字符串参数并去首尾空白
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串
 */
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 读取正文参数（保留换行与 Markdown 原文）
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串
 */
const rawText = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * 校验分组枚举
 * @param {string} value - 归一化后的分组
 * @returns {value is GreetingsGroup} 是否合法
 */
const isGroup = (value: string): value is GreetingsGroup =>
  GREETINGS_GROUPS.includes(value as GreetingsGroup);

/**
 * 校验名称（命名分组必填、限长、不含 id 分隔符）
 * @param {string} name - 归一化后的名称
 * @returns {string | null} 错误信息，合法时返回 null
 */
const validateName = (name: string): string | null => {
  if (name.length > MAX_NAME_LENGTH) return `name 超过 ${MAX_NAME_LENGTH} 字符上限`;
  if (name.includes('::')) return 'name 不能含 ::（id 分隔符）';
  if ([...name].some((ch) => ch.charCodeAt(0) < 0x20)) return 'name 不能含控制字符';
  return null;
};

/**
 * 校验正文（非空 + 字节上限）
 * @param {string} content - 正文原文
 * @returns {string | null} 错误信息，合法时返回 null
 */
const validateContent = (content: string): string | null => {
  if (!content.trim()) return 'content 不能为空（可含换行与 Markdown）';
  const bytes = Buffer.byteLength(content, 'utf-8');
  if (bytes > MAX_CONTENT_BYTES) return `content 超过单条上限（${bytes} > ${MAX_CONTENT_BYTES} 字节）`;
  return null;
};

/**
 * 解析定位信息：分组、名称及 id 反推
 * @param {Record<string, unknown>} item - 归一化前的条目对象
 * @param {string} id - 指定条目 id
 * @param {string} prefix - 错误定位前缀
 * @returns {Verdict<{ group: GreetingsGroup; name: string }>} 定位结果
 * @description 只给 id 时从 `<group>::<name>` 反推分组与名称，减少一轮参数确认。
 */
const parseTarget = (
  item: Record<string, unknown>, id: string, prefix: string,
): Verdict<{ group: GreetingsGroup; name: string }> => {
  const idGroup = id.split('::')[0];
  const group = text(item.group) || (isGroup(idGroup) ? idGroup : '');
  if (!isGroup(group)) {
    return { ok: false, result: fail(`${prefix}group 非法：${group || '(空)'}，可用 ${GREETINGS_GROUPS.join(' / ')}`) };
  }
  const name = group === 'birthday'
    ? ''
    : (text(item.name) || (id.startsWith(`${group}::`) ? id.slice(group.length + 2) : ''));
  const nameError = validateName(name);
  if (nameError) return { ok: false, result: fail(`${prefix}${nameError}`) };
  if (!id && group !== 'birthday' && !name) {
    return { ok: false, result: fail(`${prefix}命名型分组必须给 name（或 id）`) };
  }
  return { ok: true, value: { group, name } };
};

/**
 * 解析改名 / 改组参数
 * @param {Record<string, unknown>} item - 归一化前的条目对象
 * @param {string} prefix - 错误定位前缀
 * @returns {Verdict<{ newName: string; newGroup: GreetingsGroup | '' }>} 改名结果
 */
const parseRename = (
  item: Record<string, unknown>, prefix: string,
): Verdict<{ newName: string; newGroup: GreetingsGroup | '' }> => {
  const newGroup = text(item.new_group);
  if (newGroup && !isGroup(newGroup)) {
    return { ok: false, result: fail(`${prefix}new_group 非法：${newGroup}，可用 ${GREETINGS_GROUPS.join(' / ')}`) };
  }
  const newName = text(item.new_name);
  const newNameError = validateName(newName);
  if (newNameError) return { ok: false, result: fail(`${prefix}new_name ${newNameError}`) };
  return { ok: true, value: { newName, newGroup: isGroup(newGroup) ? newGroup : '' } };
};

/**
 * 校验正文参数（delete 不校验，create 必填）
 * @param {Record<string, unknown>} item - 归一化前的条目对象
 * @param {GreetingAction} action - 本批动作
 * @param {string} prefix - 错误定位前缀
 * @returns {Verdict<string>} 正文原文
 */
const parseContent = (
  item: Record<string, unknown>, action: GreetingAction, prefix: string,
): Verdict<string> => {
  const content = rawText(item.content);
  if (action !== 'delete') {
    if (content) {
      const contentError = validateContent(content);
      if (contentError) return { ok: false, result: fail(`${prefix}${contentError}`) };
    } else if (action === 'create') {
      return { ok: false, result: fail(`${prefix}content 不能为空（可含换行与 Markdown）`) };
    }
  }
  return { ok: true, value: content };
};

/**
 * 解析节日日期规则（delete 与未给参数时不生效）
 * @param {Record<string, unknown>} item - 归一化前的条目对象
 * @param {string} prefix - 错误定位前缀
 * @returns {Verdict<{ dateRule: string; dateRuleProvided: boolean }>} 日期规则结果
 * @description 空串是「清除日期」的合法值，因此用「是否显式给字段」区分未提供与清除；
 *   格式与 Web CRUD 的 400 校验保持一致，避免工具写入绕过契约。
 */
const parseDateRule = (
  item: Record<string, unknown>, prefix: string,
): Verdict<{ dateRule: string; dateRuleProvided: boolean }> => {
  const provided = item.date_rule !== undefined;
  const dateRule = text(item.date_rule);
  if (provided && (typeof item.date_rule !== 'string' || (dateRule !== '' && !DATE_RULE_PATTERN.test(dateRule)))) {
    return { ok: false, result: fail(`${prefix}${DATE_RULE_HINT}`) };
  }
  return { ok: true, value: { dateRule, dateRuleProvided: provided } };
};

/**
 * 解析单条写入请求
 * @param {unknown} raw - items 里的元素或顶层单条参数
 * @param {GreetingAction} action - 本批动作
 * @param {number} index - 元素序号（用于错误定位）
 * @returns {Verdict<GreetingWrite>} 解析结果
 * @description 按「对象 → 定位 → 改名 → 正文 → 日期规则」的顺序依次校验，任一环节失败即返回原错误。
 */
const parseOne = (raw: unknown, action: GreetingAction, index: number): Verdict<GreetingWrite> => {
  const prefix = `items[${index}] `;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, result: fail(`${prefix}必须是对象`) };
  }
  const item = raw as Record<string, unknown>;
  const id = text(item.id);
  const target = parseTarget(item, id, prefix);
  if (!target.ok) return target;
  const rename = parseRename(item, prefix);
  if (!rename.ok) return rename;
  const content = parseContent(item, action, prefix);
  if (!content.ok) return content;
  const dateRule = parseDateRule(item, prefix);
  if (!dateRule.ok) return dateRule;
  return {
    ok: true,
    value: { action, id, ...target.value, content: content.value, ...rename.value, ...dateRule.value },
  };
};

/**
 * 给 items 元素补上顶层缺省字段
 * @param {unknown} raw - items 里的元素
 * @param {Record<string, unknown>} args - 顶层入参
 * @param {boolean} shared - 是否多条批量（此时只继承 group）
 * @returns {unknown} 补齐后的元素，非对象原样返回交给 parseOne 报错
 * @description LLM 常把公共分组写在顶层、把 name / content 放进 items；严格按「元素字段同单条」
 *             解析会报 items[0] group 非法，且走审批时直到通过后才暴露，代价高。
 *             元素自身显式给了字段时一律以元素为准，跨分组批量仍然成立。
 */
const withTopLevelDefaults = (raw: unknown, args: Record<string, unknown>, shared: boolean): unknown => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const item = raw as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...item };
  for (const key of shared ? SHARED_KEYS : INHERITABLE_KEYS) {
    // 给了 id 时分组由 id 反推，不能被顶层 group 覆盖
    if (key === 'group' && text(item.id)) continue;
    if (text(merged[key]) || !text(args[key])) continue;
    merged[key] = args[key];
  }
  return merged;
};

/**
 * 解析整批入参：支持 items 批量，也支持顶层字段写单条
 * @param {Record<string, unknown>} args - 工具入参
 * @returns {WritesVerdict} 归一化后的写入请求
 * @description 顶层同名字段作为 items 元素的缺省值；多条批量时只共享 group。
 */
export const parseWrites = (args: Record<string, unknown>): WritesVerdict => {
  const action = (text(args.action) || 'upsert') as GreetingAction;
  if (!GREETING_ACTIONS.includes(action)) {
    return { ok: false, result: fail(`不支持的 action：${action}（只支持 ${GREETING_ACTIONS.join(' / ')}）`) };
  }
  const items = args.items;
  const batch: unknown[] = Array.isArray(items)
    ? items.map((raw) => withTopLevelDefaults(raw, args, items.length > 1))
    : [args];
  if (batch.length === 0) return { ok: false, result: fail('items 为空：至少给一条要写入的条目') };
  if (batch.length > MAX_ITEMS) return { ok: false, result: fail(`items 超过 ${MAX_ITEMS} 条上限，请分批`) };
  const writes: GreetingWrite[] = [];
  for (let index = 0; index < batch.length; index += 1) {
    const verdict = parseOne(batch[index], action, index);
    if (!verdict.ok) return verdict;
    writes.push(verdict.value);
  }
  return { ok: true, value: { action, writes } };
};

/**
 * 定位目标条目
 * @param {GreetingItem[]} items - 当前条目列表
 * @param {GreetingWrite} write - 写入请求
 * @returns {number | string} 命中下标、-1 表示不存在，字符串为错误说明
 */
const locate = (items: GreetingItem[], write: GreetingWrite): number | string => {
  if (write.id) {
    const index = items.findIndex((i) => i.id === write.id);
    return index === -1 ? `id 不存在：${write.id}，先用 query_cache 查 hp_greetings 表拿条目` : index;
  }
  if (write.group === 'birthday') {
    return write.action === 'upsert' || write.action === 'create'
      ? -1
      : 'birthday 是模板池，update / delete 必须用 id 指定（先用 query_cache 查 hp_greetings 表）';
  }
  return items.findIndex((i) => i.group === write.group && i.name === write.name);
};

/**
 * 校验改后是否出现同名条目
 * @param {GreetingItem[]} items - 改后的条目列表
 * @returns {string | null} 重复时返回错误说明
 */
const validateUnique = (items: GreetingItem[]): string | null => {
  const seen = new Set<string>();
  for (const item of items) {
    if (item.group === 'birthday') continue;
    const key = `${item.group}::${item.name}`;
    if (seen.has(key)) return `改名后与已有条目重名：${key}`;
    seen.add(key);
  }
  return null;
};

/**
 * 重算全部条目的 id（birthday 按下标编号，与 flattenGreetings 口径一致）
 * @param {GreetingItem[]} items - 条目列表
 * @returns {GreetingItem[]} 带新 id 的列表
 */
const withIds = (items: GreetingItem[]): GreetingItem[] => {
  let birthdayIndex = 0;
  return items.map((item) => {
    if (item.group !== 'birthday') return { ...item, id: `${item.group}::${item.name}` };
    const id = `birthday::${birthdayIndex}`;
    birthdayIndex += 1;
    return { ...item, id };
  });
};

/**
 * 演算新建分支（就地追加条目与变更记录）
 * @param {GreetingItem[]} items - 当前条目列表（就地修改）
 * @param {GreetingWrite} write - 写入请求
 * @param {GreetingChange[]} changes - 变更清单（就地追加）
 * @returns {ToolResult | null} 失败返回错误结果，成功返回 null
 */
const applyCreate = (items: GreetingItem[], write: GreetingWrite, changes: GreetingChange[]): ToolResult | null => {
  const group = write.newGroup || write.group;
  const name = group === 'birthday' ? '' : (write.newName || write.name);
  if (group !== 'birthday' && !name) return fail('命名型分组新建时必须给 name');
  if (!write.content) return fail(`新建 ${group}::${name} 必须给 content（正文可含换行与 Markdown）`);
  const createdId = group === 'birthday'
    ? `birthday::${items.filter((i) => i.group === 'birthday').length}`
    : `${group}::${name}`;
  items.push({
    id: createdId, group, name, content: write.content,
    ...(write.dateRuleProvided ? { date_rule: write.dateRule } : {}),
  });
  changes.push({ action: 'created', id: createdId, group, name });
  return null;
};

/**
 * 演算删除分支（就地移除条目并追加变更记录）
 * @param {GreetingItem[]} items - 当前条目列表（就地修改）
 * @param {number} target - 命中下标
 * @param {GreetingChange[]} changes - 变更清单（就地追加）
 * @returns {void}
 */
const applyDelete = (items: GreetingItem[], target: number, changes: GreetingChange[]): void => {
  const removed = items[target];
  items.splice(target, 1);
  changes.push({ action: 'deleted', id: removed.id, group: removed.group, name: removed.name });
};

/**
 * 演算更新分支（就地替换条目并追加变更记录）
 * @param {GreetingItem[]} items - 当前条目列表（就地修改）
 * @param {number} target - 命中下标
 * @param {GreetingWrite} write - 写入请求
 * @param {GreetingChange[]} changes - 变更清单（就地追加）
 * @returns {void}
 */
const applyUpdate = (
  items: GreetingItem[], target: number, write: GreetingWrite, changes: GreetingChange[],
): void => {
  const old = items[target];
  const group = write.newGroup || old.group;
  const name = group === 'birthday' ? '' : (write.newName || old.name);
  const nextId = group === 'birthday' ? old.id : `${group}::${name}`;
  const next: GreetingItem = {
    ...old, id: nextId, group, name, content: write.content || old.content,
    ...(write.dateRuleProvided ? { date_rule: write.dateRule } : {}),
  };
  items[target] = next;
  changes.push({ action: 'updated', id: nextId, group, name });
};

/**
 * 演算单条写入请求（就地修改 items 并追加变更记录）
 * @param {GreetingItem[]} items - 当前条目列表（就地修改）
 * @param {GreetingWrite} write - 写入请求
 * @param {GreetingChange[]} changes - 变更清单（就地追加）
 * @returns {ToolResult | null} 失败返回错误结果，成功返回 null
 * @description 校验顺序与分支选择同整批演算一致，定位、动作约束、新增、删除、更新逐层收敛。
 */
const applyOne = (items: GreetingItem[], write: GreetingWrite, changes: GreetingChange[]): ToolResult | null => {
  const target = locate(items, write);
  if (typeof target === 'string') return fail(target);
  if (write.action === 'create' && target >= 0) {
    return fail(`已存在 ${items[target].id}；要覆盖请改用 upsert / update`);
  }
  if ((write.action === 'update' || write.action === 'delete') && target < 0) {
    const label = write.id || `${write.group}::${write.name}`;
    return fail(`条目不存在：${label}；要新建请改用 upsert / create`);
  }
  if (target < 0) return applyCreate(items, write, changes);
  if (write.action === 'delete') {
    applyDelete(items, target, changes);
    return null;
  }
  applyUpdate(items, target, write, changes);
  return null;
};

/**
 * 在内存条目上依次演算一批写入请求
 * @param {GreetingItem[]} current - 库中现有条目
 * @param {GreetingWrite[]} writes - 归一化后的写入请求
 * @returns {ApplyVerdict} 演算结果与变更清单
 * @description 任一条失败即整批失败，不会局部写库；工具入口只在全部成功后整表落库。
 */
export const applyWrites = (current: GreetingItem[], writes: GreetingWrite[]): ApplyVerdict => {
  let items = withIds(current.map((i) => ({ ...i })));
  const changes: GreetingChange[] = [];
  for (const write of writes) {
    const failure = applyOne(items, write, changes);
    if (failure) return { ok: false, result: failure };
    const duplicate = validateUnique(items);
    if (duplicate) return { ok: false, result: fail(duplicate) };
    items = withIds(items);
  }
  return { ok: true, value: { items, changes } };
};
