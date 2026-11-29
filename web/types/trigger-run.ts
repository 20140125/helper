// ==============================
// 脚本执行记录
// ==============================

/** 触发来源：页面/接口手动触发、贾维斯 AI 工具触发、其它系统内部调用 */
export type TriggerSource = 'manual' | 'ai' | 'system';

/** 执行结果：脚本正常返回为 success，抛错为 failed */
export type TriggerRunStatus = 'success' | 'failed';

/**
 * 脚本执行上下文
 * @description 由调用方传给 runScript / execUpdateScript，用于标注来源；
 *              不传时自动记为 system，脚本标识取脚本文件名
 */
export interface ScriptRunContext {
  /** 覆盖默认脚本标识（默认取脚本文件名） */
  scriptKey?: string;
  /** 触发来源，默认 system */
  triggerSource?: TriggerSource;
  /** 触发人邮箱或标识 */
  triggeredBy?: string | null;
}

/** 一次脚本执行的入库参数（hp_trigger_runs 的写入镜像） */
export interface TriggerRunEntry {
  /** 脚本标识（未指定时取脚本文件名） */
  scriptKey: string;
  /** 实际执行的脚本相对路径 */
  scriptPath: string;
  /** 触发来源 */
  triggerSource: TriggerSource;
  /** 执行结果 */
  status: TriggerRunStatus;
  /** 本次执行参数 */
  args: string[];
  /** 标准输出 */
  stdout: string;
  /** 标准错误输出 */
  stderr: string;
  /** 执行异常信息（status=failed 时） */
  errorMessage: string | null;
  /** 执行耗时（毫秒） */
  durationMs: number;
  /** 触发人邮箱或标识 */
  triggeredBy: string | null;
  /** 开始时间戳（毫秒） */
  startedAt: number;
}
