
-- ============================================================
-- 16. 模板名称映射表 (message_templates.json → template_names)
-- ============================================================
CREATE TABLE `hp_template_names` (
  `id`            INT UNSIGNED    NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `template_key`  VARCHAR(64)     NOT NULL COMMENT '模板类型标识',
  `display_name`  VARCHAR(100)    NOT NULL COMMENT '显示名称',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_template_key` (`template_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='模板名称映射表';

-- 假期/月度/年度均为「一个入口 + 一个模板」，清理旧库中拆分状态的显示名
DELETE FROM `hp_template_names` WHERE `template_key` IN (
  'holiday_countdown', 'holiday_progress', 'holiday_end',
  'monthly_start', 'monthly_end', 'year_start', 'year_end'
);

-- 数据以本表为唯一真源，由领域模块直连读写
INSERT INTO `hp_template_names` (`template_key`, `display_name`) VALUES
  ('morning', ' 🌅 早安问候') ,
  ('breakfast', ' 🍜 早餐提醒') ,
  ('lunch', ' 🍽️ 午餐提醒') ,
  ('dinner', ' 🍽️ 晚餐提醒') ,
  ('evening', ' 🌆 晚间问候') ,
  ('birthday', ' 🎂 生日祝福') ,
  ('holiday', ' 🎉 节日祝福') ,
  ('weekend', ' 📊 周末问候') ,
  ('weekly_reminder', ' 🚨 周报提醒') ,
  ('adjustment', ' ⚠️ 调休提醒') ,
  ('solar_term', ' 🌸 节气提醒') ,
  ('lunar_festival', ' 🎉 农历节日') ,
  -- 假期提醒：唯一入口也是唯一模板，脚本按当天状态填 {holiday_phase} / {phase_tip}
  ('holiday_all', ' 🏖️ 假期提醒') ,
  -- 全量状态标识：一条规则覆盖同一脚本的多种状态，脚本按当天情况自选模板
  ('festival_all', ' 🎉 节日问候') ,
  -- 月度提醒：唯一入口也是唯一模板，脚本按当天状态填 {month_phase} / {phase_tip}
  ('monthly_all', ' 📅 月度提醒') ,
  ('birthday_all', ' 🎂 生日提醒') ,
  -- 年度提醒：唯一入口也是唯一模板，脚本按当天状态填 {year_phase} / {phase_tip}
  ('year_all', ' 🎊 年度提醒') ,
  ('special_day', ' 🎉 特殊日期') ,
  ('update_report', ' 🎊 年度更新报告') ,
  ('weather_card_gen', ' 🌤️ 天气卡片') ,
  ('weather_alert_card', ' 🚨 天气预警卡片') ,
  ('air_quality', ' 💨 空气质量卡片') ,
  ('calendar', ' 📅 日历卡片') ,
  ('almanac_card', ' 📅 今日黄历') ,
  ('stock_market', ' 📈 A股大盘') ,
  ('ipo_calendar', ' 📅 新股日历') ,
  ('hk_stock', ' 🇭🇰 港股大盘') ,
  ('us_stock', ' 🇺🇸 美股大盘') ,
  ('exchange_rate', ' 💱 汇率卡片') ,
  ('gold_silver', ' 🥇 黄金白银') ,
  ('oil_price_card', ' 🛢️ 今日油价') ,
  ('crypto_price', ' ₿ 加密货币行情') ,
  ('ai_news_card', ' 📰 AI 新闻') ,
  ('ent_news', ' 🎬 娱乐新闻') ,
  ('intl_news', ' 🌍 国际新闻') ,
  ('weibo_hot', ' 🔥 微博热搜') ,
  ('bilibili_hot', ' 📺 B站热搜') ,
  ('tencent_hot', ' 🎭 腾讯视频热搜') ,
  ('iqiyi_hot', ' 🎞️ 爱奇艺热搜') ,
  ('douyin_hot', ' 🎵 抖音热搜') ,
  ('github_trending', ' 🐙 GitHub Trending') ,
  ('steam_hot', ' 🎮 Steam 热门') ,
  ('earthquake', ' 🌋 地震速报') ,
  ('daily_word', ' 📖 每日一言') ,
  ('history_today', ' 📜 历史上的今天') ,
  ('daily_wallpaper', ' 🖼️ 每日壁纸') ,
  ('horoscope_card', ' ♈ 星座运势') ,
  ('holiday_nager', ' 🏖️ 节假日日历');
