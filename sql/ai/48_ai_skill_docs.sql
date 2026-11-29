-- ============================================================
-- 48. md 技能说明书表（hp_ai_skill_docs）
-- ============================================================
-- 来源：原 SKILL.md 的 frontmatter + 正文，整理成一次性初始化种子（仓库副本已删除）
-- 真源：本表由 Web「技能库」页（/skill-store）维护，改库后刷新内存快照即时生效，
--       运行时零文件依赖：仓库里没有技能文档副本，全部内容只在本脚本与 hp_ai_skill_docs 中。
--       「技能库」页（/skill-store）与本表共用一份数据：未安装技能 = enabled=0 / is_system=0 的模板行，
--       安装 / 卸载只是启停该行，不再另建技能包表（原 hp_ai_skill_packages 由 01 号脚本清理）。
-- 组织方式（一个技能一份说明书，不再有通用入口）：
--   每个技能独立成行，正文只写「用哪个工具、传什么参数、按什么顺序」，卡片页一技能一卡片。
--   capability 配置块 / 方向总入口已全部下线，历史种子行由末尾退役段清理；
--   51 个底层工具各对应一份独立说明书（enabled=1 / is_system=0，可装卸）；
--   专题卡、多步套路与单工具别名模板等重复说明书全部删除。
--   read 类才注入巡检 / 群消息等无人值守场景，action / mutation 类不会被带向副作用。
-- 幂等：CREATE TABLE IF NOT EXISTS + INSERT IGNORE，只补缺失项，
--       不会覆盖管理页里已修改 / 已删除后重新创建的技能，全库重建时也不删表。
--       末尾的退役段删除已退役的旧系统种子行（管理页自建的 is_system=0 同名技能不动），重复执行安全。
-- ============================================================
SET NAMES utf8mb4;
SET @old_sql_mode = @@SESSION.sql_mode;
SET SESSION sql_mode = '';

CREATE TABLE IF NOT EXISTS `hp_ai_skill_docs` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name`        VARCHAR(191) NOT NULL COMMENT '技能名（load_skill 入参，唯一）',
  `description` TEXT NOT NULL COMMENT '完整工具说明，注入 system prompt',
  `effect`      VARCHAR(16)  NOT NULL DEFAULT 'read' COMMENT '副作用等级：read / action / mutation',
  `tools`       JSON         NOT NULL COMMENT '本技能说明的工具名数组',
  `content`     LONGTEXT     NOT NULL COMMENT 'Markdown 正文（不含 frontmatter）',
  `parameters`  JSON         NULL COMMENT '工具入参 JSON Schema',
  `required_permissions` JSON NULL COMMENT '工具所需权限码数组',
  `enabled`     TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '0=停用，不注入索引也不可加载',
  `is_system`   TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '1=由初始化种子导入 / 0=管理页新增',
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_skill_name` (`name`),
  KEY `idx_enabled` (`enabled`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='md 技能说明书（SKILL.md）数据库真源';

-- ── 通用能力机制下线：目录行 / 方向总入口退役，能力拆成一份份独立技能 ──────────
-- 上方历史种子里的 capability 配置块不再被任何代码解析，这里幂等清理并改为独立说明书；
-- 每个技能只声明「用哪个工具、传什么参数」，一个技能对应卡片页上一张卡片。
DELETE FROM `hp_ai_skill_docs` WHERE `is_system` = 1 AND `name` IN (
  'capability-catalog-action', 'capability-catalog-project', 'capability-catalog-read-1',
  'capability-catalog-read-2', 'capability-catalog-write',
  'data-read', 'data-write', 'project-read', 'actions');

-- 13 份与单工具技能重复的专题卡 / 多步套路说明书一并清理，重复执行安全
DELETE FROM `hp_ai_skill_docs` WHERE `name` IN (
  'amap', 'api-doc-update', 'card-skill', 'card_skill', 'reminder-rules', 'skill-doc-create',
  'holiday-query', 'config-lookup', 'system-health', 'greeting-search',
  'set-env-config', 'find-source-file', 'read-source-file', 'run-reminder-script');

-- 8 个与独立技能重复的单工具别名模板（原技能包模板）一并清理，重复执行安全
DELETE FROM `hp_ai_skill_docs` WHERE `is_system` = 0 AND `name` IN (
  'api-catalog', 'cache-inspect', 'ip-lookup', 'log-tail',
  'page-finder', 'permission-pending', 'quote-search', 'translate-text');

-- 51 个底层工具各一份独立说明书，默认已安装、可卸载
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `tools`, `content`, `parameters`, `required_permissions`, `enabled`, `is_system`) VALUES
  ('amap_district', '高德行政区划查询：返回省/市/区的 adcode、级别与中心坐标，可选带回下级行政区。问"XX 的行政区划编码""深圳有哪些区""XX 属于哪个市"时用；subdistrict=1 会带上子级。', 'read', '["amap_district"]', '# amap_district

高德行政区划查询：返回省/市/区的 adcode、级别与中心坐标，可选带回下级行政区。问"XX 的行政区划编码""深圳有哪些区""XX 属于哪个市"时用；subdistrict=1 会带上子级。

## 用法

调用工具 `amap_district`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `keywords` | string | 必填 | 行政区名称，如"广东""深圳""南山区"；也接受 adcode |
| `subdistrict` | number | 可选 | 是否返回下级：0 不返回（默认）/ 1 返回下一级 / 2 返回下两级 |

## 步骤

1. 按参数说明准备入参，调用 `amap_district`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["keywords"],"properties":{"keywords":{"type":"string","description":"行政区名称，如\\"广东\\"\\"深圳\\"\\"南山区\\"；也接受 adcode"},"subdistrict":{"type":"number","description":"是否返回下级：0 不返回（默认）/ 1 返回下一级 / 2 返回下两级"}}}', '[]', 1, 0),
  ('amap_geocode', '高德地理编码：地址 → 坐标（传 address），或坐标 → 详细地址（传 location）。返回坐标、格式化地址、所属省市区与 adcode；问"XX 的坐标""这个经纬度是哪儿"时用。地址解析结果会缓存，重复查询不额外消耗额度。', 'read', '["amap_geocode"]', '# amap_geocode

高德地理编码：地址 → 坐标（传 address），或坐标 → 详细地址（传 location）。返回坐标、格式化地址、所属省市区与 adcode；问"XX 的坐标""这个经纬度是哪儿"时用。地址解析结果会缓存，重复查询不额外消耗额度。

## 用法

调用工具 `amap_geocode`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `city` | string | 可选 | 城市名（正向解析时提高准确度，可空） |
| `address` | string | 可选 | 要解析成坐标的中文地址（与 location 二选一） |
| `location` | string | 可选 | 要反查地址的坐标 "经度,纬度"（与 address 二选一） |

## 步骤

1. 按参数说明准备入参，调用 `amap_geocode`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"city":{"type":"string","description":"城市名（正向解析时提高准确度，可空）"},"address":{"type":"string","description":"要解析成坐标的中文地址（与 location 二选一）"},"location":{"type":"string","description":"要反查地址的坐标 \\"经度,纬度\\"（与 address 二选一）"}}}', '[]', 1, 0),
  ('amap_inputtips', '高德输入提示：给关键字返回候选地点（名称 / 所属区县 / 详细地址，部分带坐标）。用户描述模糊、需要确认"具体是哪个地点"时用；不传 city 则全国范围检索。只要候选名字，不查商户详情（详情走 amap_poi）。', 'read', '["amap_inputtips"]', '# amap_inputtips

高德输入提示：给关键字返回候选地点（名称 / 所属区县 / 详细地址，部分带坐标）。用户描述模糊、需要确认"具体是哪个地点"时用；不传 city 则全国范围检索。只要候选名字，不查商户详情（详情走 amap_poi）。

## 用法

调用工具 `amap_inputtips`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `city` | string | 可选 | 限定城市，如"深圳"；不传则全国检索 |
| `limit` | number | 可选 | 返回条数，默认 8，最多 10 |
| `keywords` | string | 必填 | 地点关键字，如"市民中心""深圳北站" |

## 步骤

1. 按参数说明准备入参，调用 `amap_inputtips`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["keywords"],"properties":{"city":{"type":"string","description":"限定城市，如\\"深圳\\"；不传则全国检索"},"limit":{"type":"number","description":"返回条数，默认 8，最多 10"},"keywords":{"type":"string","description":"地点关键字，如\\"市民中心\\"\\"深圳北站\\""}}}', '[]', 1, 0),
  ('amap_poi', '高德 POI 搜索：按关键字查地点，给 location 时按该点周边查找（可指定半径）。返回名称、地址、距离、类型、坐标与电话；问"附近有什么吃的""最近的加油站在哪"时用。禁止凭模型知识编造商户与地址；参数与限制以工具说明和对应技能说明书为准。', 'read', '["amap_poi"]', '# amap_poi

高德 POI 搜索：按关键字查地点，给 location 时按该点周边查找（可指定半径）。返回名称、地址、距离、类型、坐标与电话；问"附近有什么吃的""最近的加油站在哪"时用。禁止凭模型知识编造商户与地址；参数与限制以工具说明和对应技能说明书为准。

## 用法

调用工具 `amap_poi`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `city` | string | 可选 | 城市名（关键字搜索时用于限定范围，能提高准确度） |
| `types` | string | 可选 | POI 类型编码（如"餐饮服务""加油站"），可选，与 keywords 二选一或同时给 |
| `offset` | number | 可选 | 返回条数，默认 8，最大 25 |
| `radius` | number | 可选 | 周边搜索半径（米），默认 1000，最大 50000 |
| `keywords` | string | 必填 | 搜索关键字，如"川菜""充电桩""停车场""星巴克" |
| `location` | string | 可选 | 中心点：中文地址或"经度,纬度"；给了就按周边搜索 |

## 步骤

1. 按参数说明准备入参，调用 `amap_poi`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["keywords"],"properties":{"city":{"type":"string","description":"城市名（关键字搜索时用于限定范围，能提高准确度）"},"types":{"type":"string","description":"POI 类型编码（如\\"餐饮服务\\"\\"加油站\\"），可选，与 keywords 二选一或同时给"},"offset":{"type":"number","description":"返回条数，默认 8，最大 25"},"radius":{"type":"number","description":"周边搜索半径（米），默认 1000，最大 50000"},"keywords":{"type":"string","description":"搜索关键字，如\\"川菜\\"\\"充电桩\\"\\"停车场\\"\\"星巴克\\""},"location":{"type":"string","description":"中心点：中文地址或\\"经度,纬度\\"；给了就按周边搜索"}}}', '[]', 1, 0),
  ('amap_route', '高德路线规划：返回距离、预计耗时与关键步骤；起点终点支持中文地址或"经度,纬度"。问"从 A 到 B 多久""开车多少公里"时用本工具，禁止凭模型知识估算路程与耗时。出行方式（mode）与当前 Key 的开通限制以工具说明为准。', 'read', '["amap_route"]', '# amap_route

高德路线规划：返回距离、预计耗时与关键步骤；起点终点支持中文地址或"经度,纬度"。问"从 A 到 B 多久""开车多少公里"时用本工具，禁止凭模型知识估算路程与耗时。出行方式（mode）与当前 Key 的开通限制以工具说明为准。

## 用法

调用工具 `amap_route`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `city` | string | 可选 | 城市名（公交模式必填；地址解析时也能提高准确度） |
| `mode` | string | 可选 | 出行方式：driving 驾车 / transit 公交地铁 / walking 步行 / bicycling 骑行，默认 driving |
| `origin` | string | 必填 | 起点：中文地址或"经度,纬度" |
| `destination` | string | 必填 | 终点：中文地址或"经度,纬度" |

## 步骤

1. 按参数说明准备入参，调用 `amap_route`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["origin","destination"],"properties":{"city":{"type":"string","description":"城市名（公交模式必填；地址解析时也能提高准确度）"},"mode":{"type":"string","description":"出行方式：driving 驾车 / transit 公交地铁 / walking 步行 / bicycling 骑行，默认 driving"},"origin":{"type":"string","description":"起点：中文地址或\\"经度,纬度\\""},"destination":{"type":"string","description":"终点：中文地址或\\"经度,纬度\\""}}}', '[]', 1, 0),
  ('amap_static_map', '生成一张高德静态地图图片（返回本站图片地址，可直接展示给用户）。location 支持中文地址或"经度,纬度"，多个点用 | 分隔；可选 zoom / size / traffic。用户要"看看在哪""出张地图""标一下位置"时用；不要自己描述经纬度代替出图。', 'read', '["amap_static_map"]', '# amap_static_map

生成一张高德静态地图图片（返回本站图片地址，可直接展示给用户）。location 支持中文地址或"经度,纬度"，多个点用 | 分隔；可选 zoom / size / traffic。用户要"看看在哪""出张地图""标一下位置"时用；不要自己描述经纬度代替出图。

## 用法

调用工具 `amap_static_map`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `size` | string | 可选 | 图片尺寸 "宽*高"，默认 600*400，最大 1024*1024 |
| `zoom` | number | 可选 | 缩放级别 1~20，默认 12（越大越近） |
| `markers` | string | 可选 | 自定义标注（高德 markers 语法）："size,颜色,标签\\|经度,纬度\\|..." |
| `traffic` | boolean | 可选 | 是否叠加实时路况，默认 false |
| `location` | string | 必填 | 中心点：中文地址或"经度,纬度"，多个点用 \\| 分隔 |

## 步骤

1. 按参数说明准备入参，调用 `amap_static_map`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["location"],"properties":{"size":{"type":"string","description":"图片尺寸 \\"宽*高\\"，默认 600*400，最大 1024*1024"},"zoom":{"type":"number","description":"缩放级别 1~20，默认 12（越大越近）"},"markers":{"type":"string","description":"自定义标注（高德 markers 语法）：\\"size,颜色,标签|经度,纬度|...\\""},"traffic":{"type":"boolean","description":"是否叠加实时路况，默认 false"},"location":{"type":"string","description":"中心点：中文地址或\\"经度,纬度\\"，多个点用 | 分隔"}}}', '[]', 1, 0),
  ('annual_update', '执行「年度数据更新」脚本（跨年维护专用，平时不要调用）；不传 tool 只返回清单。tool：annual_update（主脚本，无参数）/ get_holidays / generate_holiday_config（args[0]=特别假日期）/ update_month_config / send_update_notification（args=[holiday_status, special_holiday, month_status]，状态只能填「成功」或「失败」）。args 按声明顺序传，多日期用英文逗号连接成一个字符串；年份由系统取当前年，不要传。', 'mutation', '["annual_update"]', '# annual_update

执行「年度数据更新」脚本（跨年维护专用，平时不要调用）；不传 tool 只返回清单。tool：annual_update（主脚本，无参数）/ get_holidays / generate_holiday_config（args[0]=特别假日期）/ update_month_config / send_update_notification（args=[holiday_status, special_holiday, month_status]，状态只能填「成功」或「失败」）。args 按声明顺序传，多日期用英文逗号连接成一个字符串；年份由系统取当前年，不要传。

## 用法

调用工具 `annual_update`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `args` | array | 可选 | 按该工具 params 顺序传入的参数；无参数工具不要传 |
| `tool` | string | 可选 | 工具 key，不传则返回清单；取值见描述 |
| `user_consent_phrase` | string | 可选 | 从用户原话中摘录、能体现执行意图的短语，禁止编造 |

## 步骤

1. 按参数说明准备入参，调用 `annual_update`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"args":{"type":"array","items":{"type":"string"},"description":"按该工具 params 顺序传入的参数；无参数工具不要传"},"tool":{"type":"string","description":"工具 key，不传则返回清单；取值见描述"},"user_consent_phrase":{"type":"string","description":"从用户原话中摘录、能体现执行意图的短语，禁止编造"}}}', '["trigger:annual-update:view"]', 1, 0),
  ('create_rule', '新增一条自定义提醒规则并立即生效。必填 name / type / time，message 与 template_id 至少给一个。
【两步确认】用户用自然语言描述要新建提醒时，必须先以 preview=true 调用本工具只做解析（不写入），把返回的 preview 原文展示给用户并询问是否确认；用户确认后，再用完全相同的字段并带上 preview_token 正式写入。不要跳过预览直接写入（除非用户明确说"直接建 / 不用确认"）。
【定时推送 ≠ 立即推送】建完即止，禁止再调 send_wecom_message 补发一条。
字段口径（type×condition 搭配、template_id 清单、占位符与排版限制）见对应技能说明书。', 'mutation', '["create_rule"]', '# create_rule

新增一条自定义提醒规则并立即生效。必填 name / type / time，message 与 template_id 至少给一个。
【两步确认】用户用自然语言描述要新建提醒时，必须先以 preview=true 调用本工具只做解析（不写入），把返回的 preview 原文展示给用户并询问是否确认；用户确认后，再用完全相同的字段并带上 preview_token 正式写入。不要跳过预览直接写入（除非用户明确说"直接建 / 不用确认"）。
【定时推送 ≠ 立即推送】建完即止，禁止再调 send_wecom_message 补发一条。
字段口径（type×condition 搭配、template_id 清单、占位符与排版限制）见对应技能说明书。

## 用法

调用工具 `create_rule`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | string | 必填 | 规则名称（用户可见） |
| `time` | string | 必填 | 触发时间 HH:mm（24 小时制，如 09:30） |
| `type` | string | 必填 | 规则类型：date / weekday / lunar_date / countdown / monthly / daily / workday |
| `enabled` | boolean | 可选 | 是否立即启用（默认 true） |
| `message` | string | 可选 | 提醒内容（使用模板时可不填） |
| `preview` | boolean | 可选 | true=只解析并展示预览，不写入；用户确认后带 preview_token 再正式创建 |
| `condition` | string | 可选 | 触发条件（daily / workday 类型不填；weekday 填 1-7；date 填 MM-DD；monthly 填日号） |
| `output_mode` | string | 可选 | 卡片技能的输出形态：text=数据文本（默认）/ card=图片卡片；用户明确要"图片/卡片"时才传 card |
| `template_id` | string | 可选 | 消息模板 ID（与 message 二选一） |
| `preview_token` | string | 可选 | 上一轮 preview=true 返回的 token，确认时原样带回；字段须与预览完全一致 |

## 步骤

1. 按参数说明准备入参，调用 `create_rule`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["name","type","time"],"properties":{"name":{"type":"string","description":"规则名称（用户可见）"},"time":{"type":"string","description":"触发时间 HH:mm（24 小时制，如 09:30）"},"type":{"type":"string","description":"规则类型：date / weekday / lunar_date / countdown / monthly / daily / workday"},"enabled":{"type":"boolean","description":"是否立即启用（默认 true）"},"message":{"type":"string","description":"提醒内容（使用模板时可不填）"},"preview":{"type":"boolean","description":"true=只解析并展示预览，不写入；用户确认后带 preview_token 再正式创建"},"condition":{"type":"string","description":"触发条件（daily / workday 类型不填；weekday 填 1-7；date 填 MM-DD；monthly 填日号）"},"output_mode":{"type":"string","description":"卡片技能的输出形态：text=数据文本（默认）/ card=图片卡片；用户明确要\\"图片/卡片\\"时才传 card"},"template_id":{"type":"string","description":"消息模板 ID（与 message 二选一）"},"preview_token":{"type":"string","description":"上一轮 preview=true 返回的 token，确认时原样带回；字段须与预览完全一致"}}}', '["rules:edit"]', 1, 0),
  ('create_skill_doc', '把一份新的 md 技能说明书写入 hp_ai_skill_docs（贾维斯按需加载的操作指引）。【不要直接调用】本工具只在人工审批通过后由系统执行；先用 request_approval 提交申请：tool="create_skill_doc"，args 填本工具的完整参数，reason 说明用途与影响面，再把审批单 ID 告知用户，超级管理员在「AI 审批」页通过后才会写库并生效。字段白名单：只接受 name / description / content / tools；effect 固定 read、enabled 固定 true，tools 只能填代码注册表里已注册的工具名（最多 10 个）。新建说明书不会新增工具能力。', 'mutation', '["create_skill_doc"]', '# create_skill_doc

把一份新的 md 技能说明书写入 hp_ai_skill_docs（贾维斯按需加载的操作指引）。【不要直接调用】本工具只在人工审批通过后由系统执行；先用 request_approval 提交申请：tool="create_skill_doc"，args 填本工具的完整参数，reason 说明用途与影响面，再把审批单 ID 告知用户，超级管理员在「AI 审批」页通过后才会写库并生效。字段白名单：只接受 name / description / content / tools；effect 固定 read、enabled 固定 true，tools 只能填代码注册表里已注册的工具名（最多 10 个）。新建说明书不会新增工具能力。

## 用法

调用工具 `create_skill_doc`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | string | 必填 | 技能名：小写字母、数字、连字符或下划线，2~64 位，创建后不可修改 |
| `tools` | array | 可选 | 本说明书涉及的工具名，必须是已注册且启用的工具；不填则为空数组 |
| `content` | string | 必填 | Markdown 正文（不含 frontmatter），写清适用场景、步骤与纪律 |
| `description` | string | 必填 | 一句话说明（≤200 字符），决定贾维斯什么时候加载这份说明书 |

## 步骤

1. 按参数说明准备入参，调用 `create_skill_doc`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["name","description","content"],"properties":{"name":{"type":"string","description":"技能名：小写字母、数字、连字符或下划线，2~64 位，创建后不可修改"},"tools":{"type":"array","items":{"type":"string"},"description":"本说明书涉及的工具名，必须是已注册且启用的工具；不填则为空数组"},"content":{"type":"string","description":"Markdown 正文（不含 frontmatter），写清适用场景、步骤与纪律"},"description":{"type":"string","description":"一句话说明（≤200 字符），决定贾维斯什么时候加载这份说明书"}}}', '["ai-skill-docs:edit"]', 1, 0),
  ('delegate_task', '把「要查很多数据、但只要一句结论」的子任务委派给子 Agent：子 Agent 在独立上下文里自行调用只读工具、消化原始返回，只把 300 字内的结论交回给你，避免大量原始数据挤占你的上下文。适用：日志筛查、长列表提炼、批量统计、多条件交叉比对——即需要连续 3 次以上同类工具调用的任务。不适用：单次就能查完的简单查询，这类场景直接调对应工具，不要委派。', 'read', '["delegate_task"]', '# delegate_task

把「要查很多数据、但只要一句结论」的子任务委派给子 Agent：子 Agent 在独立上下文里自行调用只读工具、消化原始返回，只把 300 字内的结论交回给你，避免大量原始数据挤占你的上下文。适用：日志筛查、长列表提炼、批量统计、多条件交叉比对——即需要连续 3 次以上同类工具调用的任务。不适用：单次就能查完的简单查询，这类场景直接调对应工具，不要委派。

## 用法

调用工具 `delegate_task`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `task` | string | 必填 | 子任务指令：写清楚要查什么、按什么口径整理、要什么形式的结论 |
| `allowed_tools` | array | 可选 | 允许子 Agent 使用的工具名（建议只给必需的 1~2 个，如 query_logs / query_rules） |

## 步骤

1. 按参数说明准备入参，调用 `delegate_task`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["task"],"properties":{"task":{"type":"string","description":"子任务指令：写清楚要查什么、按什么口径整理、要什么形式的结论"},"allowed_tools":{"type":"array","items":{"type":"string"},"description":"允许子 Agent 使用的工具名（建议只给必需的 1~2 个，如 query_logs / query_rules）"}}}', '[]', 1, 0),
  ('list_apis', '列出"接口管理"中已配置的可用接口元数据（id、名称、方法、路径、描述）', 'read', '["list_apis"]', '# list_apis

列出"接口管理"中已配置的可用接口元数据（id、名称、方法、路径、描述）

## 用法

调用工具 `list_apis`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `keyword` | string | 可选 | 按名称/描述/路径模糊匹配 |

## 步骤

1. 按参数说明准备入参，调用 `list_apis`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"keyword":{"type":"string","description":"按名称/描述/路径模糊匹配"}}}', '["api-management:view"]', 1, 0),
  ('list_scripts', '列出「脚本触发」页中当前用户可见的脚本清单（key、脚本文件名、分类、是否可执行）。只返回清单不执行；用户想执行某个任务时用 trigger_script。', 'read', '["list_scripts"]', '# list_scripts

列出「脚本触发」页中当前用户可见的脚本清单（key、脚本文件名、分类、是否可执行）。只返回清单不执行；用户想执行某个任务时用 trigger_script。

## 用法

调用工具 `list_scripts`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `keyword` | string | 可选 | 按 key / 脚本名 / 分类 模糊过滤 |

## 步骤

1. 按参数说明准备入参，调用 `list_scripts`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"keyword":{"type":"string","description":"按 key / 脚本名 / 分类 模糊过滤"}}}', '["trigger:view"]', 1, 0),
  ('load_skill', '列出或加载「md 技能」说明书（SKILL.md）：问「有哪些技能 / 都有哪几个技能可以用」时用本工具；不传 name 返回可用技能清单（名称 + 一句话说明）；传 name 返回该技能的完整操作步骤，按文档里写的工具与顺序执行。每个技能一份独立说明书；适用多步套路与易混场景，单条查询不必加载。与 trigger_script 区分：trigger_script 执行脚本取外部数据/出图，本工具只取回 hp_ai_skill_docs 里的说明书正文，无副作用。', 'read', '["load_skill"]', '# load_skill

列出或加载「md 技能」说明书（SKILL.md）：问「有哪些技能 / 都有哪几个技能可以用」时用本工具；不传 name 返回可用技能清单（名称 + 一句话说明）；传 name 返回该技能的完整操作步骤，按文档里写的工具与顺序执行。每个技能一份独立说明书；适用多步套路与易混场景，单条查询不必加载。与 trigger_script 区分：trigger_script 执行脚本取外部数据/出图，本工具只取回 hp_ai_skill_docs 里的说明书正文，无副作用。

## 用法

调用工具 `load_skill`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | string | 可选 | 技能名（清单里的 name，如 query_workday）；不传则返回技能清单 |

## 步骤

1. 按参数说明准备入参，调用 `load_skill`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"name":{"type":"string","description":"技能名（清单里的 name，如 query_workday）；不传则返回技能清单"}}}', '[]', 1, 0),
  ('manage_knowledge', '写入 RAG 知识库：新建/编辑/删除 knowledge/ 下的用户文档，或导入系统文档副本。所有 action 都会改变知识库内容，strict 模式下需审批。docs/ 系统文档只读，不能删除或覆盖；要改先 import 成 knowledge/ 用户文档。新建文档名不含 .md，建议使用中文短标题；写完会自动重建索引，新内容本轮即可被 query_knowledge 命中。只查看文档清单/正文或重建索引用 query_knowledge_docs。', 'mutation', '["manage_knowledge"]', '# manage_knowledge

写入 RAG 知识库：新建/编辑/删除 knowledge/ 下的用户文档，或导入系统文档副本。所有 action 都会改变知识库内容，strict 模式下需审批。docs/ 系统文档只读，不能删除或覆盖；要改先 import 成 knowledge/ 用户文档。新建文档名不含 .md，建议使用中文短标题；写完会自动重建索引，新内容本轮即可被 query_knowledge 命中。只查看文档清单/正文或重建索引用 query_knowledge_docs。

## 用法

调用工具 `manage_knowledge`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | string | 可选 | 用户文档名（不含 .md），create/update/delete 必填 |
| `path` | string | 可选 | 系统文档相对路径，import 必填（如 docs/12-扩展开发.md） |
| `action` | string | 必填 | 操作类型：create 新建用户文档；update 覆盖用户文档；delete 删除用户文档；import 导入系统文档副本 |
| `content` | string | 可选 | Markdown 正文，create/update 必填；建议按标题分节以便检索切块 |

## 步骤

1. 按参数说明准备入参，调用 `manage_knowledge`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["action"],"properties":{"name":{"type":"string","description":"用户文档名（不含 .md），create/update/delete 必填"},"path":{"type":"string","description":"系统文档相对路径，import 必填（如 docs/12-扩展开发.md）"},"action":{"enum":["create","update","delete","import"],"type":"string","description":"操作类型：create 新建用户文档；update 覆盖用户文档；delete 删除用户文档；import 导入系统文档副本"},"content":{"type":"string","description":"Markdown 正文，create/update 必填；建议按标题分节以便检索切块"}}}', '["knowledge-base:edit"]', 1, 0),
  ('manage_logs', '清空系统运行日志（不可恢复，写入前先想清楚）。action：clear（必传 log_key）/ clear_all（全部）。log_key 必须是 query_logs 清单里的 source 原值，不确定时先用 query_logs 不带参数看列表。清空范围、体积确认与审批见对应技能说明书。', 'mutation', '["manage_logs"]', '# manage_logs

清空系统运行日志（不可恢复，写入前先想清楚）。action：clear（必传 log_key）/ clear_all（全部）。log_key 必须是 query_logs 清单里的 source 原值，不确定时先用 query_logs 不带参数看列表。清空范围、体积确认与审批见对应技能说明书。

## 用法

调用工具 `manage_logs`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `action` | string | 必填 | 操作类型：clear（清空单个） / clear_all（清空全部） |
| `log_key` | string | 可选 | hp_run_logs.source 原值（clear 时必填） |

## 步骤

1. 按参数说明准备入参，调用 `manage_logs`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["action"],"properties":{"action":{"enum":["clear","clear_all"],"type":"string","description":"操作类型：clear（清空单个） / clear_all（清空全部）"},"log_key":{"type":"string","description":"hp_run_logs.source 原值（clear 时必填）"}}}', '["logs:edit"]', 1, 0),
  ('manage_rbac', '管理角色与用户授权：分配 / 收回角色、新建角色、调整角色权限。不确定 role_id 或权限码时先用 query_rbac 查清单，禁止编造。操作口径与影响面（内置角色不可删、改权限影响该角色下所有人）加载对应技能说明书后再调。', 'mutation', '["manage_rbac"]', '# manage_rbac

管理角色与用户授权：分配 / 收回角色、新建角色、调整角色权限。不确定 role_id 或权限码时先用 query_rbac 查清单，禁止编造。操作口径与影响面（内置角色不可删、改权限影响该角色下所有人）加载对应技能说明书后再调。

## 用法

调用工具 `manage_rbac`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `email` | string | 可选 | 用户邮箱（assign_role / revoke_role 必填） |
| `action` | string | 必填 | 操作类型 |
| `role_id` | string | 可选 | 角色 ID（assign_role / update_role_permissions 必填） |
| `role_name` | string | 可选 | 角色显示名（create_role 必填） |
| `description` | string | 可选 | 角色描述（create_role 可选） |
| `permissions` | string | 可选 | 权限码，英文逗号分隔（create_role / update_role_permissions 必填） |

## 步骤

1. 按参数说明准备入参，调用 `manage_rbac`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["action"],"properties":{"email":{"type":"string","description":"用户邮箱（assign_role / revoke_role 必填）"},"action":{"enum":["assign_role","revoke_role","create_role","update_role_permissions"],"type":"string","description":"操作类型"},"role_id":{"type":"string","description":"角色 ID（assign_role / update_role_permissions 必填）"},"role_name":{"type":"string","description":"角色显示名（create_role 必填）"},"description":{"type":"string","description":"角色描述（create_role 可选）"},"permissions":{"type":"string","description":"权限码，英文逗号分隔（create_role / update_role_permissions 必填）"}}}', '["rbac:roles:edit","rbac:users:edit"]', 1, 0),
  ('manage_rule', '修改 / 停用启用 / 删除已有的自定义提醒规则。需要 rule_id：不确定时先 query_rules 查清单，不要用名称猜测。action：update（改字段，只传要改的）/ toggle（启用停用，enabled 不传则取反）/ delete（不可恢复）。字段口径与陷阱（time 格式、condition 要求、删除前确认）见对应技能说明书。', 'mutation', '["manage_rule"]', '# manage_rule

修改 / 停用启用 / 删除已有的自定义提醒规则。需要 rule_id：不确定时先 query_rules 查清单，不要用名称猜测。action：update（改字段，只传要改的）/ toggle（启用停用，enabled 不传则取反）/ delete（不可恢复）。字段口径与陷阱（time 格式、condition 要求、删除前确认）见对应技能说明书。

## 用法

调用工具 `manage_rule`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | string | 可选 | 规则名称（update 时可选） |
| `time` | string | 可选 | 触发时间 HH:mm（update 时可选） |
| `type` | string | 可选 | 规则类型（update 时可选）：date / weekday / lunar_date / countdown / monthly / daily / workday |
| `action` | string | 必填 | 操作类型：update / toggle / delete |
| `enabled` | boolean | 可选 | 是否启用（toggle 时可选，不传则取反） |
| `message` | string | 可选 | 提醒内容（update 时可选） |
| `rule_id` | string | 必填 | 规则 ID（rule_xxx），先用 query_rules 查 |
| `condition` | string | 可选 | 触发条件（update 时可选） |
| `output_mode` | string | 可选 | 输出形态（update 时可选）：text / card |
| `template_id` | string | 可选 | 消息模板 ID（update 时可选） |

## 步骤

1. 按参数说明准备入参，调用 `manage_rule`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["action","rule_id"],"properties":{"name":{"type":"string","description":"规则名称（update 时可选）"},"time":{"type":"string","description":"触发时间 HH:mm（update 时可选）"},"type":{"type":"string","description":"规则类型（update 时可选）：date / weekday / lunar_date / countdown / monthly / daily / workday"},"action":{"enum":["update","toggle","delete"],"type":"string","description":"操作类型：update / toggle / delete"},"enabled":{"type":"boolean","description":"是否启用（toggle 时可选，不传则取反）"},"message":{"type":"string","description":"提醒内容（update 时可选）"},"rule_id":{"type":"string","description":"规则 ID（rule_xxx），先用 query_rules 查"},"condition":{"type":"string","description":"触发条件（update 时可选）"},"output_mode":{"type":"string","description":"输出形态（update 时可选）：text / card"},"template_id":{"type":"string","description":"消息模板 ID（update 时可选）"}}}', '["rules:edit"]', 1, 0),
  ('manage_service', '启停 / 重启 Web 服务（9527）与提醒守护进程，或查询运行状态。action=status 为只读；start / stop / restart 需 user_consent_phrase（摘录用户原话，禁止编造）与对应权限。restart web 借道 launcher 延迟约 8 秒执行，回答先说完，之后刷新页面即可；stop web 会连 launcher（3001）一起停，之后无法再用本工具拉起，须用户手动启动，务必确认意图。只看状态用 query_service_status / query_system_status；排障与启停口径见对应技能说明书。', 'action', '["manage_service"]', '# manage_service

启停 / 重启 Web 服务（9527）与提醒守护进程，或查询运行状态。action=status 为只读；start / stop / restart 需 user_consent_phrase（摘录用户原话，禁止编造）与对应权限。restart web 借道 launcher 延迟约 8 秒执行，回答先说完，之后刷新页面即可；stop web 会连 launcher（3001）一起停，之后无法再用本工具拉起，须用户手动启动，务必确认意图。只看状态用 query_service_status / query_system_status；排障与启停口径见对应技能说明书。

## 用法

调用工具 `manage_service`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `action` | string | 必填 | 默认 status（只读） |
| `target` | string | 必填 | web = Web 服务（9527，承载 AI 对话后端）；daemon = 提醒守护进程 + 年度调度器 |
| `user_consent_phrase` | string | 可选 | start / stop / restart 必填：摘录用户原话中能体现该意图的短语 |

## 步骤

1. 按参数说明准备入参，调用 `manage_service`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["target","action"],"properties":{"action":{"enum":["status","start","stop","restart"],"type":"string","description":"默认 status（只读）"},"target":{"enum":["web","daemon"],"type":"string","description":"web = Web 服务（9527，承载 AI 对话后端）；daemon = 提醒守护进程 + 年度调度器"},"user_consent_phrase":{"type":"string","description":"start / stop / restart 必填：摘录用户原话中能体现该意图的短语"}}}', '["web-service:view","daemon:view"]', 1, 0),
  ('manage_webhook', '新增 / 修改 / 删除企业微信机器人（Webhook）。action：create（必传 name + url）、update（必传 id，再传要改的 name / url / style）、delete（必传 id，不可恢复）。id 形如 webhook_xxx，不确定时先调 query_webhooks 查清单，不要用名称猜 id。url 必须是完整地址：带 `*` 的脱敏串会被拒绝。删除前先跟用户确认删的是哪一个。', 'mutation', '["manage_webhook"]', '# manage_webhook

新增 / 修改 / 删除企业微信机器人（Webhook）。action：create（必传 name + url）、update（必传 id，再传要改的 name / url / style）、delete（必传 id，不可恢复）。id 形如 webhook_xxx，不确定时先调 query_webhooks 查清单，不要用名称猜 id。url 必须是完整地址：带 `*` 的脱敏串会被拒绝。删除前先跟用户确认删的是哪一个。

## 用法

调用工具 `manage_webhook`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 可选 | Webhook ID（update / delete 必填），先用 query_webhooks 查 |
| `url` | string | 可选 | 完整 Webhook 地址（create 必填；update 可选，不能是脱敏串） |
| `name` | string | 可选 | 机器人名称（create 必填；update 可选） |
| `style` | string | 可选 | 消息风格（update 时可选） |
| `action` | string | 必填 | 操作类型：create / update / delete |

## 步骤

1. 按参数说明准备入参，调用 `manage_webhook`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["action"],"properties":{"id":{"type":"string","description":"Webhook ID（update / delete 必填），先用 query_webhooks 查"},"url":{"type":"string","description":"完整 Webhook 地址（create 必填；update 可选，不能是脱敏串）"},"name":{"type":"string","description":"机器人名称（create 必填；update 可选）"},"style":{"type":"string","description":"消息风格（update 时可选）"},"action":{"enum":["create","update","delete"],"type":"string","description":"操作类型：create / update / delete"}}}', '["webhook:edit"]', 1, 0),
  ('query_api_categories', '查询「接口管理」的接口分类列表（category_key、名称、描述）及各分类下已启用的接口数量。查具体接口条目用 list_apis。', 'read', '["query_api_categories"]', '# query_api_categories

查询「接口管理」的接口分类列表（category_key、名称、描述）及各分类下已启用的接口数量。查具体接口条目用 list_apis。

## 用法

调用工具 `query_api_categories`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `keyword` | string | 可选 | 按分类名或描述模糊匹配 |

## 步骤

1. 按参数说明准备入参，调用 `query_api_categories`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"keyword":{"type":"string","description":"按分类名或描述模糊匹配"}}}', '["api-category:view"]', 1, 0),
  ('query_api_responses', '查询外部接口抓取结果（天气/黄历/星座/热搜/行情等数据源的最终落库数据，来自 hp_external_batch / hp_external_item）。不传 filename 时列出可用抓取批次（来源类型、大小、更新时间），可用 api / keyword 过滤；传 filename 返回该批次内容（超长会截断）。只查库里已有的抓取结果，不会发起新的网络请求；要最新数据请用 trigger_script 重新执行对应脚本。', 'read', '["query_api_responses"]', '# query_api_responses

查询外部接口抓取结果（天气/黄历/星座/热搜/行情等数据源的最终落库数据，来自 hp_external_batch / hp_external_item）。不传 filename 时列出可用抓取批次（来源类型、大小、更新时间），可用 api / keyword 过滤；传 filename 返回该批次内容（超长会截断）。只查库里已有的抓取结果，不会发起新的网络请求；要最新数据请用 trigger_script 重新执行对应脚本。

## 用法

调用工具 `query_api_responses`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `api` | string | 可选 | 按来源类型（抓取批次 source）过滤外部抓取批次，如 almanac / horoscope / weather / dailyword |
| `limit` | number | 可选 | 清单模式返回条数，默认 50，最大 100 |
| `keyword` | string | 可选 | 按抓取批次名模糊过滤，如 "双子座" |
| `filename` | string | 可选 | 精确读取某个外部抓取批次的内容（按清单返回的批次名指定，批次来自 hp_external_batch、条目来自 hp_external_item）；不传则列批次清单 |

## 步骤

1. 按参数说明准备入参，调用 `query_api_responses`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"api":{"type":"string","description":"按来源类型（抓取批次 source）过滤外部抓取批次，如 almanac / horoscope / weather / dailyword"},"limit":{"type":"number","description":"清单模式返回条数，默认 50，最大 100"},"keyword":{"type":"string","description":"按抓取批次名模糊过滤，如 \\"双子座\\""},"filename":{"type":"string","description":"精确读取某个外部抓取批次的内容（按清单返回的批次名指定，批次来自 hp_external_batch、条目来自 hp_external_item）；不传则列批次清单"}}}', '["cache:view"]', 1, 0),
  ('query_cache', '按目标类型查询数据库业务数据（全部来自 MySQL 结构化业务表；不含对话记录）。不传 target 返回可用类型列表。查 API 接口用 list_apis；查提醒寄语用 query_reminder_quotes；查自定义规则用 query_rules。', 'read', '["query_cache"]', '# query_cache

按目标类型查询数据库业务数据（全部来自 MySQL 结构化业务表；不含对话记录）。不传 target 返回可用类型列表。查 API 接口用 list_apis；查提醒寄语用 query_reminder_quotes；查自定义规则用 query_rules。

## 用法

调用工具 `query_cache`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `date` | string | 可选 | daily_data 专用，YYYY-MM-DD，默认今天 |
| `limit` | number | 可选 | 返回条数，默认 20，最大 200 |
| `target` | string | 可选 | 目标类型；holiday=节假日、rbac=角色权限、greetings=节日祝福语、daily_data=每日数据、api_response=API 响应、daemon_sent_state=守护进程发送状态，其他同名 |
| `keyword` | string | 可选 | greetings 过滤词 |
| `filename` | string | 可选 | api_response 专用；不传则列文件 |

## 步骤

1. 按参数说明准备入参，调用 `query_cache`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"date":{"type":"string","description":"daily_data 专用，YYYY-MM-DD，默认今天"},"limit":{"type":"number","description":"返回条数，默认 20，最大 200"},"target":{"enum":["holiday","permission_metas","permission_requests","rbac","api_categories","message_templates","month_config","greetings","daily_data","api_response","users","daemon_sent_state"],"type":"string","description":"目标类型；holiday=节假日、rbac=角色权限、greetings=节日祝福语、daily_data=每日数据、api_response=API 响应、daemon_sent_state=守护进程发送状态，其他同名"},"keyword":{"type":"string","description":"greetings 过滤词"},"filename":{"type":"string","description":"api_response 专用；不传则列文件"}}}', '["cache:view"]', 1, 0),
  ('query_config', '查询「系统配置」（.env）的键与值。含 KEY / SECRET / TOKEN / PASSWORD / WEBHOOK 等敏感特征的键只返回脱敏值，不泄露真实密钥。只读，不能修改配置。', 'read', '["query_config"]', '# query_config

查询「系统配置」（.env）的键与值。含 KEY / SECRET / TOKEN / PASSWORD / WEBHOOK 等敏感特征的键只返回脱敏值，不泄露真实密钥。只读，不能修改配置。

## 用法

调用工具 `query_config`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `keyword` | string | 可选 | 按键名模糊过滤，如 LLM / EMAIL / CITY |

## 步骤

1. 按参数说明准备入参，调用 `query_config`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"keyword":{"type":"string","description":"按键名模糊过滤，如 LLM / EMAIL / CITY"}}}', '["config:view"]', 1, 0),
  ('query_conversations', '查询当前用户自己的 AI 历史会话记录（即左侧「历史会话」的数据）。不传 conversation_id 时列出会话清单（标题、消息数、创建/更新时间），可用 keyword 按标题过滤；传 conversation_id 返回该会话最近的消息（内容会截断）。只能查询当前登录用户本人的会话，无法读取他人会话；只读，不能新建/删除会话。', 'read', '["query_conversations"]', '# query_conversations

查询当前用户自己的 AI 历史会话记录（即左侧「历史会话」的数据）。不传 conversation_id 时列出会话清单（标题、消息数、创建/更新时间），可用 keyword 按标题过滤；传 conversation_id 返回该会话最近的消息（内容会截断）。只能查询当前登录用户本人的会话，无法读取他人会话；只读，不能新建/删除会话。

## 用法

调用工具 `query_conversations`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `limit` | number | 可选 | 清单模式返回条数，默认 20，最大 50 |
| `keyword` | string | 可选 | 按会话标题模糊过滤 |
| `conversation_id` | string | 可选 | 会话 ID；传入则读取该会话的消息，不传则列清单 |

## 步骤

1. 按参数说明准备入参，调用 `query_conversations`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"limit":{"type":"number","description":"清单模式返回条数，默认 20，最大 50"},"keyword":{"type":"string","description":"按会话标题模糊过滤"},"conversation_id":{"type":"string","description":"会话 ID；传入则读取该会话的消息，不传则列清单"}}}', '[]', 1, 0),
  ('query_current_user', '查询当前登录用户是谁：返回邮箱、是否超级管理员、角色、首次登录与最近登录时间。用于回答「我是谁」「现在登录的用户是谁」「我是什么角色」「我的账号信息」等问题。只读，且只返回当前用户本人的信息，不能查询其他用户。', 'read', '["query_current_user"]', '# query_current_user

查询当前登录用户是谁：返回邮箱、是否超级管理员、角色、首次登录与最近登录时间。用于回答「我是谁」「现在登录的用户是谁」「我是什么角色」「我的账号信息」等问题。只读，且只返回当前用户本人的信息，不能查询其他用户。

## 用法

调用工具 `query_current_user`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

本工具无需参数，直接调用即可。

## 步骤

1. 按参数说明准备入参，调用 `query_current_user`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{}}', '[]', 1, 0),
  ('query_greetings', '查询「节日祝福语」库内容。group 可选：solar_terms=节气、holidays=节日、lunar_festivals=农历节日、special_days=特殊日子、birthday=生日模板；keyword 按名称/内容模糊匹配。', 'read', '["query_greetings"]', '# query_greetings

查询「节日祝福语」库内容。group 可选：solar_terms=节气、holidays=节日、lunar_festivals=农历节日、special_days=特殊日子、birthday=生日模板；keyword 按名称/内容模糊匹配。

## 用法

调用工具 `query_greetings`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `group` | string | 可选 | 按分组过滤；不传则查全部 |
| `limit` | number | 可选 | 返回条数，默认 20，最大 50 |
| `keyword` | string | 可选 | 按名称或祝福语内容模糊匹配，如 "立春" |

## 步骤

1. 按参数说明准备入参，调用 `query_greetings`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"group":{"enum":["solar_terms","holidays","lunar_festivals","special_days","birthday"],"type":"string","description":"按分组过滤；不传则查全部"},"limit":{"type":"number","description":"返回条数，默认 20，最大 50"},"keyword":{"type":"string","description":"按名称或祝福语内容模糊匹配，如 \\"立春\\""}}}', '["greetings:view"]', 1, 0),
  ('query_ip', '查询 IP 归属地（国家/地区/城市/运营商/时区），不传 ip 时返回本机出口公网 IP 及其归属。数据源为免费公开接口（ip-api.com / bigdatacloud），无需 API Key。问"我的公网 IP 是多少""这个 IP 哪里的""访问来源是哪"时用本工具，不要用模型知识猜。', 'read', '["query_ip"]', '# query_ip

查询 IP 归属地（国家/地区/城市/运营商/时区），不传 ip 时返回本机出口公网 IP 及其归属。数据源为免费公开接口（ip-api.com / bigdatacloud），无需 API Key。问"我的公网 IP 是多少""这个 IP 哪里的""访问来源是哪"时用本工具，不要用模型知识猜。

## 用法

调用工具 `query_ip`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ip` | string | 可选 | 要查询的 IPv4/IPv6 地址；不传则查询本机出口公网 IP |

## 步骤

1. 按参数说明准备入参，调用 `query_ip`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"ip":{"type":"string","description":"要查询的 IPv4/IPv6 地址；不传则查询本机出口公网 IP"}}}', '["cache:view"]', 1, 0),
  ('query_knowledge', '检索本项目知识库（docs/ + knowledge/ 文档，数据库快照），回答「怎么用 / 怎么配置 / 怎么扩展」类问题。凡涉及本项目自身用法、脚本说明、配置项含义、开发规范的提问，优先用它取权威文档，不要凭模型记忆作答。返回的是文档片段，需自行提炼成结论并注明出处。若要列文档/读正文/重建索引用 query_knowledge_docs；新建/编辑/删除用 manage_knowledge。', 'read', '["query_knowledge"]', '# query_knowledge

检索本项目知识库（docs/ + knowledge/ 文档，数据库快照），回答「怎么用 / 怎么配置 / 怎么扩展」类问题。凡涉及本项目自身用法、脚本说明、配置项含义、开发规范的提问，优先用它取权威文档，不要凭模型记忆作答。返回的是文档片段，需自行提炼成结论并注明出处。若要列文档/读正文/重建索引用 query_knowledge_docs；新建/编辑/删除用 manage_knowledge。

## 用法

调用工具 `query_knowledge`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `query` | string | 必填 | 检索关键词（用文档里可能出现的术语，如「自定义规则 新增」「daemon 重启」） |
| `top_k` | number | 可选 | 返回片段数量（1~5，默认 3） |

## 步骤

1. 按参数说明准备入参，调用 `query_knowledge`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["query"],"properties":{"query":{"type":"string","description":"检索关键词（用文档里可能出现的术语，如「自定义规则 新增」「daemon 重启」）"},"top_k":{"type":"number","description":"返回片段数量（1~5，默认 3）"}}}', '[]', 1, 0),
  ('query_knowledge_docs', '查看 RAG 知识库文档清单、读取文档正文、重建索引。只读管理，不改变文档内容。list 返回 knowledge/ 与 docs/ 下已索引文档；read 传相对路径；reindex 重建 BM25 索引。要新建/编辑/删除/导入文档请用 manage_knowledge（严格模式需审批）。', 'read', '["query_knowledge_docs"]', '# query_knowledge_docs

查看 RAG 知识库文档清单、读取文档正文、重建索引。只读管理，不改变文档内容。list 返回 knowledge/ 与 docs/ 下已索引文档；read 传相对路径；reindex 重建 BM25 索引。要新建/编辑/删除/导入文档请用 manage_knowledge（严格模式需审批）。

## 用法

调用工具 `query_knowledge_docs`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `path` | string | 可选 | 文档相对路径，read 必填（如 knowledge/贾维斯开发规范说明.md） |
| `action` | string | 必填 | 操作类型：list 列出文档；read 读取文档正文；reindex 重建索引 |

## 步骤

1. 按参数说明准备入参，调用 `query_knowledge_docs`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["action"],"properties":{"path":{"type":"string","description":"文档相对路径，read 必填（如 knowledge/贾维斯开发规范说明.md）"},"action":{"enum":["list","read","reindex"],"type":"string","description":"操作类型：list 列出文档；read 读取文档正文；reindex 重建索引"}}}', '["knowledge-base:view"]', 1, 0),
  ('query_logs', '查系统运行日志。不传 log_key 先返回库里实际存在的来源清单（source / rows / bytes / latest），再传 log_key 读末尾 N 行；log_key 必须是清单里的 source 原值。排查套路（缓存 / 接口原始响应、长日志提炼）见对应技能说明书。', 'read', '["query_logs"]', '# query_logs

查系统运行日志。不传 log_key 先返回库里实际存在的来源清单（source / rows / bytes / latest），再传 log_key 读末尾 N 行；log_key 必须是清单里的 source 原值。排查套路（缓存 / 接口原始响应、长日志提炼）见对应技能说明书。

## 用法

调用工具 `query_logs`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `lines` | number | 可选 | 末尾行数，默认 50，最大 500 |
| `log_key` | string | 可选 | hp_run_logs.source 原值，不传则列出库里全部来源 |

## 步骤

1. 按参数说明准备入参，调用 `query_logs`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"lines":{"type":"number","description":"末尾行数，默认 50，最大 500"},"log_key":{"type":"string","description":"hp_run_logs.source 原值，不传则列出库里全部来源"}}}', '["logs:view"]', 1, 0),
  ('query_message_templates', '查询「消息模板」配置：不传 type 返回所有消息类型（type）及其风格（style）清单；传 type 返回该类型下各风格的内容预览；同时传 style 返回该模板完整内容（超长会截断）。模板里的 {xxx} 是占位符，会在发送时替换为真实数据。', 'read', '["query_message_templates"]', '# query_message_templates

查询「消息模板」配置：不传 type 返回所有消息类型（type）及其风格（style）清单；传 type 返回该类型下各风格的内容预览；同时传 style 返回该模板完整内容（超长会截断）。模板里的 {xxx} 是占位符，会在发送时替换为真实数据。

## 用法

调用工具 `query_message_templates`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `type` | string | 可选 | 消息类型（如 morning / birthday / holiday）；不传则返回全部类型清单 |
| `style` | string | 可选 | 模板风格（如 default / brief）；需配合 type 使用 |

## 步骤

1. 按参数说明准备入参，调用 `query_message_templates`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"type":{"type":"string","description":"消息类型（如 morning / birthday / holiday）；不传则返回全部类型清单"},"style":{"type":"string","description":"模板风格（如 default / brief）；需配合 type 使用"}}}', '["templates:view"]', 1, 0),
  ('query_pages', '查 Web 页面的入口路径。用户问「XX 功能在哪 / 某个页面怎么进」时用；不传 keyword 返回全部页面。返回每个页面的 path（浏览器直连用）、中文名、是否在侧边栏菜单可见、所需权限、以及是否已有贾维斯工具能直接代劳。in_menu=false 表示入口已收起，必须告诉用户「菜单里没有，直接访问 /xxx」。covered_by_tools 非空时优先说「这事我可以直接帮你做」，把页面入口作为兜底。给出入口时把 path 写成 Markdown 链接 [页面中文名](/path)，用户点一下就能跳转到该页面；不要把路径写进行内代码或拼成 http://IP:端口 的完整地址，一律用相对路径链接。', 'read', '["query_pages"]', '# query_pages

查 Web 页面的入口路径。用户问「XX 功能在哪 / 某个页面怎么进」时用；不传 keyword 返回全部页面。返回每个页面的 path（浏览器直连用）、中文名、是否在侧边栏菜单可见、所需权限、以及是否已有贾维斯工具能直接代劳。in_menu=false 表示入口已收起，必须告诉用户「菜单里没有，直接访问 /xxx」。covered_by_tools 非空时优先说「这事我可以直接帮你做」，把页面入口作为兜底。给出入口时把 path 写成 Markdown 链接 [页面中文名](/path)，用户点一下就能跳转到该页面；不要把路径写进行内代码或拼成 http://IP:端口 的完整地址，一律用相对路径链接。

## 用法

调用工具 `query_pages`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `keyword` | string | 可选 | 关键字（中文名 / 路径 / 用途），不传返回全部 |

## 步骤

1. 按参数说明准备入参，调用 `query_pages`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"keyword":{"type":"string","description":"关键字（中文名 / 路径 / 用途），不传返回全部"}}}', '[]', 1, 0),
  ('query_permission_requests', '查询权限申请记录（申请人邮箱、目标页面、原因、状态、审批人与时间）。status 默认 pending（待审批），可选 approved / rejected / all。只读，不能审批。', 'read', '["query_permission_requests"]', '# query_permission_requests

查询权限申请记录（申请人邮箱、目标页面、原因、状态、审批人与时间）。status 默认 pending（待审批），可选 approved / rejected / all。只读，不能审批。

## 用法

调用工具 `query_permission_requests`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `email` | string | 可选 | 按申请人邮箱模糊匹配 |
| `status` | string | 可选 | 按状态过滤，默认 pending |

## 步骤

1. 按参数说明准备入参，调用 `query_permission_requests`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"email":{"type":"string","description":"按申请人邮箱模糊匹配"},"status":{"enum":["pending","approved","rejected","all"],"type":"string","description":"按状态过滤，默认 pending"}}}', '["rbac:requests:view"]', 1, 0),
  ('query_project_map', '查项目结构：有哪些目录与文件、各自是什么（取自首行注释的一句话描述）。不传参数返回顶层概览（各目录的文件数 / 子目录数）；传 path 列出该目录下条目；传 keyword 按路径或描述模糊搜。回答「这个功能在哪个文件 / scripts 下有什么脚本 / web/utils 有哪些模块」时用本工具；要文档内容用 query_knowledge，要看某个文件的具体内容用 read_project_file。只读，不返回文件内容；看不到 frontend/、node_modules/ 等已排除目录属正常。', 'read', '["query_project_map"]', '# query_project_map

查项目结构：有哪些目录与文件、各自是什么（取自首行注释的一句话描述）。不传参数返回顶层概览（各目录的文件数 / 子目录数）；传 path 列出该目录下条目；传 keyword 按路径或描述模糊搜。回答「这个功能在哪个文件 / scripts 下有什么脚本 / web/utils 有哪些模块」时用本工具；要文档内容用 query_knowledge，要看某个文件的具体内容用 read_project_file。只读，不返回文件内容；看不到 frontend/、node_modules/ 等已排除目录属正常。

## 用法

调用工具 `query_project_map`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `path` | string | 可选 | 目录前缀（相对项目根，如 scripts / web/utils）；不传则为顶层概览 |
| `type` | string | 可选 | 只看目录或只看文件，默认都看 |
| `keyword` | string | 可选 | 按路径或描述模糊搜索，如 card、daemon、weather |

## 步骤

1. 按参数说明准备入参，调用 `query_project_map`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"path":{"type":"string","description":"目录前缀（相对项目根，如 scripts / web/utils）；不传则为顶层概览"},"type":{"enum":["dir","file"],"type":"string","description":"只看目录或只看文件，默认都看"},"keyword":{"type":"string","description":"按路径或描述模糊搜索，如 card、daemon、weather"}}}', '["project:view"]', 1, 0),
  ('query_rbac', '查询 RBAC 权限体系：target=roles 查角色及其权限码；users 查用户-角色绑定；permissions 查权限码清单（分组/名称/类型）；overview 查整体概览（角色数/用户数/权限码数）。只读，不做任何增删改；权限申请记录用 query_permission_requests。', 'read', '["query_rbac"]', '# query_rbac

查询 RBAC 权限体系：target=roles 查角色及其权限码；users 查用户-角色绑定；permissions 查权限码清单（分组/名称/类型）；overview 查整体概览（角色数/用户数/权限码数）。只读，不做任何增删改；权限申请记录用 query_permission_requests。

## 用法

调用工具 `query_rbac`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `target` | string | 可选 | 查询维度，默认 overview |
| `keyword` | string | 可选 | 模糊过滤：roles 按角色名/id，users 按邮箱，permissions 按权限码或名称 |

## 步骤

1. 按参数说明准备入参，调用 `query_rbac`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"target":{"enum":["overview","roles","users","permissions"],"type":"string","description":"查询维度，默认 overview"},"keyword":{"type":"string","description":"模糊过滤：roles 按角色名/id，users 按邮箱，permissions 按权限码或名称"}}}', '["rbac:roles:view","rbac:users:view","rbac:permissions:view"]', 1, 0),
  ('query_reminder_quotes', '查询提醒寄语库（三餐贴士、营养建议、周末问候等），可按场景关键词过滤', 'read', '["query_reminder_quotes"]', '# query_reminder_quotes

查询提醒寄语库（三餐贴士、营养建议、周末问候等），可按场景关键词过滤

## 用法

调用工具 `query_reminder_quotes`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `limit` | number | 可选 | 返回条数，默认 20，最大 100 |
| `bucket_keyword` | string | 可选 | bucket 关键词，如 breakfast、weekend；不传返回全部 |

## 步骤

1. 按参数说明准备入参，调用 `query_reminder_quotes`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"limit":{"type":"number","description":"返回条数，默认 20，最大 100"},"bucket_keyword":{"type":"string","description":"bucket 关键词，如 breakfast、weekend；不传返回全部"}}}', '["reminder-quotes:view"]', 1, 0),
  ('query_rules', '查询系统已配置的自定义规则（每条规则定义触发时间和行为）', 'read', '["query_rules"]', '# query_rules

查询系统已配置的自定义规则（每条规则定义触发时间和行为）

## 用法

调用工具 `query_rules`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `enabled_only` | boolean | 可选 | 只返回已启用的规则，默认 false |

## 步骤

1. 按参数说明准备入参，调用 `query_rules`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"enabled_only":{"type":"boolean","description":"只返回已启用的规则，默认 false"}}}', '["rules:view"]', 1, 0),
  ('query_service_status', '查询 Web 服务运行状态：9527 主服务进程（web.pid）与 3001 launcher 常驻拉起进程（launcher.pid）是否存活、PID 是多少。只读工具，不能启停服务；查服务器资源/守护进程用 query_system_status。', 'read', '["query_service_status"]', '# query_service_status

查询 Web 服务运行状态：9527 主服务进程（web.pid）与 3001 launcher 常驻拉起进程（launcher.pid）是否存活、PID 是多少。只读工具，不能启停服务；查服务器资源/守护进程用 query_system_status。

## 用法

调用工具 `query_service_status`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

本工具无需参数，直接调用即可。

## 步骤

1. 按参数说明准备入参，调用 `query_service_status`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{}}', '["web-service:view"]', 1, 0),
  ('query_system_status', '查询系统运行状态：主机名/操作系统/CPU 核数、内存与磁盘占用、系统运行时长、提醒守护进程（reminder_daemon）与年度调度进程（annual_scheduler）是否在跑、状态键数量。查 Web 服务（9527/3001 端口）进程状态用 query_service_status。', 'read', '["query_system_status"]', '# query_system_status

查询系统运行状态：主机名/操作系统/CPU 核数、内存与磁盘占用、系统运行时长、提醒守护进程（reminder_daemon）与年度调度进程（annual_scheduler）是否在跑、状态键数量。查 Web 服务（9527/3001 端口）进程状态用 query_service_status。

## 用法

调用工具 `query_system_status`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

本工具无需参数，直接调用即可。

## 步骤

1. 按参数说明准备入参，调用 `query_system_status`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{}}', '["dashboard:view","daemon:view"]', 1, 0),
  ('query_webhooks', '查询已配置的企业微信 Webhook 列表（名称、消息风格、创建时间）。出于安全考虑 URL 只展示到路径，不含 key 等敏感参数。实际推送消息用 send_wecom_message（需用户明确要求推送）。', 'read', '["query_webhooks"]', '# query_webhooks

查询已配置的企业微信 Webhook 列表（名称、消息风格、创建时间）。出于安全考虑 URL 只展示到路径，不含 key 等敏感参数。实际推送消息用 send_wecom_message（需用户明确要求推送）。

## 用法

调用工具 `query_webhooks`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

本工具无需参数，直接调用即可。

## 步骤

1. 按参数说明准备入参，调用 `query_webhooks`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{}}', '["webhook:view"]', 1, 0),
  ('query_workday', '查询某日或连续多日是否为工作日（含法定节假日、公司特别假、调休上班日）。不传 date 时从今天开始；days 为查询天数（默认 1，最大 31）。返回每天的星期、是否工作日、是否放假、是否调休及节日名称。问"今天/明天上班吗""这周哪几天上班""最近有什么假期"时用本工具，不要用模型知识推断。', 'read', '["query_workday"]', '# query_workday

查询某日或连续多日是否为工作日（含法定节假日、公司特别假、调休上班日）。不传 date 时从今天开始；days 为查询天数（默认 1，最大 31）。返回每天的星期、是否工作日、是否放假、是否调休及节日名称。问"今天/明天上班吗""这周哪几天上班""最近有什么假期"时用本工具，不要用模型知识推断。

## 用法

调用工具 `query_workday`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `date` | string | 可选 | 起始日期 YYYY-MM-DD，不传则从今天开始 |
| `days` | number | 可选 | 连续查询天数，默认 1，最大 31 |

## 步骤

1. 按参数说明准备入参，调用 `query_workday`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"date":{"type":"string","description":"起始日期 YYYY-MM-DD，不传则从今天开始"},"days":{"type":"number","description":"连续查询天数，默认 1，最大 31"}}}', '["cache:view"]', 1, 0),
  ('read_project_file', '只读查看项目里某个文件的内容（带行号）。先用 query_project_map 定位文件，再用本工具看内容；直接猜路径容易落空。参数：path（相对项目根，如 scripts/reminder_daemon.sh）、offset（起始行号，从 1 开始）、limit（行数，默认 200，最大 500）。只能读 scripts/ docs/ sql/ web/utils web/routes web/types web/frontend/src 与根目录 README；.env、.cache、node_modules、日志与图片一律拒绝。内容超过 8000 字符会截断，此时应缩小 offset/limit 分段看，不要整文件通读。', 'read', '["read_project_file"]', '# read_project_file

只读查看项目里某个文件的内容（带行号）。先用 query_project_map 定位文件，再用本工具看内容；直接猜路径容易落空。参数：path（相对项目根，如 scripts/reminder_daemon.sh）、offset（起始行号，从 1 开始）、limit（行数，默认 200，最大 500）。只能读 scripts/ docs/ sql/ web/utils web/routes web/types web/frontend/src 与根目录 README；.env、.cache、node_modules、日志与图片一律拒绝。内容超过 8000 字符会截断，此时应缩小 offset/limit 分段看，不要整文件通读。

## 用法

调用工具 `read_project_file`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `path` | string | 必填 | 相对项目根的文件路径 |
| `limit` | number | 可选 | 读取行数，默认 200，最大 500 |
| `offset` | number | 可选 | 起始行号（从 1 开始），默认 1 |

## 步骤

1. 按参数说明准备入参，调用 `read_project_file`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["path"],"properties":{"path":{"type":"string","description":"相对项目根的文件路径"},"limit":{"type":"number","description":"读取行数，默认 200，最大 500"},"offset":{"type":"number","description":"起始行号（从 1 开始），默认 1"}}}', '["project:view"]', 1, 0),
  ('request_approval', '为一次副作用操作创建人工审批单（不立即执行）。当用户明确要求「先别执行 / 等我确认 / 走审批」，或你判断该操作影响面较大时，用它建单而不是直接执行。建单后告知用户审批单 ID 与待执行内容，由用户在审批列表里通过或驳回。', 'action', '["request_approval"]', '# request_approval

为一次副作用操作创建人工审批单（不立即执行）。当用户明确要求「先别执行 / 等我确认 / 走审批」，或你判断该操作影响面较大时，用它建单而不是直接执行。建单后告知用户审批单 ID 与待执行内容，由用户在审批列表里通过或驳回。

## 用法

调用工具 `request_approval`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `args` | object | 必填 | 该工具的完整参数（与直接调用时一致） |
| `tool` | string | 必填 | 待审批的工具名，必须是副作用工具之一：send_wecom_message / trigger_script / manage_service / create_rule / annual_update / manage_rule / update_config / manage_rbac / manage_logs / manage_webhook / manage_knowledge / update_api_item_doc / create_skill_doc / skill_store |
| `reason` | string | 必填 | 申请理由：为什么要做这件事、影响面是什么 |

## 步骤

1. 按参数说明准备入参，调用 `request_approval`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["tool","args","reason"],"properties":{"args":{"type":"object","description":"该工具的完整参数（与直接调用时一致）"},"tool":{"type":"string","description":"待审批的工具名，必须是副作用工具之一：send_wecom_message / trigger_script / manage_service / create_rule / annual_update / manage_rule / update_config / manage_rbac / manage_logs / manage_webhook / manage_knowledge / update_api_item_doc / create_skill_doc / skill_store"},"reason":{"type":"string","description":"申请理由：为什么要做这件事、影响面是什么"}}}', '["ai-approvals:edit"]', 1, 0),
  ('send_wecom_message', '把【已有的】查询结果或对话内容【立即】推送到企微群，需 user_consent_phrase（摘录用户原话，禁止编造）。「查看 / 有没有」类查询禁止调用本工具，改用查询工具。【定时 / 每天 / 某时刻推送】禁止用本工具，只能用 create_rule 建规则，建完不要补发。content 必须来自上游工具返回或用户原文，禁止自造。推送规范与企微排版限制见对应技能说明书。', 'action', '["send_wecom_message"]', '# send_wecom_message

把【已有的】查询结果或对话内容【立即】推送到企微群，需 user_consent_phrase（摘录用户原话，禁止编造）。「查看 / 有没有」类查询禁止调用本工具，改用查询工具。【定时 / 每天 / 某时刻推送】禁止用本工具，只能用 create_rule 建规则，建完不要补发。content 必须来自上游工具返回或用户原文，禁止自造。推送规范与企微排版限制见对应技能说明书。

## 用法

调用工具 `send_wecom_message`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `content` | string | 必填 | 推送内容（Markdown），须来自上游工具返回或用户原文 |
| `user_consent_phrase` | string | 必填 | 从用户原话中摘录、能体现推送意图的短语，禁止编造 |

## 步骤

1. 按参数说明准备入参，调用 `send_wecom_message`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["content","user_consent_phrase"],"properties":{"content":{"type":"string","description":"推送内容（Markdown），须来自上游工具返回或用户原文"},"user_consent_phrase":{"type":"string","description":"从用户原话中摘录、能体现推送意图的短语，禁止编造"}}}', '["webhook:edit"]', 1, 0),
  ('translate', '短句翻译（中英互译，默认译为简体中文），使用免费公开接口 MyMemory，无需 API Key。text 为待翻译内容（≤500 字符），target 为目标语言（zh-CN / en 等），source 为源语言（默认 auto）。适合翻译报错信息、英文标题、接口返回的英文内容；长文请分段调用。', 'read', '["translate"]', '# translate

短句翻译（中英互译，默认译为简体中文），使用免费公开接口 MyMemory，无需 API Key。text 为待翻译内容（≤500 字符），target 为目标语言（zh-CN / en 等），source 为源语言（默认 auto）。适合翻译报错信息、英文标题、接口返回的英文内容；长文请分段调用。

## 用法

调用工具 `translate`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `text` | string | 必填 | 待翻译内容（≤500 字符） |
| `source` | string | 可选 | 源语言代码，默认 auto（自动识别） |
| `target` | string | 可选 | 目标语言代码，默认 zh-CN（英文填 en） |

## 步骤

1. 按参数说明准备入参，调用 `translate`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["text"],"properties":{"text":{"type":"string","description":"待翻译内容（≤500 字符）"},"source":{"type":"string","description":"源语言代码，默认 auto（自动识别）"},"target":{"type":"string","description":"目标语言代码，默认 zh-CN（英文填 en）"}}}', '["cache:view"]', 1, 0),
  ('trigger_script', '执行 scripts/ 与 scripts/tools/ 下的 .sh 脚本（仅允许字母数字下划线命名），是唯一的脚本执行与出图入口。用户明确要求执行任务或生成卡片/图片时按提示词选对应脚本；不传 script_name 返回可用脚本清单。执行 scripts/tools/ 下工具脚本时会自动把 PNG 卡片存入 hp_card_images 并返回 image_url，本地不留图片。纯查询/查看意图不要调用本工具。', 'action', '["trigger_script"]', '# trigger_script

执行 scripts/ 与 scripts/tools/ 下的 .sh 脚本（仅允许字母数字下划线命名），是唯一的脚本执行与出图入口。用户明确要求执行任务或生成卡片/图片时按提示词选对应脚本；不传 script_name 返回可用脚本清单。执行 scripts/tools/ 下工具脚本时会自动把 PNG 卡片存入 hp_card_images 并返回 image_url，本地不留图片。纯查询/查看意图不要调用本工具。

## 用法

调用工具 `trigger_script`；不确定脚本名时先不传 script_name 取清单，再按参数说明执行。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `script_name` | string | 执行时必填 | 脚本名（不含路径），如 birthday_reminder.sh、weather_card_gen.sh；不传则返回可用脚本清单 |
| `user_consent_phrase` | string | 执行时必填 | 从用户原话中摘录、能体现执行意图的短语，禁止编造 |
| `args` | string[] | 可选 | 脚本位置参数，仅当脚本需要入参时传（如二维码内容、图表 JSON）；最多 8 项 |

## 步骤

1. 不确定脚本名时，不传 script_name 取回可用脚本清单；
2. 按参数说明准备入参，调用 `trigger_script`；
3. 返回 image_url 时把卡片展示给用户并说明图片已入库；按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","properties":{"script_name":{"type":"string","description":"脚本名（不含路径），如 birthday_reminder.sh / weather_card_gen.sh；不传则返回可用脚本清单"},"user_consent_phrase":{"type":"string","description":"执行时必填：从用户原话中摘录、能体现执行意图的短语，禁止编造"},"args":{"type":"array","items":{"type":"string"},"maxItems":8,"description":"可选：脚本位置参数，仅当脚本需要入参时传（如二维码内容、图表 JSON）"}}}', '["trigger:view"]', 1, 0),
  ('update_api_item_doc', '把审批通过的 Markdown 使用说明写回 hp_api_items.doc_markdown。AI 不直接调用本工具，应使用 request_approval 提交申请；管理员在 AI 审批页通过后由系统执行。item_key 必须来自 list_apis，doc_markdown 必填且首行必须是 Markdown 标题。', 'mutation', '["update_api_item_doc"]', '# update_api_item_doc

把审批通过的 Markdown 使用说明写回 hp_api_items.doc_markdown。AI 不直接调用本工具，应使用 request_approval 提交申请；管理员在 AI 审批页通过后由系统执行。item_key 必须来自 list_apis，doc_markdown 必填且首行必须是 Markdown 标题。

## 用法

调用工具 `update_api_item_doc`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `reason` | string | 可选 | 申请理由，便于审批列表阅读；不会写入数据库 |
| `summary` | string | 可选 | 一句话摘要，便于审批列表阅读；不会写入数据库 |
| `item_key` | string | 必填 | API 条目 item_key，必须来自 list_apis，不可猜测 |
| `doc_markdown` | string | 必填 | 完整的 Markdown 使用说明，必填，首行必须是 # 标题 |

## 步骤

1. 按参数说明准备入参，调用 `update_api_item_doc`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["item_key","doc_markdown"],"properties":{"reason":{"type":"string","description":"申请理由，便于审批列表阅读；不会写入数据库"},"summary":{"type":"string","description":"一句话摘要，便于审批列表阅读；不会写入数据库"},"item_key":{"type":"string","description":"API 条目 item_key，必须来自 list_apis，不可猜测"},"doc_markdown":{"type":"string","description":"完整的 Markdown 使用说明，必填，首行必须是 # 标题"}}}', '["api-management:edit"]', 1, 0),
  ('update_config', '修改系统配置（web/.env）中**已存在**的某个键。不确定键名时先用 query_config 查。禁止凭空新增键：key 不在现有配置里会被拒绝（配置写错可能让服务起不来）。敏感键（KEY / SECRET / TOKEN / PASSWORD / WEBHOOK）写入成功后只回显脱敏值，不会把密钥原文带进对话。多数配置需要重启 Web 服务才生效，改完要提醒用户。', 'mutation', '["update_config"]', '# update_config

修改系统配置（web/.env）中**已存在**的某个键。不确定键名时先用 query_config 查。禁止凭空新增键：key 不在现有配置里会被拒绝（配置写错可能让服务起不来）。敏感键（KEY / SECRET / TOKEN / PASSWORD / WEBHOOK）写入成功后只回显脱敏值，不会把密钥原文带进对话。多数配置需要重启 Web 服务才生效，改完要提醒用户。

## 用法

调用工具 `update_config`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `key` | string | 必填 | 配置键名（大写下划线，如 AMAP_KEY）；先用 query_config 确认 |
| `value` | string | 必填 | 要写入的值；传空串表示清空该配置 |

## 步骤

1. 按参数说明准备入参，调用 `update_config`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["key","value"],"properties":{"key":{"type":"string","description":"配置键名（大写下划线，如 AMAP_KEY）；先用 query_config 确认"},"value":{"type":"string","description":"要写入的值；传空串表示清空该配置"}}}', '["config:edit"]', 1, 0),
  ('web_search', '联网搜索（适用于search-std,search-pro,search-pro-quark,search-pro-sogou模型的推理）。当用户问到时效性信息（新闻、行情、最新动态、某事件背景）或本地知识不足时使用。默认 search-std 性价比高；需要更高质量结果时用 search-pro。不要用本工具做站内查询（站内日志/规则/缓存请用对应工具）。', 'read', '["web_search"]', '# web_search

联网搜索（适用于search-std,search-pro,search-pro-quark,search-pro-sogou模型的推理）。当用户问到时效性信息（新闻、行情、最新动态、某事件背景）或本地知识不足时使用。默认 search-std 性价比高；需要更高质量结果时用 search-pro。不要用本工具做站内查询（站内日志/规则/缓存请用对应工具）。

## 用法

调用工具 `web_search`，参数类型、必填与取值口径见下方参数说明；未标注必填的参数可省略。

## 参数说明

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `count` | number | 可选 | 返回条数，默认 5，最大 10 |
| `query` | string | 必填 | 检索关键词或自然语言问题 |
| `engine` | string | 可选 | 检索引擎，默认 search-std，search-pro 质量更高，search-pro-quark 和 search-pro-sogou 为特定渠道。 |
| `recency` | string | 可选 | 时效过滤，默认 noLimit；问"今天/最新"类问题建议传 oneDay 或 oneWeek |

## 步骤

1. 按参数说明准备入参，调用 `web_search`；
2. 按工具返回的结果作答，不要凭模型知识补造数据。
', '{"type":"object","required":["query"],"properties":{"count":{"type":"number","description":"返回条数，默认 5，最大 10"},"query":{"type":"string","description":"检索关键词或自然语言问题"},"engine":{"enum":["search-std","search-pro","search-pro-quark","search-pro-sogou"],"type":"string","description":"检索引擎，默认 search-std，search-pro 质量更高，search-pro-quark 和 search-pro-sogou 为特定渠道。"},"recency":{"enum":["oneDay","oneWeek","oneMonth","oneYear","noLimit"],"type":"string","description":"时效过滤，默认 noLimit；问\\"今天/最新\\"类问题建议传 oneDay 或 oneWeek"}}}', '["ai-web-search:view"]', 1, 0);

SET SESSION sql_mode = @old_sql_mode;
