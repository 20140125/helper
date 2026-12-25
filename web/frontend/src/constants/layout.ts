/**
 * 移动端断点阈值（px）
 * @description 视口宽度 <= 该值时按移动端布局渲染；与 styles/responsive.css 的 768px 断点一一对应，
 *   CSS 无法用变量声明 @media 条件，改动时必须同步两处。
 */
export const MOBILE_BREAKPOINT = 768;

/**
 * 平板/中屏断点阈值（px）
 * @description 双栏布局收敛为单栏的阈值，对应 styles/responsive.css 的 900px 断点。
 */
export const TABLET_BREAKPOINT = 900;

/**
 * 窄屏断点阈值（px）
 * @description <= 该值时启用顶栏紧凑模式与更激进的内边距收敛，对应 styles/responsive.css 的 480px 断点。
 */
export const NARROW_BREAKPOINT = 480;

/**
 * 全屏遮罩延迟显示（ms）
 * @description 短于此时间的加载/交互不显示遮罩，避免轻量操作闪一下白纱；
 *   长操作仍整页覆盖，遮罩出现期间拦截所有点击
 */
export const PAGE_OVERLAY_DELAY_MS = 180;
