
-- ============================================================
-- 14. 消息模板配置表 (message_templates.json → templates)
-- ============================================================
CREATE TABLE `hp_message_templates` (
  `id`            INT UNSIGNED    NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `template_key`  VARCHAR(64)     NOT NULL COMMENT '模板类型标识（如 morning, lunch）',
  `style`         VARCHAR(32)     NOT NULL DEFAULT 'default' COMMENT '风格（default/brief/formal）',
  `content`       MEDIUMTEXT      NOT NULL COMMENT '模板内容（支持占位符）',
  `version`       VARCHAR(20)     NOT NULL DEFAULT '1.0.0' COMMENT '版本号',
  `created_at`    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_key_style` (`template_key`, `style`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='消息模板配置表';

-- 全部模板正文为初始化种子中的完整 Markdown 原文

-- 假期三态已合并为唯一模板 holiday_all，清理旧库中三套正文
-- 假期三态 / 月度双态 / 年度双态已合并为唯一模板，清理旧库中拆分正文
DELETE FROM `hp_message_templates` WHERE `template_key` IN (
  'holiday_countdown', 'holiday_progress', 'holiday_end',
  'monthly_start', 'monthly_end', 'year_start', 'year_end'
);

-- 统一骨架：正文不再放 ━ 视觉分隔线，只保留结尾的统一落款占位符。
-- 幂等清理已运行库里的旧正文（只命中「空行 + 38 个 ━ + 空行 + 落款」这一固定骨架，
-- 不覆盖管理页人工编辑过的其他内容）；全库重建时表为空，本段无副作用。
UPDATE `hp_message_templates`
SET `content` = REPLACE(
  `content`,
  CONCAT('\n\n', REPEAT('━', 38), '\n\n{footer_brand}'),
  '\n\n{footer_brand}'
)
WHERE `content` LIKE '%━%';

-- 图标真源在寄语库：quotes / *_tips / *_nutrition / weekend 等桶的文案自带行首图标，
-- 模板正文不再叠加 ☀️ / 💡 / 💪 / 💬 等前缀，避免「💡 ⏰ 12:00…」这类双图标。
-- 幂等清理已运行库旧正文（只命中写死前缀，不覆盖管理页人工编辑过的其它内容）。
UPDATE `hp_message_templates` SET `content` = REPLACE(`content`, '☀️ {greeting}', '{greeting}') WHERE `content` LIKE '%☀️ {greeting}%';
UPDATE `hp_message_templates` SET `content` = REPLACE(`content`, '🍚 {greeting}', '{greeting}') WHERE `content` LIKE '%🍚 {greeting}%';
UPDATE `hp_message_templates` SET `content` = REPLACE(`content`, '🌙 {greeting}', '{greeting}') WHERE `content` LIKE '%🌙 {greeting}%';
UPDATE `hp_message_templates` SET `content` = REPLACE(`content`, '> 💡 {tips}', '> {tips}') WHERE `content` LIKE '%> 💡 {tips}%';
UPDATE `hp_message_templates` SET `content` = REPLACE(`content`, '> 💪 {quote}', '> {quote}') WHERE `content` LIKE '%> 💪 {quote}%';
UPDATE `hp_message_templates` SET `content` = REPLACE(`content`, '> 💬 {greeting}', '> {greeting}') WHERE `content` LIKE '%> 💬 {greeting}%';
-- 语录数据已归一化为引用块，模板不再叠加 > 前缀
UPDATE `hp_message_templates` SET `content` = REPLACE(`content`, '> {quote}', '{quote}') WHERE `content` LIKE '%> {quote}%';

-- 三餐提醒补一条当天事实：{daily_weather_brief} 由 template_utils.sh / Web 预览侧
-- 从已预取的 hp_daily_data.weather 生成（当天那一行），取不到即空串并折叠空行；
-- 不新增取数接口。幂等补占位符，只命中尚未补过的三餐正文。
UPDATE `hp_message_templates`
SET `content` = REPLACE(`content`, '\n\n**{label_action}**：', '\n\n> {daily_weather_brief}\n\n**{label_action}**：')
WHERE `template_key` IN ('breakfast', 'lunch', 'dinner')
  AND `content` NOT LIKE '%{daily_weather_brief}%';

-- 数据以本表为唯一真源，由领域模块直连读写
INSERT INTO `hp_message_templates` (`template_key`, `style`, `content`) VALUES
  ('morning', 'default', '# 🌅 {city}，早安｜先定今天的一件事\n\n> **{label_time}**: {date_time} · **{week_day}**\n\n{weather}\n\n**{label_action}**：\n\n{action_morning}\n\n{reference_modules}\n\n{footer_brand}')  ,
  ('breakfast', 'default', '# 🍜 早餐｜先吃再开工\n\n> **{label_time}**: {date_time} · **{week_day}**\n\n{greeting}\n\n> {daily_weather_brief}\n\n**{label_action}**：{action_breakfast}\n\n>  {tips}\n\n{footer_brand}')  ,
  ('lunch', 'default', '# 🍽️ 午餐｜离席吃完再回来\n\n> **{label_time}**: {date_time} · **{week_day}**\n\n{greeting}\n\n> {daily_weather_brief}\n\n**{label_action}**：{action_lunch}\n\n> {tips}\n\n{footer_brand}')  ,
  ('dinner', 'default', '# 🍽️ 晚餐｜清淡吃完就收工\n\n> **{label_time}**: {date_time} · **{week_day}**\n\n{greeting}\n\n> {daily_weather_brief}\n\n**{label_action}**：{action_dinner}\n\n> {tips}\n\n{footer_brand}')  ,
  ('evening', 'default', '# 🌆 下班｜把今天存好\n\n> **{label_time}**: {date_time} · **{week_day}**\n\n**{label_action}**：{action_evening}\n\n{quote}\n\n{footer_brand}')  ,
  ('birthday', 'default', '# 🎂 今日生日\n\n> **{label_time}**: {date_time}\n\n{birthday_wish}\n\n**{label_action}**：{action_birthday}\n\n{footer_brand}')  ,
  ('holiday', 'default', '# 🎉 {holiday_name}\n\n> **{label_time}**: {date_time}\n\n{greeting}\n\n📌 **假期提示**\n{holiday_tips}\n\n**{label_action}**：{action_holiday}\n\n{footer_brand}')  ,
  ('weekend', 'default', '# 🌤️ 本周收尾｜{week_start} - {week_end}\n\n> **{label_time}**: {date_time}\n\n**<font color="info">写两句小结，周末才算真正开始。</font>**\n\n### 📊 本周数据\n{week_summary}\n\n### 🔭 下周\n{next_monday_reminder}\n{next_week_preview}\n\n**{label_action}**：{action_weekend}\n\n> {greeting}\n\n{footer_brand}')  ,
  ('weekly_reminder', 'default', '# 📝 周报｜{week_start} - {week_end}\n\n> **{label_time}**: {date_time}\n\n**{label_action}**：{action_weekly_reminder}\n\n### 📊 本周概览\n{week_summary}\n\n**🔭 下周**：{next_week_preview}\n\n{footer_brand}')  ,
  ('adjustment', 'default', '# 📅 {adjustment_date} 按工作日到岗\n\n> **{label_time}**: {date_time}\n> **调休原因**: {reason}\n\n**<font color="info">今天不是休息日，作息、打卡与会议都按平日走。</font>**\n\n**{label_action}**：{action_adjustment}\n\n> {tips}\n\n{footer_brand}')  ,
  ('solar_term', 'default', '# 🌸 今日{term_name}\n\n> **{label_time}**: {date_time}\n\n**{label_action}**：{action_solar_term}\n\n{greeting}\n\n{footer_brand}')  ,
  ('lunar_festival', 'default', '# 🎉 {festival_name}\n\n> **{label_time}**: {date_time}\n\n{greeting}\n\n**{label_action}**：{action_lunar_festival}\n\n{footer_brand}')  ,
  ('custom_rule', 'default', '# 📌 {rule_name}｜到点处理\n\n> **{label_time}**: {date_time}\n> **触发条件**: {condition_text}（{type_label}）@ {rule_time}\n\n{message}\n\n**{label_action}**：{action_custom_rule}\n\n{quote}\n\n{footer_brand}')  ,
  ('special_day', 'default', '# 🎉 {day_name}\n\n> **{label_time}**: {date_time}\n\n{greeting}\n\n**{label_action}**：{action_special_day}\n\n{footer_brand}')  ,
  ('update_report', 'default', '# 🎊 {year} 年数据核对｜5 项状态\n\n> **{label_time}**: {date_time}\n\n**{label_action}**：{action_update_report}\n\n1. 节假日：{holiday_status}\n2. 公司特别假：{special_holiday_detail}\n3. 月份配置：{month_status}\n4. 24 节气：{solar_terms_status}\n5. 农历节日：{lunar_festivals_status}\n\n这 5 项是全年工作日与节日提醒的日期基准，核对一次即可。\n\n{footer_brand}')  ,
  ('holiday_all', 'default', '# 🏖️ 假期提醒｜{holiday_name}\n\n> **{label_time}**: {date_time}\n> **当前状态**: {holiday_phase}\n> **假期日期**: {holiday_start} 至 {holiday_end}（共{holiday_days}）\n\n**<font color="info">{phase_tip}</font>**\n\n**{label_action}**：{action_holiday_all}\n\n{footer_brand}')  ,
  ('monthly_all', 'default', '# 📅 {month_name}｜{month_phase}\n\n> **{label_time}**: {date_time}\n> 共 {last_day} 天 · 工作日 {monthly_workdays} 天 · 休息 {rest_days} 天（占比 {workday_ratio}%）\n\n**<font color="info">{phase_tip}</font>**\n\n**{label_action}**：{action_monthly_all}\n\n{footer_brand}')  ,
  ('year_all', 'default', '# 🎊 {year} 年｜{year_phase}\n\n> **{label_time}**: {date_time}\n> 全年预计上班 **{year_workdays}** 天\n\n**<font color="info">{phase_tip}</font>**\n\n**{label_action}**：{action_year_all}\n\n{footer_brand}') ;
