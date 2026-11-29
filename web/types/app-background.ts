// ==============================
// 系统背景图相关类型与常量
// @description 图片本体统一存 hp_card_images；短地址作为外观偏好存
//   hp_user_appearance.background_url，按用户隔离、不单独建表
// ==============================

/** 允许的图片扩展名 */
export const APP_BACKGROUND_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif'] as const;

/** 允许的图片 MIME */
export const APP_BACKGROUND_IMAGE_MIME_TYPES = [
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
] as const;

/** 单张背景图上限（5MB） */
export const APP_BACKGROUND_MAX_IMAGE_SIZE = 5 * 1024 * 1024;

/** 合法的系统背景短地址：/card-images/app-bg-<md5(email)>.<ext>?v=<md5(image)> */
export const APP_BACKGROUND_URL_PATTERN =
  /^\/card-images\/app-bg-[a-f0-9]{32}\.(?:png|jpe?g|webp|gif)\?v=[a-f0-9]{32}$/i;

/** 系统背景配置 */
export interface AppBackgroundConfig {
  /** 背景图站内短地址，空串表示使用默认主题 */
  url: string;
}
