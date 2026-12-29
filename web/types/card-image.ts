// ==============================
// 卡片图片上游元数据
// ==============================

/**
 * 图片上游元数据（历史卡片脚本字段）
 * @description 皮肤背景 / 系统背景上传不带此字段，保留以兼容 hp_card_images 历史列；
 *              贾维斯脚本取数只返回文本，不再生成 / 转存卡片 PNG
 */
export interface CardImageMeta {
  /** 上游图片地址（如必应 https://cn.bing.com/th?id=...） */
  sourceUrl?: string;
  /** 版权说明 */
  copyright?: string;
  /** 上游图片日期（如 20261128） */
  sourceDate?: string;
}
