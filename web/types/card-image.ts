// ==============================
// 卡片图片上游元数据
// ==============================

/**
 * 脚本 stdout 中随图片一起输出的上游信息
 * @description 由 card-images.parseCardImageMeta 解析，随图片本体写入 hp_card_images；
 *              没有上游地址的卡片技能（本地渲染 PNG）留空
 */
export interface CardImageMeta {
  /** 上游图片地址（如必应 https://cn.bing.com/th?id=...） */
  sourceUrl?: string;
  /** 版权说明 */
  copyright?: string;
  /** 上游图片日期（如 20261128） */
  sourceDate?: string;
}
