import type { RowDataPacket } from 'mysql2';
import { getPool } from '@/utils/database/connection';

/** 内容反馈的可选取值 */
export type FeedbackVote = 'useful' | 'needs_work';

/** 某条规则的内容效果反馈统计 */
export interface RuleFeedbackStats {
  /** 「有用」累计票数 */
  useful: number;
  /** 「需调整」累计票数 */
  needsWork: number;
  /** 当前用户当天的投票，未投为空串 */
  myVote: string;
}

const VALID_VOTES: readonly string[] = ['useful', 'needs_work'];

/**
 * 判断是否为合法反馈取值
 * @param {unknown} value - 待校验的值
 * @returns {boolean} 是 useful / needs_work 之一则为 true
 */
export const isFeedbackVote = (value: unknown): value is FeedbackVote =>
  typeof value === 'string' && VALID_VOTES.includes(value);

/**
 * 读取某规则的内容反馈统计
 * @param {string} ruleId - 规则 ID
 * @param {string} user - 当前登录用户邮箱
 * @returns {Promise<RuleFeedbackStats>} 累计票数与当前用户当天投票
 * @description 票数按规则累计，用于模板内容迭代；myVote 只取当天，避免历史投票影响按钮态
 */
export const readRuleFeedback = async (ruleId: string, user: string): Promise<RuleFeedbackStats> => {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT vote, COUNT(*) AS n FROM hp_rule_feedback WHERE rule_id = ? GROUP BY vote', [ruleId],
  );
  const [mine] = await getPool().query<RowDataPacket[]>(
    'SELECT vote FROM hp_rule_feedback WHERE rule_id = ? AND created_by = ? AND feedback_date = CURDATE()',
    [ruleId, user],
  );
  let useful = 0;
  let needsWork = 0;
  for (const row of rows) {
    const count = Number(row.n);
    if (row.vote === 'useful') useful = count;
    else if (row.vote === 'needs_work') needsWork = count;
  }
  return { useful, needsWork, myVote: String(mine[0]?.vote ?? '') };
};

/**
 * 提交内容反馈（每人每天每规则一票，改票覆盖）
 * @param {string} ruleId - 规则 ID
 * @param {string} templateKey - 当天预览或推送的模板 key
 * @param {FeedbackVote} vote - 反馈取值
 * @param {string} user - 当前登录用户邮箱
 * @returns {Promise<RuleFeedbackStats>} 写入后的最新统计
 * @description 依赖 uk_rule_user_day 唯一键做 UPSERT，重复提交只更新投票与模板 key
 */
export const saveRuleFeedback = async (
  ruleId: string, templateKey: string, vote: FeedbackVote, user: string,
): Promise<RuleFeedbackStats> => {
  await getPool().execute(
    'INSERT INTO hp_rule_feedback (rule_id, template_key, vote, created_by, feedback_date) '
    + 'VALUES (?, ?, ?, ?, CURDATE()) '
    + 'ON DUPLICATE KEY UPDATE vote = VALUES(vote), template_key = VALUES(template_key)',
    [ruleId, templateKey, vote, user],
  );
  return readRuleFeedback(ruleId, user);
};
