-- ============================================================
-- 53. 运行时配置数据（可重复执行，存量库升级时自动补齐）
-- ============================================================
-- 与 32 号初始化种子的区别：本文件的 INSERT 全部带 ON DUPLICATE KEY UPDATE，
--   只补齐缺失或空值的配置项，绝不覆盖配置页上用户已保存的值；例外是
--   SKILL_TEXT_LLM_PROMPT 命中旧措辞的精确升级、WAQI_TOKEN 必填规则与表单说明精简的
--   旧措辞幂等补齐，以及末尾对已下线死配置键的清理。
-- 由 helper_database.sql 统一加载（新库），也由 docker/entrypoint.sh 每次启动
--   执行一次（存量库升级补种）。多行正文（CITY_SLUG_MAP / SKILL_TEXT_LLM_PROMPT 等）
--   唯一真源是本文件，32 号种子不再重复保存。
-- 背景：CITY_SLUG_MAP / AIR_QUALITY_LEVELS / SKILL_TEXT_LLM_PROMPT 等被 shell 取数脚本
--   直接读库；存量库若不补齐，城市 channel 会退化、空气质量与规则文本排版会直接失败。
-- 已下线：LUNAR_FESTIVALS / SPECIAL_DAYS 两个日期清单键；节日日期已并入
--   hp_greetings.date_rule（与正文同表），由末尾「已下线配置项」DELETE 段幂等清理存量库。
-- ============================================================
SET NAMES utf8mb4;

-- 年度更新窗口内的检查 / 重试间隔：12 月最后两天先判断次年数据是否更新，未更新才替换
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('SCHED_ANNUAL_UPDATE_INTERVAL_MINUTES', '60', '定时任务', '年度更新窗口内检查 / 重试间隔（分钟），默认 60', 0, 61)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);

-- 运行时数据清单：唯一真源是本表的 env_value，脚本内不再保留静态副本
-- 城市表只保留在用城市与常见别名：389 行的全量表在实际只有一个城市 channel 的场景下没有收益，
-- 未收录城市由 normalize_city_slug 原样返回中文名（读写两端仍一致）；新增用 manage_city_slug 按行维护
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('CITY_SLUG_MAP', '深圳|深圳市|shenzhen=shenzhen
北京|北京市|beijing=beijing
上海|上海市|shanghai=shanghai
广州|广州市|guangzhou=guangzhou', '卡片工具', '城市名归一化表（每行 别名1|别名2|...=拼音slug，多行文本）', 0, 72)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);

INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('HOLIDAY_TIPS', '{"advance_solemn":"🕯️ 提前安排好工作交接\\n🕯️ 规划假期行程\\n🕯️ 提前祝大家{holiday_name}安康！","advance_normal":"📌 提前安排好工作交接\\n📌 规划假期行程\\n📌 提前祝大家{holiday_name}快乐！","today_solemn":"🕯️ 文明祭扫，注意防火\\n🕯️ 缅怀先人，珍惜当下\\n🕯️ 踏青养生，注意安全","today_normal":"🎉 享受假期，放松身心\\n🎉 注意出行安全\\n🎉 合理安排假期时间"}', '节日提醒配置', '节假日祝福 tips 文案（JSON：advance_solemn/advance_normal/today_solemn/today_normal，支持 {holiday_name}）', 0, 73)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);

INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('SKILL_TEXT_LLM_PROMPT', '{"sys": "你是企业微信群消息的排版助手。你的唯一职责是把给定的原始数据整理成易读的 Markdown 正文。\\n硬性约束：\\n1. 严禁编造、推测、修改、补充任何数值、日期、名称、链接——只能用原文里真实出现的内容；\\n2. 原文里没有的信息一律不许出现（尤其是日期与时间，绝不能自行推算或沿用训练数据里的日期）；\\n3. 不做点评、不写总结、不加\\"数据来源\\"之外的额外说明；\\n4. 只用企业微信机器人支持的 Markdown 子集：一个 ## 标题，其余一律用列表（可加粗、引用），严禁表格语法（企微不渲染表格，管道符会原样显示成乱文本），不要用代码块包裹整篇；\\n5. 多条同类数据每项一行，写成 - **名称**：值1 · 值2 …，字段名只用原文里出现过的；\\n6. 控制在 15 行以内，中文输出。", "user": "本条消息的业务名称是「{title}」。下面是它的原始数据（可能是 JSON 或文本）：\\n----\\n{payload}\\n----\\n请按上述要求输出排版后的消息正文。"}', 'AI/贾维斯', '技能文本 LLM 排版提示词（JSON：sys/user，user 支持 {title}/{payload}）', 0, 74)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);

-- 存量库升级：仅把「允许表格」的旧提示词替换为禁用表格的新版（命中旧措辞才更新，
-- 配置页上管理员自定义的提示词不受影响），与本文件 INSERT 的新值保持一致
UPDATE `hp_env_config` SET `env_value` = '{"sys": "你是企业微信群消息的排版助手。你的唯一职责是把给定的原始数据整理成易读的 Markdown 正文。\\n硬性约束：\\n1. 严禁编造、推测、修改、补充任何数值、日期、名称、链接——只能用原文里真实出现的内容；\\n2. 原文里没有的信息一律不许出现（尤其是日期与时间，绝不能自行推算或沿用训练数据里的日期）；\\n3. 不做点评、不写总结、不加\\"数据来源\\"之外的额外说明；\\n4. 只用企业微信机器人支持的 Markdown 子集：一个 ## 标题，其余一律用列表（可加粗、引用），严禁表格语法（企微不渲染表格，管道符会原样显示成乱文本），不要用代码块包裹整篇；\\n5. 多条同类数据每项一行，写成 - **名称**：值1 · 值2 …，字段名只用原文里出现过的；\\n6. 控制在 15 行以内，中文输出。", "user": "本条消息的业务名称是「{title}」。下面是它的原始数据（可能是 JSON 或文本）：\\n----\\n{payload}\\n----\\n请按上述要求输出排版后的消息正文。"}'
WHERE `env_key` = 'SKILL_TEXT_LLM_PROMPT' AND `env_value` LIKE '%其余用列表或表格%';

INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('AIR_QUALITY_LEVELS', '{"levels": [{"level": "优", "color": "#4CAF50", "bg1": "#1B3A2A", "bg2": "#0D2818", "advice": "空气质量令人满意，各类人群可正常活动", "max": 50}, {"level": "良", "color": "#8BC34A", "bg1": "#2A3A1B", "bg2": "#182810", "advice": "空气质量可接受，极少数人应减少户外活动", "max": 100}, {"level": "轻度污染", "color": "#FF9800", "bg1": "#3A2A1B", "bg2": "#281810", "advice": "儿童、老年人及心脏病患者应减少长时间户外活动", "max": 150}, {"level": "中度污染", "color": "#FF5722", "bg1": "#3A1B1B", "bg2": "#280D0D", "advice": "进一步加剧易感人群症状，应减少户外活动", "max": 200}, {"level": "重度污染", "color": "#9C27B0", "bg1": "#2E1B3A", "bg2": "#1A0D28", "advice": "所有人群应避免户外活动，减少开窗通风", "max": null}]}', '卡片工具', 'AQI 等级阈值、配色与健康建议（JSON levels，max 为上限，null 表示兜底档）', 0, 75)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);

-- 服务器落盘备份保留天数：与 SCHED_BACKUP_TIME 同在「系统配置 → 系统任务调度」维护，
-- backup_mysql.sh 清理旧备份与数据库管理页「备份与恢复」展示共用此值（默认 7 天）
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('BACKUP_RETENTION_DAYS', '7', '定时任务', 'MySQL 全库服务器落盘备份保留天数（1-365，默认 7）', 0, 94)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);

-- 假期 API 地址：holiday_countdown.sh 取当前年份拼在 URL 之后，运行库已有值时不覆盖
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('HOLIDAY_API_URL', 'https://timor.tech/api/holiday/year', '生日提醒配置', '假期 API URL（不含年份，年份会自动追加当前年份）', 0, 20)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);

-- 已下线配置项：已无消费者，存量库直接清理
-- MESSAGE_MODULES（启用模块）/ QUIET_HOURS（免打扰时段）：前者要手填内部 key 且 weather 项无效，
-- 后者命中时静默跳过推送、状态不可见；参考块改为固定四模块，推送不再做全局静默
-- LUNAR_FESTIVALS / SPECIAL_DAYS（节日日期清单）：节日日期已并入 hp_greetings.date_rule
DELETE FROM `hp_env_config` WHERE `env_key` IN (
  'SKILL_CARD_SEND_ON_WECHAT', 'CARD_WATERMARK', 'MESSAGE_MODULES', 'QUIET_HOURS',
  'LUNAR_FESTIVALS', 'SPECIAL_DAYS'
);

-- 旧 .env 全量导入的引导连接行：真源是 web/.env，后端 BOOTSTRAP_ENV_KEYS 明确跳过注入，
-- /api/config 也不再下发；库里的 DB_PASSWORD 甚至与 .env 实际值不一致，属过期残留。
-- AI_MEMORY_ENABLED / AI_COST_PRICING_JSON 已下沉到 hp_ai_model_configs 的模型组字段，
-- 全局键只剩默认兜底且值为空，一并清理避免「页面上看不到、查库却有一堆键」的困惑。
DELETE FROM `hp_env_config` WHERE `env_key` IN (
  'DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME',
  'AI_MEMORY_ENABLED', 'AI_COST_PRICING_JSON'
);

-- ── 消息内容配置（品牌落款 / 骨架语言）──
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('BRAND_FOOTER', '💡 *此消息由智能提醒系统发送*', '消息内容配置', '消息统一落款文案，支持企微 Markdown', 0, 95)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('MESSAGE_LANG', 'zh', '消息内容配置', '骨架通用文案语言（zh / en），业务正文仍按模板', 0, 96)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);

-- ── 存量库升级：空气质量 API Token 改为必填 ──
-- WAQI 官方 demo token 对任何城市都返回同一个上海站点数据，选填会把上海 AQI 当成当前城市。
-- 只给尚未标记必填的 config-weather 模板补 required 规则；模板管理页人工调整过的其它字段不动，
-- JSON_SEARCH 定位字段下标，避免把 rules 写死在数组位置 $[1] 上。
UPDATE `hp_playground_templates`
SET `fields` = JSON_SET(
  `fields`,
  REPLACE(JSON_UNQUOTE(JSON_SEARCH(`fields`, 'one', 'WAQI_TOKEN')), '.name', '.rules'),
  CAST('[{"required":true,"message":"$t:playground.schema.requiredMessage"}]' AS JSON)
)
WHERE `id` = 'config-weather'
  AND JSON_SEARCH(`fields`, 'one', 'WAQI_TOKEN') IS NOT NULL
  AND JSON_EXTRACT(
    `fields`,
    REPLACE(JSON_UNQUOTE(JSON_SEARCH(`fields`, 'one', 'WAQI_TOKEN')), '.name', '.rules')
  ) IS NULL;

-- 帮助文案跟着「必填」改口径：只命中旧措辞，i18n 管理页编辑过的新文案不受影响
UPDATE `hp_i18n_messages`
SET `value` = '必填：空气质量卡片按「天气城市」取 AQI / PM2.5；未配置时脚本回退官方 demo token，恒返回上海站点数据而不是当前城市'
WHERE `key_path` = 'playground.schema.waqiTokenHelp' AND `lang` = 'zh'
  AND `value` = '留空时脚本回退官方 demo token，实测恒返回上海站点数据；配置真实 token 才能按城市区分';
UPDATE `hp_i18n_messages`
SET `value` = 'Required: the air-quality card reads AQI / PM2.5 for the configured weather city; without it the script falls back to the official demo token, which always returns the Shanghai station instead of the current city'
WHERE `key_path` = 'playground.schema.waqiTokenHelp' AND `lang` = 'en'
  AND `value` = 'Leave empty to fall back to the official demo token, which always returns the Shanghai station; a real token is needed for city-level data';

-- ── 存量库升级：表单说明精简为单行短提示 ──
-- 35 号文案种子已改短；此处按 (lang, key_path) + 旧措辞精确命中，i18n 管理页人工编辑过的文案不动。
UPDATE `hp_i18n_messages` AS `m`
JOIN (
  SELECT 'zh' AS `lang`, 'aiPersona.fieldHelp' AS `key_path`, '这个字段就是完整的 system prompt，代码里不再保留任何写死的提示词。在任意位置写 {{AVAILABLE_TOOLS}} / {{SKILL_INDEX}} / {{MEMORY_ITEMS}} 即可插入本轮的可用工具、技能索引与长期记忆；可自由移动，删掉某个占位符就不再注入对应数据' AS `old_value`, '完整 system prompt；{{AVAILABLE_TOOLS}} / {{SKILL_INDEX}} / {{MEMORY_ITEMS}} 可插在任意位置，删掉即不注入' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'aiPersona.fieldHelp' AS `key_path`, 'This field is the whole system prompt; no prompt text is hard-coded anymore. Place {{AVAILABLE_TOOLS}}, {{SKILL_INDEX}} and {{MEMORY_ITEMS}} anywhere to insert the current tool list, skill index and long-term memory; move them freely, or delete one to stop injecting that data.' AS `old_value`, 'Whole system prompt; place {{AVAILABLE_TOOLS}} / {{SKILL_INDEX}} / {{MEMORY_ITEMS}} anywhere, drop one to skip its data' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'config.birthdayListHelp' AS `key_path`, '农历生日每年由脚本换算为当年公历日期；多人会在生日当天合并推送一条祝福' AS `old_value`, '农历生日每年自动换算；同日多人合并推送' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'config.birthdayListHelp' AS `key_path`, 'Lunar birthdays are converted to the solar date each year; same-day birthdays share one greeting' AS `old_value`, 'Lunar dates convert yearly; same-day entries share one push' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'messages.announcementMarkdownHint' AS `key_path`, '支持 Markdown，可切换「编辑 / 预览」查看渲染效果' AS `old_value`, '支持 Markdown，可预览' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'messages.announcementMarkdownHint' AS `key_path`, 'Markdown supported; switch between Edit and Preview to see the rendered result' AS `old_value`, 'Markdown supported; preview available' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'messages.globalSwitchHint' AS `key_path`, '关闭后规则提醒仍会入库留档，但不再推送到长连接' AS `old_value`, '关闭后仅留档，不推送' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'messages.globalSwitchHint' AS `key_path`, 'When off, rule reminders are still stored but not pushed' AS `old_value`, 'Off: log only, no push' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.aiCostPricingJsonHelp' AS `key_path`, '仅对当前这组模型生效：按量计费模型的单价（元/百万 token），JSON 格式；免费模型留空即可' AS `old_value`, '本组单价（元/百万 token，JSON）；免费模型留空' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.aiCostPricingJsonHelp' AS `key_path`, 'Applies to this model group only: price per million tokens (CNY) in JSON; leave empty for free models' AS `old_value`, 'Group price, CNY / 1M tokens (JSON); leave empty if free' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.aiMemoryEnabledHelp' AS `key_path`, '仅对当前这组模型生效：每轮对话后异步沉淀值得记住的事实；关闭可省一次 LLM 调用' AS `old_value`, '每轮对话后沉淀记忆；关闭省一次 LLM 调用' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.aiMemoryEnabledHelp' AS `key_path`, 'Applies to this model group only: distill facts after each turn; off saves one LLM call' AS `old_value`, 'Distill facts after each turn; off saves one LLM call' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.aiModelApiKeyHelp' AS `key_path`, '编辑时保留显示的脱敏值即可不修改原 Key' AS `old_value`, '保留脱敏值即不修改' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.aiModelApiKeyHelp' AS `key_path`, 'Keep the masked value while editing to preserve the existing key' AS `old_value`, 'Keep the masked value to leave it unchanged' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.aiModelEditorHint' AS `key_path`, '填好接口地址与 API Key 后拉取模型，勾选或全部导入后才会在贾维斯聊天里出现；也可手动添加' AS `old_value`, '填接口地址与 Key 后拉取模型，导入后可用于贾维斯' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.aiModelEditorHint' AS `key_path`, 'Fetch models with the base URL and API key, then import them to make them available in Jarvis chat; you can also add one manually' AS `old_value`, 'Fetch then import models to use them in Jarvis' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.authCodeMailCodeColorHelp' AS `key_path`, '十六进制颜色值，如 #2563eb' AS `old_value`, '十六进制，如 #2563eb' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.authCodeMailCodeColorHelp' AS `key_path`, 'Hex color, e.g. #2563eb' AS `old_value`, 'Hex, e.g. #2563eb' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.authCodeMailExpiryHintHelp' AS `key_path`, '{minutes} 会自动替换为下方配置的有效分钟数' AS `old_value`, '{minutes} 替换为有效分钟数' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.authCodeMailExpiryHintHelp' AS `key_path`, '{minutes} is replaced with the configured validity in minutes' AS `old_value`, '{minutes} = validity in minutes' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.authCodeMailTtlMinutesHelp' AS `key_path`, '1-60 分钟；留空按 5 分钟，同时决定有效期提示语里的 {minutes}' AS `old_value`, '1-60 分钟，留空按 5；同步替换 {minutes}' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.authCodeMailTtlMinutesHelp' AS `key_path`, '1-60 minutes; empty means 5 and also drives {minutes} in the expiry hint' AS `old_value`, '1-60 min; empty = 5; also fills {minutes}' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.backupRetentionHelp' AS `key_path`, '服务器落盘备份保留天数（1-365，默认 7 天），与「数据库管理 → 备份与恢复」展示一致' AS `old_value`, '保留天数 1-365，默认 7' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.backupRetentionHelp' AS `key_path`, 'How many days to keep server-side backups (1-365, default 7); shown in Database > Backup & Restore' AS `old_value`, 'Days to keep, 1-365 (default 7)' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.cardCurlTimeoutHelp' AS `key_path`, '生成卡片时调用第三方接口的超时秒数，1-99' AS `old_value`, '第三方接口超时秒数，1-99' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.cardCurlTimeoutHelp' AS `key_path`, 'Timeout (in seconds) for third-party API calls when generating cards, 1-99' AS `old_value`, 'Third-party timeout in seconds, 1-99' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.defaultAuthCodeHelp' AS `key_path`, '存于数据库配置表，保存后立即生效；仅超级管理员邮箱可用' AS `old_value`, '保存即生效；仅超管邮箱可用' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.defaultAuthCodeHelp' AS `key_path`, 'Stored in hp_env_config, effective immediately; admin email only' AS `old_value`, 'Effective on save; admin email only' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.inspectorCatchUpHelp' AS `key_path`, '过了触发点才启动/恢复时，窗口内仍补跑一次；0 表示只在当分钟触发' AS `old_value`, '错过触发点时在此窗口内补跑；0 为不补' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.inspectorCatchUpHelp' AS `key_path`, 'If the service starts/recovers after the trigger point, still run once within this window; 0 = exact minute only' AS `old_value`, 'Late start: run once within this window; 0 disables' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.inspectorEmailHelp' AS `key_path`, '决定巡检能查到哪些数据（按该身份的 RBAC 权限）' AS `old_value`, '按该身份的 RBAC 权限取数' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.inspectorEmailHelp' AS `key_path`, 'Decides which data the inspection can read (RBAC of that identity)' AS `old_value`, 'Data scope follows the identity RBAC' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.inspectorEnabledHelp' AS `key_path`, '到点让 Agent 自己巡检系统并产出简报；改完 60 秒内生效，无需重启' AS `old_value`, '到点自动巡检出简报；60 秒内生效' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.inspectorEnabledHelp' AS `key_path`, 'Let the agent inspect the system on schedule; takes effect within 60s, no restart needed' AS `old_value`, 'Scheduled agent inspection; effective in 60s' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.inspectorMaxFailsHelp' AS `key_path`, '连续失败达到该次数后当天不再重试，避免 LLM 限流时限流式刷调用' AS `old_value`, '连续失败达此数后当天不再重试' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.inspectorMaxFailsHelp' AS `key_path`, 'Stop retrying for the day after this many consecutive failures (avoids hammering a rate-limited LLM)' AS `old_value`, 'Stop retrying for the day after this many failures' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.inspectorPushHelp' AS `key_path`, '把巡检简报推送到已配置的机器人；关闭则只记录不推送' AS `old_value`, '推送简报到机器人；关闭仅记录' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.inspectorPushHelp' AS `key_path`, 'Send the brief to configured bots; when off, the run is only recorded' AS `old_value`, 'Push brief to bots; off = log only' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.inspectorScheduleHelp' AS `key_path`, '五段：分 时 日 月 周，例「每周一 9:30」→ 30 9 * * 1；填了它则每日时间失效' AS `old_value`, '五段 cron，如 30 9 * * 1；覆盖每日时间' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.inspectorScheduleHelp' AS `key_path`, 'Five fields: min hour day month weekday, e.g. "30 9 * * 1" for Mondays 9:30; overrides the daily time' AS `old_value`, '5-field cron, e.g. 30 9 * * 1; overrides daily time' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.logRetentionHelp' AS `key_path`, 'Web 服务每日按此值清理 hp_run_logs 过期记录，默认 15 天' AS `old_value`, '每日清理过期日志，默认 15 天' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.logRetentionHelp' AS `key_path`, 'Web service purges expired hp_run_logs daily using this value, default 15 days' AS `old_value`, 'Purge old logs daily, default 15 days' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.mailFromAddressHelp' AS `key_path`, '同时作为接收登录验证码的目标邮箱' AS `old_value`, '也是验证码接收邮箱' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.mailFromAddressHelp' AS `key_path`, 'Also used as the destination mailbox for login verification codes' AS `old_value`, 'Also receives login codes' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.mailPasswordHelp' AS `key_path`, '在邮箱设置里开启 SMTP 后生成的授权码；保存后需重启 Web 生效' AS `old_value`, 'SMTP 授权码；保存后需重启 Web' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.mailPasswordHelp' AS `key_path`, 'Generated after enabling SMTP in mailbox settings; restart Web after saving' AS `old_value`, 'SMTP app password; restart Web after saving' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.mailPortHelp' AS `key_path`, 'SSL 常用 465，TLS 常用 587' AS `old_value`, 'SSL 465 / TLS 587' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.mailPortHelp' AS `key_path`, '465 for SSL, 587 for TLS' AS `old_value`, 'SSL 465 / TLS 587' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.schedAnnualIntervalHelp' AS `key_path`, '年度更新窗口内检查 / 重试间隔，默认 60 分钟；调度器每轮循环重读' AS `old_value`, '年度更新窗口内重试间隔，默认 60 分钟' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.schedAnnualIntervalHelp' AS `key_path`, 'Check/retry interval inside the annual update window, default 60 min; re-read every scheduler loop' AS `old_value`, 'Retry interval in annual window, default 60 min' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.schedAnnualPollSecondsHelp' AS `key_path`, '负责年度数据更新的调度器检查间隔，默认 60' AS `old_value`, '年度更新检查间隔，默认 60' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.schedAnnualPollSecondsHelp' AS `key_path`, 'Check interval of the scheduler for annual update. Default 60' AS `old_value`, 'Annual update check interval, default 60' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.schedAnnualUpdateDateHelp' AS `key_path`, '月日（MM-DD），默认 12-31' AS `old_value`, 'MM-DD，默认 12-31' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.schedAnnualUpdateDateHelp' AS `key_path`, 'Month-day (MM-DD), default 12-31' AS `old_value`, 'MM-DD, default 12-31' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.schedBackupTimeHelp' AS `key_path`, '留空即不执行服务器落盘备份（默认）；填写 HH:mm（如 03:00）后每天该时间执行' AS `old_value`, '留空不备份；填 HH:mm 每天执行' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.schedBackupTimeHelp' AS `key_path`, 'Leave empty to disable server-side backups (default). Set HH:mm to run daily.' AS `old_value`, 'Empty = off; HH:mm runs daily' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.schedPollSecondsHelp' AS `key_path`, '主循环检查间隔：调小更及时，调大更省资源，默认 30' AS `old_value`, '主循环间隔，默认 30 秒' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.schedPollSecondsHelp' AS `key_path`, 'Main loop interval: smaller = more punctual, larger = lighter. Default 30' AS `old_value`, 'Main loop interval, default 30s' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.schedPrefetchBackupTimeHelp' AS `key_path`, '仅当当天每日数据未入库时才跑，作为凌晨预取失败的兜底' AS `old_value`, '当日数据缺失时才补跑' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.schedPrefetchBackupTimeHelp' AS `key_path`, 'Runs only when today\'s cache file is missing, as a fallback for the nightly run' AS `old_value`, 'Runs only if daily data is missing' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.schedPrefetchTimeHelp' AS `key_path`, '抓取天气 / 黄历 / 历史今天 / 星座 / 每日一言及热搜榜单，只缓存不推送' AS `old_value`, '预取天气等每日数据，只缓存不推送' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.schedPrefetchTimeHelp' AS `key_path`, 'Fetches weather / almanac / today-in-history / horoscope / daily word and hot lists, cache only' AS `old_value`, 'Prefetch daily data, cache only' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.schedWindowMinutesHelp' AS `key_path`, '命中「目标时间 ~ 目标时间+N 分钟」即触发，避免节拍漂移导致整点漏跑' AS `old_value`, '触发容差窗口，避免整点漏跑' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.schedWindowMinutesHelp' AS `key_path`, 'Fires within "target time ~ target + N minutes", avoiding missed triggers from tick drift' AS `old_value`, 'Trigger tolerance window to avoid missed runs' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.strictSideEffectsHelp' AS `key_path`, '开启后 AI 增删改类工具自动建审批单，需超管在「AI 审批」页通过才执行；推送 / 跑脚本 / 启停服务不受影响' AS `old_value`, 'AI 增删改先建审批单；推送 / 脚本不受影响' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.strictSideEffectsHelp' AS `key_path`, 'When on, AI mutation tools create approval tickets first; push / script / service actions are unaffected' AS `old_value`, 'AI mutations need approval; push / scripts unaffected' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.waqiTokenHelp' AS `key_path`, '必填：空气质量卡片按「天气城市」取 AQI / PM2.5；未配置时脚本回退官方 demo token，恒返回上海站点数据而不是当前城市' AS `old_value`, '未配置时回退 demo token，只用上海站点数据' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.waqiTokenHelp' AS `key_path`, 'Required: the air-quality card reads AQI / PM2.5 for the configured weather city; without it the script falls back to the official demo token, which always returns the Shanghai station instead of the current city' AS `old_value`, 'Missing token falls back to demo (Shanghai only)' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.webhookEmailHelp' AS `key_path`, '外部消息进来时以该身份执行，决定可见工具范围' AS `old_value`, '按该身份执行，决定可见工具' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.webhookEmailHelp' AS `key_path`, 'Identity used for inbound messages, decides visible tools' AS `old_value`, 'Runs as this identity, sets visible tools' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.webhookSideEffectsHelp' AS `key_path`, '开启后群消息可触发发消息/跑脚本/启停服务，请确认令牌不会泄露' AS `old_value`, '开启后群消息可触发写操作，注意令牌保密' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.webhookSideEffectsHelp' AS `key_path`, 'When on, group messages may send messages / run scripts / restart services — make sure the token never leaks' AS `old_value`, 'Allows writes from group messages; keep token private' AS `new_value`
  UNION ALL
  SELECT 'zh' AS `lang`, 'playground.schema.webhookTokenHelp' AS `key_path`, '自建应用/第三方 bot 转发消息时需带 X-AI-Webhook-Token 头，值与此一致' AS `old_value`, '请求头 X-AI-Webhook-Token 需与此一致' AS `new_value`
  UNION ALL
  SELECT 'en' AS `lang`, 'playground.schema.webhookTokenHelp' AS `key_path`, 'Requests forwarded by your bot must carry header X-AI-Webhook-Token matching this value' AS `old_value`, 'Header X-AI-Webhook-Token must match' AS `new_value`
) AS `s`
  ON `s`.`lang` = `m`.`lang` AND `s`.`key_path` = `m`.`key_path` AND `s`.`old_value` = `m`.`value`
SET `m`.`value` = `s`.`new_value`;
