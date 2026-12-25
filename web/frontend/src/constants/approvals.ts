/** 审批单状态 → TDesign tag theme（列表状态列与详情面板共用） */
export const APPROVAL_STATUS_THEME: Record<string, string> = {
  pending: 'warning',
  approved: 'success',
  executed: 'success',
  rejected: 'default',
  failed: 'danger',
};
