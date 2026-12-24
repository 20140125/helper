/**
 * 不触发全局交互遮罩的请求路径前缀
 * @description 鉴权链路（登录/校验/登出）在登录弹框内完成，此时页面还未挂载，
 *   且遮罩会盖住登录输入；贾维斯流式发送由消息气泡提供思考中 / 停止反馈，
 *   全屏遮罩只会一闪而过；这两类请求统一排除。首屏加载与状态轮询走 GET，天然不计入。
 */
export const NON_INTERACTION_PATH_PREFIXES = ['/auth/', '/ai-chat/send'] as const;
