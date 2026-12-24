/**
 * 移动端断点阈值（px）
 * @description 视口宽度 <= 该值时按移动端布局渲染。
 */
export const MOBILE_BREAKPOINT = 768;

/**
 * 全屏遮罩延迟显示（ms）
 * @description 短于此时间的加载/交互不显示遮罩，避免轻量操作闪一下白纱；
 *   长操作仍整页覆盖，遮罩出现期间拦截所有点击
 */
export const PAGE_OVERLAY_DELAY_MS = 180;
