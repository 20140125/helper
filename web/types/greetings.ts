/** Greetings 数据分组 key */
export type GreetingsGroup = 'solar_terms' | 'holidays' | 'lunar_festivals' | 'special_days' | 'birthday';

/** 支持的分组集合（运行时校验用） */
export const GREETINGS_GROUPS: GreetingsGroup[] = [
  'solar_terms',
  'holidays',
  'lunar_festivals',
  'special_days',
  'birthday',
];

/** Greetings 扁平化条目（前端 / API 交互使用） */
export interface GreetingItem {
  /** 条目 ID（内部生成，用于前端增删改查） */
  id: string;
  /** 所属分组 */
  group: GreetingsGroup;
  /**
   * 条目名称
   * - solar_terms / holidays / lunar_festivals / special_days：节气或节日名（如 "立春"）
   * - birthday：空串（属于模板池，无独立名称）
   */
  name: string;
  /** 祝福语内容（支持 Markdown） */
  content: string;
  /**
   * 节日日期规则（与 hp_greetings.date_rule 同源）
   * - special_days：公历 `MM-DD`
   * - lunar_festivals：农历 `lunar:MM-DD`
   * - 其它分组 / 无日期：空串或省略
   */
  date_rule?: string;
}

/** 原始 JSON 结构（数据库 已有业务表，缓存键 greetings.json） */
export interface GreetingsFile {
  solar_terms: Record<string, string>;
  holidays: Record<string, string>;
  lunar_festivals: Record<string, string>;
  special_days: Record<string, string>;
  birthday: {
    templates: string[];
  };
  /**
   * 节日日期规则旁路元数据（key 为 `<group>::<name>`，value 为 date_rule）
   * @description 与 hp_greetings.date_rule 同源，仅 lunar_festivals / special_days 的非空规则；
   *   正文仍按上面的嵌套 `Record<string, string>` 索引，缓存结构不因日期规则改变
   */
  date_rules?: Record<string, string>;
}

// ── 请求体类型 ──

export interface CreateGreetingBody {
  group: GreetingsGroup;
  name?: string;
  content: string;
  /**
   * 节日日期规则（可选）：空串或 `MM-DD`（special_days）或 `lunar:MM-DD`（lunar_festivals）；
   * 其它分组忽略，格式非法返回 400
   */
  date_rule?: string;
}

export interface UpdateGreetingBody {
  group?: GreetingsGroup;
  name?: string;
  content?: string;
  /**
   * 节日日期规则（可选）：空串表示清除，格式同 CreateGreetingBody.date_rule；
   * 不传沿用原值，格式非法返回 400
   */
  date_rule?: string;
}

/** AI 编写祝福语请求体 */
export interface GreetingAiDraftBody {
  /** 所属分组 */
  group: GreetingsGroup;
  /** 节日 / 场景名称 */
  name?: string;
  /** 现有祝福语正文（用于润色） */
  content?: string;
  /** 用户补充要求 */
  instruction?: string;
  /** 可选模型 ID */
  model?: string;
}

/** AI 编写祝福语工具入参 */
export interface GreetingAiDraftInput {
  /** 所属分组 */
  group: GreetingsGroup;
  /** 节日 / 场景名称 */
  name: string;
  /** 现有祝福语正文 */
  content: string;
  /** 用户补充要求 */
  instruction: string;
}

/** AI 生成的祝福语草稿 */
export interface GreetingAiDraft {
  /** Markdown 祝福语正文 */
  content: string;
}
