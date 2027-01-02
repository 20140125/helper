-- ============================================================
-- 48. md 技能说明书表（hp_ai_skill_docs）
-- ============================================================
-- 来源：原 SKILL.md 的 frontmatter + 正文，整理成一次性初始化种子（仓库副本已删除）
-- 真源：本表由贾维斯工具维护（新建 manage_skill_docs / 改正文 manage_skill_docs，均走人工审批），
--       Web「技能库」页（/skill-store）只读详情 + 安装 / 卸载，改库后刷新内存快照即时生效，
--       运行时零文件依赖：仓库里没有技能文档副本，全部内容只在本脚本与 hp_ai_skill_docs 中。
--       「技能库」页（/skill-store）与本表共用一份数据：未安装技能 = enabled=0 / is_system=0 的模板行，
--       安装 / 卸载只是启停该行，不再另建技能包表（原 hp_ai_skill_packages 由 01 号脚本清理）。
-- 组织方式（一个技能一份说明书，不再有通用入口）：
--   每个技能独立成行，正文写清触发场景与边界、工具与参数、调用顺序及注意事项，卡片页一技能一卡片。
--   capability 配置块 / 方向总入口已全部下线，历史种子行由末尾退役段清理；
--   底层工具各对应一份独立说明书（enabled=1 / is_system=0，可装卸）；
--   专题卡、多步套路与单工具别名模板等重复说明书全部删除。
--   read 类才注入巡检 / 群消息等无人值守场景，action / mutation 类不会被带向副作用。
--   一句话说明（description）统一三段式：功能与返回 / 「触发语」及替代工具 / 必填参数与权限边界；
--   全角句号结尾、工具名与参数用反引号、触发语用「」，不超过 200 字（写入校验上限），细节只在正文写。
-- 幂等：CREATE TABLE IF NOT EXISTS + INSERT IGNORE，只补缺失项，
--       不会覆盖贾维斯工具已修改 / 已删除后重新创建的技能，全库重建时也不删表。
--       末尾的退役段删除已退役的旧系统种子行（工具自建的 is_system=0 同名技能不动），重复执行安全。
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

-- 53 个底层工具各一份独立说明书，默认已安装、可卸载
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `tools`, `content`, `parameters`, `required_permissions`, `enabled`, `is_system`) VALUES
  ('amap_route', '高德路线规划：`origin` / `destination` 必填（中文地址或坐标），返回距离、耗时与步骤 / 换乘。「从公司到机场开车多久」时用；找地点用 `amap_search` 的 `action=poi`，出图用 `amap_static_map`。`mode` 限四种出行方式、`transit` 必须带 `city`；家 / 公司别名自动取系统配置，只读；驾车 / 步行 / 骑行结果含 `map_path`（抽样折线），可传给 `amap_static_map` 的 `path` 出路线图。', 'read', '["amap_route"]', '# amap_route

两点之间的驾车 / 公交 / 步行 / 骑行路线，返回距离、预计耗时与关键步骤，触发于「从公司到宝安机场开车要多久」。

## 何时使用
- 用户问「多久 / 多少公里 / 打车多少钱 / 怎么换乘 / 前几步怎么走」。
- 起终点是中文地址或坐标，需要先解析成经纬度。
- 想比较不同出行方式时，换 `mode` 各查一次。

## 何时不用
- 「附近有什么」→ `amap_search` 的 `action=poi`；候选 → `amap_search` 的 `action=inputtips`；单地址转坐标 → `amap_search` 的 `action=geocode`；要 `adcode` → `amap_search` 的 `action=district`。
- 要静态地图图片 → `amap_static_map`；不返回地图链接或实时路况图层。
- 不返回多方案对比 / 过路费明细 / 实时拥堵，别照模型知识补。

## 用法
- 入参：`origin` / `destination` 都必填，缺一报「缺少起点或终点」；都经 `toCoord(原文, city)` 解析（中文地址先读 `hp_cache_amap_geocode`、未命中打地理编码），任一失败报「地址解析失败：…可改用"经度,纬度"或补上 city」。
- `mode` 先 `trim` 转小写，只有 `driving`（默认）/ `transit` / `walking` / `bicycling` 生效，其它值静默回退 `driving`；`transit` 缺 `city` 报「公交模式需要 city 参数（如"深圳"）」。
- 公交分支：请求 `/direction/transit` 带 `city` / `strategy=0` / `nightflag=0`，取 `transits[0]`，返回 `distance_m` / `duration_s` / `transit_lines` / `walking_distance_m` / `cost`，没有 `steps`；`summary` 列前 4 条线路，无方案报「未找到公交/地铁方案」。
- 其余分支：`extensions=all`，取 `paths[0]`，返回 `distance_m` / `duration_s` / `taxi_cost`（仅 `driving`）/ `steps`（前 6 条指令）/ `map_path`（steps 的 polyline 合并后均匀抽样，最多 60 点、2000 字符）；`summary` 为「驾车 / 步行 / 骑行 X 公里，约 Y，打车约 Z 元；前几步：前 3 条；可用 map_path 传给 amap_static_map 的 path 出路线图」，无路径报「未找到路线」。
- 两类都回填解析后坐标，耗时由秒换成「N 分钟」、距离由米换成一位小数公里。失败兜底：`INSUFFICIENT_PRIVILEGES` 返回「当前高德 Key 未开通该出行方式（公交需单独开通），可改用 driving / walking / bicycling」；其它 `status` 异常报「高德路线规划失败：{info}」；无 `route` 报「起终点可能过近或不支持该方式」。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `city` | string | 否 | `transit` 模式必填（如「深圳」），会拼进公交请求；其它模式只辅助解析中文地址 |
| `mode` | string | 否 | `driving`（默认）/ `transit` / `walking` / `bicycling`；转小写后匹配，非法值静默回退 `driving` |
| `origin` | string | 是 | 起点：中文地址或「经度,纬度」；会先解析成坐标；为空报「缺少起点或终点」 |
| `destination` | string | 是 | 终点：中文地址或「经度,纬度」；会先解析成坐标；为空报「缺少起点或终点」 |

## 步骤
1. 取起终点；公交 / 地铁问法设 `mode=transit` 并同时给 `city`，其余按语义设 `mode` 或留默认。
2. 中文地址尽量补 `city` 提高解析率；已有坐标直接传「经度,纬度」。
3. 公交看 `transit_lines` / `cost` / `walking_distance_m`，其余看 `steps` / `taxi_cost`；用 `summary` 的中文时长与距离作答；用户要「路线图」时把 `map_path` 传给 `amap_static_map` 的 `path` 再出图。

## 注意事项
- 只读、无权限码、无需同意，但解析中文地址会写 `hp_cache_amap_geocode`；共享层 250ms 节流、8s 超时。', '{"type":"object","required":["origin","destination"],"properties":{"city":{"type":"string","description":"城市名（公交模式必填；地址解析时也能提高准确度）"},"mode":{"type":"string","description":"出行方式：driving 驾车 / transit 公交地铁 / walking 步行 / bicycling 骑行，默认 driving"},"origin":{"type":"string","description":"起点：中文地址或\\"经度,纬度\\""},"destination":{"type":"string","description":"终点：中文地址或\\"经度,纬度\\""}}}', '[]', 1, 0),
  ('amap_static_map', '生成高德静态地图的本站图片地址：`location` 或 `path` 至少给一个（location 为中文地址或「经度,纬度」，多点用 `|` 分隔后自动取中心点），可选 `zoom` / `size` / `traffic` / `path`（`amap_route` 的 `map_path`，画真实道路折线），不支持自定义标注。「出张地图 / 路线图」时用；文字清单用 `amap_search` 的 `action=poi`，坐标用 `amap_search` 的 `action=geocode`，路线数据用 `amap_route`（其 `map_path` 正好作为本工具 `path`）。只返回同源图片地址、不下载图片、不暴露 `AMAP_KEY`；只读。', 'read', '["amap_static_map"]', '# amap_static_map

把位置变成可在聊天里直接渲染的静态地图图片地址，触发于「看看深圳北站在哪」「把公司和家标出来」。

## 何时使用
- 想直观看到某个 / 多个点在地图上的位置，而不是一串文字坐标。
- 已用 `amap_search` 的 `action=geocode` / `amap_search` 的 `action=poi` 查到地点，想配一张图。
- 已有 `amap_route` 的 `map_path`，想把真实道路折线画成路线图。
- 需要叠加实时路况 `traffic`；多地点在中心点视图中大致覆盖，不支持自定义标注。

## 何时不用
- 只要清单 → `amap_search` 的 `action=poi`；候选 → `amap_search` 的 `action=inputtips`；只要经纬度 → `amap_search` 的 `action=geocode`；要 `adcode` → `amap_search` 的 `action=district`。
- 要距离耗时与导航 → `amap_route`；要带数据渲染的 PNG 信息卡片 → `trigger_script`。
- 不要用文字描述经纬度代替出图；不要把 `image_url` 说成高德外链或完整网址。

## 用法
`location` 为空报「缺少 location」。按 `|` 拆成多段，逐段 `trim` 后：已是纯数字「经度,纬度」就原样保留（去空格），否则用 `toCoord(段, "")` 解析——这里不传 `city`，中文地址要写全称；任一段失败即整单返回「「X」没能解析成坐标，请改用"经度,纬度"或更完整的地址」，不会出一张错位地图。全部成功后取各坐标经纬度均值作为出图中心点（高德 `location` 只接受单点，多段会返回 RESOURCE_UNAVAILABLE）。传入 `path` 时改按折线点取中心，保证整条路线落在视野内。
`zoom` 是有限数值时截断取整并夹到 `1~20`（默认 `12`）；`size` 给了必须匹配 `宽*高`（各 1~4 位数字），否则报「size 格式应为 "宽*高"，如 600*400」，通过则宽高各夹到最大 `1024`；不传 `size` 时工具不写这个参数，由代理默认 `600*400`。`markers` 上游未开通，工具不再透传；`traffic` 只有严格等于布尔 `true` 才写 `traffic=1`（字符串 `"true"` 不生效）。
返回 `data.image_url` 是同源相对地址 `/api/amap-static-map?...`，另有 `location`（出图中心点）、`points`（解析后的多点坐标串）、`path`（回显折线）与 `zoom`（回显原始入参，未夹取）；传 `path` 时 `summary` 形如「已生成路线图（N 个折线点，中心点 C）：地址」，否则形如「已生成地图中心点 C（涵盖 A / B）：地址」。工具本身不请求高德、不下载图片：浏览器渲染时才由 `web/routes/amap.ts` 的代理补 `AMAP_KEY` 取图，`size` 默认 `600*400`、`zoom` 默认 `12`，返回 PNG 并缓存 600 秒；代理校验中心点坐标格式与 `paths`（固定样式前缀、最多 80 点）（整数部分 1~3 位）、Key 缺失 500、上游非图片 502、超时 8s 504，这些错误发生在图片加载阶段，工具调用本身仍是 `ok:true`。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `size` | string | 否 | `宽*高`（如 `600*400`），各 1~4 位数字；格式不符报错；每维夹到 `1024`；不传由代理默认 `600*400` |
| `zoom` | number | 否 | 默认 `12`；有限数值取整后夹到 `1~20`；`data.zoom` 回显未夹取的原值 |
| `markers` | string | 否 | 上游未开通，传入会被忽略，不要依赖自定义标注 |
| `traffic` | boolean | 否 | 默认 `false`；仅布尔 `true` 生效，字符串不生效 |
| `path` | string | 否 | 路线折线「经度,纬度;经度,纬度;...」；传 `amap_route` 的 `map_path`，最多 80 点、2000 字符；给了就按折线取中心并画真实道路线 |
| `location` | string | 否 | 中文地址或「经度,纬度」，多点用 `\\|` 分隔后自动取中心点；与 `path` 至少给一个；逐段解析，任一段失败整单失败 |

## 步骤
1. 收集要点：单个地址 / 坐标直接给，多个用 `|` 连接；中文地址写全称（解析不带 `city`）。
2. 要路线图就先调 `amap_route` 拿 `map_path` 传给 `path`（`location` 可给起终点）；按需给 `zoom`（`1~20`）、`size`（`宽*高`）、`traffic`；不要编造 `scale` 等代理专属参数，也不要依赖 `markers`。
3. 把 `image_url` 以 Markdown 图片展示，有 `path` 时称「路线图」、否则称「位置示意图」，用 `points` 说明涵盖哪些点；不要用文字坐标代替出图。
4. 任一段解析失败就换坐标或更完整地址重试；图片加载不出来时如实说明是代理取图失败，检查 `AMAP_KEY`，别伪造地址。

## 注意事项
- 只读、无权限码、无需同意；地址解析会读写 `hp_cache_amap_geocode`；共享层 250ms 节流、8s 超时。', '{"type":"object","required":["location"],"properties":{"size":{"type":"string","description":"图片尺寸 \\"宽*高\\"，默认 600*400，最大 1024*1024"},"zoom":{"type":"number","description":"缩放级别 1~20，默认 12（越大越近）"},"markers":{"type":"string","description":"自定义标注（高德 markers 语法）：\\"size,颜色,标签|经度,纬度|...\\""},"traffic":{"type":"boolean","description":"是否叠加实时路况，默认 false"},"location":{"type":"string","description":"中心点：中文地址或\\"经度,纬度\\"，多个点用 | 分隔"}}}', '[]', 1, 0),
  ('annual_update', '跨年维护：执行「年度数据更新」主脚本或 4 个子工具，不传 `tool` 只返回清单。「拉取节假日数据」时用；平时查脚本用 `list_scripts` / `trigger_script`。清单只读；执行需 `trigger:annual-update:edit` 权限与 `user_consent_phrase`（原话摘录、≤100 字）。`year` 可显式指定目标年份（4 位数字），不传则 12 月取次年、其余月份取当年。', 'mutation', '["annual_update"]', '# annual_update

执行「年度数据更新」主脚本与 4 个子工具，触发于「拉取节假日数据」。

## 何时使用
- 跨年维护时，用户明确要求跑年度更新主脚本或节假日 / 月份配置子工具。

## 何时不用
- 平时执行 `scripts/` 下的脚本或出卡片 → `trigger_script`；看脚本清单 → `list_scripts`。

## 用法
- 清单模式（`tool` 为空 / 非字符串）：只读无副作用，返回 `data.tools`（`key` / `label` / `filename` / `params`）与 `total`。清单来自 `UPDATE_TOOLS_SCRIPTS` 的 4 个子工具，主脚本只有在 `hp_trigger_scripts` 里以 `annual_update` 注册且启用时才出现，故 `total` 通常是 4 或 5；主脚本 `params` 为空数组。
- 执行模式前置两道硬校验：用户须持 `trigger:annual-update:edit`（元数据 `required_permissions` 只是 `trigger:annual-update:view`，仅决定工具可见性）；`user_consent_phrase` 须为用户原话摘录的非空短语且 ≤100 字，`checkConsent` 只查非空与长度、不再匹配关键词，缺失 / 超长分别报「禁止编造」「疑似编造」。清单模式都不需要。
- `tool` 与 `args` 顺序：`annual_update` 主脚本忽略 `args`（未注册报「脚本未注册」）；`get_holidays` / `update_month_config` 无参数，`autoArgs` 自动补目标年份（`get_holidays` 还补历史占位 `holiday_data.json`）；`generate_holiday_config` 的 `args[0]` 是可选特别假日期（`MM-DD` / `YYYY-MM-DD`，多日期用英文逗号连成一个字符串），写入 `hp_holiday_data` 而非配置文件，不给且该年尚无公司特别假时脚本自动识别春节前调休日；`send_update_notification` 的 `args` 按 [`holiday_status`, `special_holiday`, `month_status`]，第 1 / 3 位必填非空、中间留空串占位（如 `["✅ 成功", "", "✅ 成功"]`），`autoArgs` 再补目标年份与 `.env` 的 `WECOM_WEBHOOK`。
- 年份由 `buildFinalArgs` 的 `resolveAnnualTargetYear()` 推导：12 月取次年（为下一年准备数据），其余月份取当年，与 `scripts/annual_update.sh` 同口径；`year` 为工具级可选参数（4 位数字），显式传时覆盖推导值且不占 `args` 位置，主脚本分支把它作为唯一位置参数传入，非法值报「year 需为 4 位数字年份（如 2027）」。状态值不校验（脚本约定 `✅ 成功` / `❌ 失败`），只校验必填非空。`args` 非数组按空数组、元素转字符串；未知 `tool` 列出可用值；脚本文件不存在报「脚本不存在：X」；主脚本 30s、子工具 120s 超时。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `args` | array | 否 | 按所选工具 `params` 顺序传的位置参数（字符串）；无参数工具不要传；多日期用英文逗号拼成一个元素；非数组按空数组 |
| `tool` | string | 否 | 不传 / 空串＝只返回清单；执行可取 `annual_update` / `get_holidays` / `generate_holiday_config` / `update_month_config` / `send_update_notification`；其它值报错并列出可用值 |
| `year` | string | 否 | 目标年份（4 位数字，如 `2027`），不传按「12 月取次年、其余月份取当年」推导；工具级参数，不占 `args` 位置 |
| `user_consent_phrase` | string | 否 | 清单模式不需要；执行模式必填，须是从用户原话摘录的短语，`trim` 后非空且 ≤100 字，超长判为编造 |

## 步骤
1. 确认是跨年维护且有明确执行意图；只想看有哪些工具就不传 `tool` 调清单模式。
2. 执行前确认用户有 `trigger:annual-update:edit`，并从用户原话如实摘录 `user_consent_phrase`（≤100 字）。
3. 按 `tool` 准备 `args`：`send_update_notification` 三位都要给（中间可空串），`generate_holiday_config` 把多日期拼成一个逗号字符串（可用 `MM-DD`）；用户明确说了年份才传 `year`，webhook 一律不要传。

## 注意事项
- `mutation` 副作用，会真实跑脚本、写配置、发企微通知并落 `hp_trigger_runs`；执行循环对副作用工具不做失败重试。', '{"type":"object","properties":{"args":{"type":"array","items":{"type":"string"},"description":"按该工具 params 顺序传入的参数；无参数工具不要传"},"tool":{"type":"string","description":"工具 key，不传则返回清单；取值见描述"},"year":{"type":"string","description":"可选目标年份（4 位数字，如 2027）；不传按 12 月取次年、其余月份取当年推导，不占 args 位置"},"user_consent_phrase":{"type":"string","description":"从用户原话中摘录、能体现执行意图的短语，禁止编造"}}}', '["trigger:annual-update:view"]', 1, 0),
  ('create_rule', '新增自定义提醒规则：先 `preview=true` 预览，确认后带 `preview_token` 再创建。「每周五提醒我写周报」时用；改删用 `manage_rule`。`name` / `type` / `time` 必填，`message` 与 `template_id` 至少一个，非 `daily` / `workday` 要 `condition`；需 `rules:edit`。', 'mutation', '["create_rule"]', '# create_rule

把口头描述的提醒固化成自定义规则，触发于「每周五 17:30 提醒我写周报」。

## 何时使用
- 要新建每天 / 每周 / 每月 / 指定日期 / 农历 / 倒计时 / 工作日触发的定时提醒。

## 何时不用
- 修改 / 启停 / 删除已有规则 → `manage_rule`（需要 `rule_id`）；只看规则 → `query_cache` 的 `table=hp_custom_rules`。

## 用法
- 预览分支：`preview=true`（或字符串 `"true"`）只解析、不写库、不建审批单，返回 `preview_token` 与 `preview` 原文；把 `preview` 原文展示给用户确认，不要改写补造。预览在进程内存里，10 分钟过期、绑定发起人、重启即失效。
- 确认分支：带 `preview_token` 时校验未用过 / 未过期 / 属于当前用户，并用 `JSON.stringify` 比对字段与预览完全一致（八项），不一致会拒绝写入；通过后 token 作废再写库。
- 直写分支：`preview` 与 `preview_token` 都不给时实现直接写库，并不强制预览，「先预览再确认」是纪律而非硬门槛，除非用户明确说「直接建 / 不用确认」，否则不要走这条。
- 校验：`type` 必须是 `date` / `weekday` / `lunar_date` / `countdown` / `monthly` / `daily` / `workday` 之一；`time` 须匹配 `HH:mm` 24 小时制正则（`9:30` 报错）；除 `daily` / `workday` 外都要非空 `condition`（不校验格式）；`message` 与 `template_id` 至少一个非空，否则拒绝，Schema 没标必填但工具硬校验；`output_mode` 只有 `text` / `card` 生效，其它回退 `text`；`enabled` 默认 `true`。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | string | 是 | 规则名称；`trim` 后为空报「name 不能为空」 |
| `time` | string | 是 | `HH:mm` 24 小时制，如 `09:30`；必须两位小时 + 两位分钟 |
| `type` | string | 是 | `date` / `weekday` / `lunar_date` / `countdown` / `monthly` / `daily` / `workday`；其它值报错 |
| `enabled` | boolean | 否 | 默认 `true`（仅 `undefined` 时）；传入按 `Boolean` 转换，停用要传布尔 `false` |
| `message` | string | 否 | 提醒文案；与 `template_id` 至少一个非空（硬校验）；字面换行符会还原 |
| `preview` | boolean | 否 | `true`（或字符串 `"true"`）只解析并返回 `preview_token`，不写库、不建审批单 |
| `condition` | string | 否 | `daily` / `workday` 不要求，其余类型必填非空；不校验 `1-7` / `MM-DD` 格式 |
| `output_mode` | string | 否 | 历史占位字段（卡片出图已下线），传 `card` 不生效，统一输出内容文本 |
| `template_id` | string | 否 | 消息模板 ID；与 `message` 至少一个非空；都给时预览显示「使用模板」但两者都入库 |
| `preview_token` | string | 否 | 上一轮预览返回的 token，确认时原样带回；一次性、10 分钟有效、限发起人；字段须与预览完全一致 |

## 步骤
1. 备好 `name` / `type` / `time`，按类型补 `condition`，定 `message` 或 `template_id`。
2. 常规先 `preview=true` 调用，展示 `preview` 原文并询问是否确认。
3. 确认后用相同字段加 `preview_token` 再调用；用户明确「直接建」才可跳过预览。

## 注意事项
- `mutation` 副作用，需 `rules:edit` 权限；`preview=true` 是唯一无副作用分支。新建规则 `webhookIds` 为空，推送目标另配。', '{"type":"object","required":["name","type","time"],"properties":{"name":{"type":"string","description":"规则名称（用户可见）"},"time":{"type":"string","description":"触发时间 HH:mm（24 小时制，如 09:30）"},"type":{"type":"string","description":"规则类型：date / weekday / lunar_date / countdown / monthly / daily / workday"},"enabled":{"type":"boolean","description":"是否立即启用（默认 true）"},"message":{"type":"string","description":"提醒内容（使用模板时可不填）"},"preview":{"type":"boolean","description":"true=只解析并展示预览，不写入；用户确认后带 preview_token 再正式创建"},"condition":{"type":"string","description":"触发条件（daily / workday 类型不填；weekday 填 1-7；date 填 MM-DD；monthly 填日号）"},"output_mode":{"type":"string","description":"历史占位字段：卡片出图已下线，统一输出内容文本；传 card 不生效"},"template_id":{"type":"string","description":"消息模板 ID（与 message 二选一）"},"preview_token":{"type":"string","description":"上一轮 preview=true 返回的 token，确认时原样带回；字段须与预览完全一致"}}}', '["rules:edit"]', 1, 0),
  ('delegate_task', '把「要查很多数据、只要一句结论」的子任务交给独立上下文的子 Agent，避免原始返回挤占主上下文。日志筛查、长列表提炼、批量统计、多条件比对时用；单次能查完的直接调 `query_logs` 等对应工具。`task` 必填，`allowed_tools` 不传则用全部只读工具；最多 4 轮迭代、禁用副作用工具与递归 `delegate_task`，只读无权限码。', 'read', '["delegate_task"]', '# delegate_task

把「要查很多数据、但只要一句结论」的子任务委派给子 Agent 消化，触发于「把最近三天日志里的报错摘出来」。

## 何时使用
- 日志筛查、长列表提炼、批量统计、多条件交叉比对，预计要连续多次同类工具调用。
- 原始返回是大量数据，主上下文只需要结论，不想被明细污染。
- 任务能写清「查什么、按什么口径整理、要什么形式的结论」，且 4 轮迭代内能收敛。

## 何时不用
- 单次就能查完的简单查询：直接调 `query_logs` / `query_cache`（按 `table` 选表）。
- 需要写 / 改 / 删、发消息、跑脚本、启停服务：子 Agent 被禁用全部副作用工具，这类操作主 Agent 自己走 `request_approval` 或对应工具。
- 需要联网查时效信息：子 Agent 禁用 `web_search`，主 Agent 直接调；要脚本取数用 `trigger_script`（只返回文本）。
- 需要递归委派、需要用户澄清、需要原始明细全文：子 Agent 不复用会话历史、不向用户提问、只回结论。
- 「连续 3 次以上同类调用」是经验判断不是实现门槛；硬限制是子 Agent 最多 4 轮迭代。

## 用法
`task` 去掉首尾空白后为空报「task 不能为空」。`allowed_tools` 非数组按空数组处理，只保留字符串元素。子 Agent 的工具集 = `getAvailableTools(userPermissions)`（已按当前用户权限过滤）再排除副作用工具清单、`web_search` 与 `delegate_task`；`allowed_tools` 为空时用这批全部只读工具，非空时取交集，填了禁用 / 不存在的名字不会生效，甚至可能让工具集为空（此时不启用工具）。建议只给必需的 1~2 个，如 `query_logs` / `query_cache`。
子 Agent 用独立系统提示词：主提示词 + 「只做这一件事、不扩展范围、不向用户提问、只输出结论本身、结论控制在 300 字以内、查不到就如实说查不到」，只注入 `read` 级技能说明书、`allowedSkillEffects` 仅 `read`、关闭规划、`maxIterations=4`、不复用会话历史。错误事件会追加「（子任务执行出错：…）」到结论里，不会抛到工具外层。
成功返回 `data.answer` / `tool_calls` / `iterations`，`summary`「子任务完成（调用 N 次工具）」；`answer` 去掉空白后为空则报「子 Agent 未产出结论」，异常报「子 Agent 执行失败：{message}」。「300 字以内」只是提示词要求，工具不截断 `answer`；`tool_calls` / `iterations` 是统计值，不是数据行数。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `task` | string | 是 | 子任务指令：写清要查什么、按什么口径整理、要什么形式的结论；`trim` 后为空报错；不复用会话历史，背景要写进指令 |
| `allowed_tools` | array | 否 | 元素为字符串；建议只给必需的 1~2 个，如 `query_logs` / `query_cache`；不传 / 空数组用全部可用只读工具；副作用工具、`web_search`、`delegate_task` 一律排除 |

## 步骤
1. 判断是否真需要委派：要多次调用同类只读工具且只要结论；单次查询直接调对应工具。
2. 把范围、过滤条件、排序与输出形式写进 `task`；`allowed_tools` 只列必需的真实只读工具名。
3. 读 `answer` 作答，必要时说明这是子 Agent 归纳的结论；`answer` 里带「（子任务执行出错：…）」时要如实转述。
4. `ok:false` 时收窄任务、修正 `allowed_tools`，或改由主 Agent 直接查；不要反复委派同一句指令。
5. 结论里的数字与名称都来自工具调用，禁止凭模型知识补造；拿不到就如实说查不到。

## 注意事项
- 只读、无权限码、无需用户同意；但子 Agent 可用工具仍受当前用户权限过滤，别指望它绕过权限。
- 子 Agent 禁用全部副作用工具、`web_search` 与递归 `delegate_task`；写操作交回主 Agent，需要审批用 `request_approval`。', '{"type":"object","required":["task"],"properties":{"task":{"type":"string","description":"子任务指令：写清楚要查什么、按什么口径整理、要什么形式的结论"},"allowed_tools":{"type":"array","items":{"type":"string"},"description":"允许子 Agent 使用的工具名（建议只给必需的 1~2 个，如 query_logs / query_cache）"}}}', '[]', 1, 0),
  ('list_apis', '列出「接口管理」中已启用的接口条目（`item_key`、`name`、`method`、`path`、`description`）与总数。「系统里接了哪些接口」「有没有天气相关的接口」时用，`keyword` 按名称、描述、路径模糊筛选；查分类及数量用 `query_cache` 的 `table=hp_api_categories`，看抓取结果用 `query_cache` 的 `table=hp_external_batch`。只读无必填参数，停用接口不返回。', 'read', '["list_apis"]', '# list_apis

读取「接口管理」中已启用的接口条目元数据，典型触发是「系统里都接入了哪些接口」「有没有跟天气相关的预设接口」。

## 何时使用

- 用户想盘点当前配置的接口清单，或按关键词找某类接口（「有没有跟天气/工作日相关的接口」）。
- 需要拿到某接口的 `item_key`、`method`、`path` 来回答「这个接口怎么调」，或为 `update_api_item_doc` 写使用说明做前置查询。
- 想确认某个接口当前是否处于启用状态。

## 何时不用

- 问「接口分了哪些类、每类有几个」→ `query_cache` 的 `table=hp_api_categories`，本工具不返回分类名称与分类计数。
- 问「天气/黄历接口抓回来的数据是什么」→ `query_cache` 的 `table=hp_external_batch`，本工具只给接口定义，不含抓取结果。
- 要新增、启停接口 → `manage_api_items`；改接口说明 → `update_api_item_doc`；本工具只读。
- 找「接口配置页面在哪」→ `query_pages`。

## 用法

- 不传参数：返回 `data.apis`（全量启用接口）与 `data.total`，`summary` 形如「共 N 个可用接口」。
- 传 `keyword`：转小写并 trim 后，对 `name`、`description`、`path` 做包含匹配，三者命中任一即保留；空串等价于不传。
- 每条固定返回 `item_key`、`category_id`、`name`、`method`、`path`、`description`，描述为空时补空串；`category_id` 在读取时已由数字外键 JOIN 成分类的 `category_key`，可与 `query_cache` 的 `table=hp_api_categories` 的结果直接对照。
- 只返回 `enabled` 的接口；用返回的字段作答，不要凭模型知识补接口名或路径。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `keyword` | string | 否 | 按接口 `name` / `description` / `path` 模糊匹配；大小写不敏感、自动 trim；不传或传空串返回全部启用接口。Schema 未声明任何必填参数。 |

## 步骤

1. 判断要全量清单还是筛选：全量不传 `keyword`；筛选就把用户口语里的关键词填入 `keyword`。
2. 调用 `list_apis`，读 `data.apis` 与 `data.total`，按 `name` + `method` + `path` 组织回答。
3. 无匹配时换更短的关键词重试一次；仍为空就如实说「当前启用接口里没有匹配项」，不要编造。
4. 需要分类名称时再调 `query_cache` 的 `table=hp_api_categories`，用 `category_id` 对照 `category_key`。

## 注意事项

- 返回字段是 `item_key` 而不是 `id`；`category_id` 存的是分类 `category_key`。
- 只返回启用接口，停用条目被过滤掉；用户问「为什么没列出」按此解释。
- `keyword` 不匹配 `item_key` / `category_id`，用接口 key 当关键词会查不到。
- 数据源是 `hp_api_items` 数据库快照，不是代码里的路由清单；不要把模型知道的项目路由当成接口配置。
- 权限码 `api-management:view` 只决定工具对当前用户是否可见；本工具只读，无需审批、无需 `user_consent_phrase`，可与其它只读工具并发。', '{"type":"object","properties":{"keyword":{"type":"string","description":"按名称/描述/路径模糊匹配"}}}', '["api-management:view"]', 1, 0),
  ('list_scripts', '列出「脚本触发」页中当前用户可见的脚本（`key`、`script_name`、`category`、`can_execute`）。「有哪些脚本能手动触发」时用，`keyword` 按 `key`、脚本名、分类过滤；执行用 `trigger_script`，看日志用 `query_logs`。只读不执行、无必填参数；数据来自 `hp_trigger_scripts`，按查看权限逐个过滤。', 'read', '["list_scripts"]', '# list_scripts

列出「脚本触发」页中当前用户可见的脚本清单，典型触发是「系统里都能手动触发哪些脚本」「有没有跟生日有关的脚本」。

## 何时使用

- 用户想看有哪些脚本可以手动触发、按分类或名字找脚本。
- 用户问「我能不能跑某个脚本」，需要确认 `can_execute`。
- 为 `trigger_script` 执行前先确认库里登记的 `key` 与可见范围。

## 何时不用

- 真要执行脚本 → `trigger_script`；本工具只读，绝不执行。
- 看脚本跑出来的日志/执行记录 → `query_logs`。
- 找「脚本触发」页面入口 → `query_pages`。
- 注意 `trigger_script` 不传 `script_name` 时也会列一份磁盘上 `scripts/` 与 `scripts/tools/` 的 `.sh` 清单，那是文件系统口径，与本工具的库表口径不同，别混为一谈。

## 用法

- 不传参数：返回 `data.scripts` 与 `data.total`，`summary` 为「可见脚本 N 个，其中可执行 M 个」。
- 传 `keyword`：转小写并 trim 后，对 `key`、`scriptName`、`category` 做包含匹配。
- 每条返回 `key`、`script_name`、`category`、`can_execute`；`can_execute` 由当前用户是否持有该脚本的 `editPermission` 决定，为 `false` 时不要引导用户直接执行。
- 可见性分两层：工具本身靠 `trigger:view` 对当前用户可见；清单内容再按每条脚本的 `viewPermission` 逐个过滤，无权查看的脚本根本不返回。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `keyword` | string | 否 | 按 `key` / `script_name` / `category` 模糊匹配；大小写不敏感、自动 trim；不传或空串返回全部可见脚本。Schema 未声明必填参数。 |

## 步骤

1. 直接调用 `list_scripts`（筛选时填 `keyword`），读 `data.scripts`。
2. 按 `category` 分组或按 `key` 列出，标注每条的 `can_execute`。
3. 返回空清单说明当前用户没有任何脚本的查看权限或 `keyword` 没命中，换关键词重试一次；不要编造脚本名或声称可以执行。
4. 用户要执行时，拿清单里的 `key` 与用户确认，再走 `trigger_script`（它按 `.sh` 文件名执行，还需 `user_consent_phrase` 与 `trigger:*:edit` 类权限）。

## 注意事项

- 清单来自 `hp_trigger_scripts` 中 `in_list=1` 且 `enabled=1` 的配置，按 `sort_order`、`script_key` 排序；不在库里登记的脚本不出现。
- `script_name` 是库里的显示名，不一定是磁盘文件名；`key` 也不是 `.sh` 文件名。
- `can_execute` 只反映权限，不代表脚本一定存在或一定能跑成功。
- 权限码 `trigger:view` 决定工具可见性；本工具只读，无需审批、无需 `user_consent_phrase`。', '{"type":"object","properties":{"keyword":{"type":"string","description":"按 key / 脚本名 / 分类 模糊过滤"}}}', '["trigger:view"]', 1, 0),
  ('load_skill', '按副作用等级列出可用技能清单，或按 `name` 取回说明书正文。「有哪些技能可以用」时不传 `name`；多步骤操作（如「9527 服务起不来帮我排查」）传技能名加载全文。单条查询直接调 `query_cache` 等工具，新建说明书用 `manage_skill_docs` 的 `action=create`；只读无必填参数，正文超 8000 字符截断，只读场景加载不了 `action` / `mutation` 技能。', 'read', '["load_skill"]', '# load_skill

按需取回 md 技能说明书：不传 `name` 列清单，传 `name` 加载全文；典型触发是「都有哪几个技能可以用」「9527 服务起不来了，帮我排查」。

## 何时使用

- 用户问「有哪些技能/能用哪几个技能」→ 不传 `name` 取清单。
- 遇到多步骤、易混淆、需要严格按顺序的操作（服务排障、规则配置、权限调整）→ 传清单里的技能名加载全文，照文档规定的工具与顺序执行。
- 单条数据查询不确定该调哪个工具时，先不传 `name` 看清单定位。

## 何时不用

- 单条查询直接调对应工具（如 `query_cache`、`query_service_status`），不必加载说明书。
- 要新建/生成技能说明书 → `manage_skill_docs` 的 `action=create`；本工具只读，不写库、不安装技能。
- 要查知识库文档清单/正文/重建索引 → `query_knowledge_docs`；要检索片段 → `query_knowledge`。
- 要脚本取数 → `trigger_script`（只返回文本）；本工具不执行脚本、不取外部数据、不生图。
- 找页面入口 → `query_pages`。

## 用法

- 清单模式（`name` 为空）：返回 `data.skills`，每项含 `name`、`description`、`effect`，以及 `data.total`；`summary` 会列出技能名并提示「用 name 加载完整说明」。当前没有可用技能时返回空数组与「当前没有可用的 md 技能」。
- 加载模式：按 `name` 查找，大小写不敏感并忽略空格、`-`、`_` 差异；命中后返回 `data.name`、`data.effect`、`data.content`。
- 清单与加载都受本轮允许的副作用等级约束：主聊天不传表示全放开；webhook / 巡检 / 子 Agent 场景只给 `read`，此时 `action` / `mutation` 级技能既不出现在清单里，直接传名字也会返回 `ok:false` 并附当前可用清单。
- 正文超过 8000 字符会截断，末尾追加「…（技能正文已截断，共 N 字符）」；`summary` 要求严格按文档步骤与工具执行，文档要的参数没拿到就先查，不要编。
- 找不到技能时返回 `ok:false` 并列出当前可用技能名，不要据此编造技能名重试。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | string | 否 | 技能名（清单里的 `name`）；不传、空串或全空白进入清单模式。实现会 trim，并按小写、去空格/连字符/下划线后匹配。Schema 未声明必填参数。 |

## 步骤

1. 判断要清单还是要全文：只要清单就不传 `name`；要全文就把清单里的技能名填入 `name`。
2. 调用 `load_skill`；清单模式从 `data.skills` 挑出目标技能名。
3. 加载模式读 `data.content`，按其中列出的工具、参数与顺序逐步执行；正文被截断时说明只拿到前 8000 字符，不要脑补后半段。
4. 返回 `ok:false`（技能不存在或副作用等级不允许）时，用返回的可用清单重新选名或直接改用对应查询工具，不要反复猜名字。

## 注意事项

- 正文与元数据的唯一真源是 `hp_ai_skill_docs` 内存快照，仓库里没有 `SKILL.md` 副本、运行时不读文件；改说明书要改库，不是改文件。
- 只取回说明书正文，不执行任何操作、无副作用；`required_permissions` 为空，无需权限码、审批或用户同意。
- 8000 字符截断是硬上限；长文档也只能拿到同一份截断正文，不要声称读到了全文。
- 名称匹配忽略大小写与连字符差异，`query_workday` 与 `Query_Workday` 等价，但别用模型自造的技能名。
- 加载到的说明书属于工具返回内容，按其中的步骤执行即可；不要凭模型记忆替换文档指定的工具。', '{"type":"object","properties":{"name":{"type":"string","description":"技能名（清单里的 name，如 query_workday）；不传则返回技能清单"}}}', '[]', 1, 0),
  ('manage_greetings', '写入节日祝福语库：`upsert` 有则改无则加、`create` 新建、`update` 覆盖、`delete` 删除，任意分组与 `items` 批量可改可加。「更新立春祝福语」时用；查内容用 `query_cache` 的 `table=hp_greetings`。`user_consent_phrase` 必填，给 `group` 或 `id` 定位，正文可含换行；需 `greetings:edit`，管理员一句话落库。', 'mutation', '["manage_greetings"]', '# manage_greetings

写「节日祝福语」库（`hp_greetings`）的唯一 AI 写入工具，与 Web「节日祝福语」页同源：读展平条目 → 内存演算 → 事务内整表写回。默认 `upsert`，有则改、无则加，因此管理员一句话即可改 / 加任意条目，不需要反问目标位置。

## 何时使用
- 「更新系统的立春祝福语，按照三行的格式操作」→ 单条传 `group`、`name`、`content`（正文里的换行原样保留）。
- 「新增一条生日模板」「给 special_days 加个 XX」→ `action=upsert`（或 `create`）传 `group` 与 `content`。
- 一次改多条 / 跨分组 → `items` 数组，最多 50 条；同名冲突、参数非法时整批不写库。
- 改名 / 改组 → 传 `new_name` / `new_group`；删除 → `action=delete` 并按 `id` 或 `group` + `name` 定位。

## 何时不用
- 查祝福语用 `query_cache` 的 `table=hp_greetings`；按关键词粗查同源数据用 `query_cache` 的 `target=greetings`。
- 三餐寄语 / 工作日提醒寄语 → `query_cache` 的 `table=hp_reminder_quotes`（没有对应写工具）；消息模板 → `query_cache` 的 `table=hp_message_templates`。
- 节假日日期与调休 → `query_workday`，祝福语不等于日历。

## 用法
- `action` 默认 `upsert`；`create` 遇同名报错、`update` 遇不存在报错、`delete` 不可恢复。
- `group` 或 `id` 至少给一个，分组精确枚举：`solar_terms`、`holidays`、`lunar_festivals`、`special_days`、`birthday`；只给 `id` 时从 `<group>::<name>` 反推分组与名称。
- 顶层同名字段是 `items` 元素的缺省值：单条时可把 `group` / `name` / `content` 写在顶层、`items` 只放差异字段；多条时只共享顶层 `group`，元素显式给了字段以元素为准（给 `id` 的元素仍由 id 反推分组）。
- 命名型分组用 `group` + `name` 定位（也可直接传 `query_cache` 的 `table=hp_greetings` 返回的 `id`）；`birthday` 是模板池，无名称，`update` / `delete` 必须传 `id`，`upsert` / `create` 追加一条模板。
- `content` 保留原文（换行、Markdown 都不 trim），单条上限 64 KiB；`update` 不传 `content` 表示只改名 / 改组，`upsert` 命中已有条目时同样沿用旧正文。
- 名称上限 100 字符且不能含 `::`；改名 / 改组后与同分组已有条目重名会整批拒绝。
- `user_consent_phrase` 必填：从用户原话摘录体现该写入意图的短句（≤100 字），禁止编造；缺失或超长直接拒绝。
- 返回 `action`、`changes`（`created` / `updated` / `deleted` 及条目 id / group / name）与写库后的 `total`。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `action` | string | 否 | `upsert` / `create` / `update` / `delete`，默认 `upsert` |
| `items` | array | 否 | 批量条目（最多 50），元素字段与顶层单条参数一致；元素缺省字段继承顶层（多条时只共享 `group`），不传时用顶层字段写一条 |
| `id` | string | 否 | 目标条目 id，`birthday` 的 update / delete 必填 |
| `group` | string | 否 | 5 个枚举之一；给 `id` 时可省略，命名型分组与 `name` 一起定位；`items` 元素未给 group 时作为公共分组 |
| `name` | string | 否 | 条目名称；命名型分组新建时必填，`birthday` 忽略 |
| `content` | string | 否 | 祝福语正文（可含换行与 Markdown）；新建必填，update 可省略 |
| `new_name` | string | 否 | 改名后的名称，仅 `update` / `upsert` 生效 |
| `new_group` | string | 否 | 改组后的分组枚举，仅 `update` / `upsert` 生效 |
| `user_consent_phrase` | string | 是 | 用户原话短句摘录，≤100 字 |

## 步骤
1. 需要确认原文或 id 时先 `query_cache` 的 `table=hp_greetings`（可由本轮工具清单直接拿到），否则按用户原话里的分组与名称直接写。
2. 组织 `content` 原文，把 `user_consent_phrase` 摘录成用户原话短句；多条用 `items`。
3. 一次调用 `manage_greetings`，检查 `ok` 与 `changes`，按实际新建 / 更新 / 删除条数作答。
4. `ok=false` 时按报错修正参数（分组枚举、name、id、content 或 consent 短语），不要换只读工具凑数。

## 注意事项
- 写库工具，权限码 `greetings:edit`；viewer 连工具定义都收不到，工具内也会二次校验权限。
- 副作用工具（`SIDE_EFFECT_TOOLS`）：串行执行、失败不重试；与 Web 页保存等价，严格模式下不自动建审批单，管理员一句话直接生效。
- 用户明确说「先别执行 / 走审批」时改用 `request_approval`（`tool=manage_greetings`），`args` 里必须带 `user_consent_phrase`，审批通过后由超管执行。
- 事务内整表写回；整批参数先演算再落库，不会出现局部写入。
- 不要把 `content` 里的换行压成一行，也不要自己加 Markdown 标题；用户给三行就原样写三行。', '{"type":"object","required":["user_consent_phrase"],"properties":{"action":{"enum":["upsert","create","update","delete"],"type":"string","description":"默认 upsert：有则改、无则加；create 只新建、update 只改、delete 删除"},"items":{"type":"array","description":"批量写入条目（最多 50 条），元素字段与顶层同名单条参数一致；元素缺省字段继承顶层（多条时只共享 group），不传时用顶层字段写一条","items":{"type":"object","properties":{"id":{"type":"string","description":"目标条目 id（query_cache 返回）；birthday 的 update/delete 必填"},"group":{"enum":["solar_terms","holidays","lunar_festivals","special_days","birthday"],"type":"string","description":"分组；给 id 时可省略（从 id 反推）"},"name":{"type":"string","description":"条目名称；命名型分组必填，birthday 忽略"},"content":{"type":"string","description":"祝福语正文，可含换行与 Markdown；新建必填"},"new_name":{"type":"string","description":"改名后的名称"},"new_group":{"enum":["solar_terms","holidays","lunar_festivals","special_days","birthday"],"type":"string","description":"改组后的分组"},"date_rule":{"type":"string","description":"节日触发日期：special_days 用公历 MM-DD、lunar_festivals 用农历 lunar:MM-DD；空串清除，其它分组忽略"}}}},"group":{"enum":["solar_terms","holidays","lunar_festivals","special_days","birthday"],"type":"string","description":"单条写入时的分组；给 id 时可省略；items 元素未给 group 时作为公共分组"},"name":{"type":"string","description":"单条写入时的条目名称"},"content":{"type":"string","description":"单条写入时的祝福语正文（可含换行与 Markdown）"},"date_rule":{"type":"string","description":"节日触发日期：special_days 用公历 MM-DD、lunar_festivals 用农历 lunar:MM-DD；空串清除，其它分组忽略"},"user_consent_phrase":{"type":"string","description":"用户原话中体现该写入意图的短句摘录（≤100 字），禁止编造"}}}', '["greetings:edit"]', 1, 0),
  ('manage_knowledge', '写入 RAG 知识库：`create` 新建、`update` 覆盖、`delete` 删除可编辑文档、`import` 导入系统文档。「把结论存成知识库文档」时用；检索片段用 `query_knowledge`。`action` 必填，`docs/` 只读，需 `knowledge-base:edit`；严格模式自动建审批单，`delete` 不可恢复。', 'mutation', '["manage_knowledge"]', '# manage_knowledge

写入 RAG 知识库的用户文档，典型触发是「把结论写入知识库」「删掉某篇用户文档」。

## 何时使用

- 把结论、规范沉淀成 `knowledge/` 下的 Markdown 文档，覆盖/删除已有文档，或把 `docs/` 系统文档原地改为可编辑状态（不复制副本）。

## 何时不用

- 只列清单、读正文、重建索引 → `query_knowledge_docs`（`list` / `read` / `reindex`）；只检索片段 → `query_knowledge`。
- 改接口条目说明用 `update_api_item_doc`，新建技能说明书用 `manage_skill_docs` 的 `action=create`；本工具无只读动作。

## 用法

- `create`：需 `name` + `content`；文档已存在返回「文档已存在：knowledge/X.md；如需覆盖请改用 update」。成功返回 `path`、`bytes`、`chunkCount`。
- `update`：需 `name` + `content`，**整篇覆盖**；不存在返回「文档不存在：knowledge/X.md；如需新建请改用 create」。
- `delete`：只需 `name`，不可恢复；不存在返回「可编辑文档不存在：knowledge/X.md」，成功返回 `path`、`chunkCount`。
- `import`：只需 `path`，把 `docs/` 系统文档的 `is_system` 置 0 原地改为可编辑，不复制正文、不新增记录；已是可编辑状态的路径被拒。失败提示「不存在或已是可编辑状态」，成功返回 `doc`、`chunkCount`。
- `action` 不在四个枚举内返回「不支持的 action：X」。四种成功写入都会重建索引并返回 `chunkCount`，新内容本轮可被 `query_knowledge` 命中。
- 严格模式下属 `MUTATION_TOOLS`，调用不当场执行，由系统自动建审批单、超级管理员通过后写库；工具内无 `user_consent_phrase` 校验。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | string | 否 | `create` / `update` / `delete` 必填。文档名走 `normalizeDocName`：自动去掉 `.md` 后缀、限 80 字符，落到 `knowledge/` 下；导入后的系统文档可传完整相对路径（如 `docs/12-扩展开发.md`）。非法返回「非法文档名」/「非法文档路径」。 |
| `path` | string | 否 | 只读系统文档相对路径（如 `docs/12-扩展开发.md`），`import` 必填；须相对、以 `.md` 结尾、不含 `..`，已是可编辑状态的文档会被拒。 |
| `action` | string | 是 | 必填，枚举 `create` / `update` / `delete` / `import`；其它值返回「不支持的 action」。 |
| `content` | string | 否 | `create` / `update` 必填的 Markdown 正文；保留原文不 trim，去空白后须非空，UTF-8 ≤ 2MB（`KNOWLEDGE_MAX_DOC_BYTES`），超限返回「content 超过单文档上限」。 |

## 步骤

1. 先定 `action`，决定要 `name`、`content` 还是 `path`；不确定文档是否存在先用 `query_knowledge_docs` 的 `list` 看清单。
2. 删前跟用户确认是哪一篇；导入前从清单拿完整 `path`，别凭记忆拼路径。
3. `ok:false` 时按提示改用另一个 `action`（存在/不存在互锁）、补 `content` 或修正 `name` / `path`，别原样重发。
4. 成功用 `summary` 与 `chunkCount` 回答并说明索引已重建；严格模式下告知已建审批单、等超级管理员通过。

## 注意事项

- 工具内硬校验 `knowledge-base:edit`，无权返回「当前用户没有知识库编辑权限」；登记权限只决定可见性。
- `docs/` 系统文档只读，想改只能先 `import` 原地改为可编辑状态再 `update`（不产生副本）；`delete` / `update` 不可撤销，`update` 是整篇覆盖不是追加。', '{"type":"object","required":["action"],"properties":{"name":{"type":"string","description":"文档名（不含 .md，落到 knowledge/）或完整相对路径，create/update/delete 必填"},"path":{"type":"string","description":"系统文档相对路径，import 必填（如 docs/12-扩展开发.md）"},"action":{"enum":["create","update","delete","import"],"type":"string","description":"操作类型：create 新建用户文档；update 覆盖用户文档；delete 删除用户文档；import 把系统文档原地改为可编辑状态"},"content":{"type":"string","description":"Markdown 正文，create/update 必填；建议按标题分节以便检索切块"}}}', '["knowledge-base:edit"]', 1, 0),
  ('manage_logs', '清空 `hp_run_logs` 记录：`clear` 按 `log_key` 清单个来源，`clear_all` 清所有有记录的来源。「把所有日志都清空」时用；看来源清单或读正文用 `query_logs`。`action` 必填，`log_key` 必须是清单里的 `source` 原值；清的是库记录、不可恢复，需 `logs:edit`，严格模式自动建审批单。', 'mutation', '["manage_logs"]', '# manage_logs

清空 `hp_run_logs` 里的运行日志记录，典型触发是「把 web_access 日志清空」「把所有日志都清了」。

## 何时使用

- 用户明确要求清掉某个来源的日志或一次性清空全部日志，且已理解不可恢复。
- 配合 `query_logs` 先看清来源与体积后再执行清理。

## 何时不用

- 只是列来源清单或读日志正文 → `query_logs`（不带参数列清单，带 `log_key` 读末尾 N 行）。
- 看主机内存磁盘、守护进程状态 → `query_system_status` / `query_service_status`；看配置 → `query_cache` 的 `table=hp_env_config`。清日志不动任何配置文件或日志文件。

## 用法

- 调用前先读库里按 `source` 聚合的来源快照；查询失败返回「日志来源清单查询失败：…」并中止，不会盲删。
- `clear`：必须带 `log_key`。校验它非空、符合 `^[A-Za-z0-9_.:-]{1,64}$` 形态，且出现在来源清单里；不满足返回「未知 log_key=X，请先调 query_logs 不带参数查看库里的来源清单」。成功返回 `source`、`freed_bytes`、`removed`（实际删除条数），`summary` 区分「删除 N 条库记录」与「该来源原本没有记录」。
- `clear_all`：不需要 `log_key`，只对快照里 `rows > 0` 的来源并发清空；返回 `cleared`（每项含 `source`、`size`）与 `freed_bytes`，`summary` 带格式化体积（B/KB/MB/GB）。库里本来没有记录时返回 `cleared: []`、`freed_bytes: 0` 与「库里本来就没有日志记录，无需清空」，不报错。
- `action` 只支持 `clear` / `clear_all`，其它值返回「不支持的 action：X（只支持 clear / clear_all）」。
- 清空的是 `hp_run_logs` 表中对应 `source` 的记录，不是磁盘日志文件或静态注册表；来源集合由库聚合结果决定，新模块写入的 `source` 自动成为可清目标。
- 严格模式下属 `MUTATION_TOOLS`，调用不会当场执行，由系统自动建审批单，超级管理员通过后执行；工具内没有 `user_consent_phrase` 校验。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `action` | string | 是 | 必填，枚举 `clear` / `clear_all`；`clear` 清单个来源，`clear_all` 清所有有记录的来源。 |
| `log_key` | string | 否 | `clear` 时必填：必须是 `hp_run_logs.source` 原值，符合 `^[A-Za-z0-9_.:-]{1,64}$`，且在 `query_logs` 的来源清单里存在；`clear_all` 时忽略。 |

## 步骤

1. 用户说「清空某日志」时，先调 `query_logs` 不传参数拿到 `available_logs`，确认 `source` 原值、行数与体积，别用中文别名或猜 key。
2. 跟用户确认清理范围与不可恢复，再调用 `manage_logs`。
3. 返回「未知 log_key」时回到第 1 步取真实 `source`；返回「日志来源清单查询失败」时如实转述并停止，不要反复重试删除。
4. 成功后用 `removed` / `cleared` / `freed_bytes` 回答，说明清的是库记录；严格模式下改为告知已建审批单待超级管理员通过。

## 注意事项

- 删除不可恢复，`clear_all` 一次清掉所有有记录的来源；确认要在调用前用 `query_logs` 查看体积与来源，工具内不做二次确认。
- `log_key` 必须来自 `query_logs` 的清单原值；工具还用正则拦截异常形态，字母数字下划线点冒号横线之外、超过 64 字符一律拒绝。
- `clear_all` 以调用瞬间的来源快照为目标集合，`rows=0` 的来源不在其中。
- 权限码 `logs:edit` 决定工具可见性（登记权限满足任一即可），工具内没有额外硬权限校验。
- 严格模式下由系统自动建单、超级管理员通过后执行；副作用工具串行执行且失败不会自动降级重试，别重复发起。', '{"type":"object","required":["action"],"properties":{"action":{"enum":["clear","clear_all"],"type":"string","description":"操作类型：clear（清空单个） / clear_all（清空全部）"},"log_key":{"type":"string","description":"hp_run_logs.source 原值（clear 时必填）"}}}', '["logs:edit"]', 1, 0),
  ('manage_rbac', '改写 RBAC：分配 / 收回角色、新建角色、全量覆盖权限码。「把某人设成管理员」时用；查角色 / 权限码用 `query_cache` 的 `table=hp_roles`。`action` 必填，权限码须在 `hp_permissions` 登记；需 `rbac:roles:edit` / `rbac:users:edit`，严格模式自动建审批单。', 'mutation', '["manage_rbac"]', '# manage_rbac

改写 RBAC 的用户-角色绑定与角色定义，典型触发是「把某人设成管理员」。

## 何时使用

- 给用户分配/改绑/收回角色、新建角色、整份换掉某角色的权限码；动手前先查清 `role_id` 与权限码。

## 何时不用

- 查角色/绑定/权限码 → `query_cache` 的 `table=hp_roles`；查权限申请 → `query_cache` 的 `table=hp_permission_requests`；查身份 → `query_cache` 的 `table=hp_v_user_info`；改配置 → `update_config`。

## 用法

- 前置：`role_id` 与 `permissions` 不能猜，先用 `query_cache` 的 `table=hp_roles` 取真实值；找不到角色会列出现有角色。
- `assign_role`：需 `email` + `role_id`；邮箱转小写且须含 `@`；已有绑定则**覆盖**（即改角色），否则追加。返回 `role_id`、`role_name`。
- `revoke_role`：只需 `email`；无绑定返回「当前没有分配任何角色，无需收回」，否则移除。
- `create_role`：需 `role_name` + `permissions`；权限码须都在 `hp_permissions` 登记，否则「未知权限码：X」；新 `id` 为 `role_` 加时间戳，`description` 缺省取 `role_name`。
- `update_role_permissions`：需 `role_id` + `permissions`，**整份全量覆盖**而非追加；对内置角色无保护，也能覆盖其权限。
- `action` 不在四个枚举内返回「未知 action：X」。四动作都是读整份配置→改→整份写回。严格模式下属 `MUTATION_TOOLS`，调用不当场执行，系统自动建审批单、超级管理员通过后执行；工具内无 `user_consent_phrase` 校验。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `email` | string | 否 | `assign_role` / `revoke_role` 必填；trim 转小写，前者要求含 `@`。 |
| `action` | string | 是 | 必填，枚举 `assign_role` / `revoke_role` / `create_role` / `update_role_permissions`。 |
| `role_id` | string | 否 | `assign_role` / `update_role_permissions` 必填；须是 `query_cache` 的 `table=hp_roles` 清单里的真实 ID。 |
| `role_name` | string | 否 | 角色显示名，`create_role` 必填，为空返回「role_name 不能为空」。 |
| `description` | string | 否 | 仅 `create_role` 使用；不传自动取 `role_name`。 |
| `permissions` | string | 否 | `create_role` / `update_role_permissions` 必填；Schema 为 string（逗号分隔），实现**同时接受数组**；每项须在 `hp_permissions` 登记，且整份覆盖原权限。 |

## 步骤

1. 先调 `query_cache` 的 `table=hp_roles` 拿 `roles` 的 `id` 与 `permissions` 的 `code`，别自造权限码。
2. 选 `action` 并只带需要的参数；`update_role_permissions` 要备齐**完整**新权限列表（想保留的原权限一并带上）。
3. `ok:false` 时按提示补参数或重取 ID，别用同一组错误参数重试。
4. 成功用 `summary` 回答，改权限提醒「影响该角色下所有用户」；严格模式告知已建审批单。

## 注意事项

- 四个 `action` 均不提供删除角色；`update_role_permissions` 是全量覆盖，对内置角色同样生效，调用前先备份权限清单。
- `update_role_permissions` 全量覆盖而非追加；`assign_role` 对已有绑定是覆盖，等于改角色。
- 坐席按角色派生、不手工指定账号：`assign_role` 设为 `support_agent` 时同事务复用空席位或新建 K### 席位（默认 online / 并发 1 / 不允许自服务，复用席位保留原有并发与自服务配置），`revoke_role` / 改成其它角色会解绑停用其席位，已有会话由会话回收惰性结束。
- `hp_permissions` 外的权限码一律拒绝；`email` 转小写存；`rbac:roles:edit`、`rbac:users:edit` 满足任一即可见。', '{"type":"object","required":["action"],"properties":{"email":{"type":"string","description":"用户邮箱（assign_role / revoke_role 必填）"},"action":{"enum":["assign_role","revoke_role","create_role","update_role_permissions"],"type":"string","description":"操作类型"},"role_id":{"type":"string","description":"角色 ID（assign_role / update_role_permissions 必填）"},"role_name":{"type":"string","description":"角色显示名（create_role 必填）"},"description":{"type":"string","description":"角色描述（create_role 可选）"},"permissions":{"type":"string","description":"权限码，英文逗号分隔（create_role / update_role_permissions 必填）"}}}', '["rbac:roles:edit","rbac:users:edit"]', 1, 0),
  ('manage_api_items', '增删改「接口管理」里的 API 条目：新建、改名称 / 方法 / 路径 / 描述 / 启停、删除。「新增一个接口」时用；只查清单用 `list_apis`，写使用说明用 `update_api_item_doc`。`action` 与 `item_key` 必填，分类要用 `query_cache` 的 `table=hp_api_categories` 查到的 `category_key`；需 `api-management:edit`，严格模式自动建审批单。', 'mutation', '["manage_api_items"]', '# manage_api_items

改写 `hp_api_items` 的接口条目，典型触发是「给系统分类加一个健康检查接口」「停用某个接口」。

## 何时使用

- 新建接口条目、改 `name` / `method` / `path` / `description` / `category_id`、启停（`enabled`）或删除条目。

## 何时不用

- 只查接口清单 → `list_apis`；查分类 → `query_cache` 的 `table=hp_api_categories`；写接口使用说明正文 → `update_api_item_doc`；改分类本身 → `manage_api_categories`。

## 用法

- 前置：`category_id` 用 `query_cache` 的 `table=hp_api_categories` 返回的 `category_key`，`item_key` 不能猜，先用 `list_apis` 核对现有条目。
- `create`：必填 `item_key`、`category_id`、`name`、`method`、`path`；`item_key` 须小写英文 / 数字 / 下划线且以字母开头，重复或分类不存在直接报错；`description` 缺省空串，`enabled` 缺省 true，`doc_markdown` 留空。
- `update`：必填 `item_key`，其余字段只合并传入项；`enabled` 传布尔值控制启停；不碰 `doc_markdown`。
- `delete`：只需 `item_key`，条目不存在时报错。
- 与「接口管理」页同源：读整份条目 → 内存演算 → 整份写回并失效缓存；字段长度按列宽校验，`path` 必须以 `/` 开头。
- 属 `MUTATION_TOOLS`，严格模式不当场执行，系统自动建审批单、超级管理员通过后生效。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `action` | string | 是 | 枚举 `create` / `update` / `delete`。 |
| `item_key` | string | 是 | 条目标识；`create` 不能与现有重复。 |
| `category_id` | string | 否 | `create` 必填；须是 `category_key`。 |
| `name` | string | 否 | `create` 必填；接口名称，最多 128 字符。 |
| `method` | string | 否 | `create` 必填；`GET` / `POST` / `PUT` / `DELETE` / `PATCH`。 |
| `path` | string | 否 | `create` 必填；以 `/` 开头，最多 255 字符。 |
| `description` | string | 否 | 接口描述，最多 512 字符。 |
| `enabled` | boolean | 否 | 启停开关。 |

## 注意事项

- `doc_markdown` 不由本工具写，改说明走 `update_api_item_doc`（同样需审批）。
- 删除分类请用 `manage_api_categories`，它会同步清理分类下的条目。
- 权限码 `api-management:edit` 决定工具可见性，工具内另有硬校验；一次 `action` 只处理一个条目。', '{"type":"object","required":["action"],"properties":{"action":{"enum":["create","update","delete"],"type":"string","description":"写动作"},"item_key":{"type":"string","description":"接口条目标识"},"category_id":{"type":"string","description":"分类 category_key（create 必填）"},"name":{"type":"string","description":"接口名称（create 必填）"},"method":{"enum":["GET","POST","PUT","DELETE","PATCH"],"type":"string","description":"HTTP 方法（create 必填）"},"path":{"type":"string","description":"请求路径，以 / 开头（create 必填）"},"description":{"type":"string","description":"接口描述"},"enabled":{"type":"boolean","description":"是否启用"}}}', '["api-management:edit"]', 1, 0),
  ('manage_api_categories', '增删改「接口管理」的接口分类。「新建一个接口分类」「把某分类改名」时用；只查分类及数量用 `query_cache` 的 `table=hp_api_categories`，改分类下的接口条目用 `manage_api_items`。`action` 必填，`category_key` 须以 `cat_` 开头；需 `api-category:edit`，严格模式自动建审批单。', 'mutation', '["manage_api_categories"]', '# manage_api_categories

改写 `hp_api_categories` 的接口分类，典型触发是「新建一个支付分类」「把缓存分类改名」。

## 何时使用

- 新建分类、改分类名称 / 描述、删除分类（会同步清理其下 API 条目）。

## 何时不用

- 只查分类清单与启用接口数 → `query_cache` 的 `table=hp_api_categories`；改接口条目 → `manage_api_items`；改分类下接口的使用说明 → `update_api_item_doc`。

## 用法

- 前置：先用 `query_cache` 的 `table=hp_api_categories` 拿 `category_key`，别自造标识。
- `create`：必填 `name`；`category_key` 缺省自动生成 `cat_` 加时间戳，须以 `cat_` 开头且不超过 64 字符，重复直接报错；`description` 缺省空串。
- `update`：必填 `category_key`，`name` / `description` 只合并传入项；`name` 不能改成空串。
- `delete`：只需 `category_key`；与 Web 页语义一致，外键级联清理条目后再写回条目列表刷新缓存。
- 属 `MUTATION_TOOLS`，严格模式自动建审批单、超级管理员通过后生效。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `action` | string | 是 | 枚举 `create` / `update` / `delete`。 |
| `category_key` | string | 否 | `update` / `delete` 必填；`create` 可省略。 |
| `name` | string | 否 | `create` 必填；分类名称，最多 64 字符。 |
| `description` | string | 否 | 分类描述，最多 255 字符。 |

## 注意事项

- 删除分类不可逆，会连带删除该分类下的全部 API 条目，动手前先用 `list_apis` 确认影响面。
- 权限码 `api-category:edit` 决定工具可见性，工具内另有硬校验；一次 `action` 只处理一个分类。', '{"type":"object","required":["action"],"properties":{"action":{"enum":["create","update","delete"],"type":"string","description":"写动作"},"category_key":{"type":"string","description":"分类业务标识（update / delete 必填）"},"name":{"type":"string","description":"分类名称（create 必填）"},"description":{"type":"string","description":"分类描述"}}}', '["api-category:edit"]', 1, 0),
  ('manage_rule', '修改、启停、删除已有自定义提醒规则：`update` 只合并传入字段、`toggle` 切换启用、`delete` 整条移除。「把周报提醒改到 18:00」时用；新建用 `create_rule`。`action` 与 `rule_id` 必填且 ID 要先查；`delete` 不可恢复，需 `rules:edit`，严格模式自动建审批单。', 'mutation', '["manage_rule"]', '# manage_rule

修改、启停、删除已有的自定义提醒规则，典型触发是「把周报提醒改到 18:00」「先停掉喝水提醒」。

## 何时使用

- 改已有规则的字段（名称、时间、类型、条件、文案、模板、输出形态、启用状态），或启停、删除规则；已用 `query_cache` 的 `table=hp_custom_rules` 查到 `rule_id`。

## 何时不用

- 新建规则 → `create_rule`（`preview` 预览、确认后带 `preview_token` 写入）；只读清单 → `query_cache` 的 `table=hp_custom_rules`（`enabled_only` 只看启用的）；改配置 → `update_config`。

## 用法

- 前置：`query_cache` 的 `table=hp_custom_rules` 拿 `rule_id`；为空报「先用 query_cache 查到规则 ID」，找不到报「未找到规则 X」，别用名称猜 ID。
- `update`：只合并**传入且为非空字符串**的白名单字段 `name`、`type`、`condition`、`time`、`message`、`template_id`、`output_mode` 与布尔 `enabled`；`id`、时间戳不可改。空补丁报错「update 至少要传一个要改的字段」。`time` 须 `HH:mm` 24 小时制，`type` 仅七种登记值，`output_mode` 仅 `text` / `card`。`type` 与 `condition` 联动：最终类型非 `daily` / `workday` 且最终条件为空（含历史值）时报错「X 类型必须提供 condition」。传 `message` 置 `custom_content=true`，返回 `changed_fields`。
- `toggle`：`enabled` 传布尔用该值，不传或非布尔取反；返回 `rule_id`、`name`、`enabled`。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | string | 否 | `update` 可选，非空字符串，空串忽略。 |
| `time` | string | 否 | `update` 可选，须 `HH:mm`（如 `09:30`）。 |
| `type` | string | 否 | `update` 可选，仅 `date` / `weekday` / `lunar_date` / `countdown` / `monthly` / `daily` / `workday`。 |
| `action` | string | 是 | 必填，枚举 `update` / `toggle` / `delete`。 |
| `enabled` | boolean | 否 | `toggle` 不传取反，`update` 传入写回；非布尔被忽略。 |
| `message` | string | 否 | `update` 可选，传入后 `custom_content` 置 `true`。 |
| `rule_id` | string | 是 | 三个 `action` 都必填，先用 `query_cache` 的 `table=hp_custom_rules` 查，不能猜。 |
| `condition` | string | 否 | `update` 可选；最终类型非 `daily` / `workday` 且无历史条件时必须提供。 |
| `output_mode` | string | 否 | `update` 可选，历史占位字段（卡片出图已下线）。 |
| `template_id` | string | 否 | `update` 可选；不校验与 `message` 二选一（那是 `create_rule` 的规则）。 |

## 步骤

1. 先调 `query_cache` 的 `table=hp_custom_rules` 找到 `rule_id` 并复述当前字段值。
2. `update` 只带要改的字段，`toggle` 视需要带 `enabled`，`delete` 删前确认是哪一条。
3. `ok:false` 时按提示修正 `time`、`type` / `output_mode`、补 `condition` 或补至少一个字段再重试一次，别原样重发。
4. 成功用 `changed_fields` / `enabled` / `deleted` 回答；严格模式告知已建审批单、等超级管理员通过。

## 注意事项

- `update` 只吃字符串字段与布尔 `enabled`：传数字或字符串布尔会被静默忽略，空补丁反而报错。', '{"type":"object","required":["action","rule_id"],"properties":{"name":{"type":"string","description":"规则名称（update 时可选）"},"time":{"type":"string","description":"触发时间 HH:mm（update 时可选）"},"type":{"type":"string","description":"规则类型（update 时可选）：date / weekday / lunar_date / countdown / monthly / daily / workday"},"action":{"enum":["update","toggle","delete"],"type":"string","description":"操作类型：update / toggle / delete"},"enabled":{"type":"boolean","description":"是否启用（toggle 时可选，不传则取反）"},"message":{"type":"string","description":"提醒内容（update 时可选）"},"rule_id":{"type":"string","description":"规则 ID（rule_xxx），先用 query_cache 查"},"condition":{"type":"string","description":"触发条件（update 时可选）"},"output_mode":{"type":"string","description":"历史占位字段（update 时可选，卡片出图已下线）"},"template_id":{"type":"string","description":"消息模板 ID（update 时可选）"}}}', '["rules:edit"]', 1, 0),
  ('manage_service', '启停 / 重启 / 查询 Web 服务（9527）与守护进程：`status` 只读，其余动作调脚本返回存活状态。「把 Web 服务重启一下」时用；只看状态用 `query_service_status`。`target` 必填且只能 `web` / `daemon`；动作须带 `user_consent_phrase` 与 `:edit` 权限，停 `web` 会连 launcher 一起停。', 'action', '["manage_service"]', '# manage_service

启停、重启或查询 Web 服务（9527）与提醒守护进程，典型触发是「帮我把 Web 服务重启一下」「守护进程停掉」。

## 何时使用

- 用户原话明确要 `start` / `stop` / `restart` 某服务；或用本工具查进程存活（读 PID 文件 + 探活）。

## 何时不用

- 只看状态用 `query_service_status` / `query_system_status`；看日志用 `query_logs`；跑脚本用 `trigger_script`；改配置用 `update_config`；要挂起等确认用 `request_approval`。

## 用法

- 校验顺序 `target` → `action` → 权限 → `user_consent_phrase`。`target` 只能 `web` / `daemon`，`action` 只支持 `status` / `start` / `stop` / `restart`。
- 权限为工具内硬校验：`status` 需 `web-service:view` / `daemon:view`，动作需 `web-service:edit` / `daemon:edit`；登记在库的 `:view` 只决定工具可见性，不代表能执行动作。
- 非只读动作必须带 `user_consent_phrase`：摘录用户原话、非空且 ≤100 字；`checkConsent` 不做关键词匹配，缺失或超长直接拒绝。`status` 只读、免同意、不进审批队列；实现中 `action` 非字符串时默认 `status`（Schema 标必填，别依赖默认值做动作）。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `action` | string | 是 | 枚举 `status` / `start` / `stop` / `restart`；Schema 标必填，实现中非字符串默认 `status`（只读）。`status` 免同意免 `:edit`，其余动作要 `user_consent_phrase` 与 `:edit`。 |
| `target` | string | 是 | 枚举 `web`（9527，AI 对话后端）/ `daemon`（提醒守护进程 + 年度调度器）；其它返回「target 必须是 web 或 daemon」。决定脚本与权限码。 |
| `user_consent_phrase` | string | 否 | `start` / `stop` / `restart` 必填：摘录用户原话中体现该意图的短语，非空且 ≤100 字，禁止编造；`status` 不需要。只查长度与空值。 |

## 步骤

1. 确认用户原话确有启停/重启意图，摘出 ≤100 字原话作 `user_consent_phrase`；只问状态用 `action: status` 或改调 `query_service_status`。
2. 定 `target` / `action` 并检查 `:view` / `:edit` 权限；`stop` 对 `web` 前务必复述「会连 launcher 一起停、之后要手动启动」并得到确认。
3. 调用 `manage_service`；`ok:false` 时按提示补权限、`user_consent_phrase` 或修正参数，别用同样参数重试。
4. `scheduled: true` 先说完结论并提示约 8 秒后刷新页面；`scheduled: false` 如实说明 launcher 不可用、会话可能中断；普通动作用 `alive` / `pid` / `output` 作答。

## 注意事项

- `user_consent_phrase` 必须摘录用户原话，超 100 字判为编造而拒绝。', '{"type":"object","required":["target","action"],"properties":{"action":{"enum":["status","start","stop","restart"],"type":"string","description":"默认 status（只读）"},"target":{"enum":["web","daemon"],"type":"string","description":"web = Web 服务（9527，承载 AI 对话后端）；daemon = 提醒守护进程 + 年度调度器"},"user_consent_phrase":{"type":"string","description":"start / stop / restart 必填：摘录用户原话中能体现该意图的短语"}}}', '["web-service:view","daemon:view"]', 1, 0),
  ('manage_webhook', '新增、修改、删除企业微信机器人：`create` 需 `name` 与完整 `url`，`update` / `delete` 按 `id` 操作。「加一个叫运维群的机器人」时用；只读清单用 `query_cache` 的 `table=hp_webhooks`。`action` 必填，`update` / `delete` 的 `id` 要先查；含 `*` 的脱敏串会被拒，`delete` 不可恢复，严格模式自动建审批单。', 'mutation', '["manage_webhook"]', '# manage_webhook

新增、修改、删除企业微信机器人（Webhook），典型触发是「加一个叫运维群的机器人」「删掉那个测试机器人」。

## 何时使用

- 用户提供完整 Webhook 地址要新增机器人，或改已有机器人的名称、地址、消息风格。
- 用户明确要求删除某个机器人且已确认是哪一个；为 `send_wecom_message` 准备/调整推送目标。

## 何时不用

- 只读清单（名称、风格、脱敏 `url`、创建时间）→ `query_cache` 的 `table=hp_webhooks`；发消息到群 → `send_wecom_message`（需 `user_consent_phrase`），本工具只改配置不推送。
- 改运行时配置键（`hp_env_config`）→ `update_config`；建定时提醒 → `create_rule`。

## 用法

- 前置：`update` / `delete` 需要 `id`，先用 `query_cache` 的 `table=hp_webhooks` 查；`id` 不存在返回「Webhook 不存在：X；先调 query_cache 查 id」，别用名称猜 `id`（`webhook_` 加毫秒时间戳）。
- `create`：需 `name` + `url`；`url` 含 `*` 会被拒（「url 不能是脱敏串（含 *），请提供完整地址」）；`id` 自动生成，`style` 不传为空串，`created_at` / `updated_at` 取当前时间。返回整条记录但 `url` 已脱敏。
- `update`：需 `id`，再带要改的 `name` / `url` / `style`；未传字段沿用原值，`created_at` 保留、`updated_at` 刷新。传入 `url` 是字符串且含 `*` 同样被拒；`style` 按原始值保存（不 trim），`name` / `url` 会 trim。
- `delete`：只需 `id`，过滤后整份写回，不可恢复；返回 `id` 与「已删除机器人「X」（id）」。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 否 | `update` / `delete` 必填，须来自 `query_cache` 的 `table=hp_webhooks` 清单，不存在会被拒；`create` 不用传（自动生成）。 |
| `url` | string | 否 | 完整地址；`create` 必填，`update` 可选。不能是含 `*` 的脱敏串，否则拒绝；`update` 未传沿用原值。 |
| `name` | string | 否 | 机器人名称；`create` 必填，`update` 可选；会 trim，未传沿用原值。 |
| `style` | string | 否 | 消息风格；`create` 与 `update` 都可用，按原始字符串保存（不 trim），`create` 不传为空串、`update` 不传沿用原值。 |
| `action` | string | 是 | 必填，枚举 `create` / `update` / `delete`。 |

## 步骤

1. `update` / `delete` 先调 `query_cache` 的 `table=hp_webhooks` 拿目标 `id` 并复述名称；`create` 向用户索取完整 `url`。
2. 按 `action` 只带需要的字段；`delete` 前跟用户确认删的是哪一个、说明不可恢复。
3. 调用 `manage_webhook`；`ok:false` 时按提示补 `name` / `url`、换完整地址或重取 `id`，不要原样重发。
4. 成功后用 `summary` 与返回记录回答，返回的 `url` 是脱敏值，别把 `?***` 当完整地址复述；严格模式下告知已建审批单、等超级管理员通过。

## 注意事项

- `query_cache` 的 `table=hp_webhooks` 返回的 `url` 含 `*`，**不能**直接回传给 `update`；要改地址必须让用户重新提供完整 URL。
- `create` 也接受 `style` 且不 trim；`name` / `url` 会 trim，`update` 未传字段沿用原值。', '{"type":"object","required":["action"],"properties":{"id":{"type":"string","description":"Webhook ID（update / delete 必填），先用 query_cache 查"},"url":{"type":"string","description":"完整 Webhook 地址（create 必填；update 可选，不能是脱敏串）"},"name":{"type":"string","description":"机器人名称（create 必填；update 可选）"},"style":{"type":"string","description":"消息风格（update 时可选）"},"action":{"enum":["create","update","delete"],"type":"string","description":"操作类型：create / update / delete"}}}', '["webhook:edit"]', 1, 0),
  ('query_cache', '按 `table` 查当前管理员权限可见的数据表，不传 `table` 返回表清单（含各表所需权限码）。「看看库里有哪些表 / 查某张表的数据」时用；判定今天是否上班用 `query_workday`。`keyword` 只在本页行内过滤，`limit` 默认 20、上限 200，`offset` 翻页；需 `cache:view`，只读。', 'read', '["query_cache"]', '# query_cache

库内业务表查询唯一入口：按 `table` 读当前权限可见的数据表，典型场景是「有哪些角色」「配了哪些规则」「看看节假日数据」。本人历史会话 / 运行日志 / 项目文档 / 脚本取数等非表型数据用各自专用工具（`query_conversations` / `query_logs` / `query_knowledge` / `trigger_script`）。

## 何时使用
- 要查规则、模板、祝福语、寄语、角色权限、接口分类、Webhook、配置键值等站内数据 → 先不传 `table` 看 `available_tables`，再按 `table` 查对应表。
- 要查外部抓取批次 → `table=hp_external_batch` / `hp_external_item`；要查配置 → `table=hp_env_config`（密钥值脱敏）。
- 要查本人身份 → `table=hp_v_user_info`（只需登录态，非超管只返回本人一行）；要查系统公告 → `table=hp_announcements`（需 `messages:view`）。

## 何时不用
- 判定今天/明天是否上班、连续多日节假日与调休 → `query_workday`（走脚本，不用模型推断日期）。
- 要执行只读 SQL、看表结构 → Web「数据库管理」页；本工具只按表名取行，不接 SQL。
- 查接口地址与入参 → `list_apis`；查运行日志 → `query_logs`；查项目文档 → `query_knowledge`。

## 用法
- 两种模式：不传 `table` 返回 `available_tables`（每项含 name / type / comment / approx_rows / required_permission）、`table_count`、`permission_scope` 与 `table_usage`；传 `table` 返回行数据。
- 结果含 `table` / `table_type` / `rows` / `fetched` / `returned` / `limit` / `offset` / `has_more` / `next_offset` / `masked_columns` / `truncated_columns` / `hint`。
- `keyword` 只对当前页行的字符串值做子串过滤，不跨页；`has_more=true` 时带 `next_offset` 再调一次。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `table` | string | 否 | 清单模式返回的表名，仅字母数字下划线；不传走清单模式 |
| `keyword` | string | 否 | 本页行内子串过滤，大小写不敏感 |
| `limit` | number | 否 | 默认 20、上限 200 |
| `offset` | number | 否 | 默认 0、上限 100000，翻页用 `next_offset` |

## 步骤
1. 不确定表名时不传 `table` 调一次，按 `available_tables` 的 `name` / `comment` / `required_permission` 选表。
2. 只带 `table`（必要时加 `keyword` / `limit` / `offset`）。
3. `has_more=true` 用 `next_offset` 翻页；`hint` 有内容时按其提示处理（本人无记录 / 本页无匹配）。

## 注意事项
- 只读，需 `cache:view` 才下发；超级管理员可查全部非排除表，其他管理员按 `required_permission` 权限码逐表硬校验，未映射表需 `database:view`，`login` 表示只需登录态；按用户标识列的表非超管只暴露本人行。
- 验证码 / 会话消息 / 审批单等高敏表已从清单排除，超管也不例外；`password` / `token` / `secret` / `webhook` 等敏感列、`hp_env_config` 的密钥值一律脱敏；超长正文截断、二进制列只回字节数。
- 报错可恢复：「无权查询」给出所需权限码与当前可查表；「表不存在」列出可用表；「涉及敏感数据」不要换表名重试。', '{"type":"object","properties":{"table":{"type":"string","description":"按表名查数据：取清单模式 available_tables 里的 name，仅字母数字下划线；不传返回表清单"},"keyword":{"type":"string","description":"对当前页行的字符串值做大小写不敏感子串过滤，不跨页"},"limit":{"type":"number","description":"返回条数，默认 20、上限 200"},"offset":{"type":"number","description":"翻页偏移量，默认 0、上限 100000；has_more=true 时用 next_offset 续查"}}}', '["cache:view"]', 1, 0),
  ('query_conversations', '查询当前登录用户自己的历史会话：不传 `conversation_id` 列清单（`keyword` 过滤标题、`limit` 默认 20），传入则读该会话最近 20 条消息、单条截断 500 字符。「我之前问过什么」「打开那个会话」时用；查账号身份用 `query_cache` 的 `table=hp_v_user_info`，查运行日志用 `query_logs`。按登录邮箱隔离，无需权限码但必须有登录态。', 'read', '["query_conversations"]', '# query_conversations

读当前登录用户自己的历史会话（左侧「历史会话」面板的数据，来自 `hp_ai_conversations` / `hp_ai_messages`），典型场景是「我之前问过什么」「把刚才那个会话翻出来」。

## 何时使用
- 「我之前都问过什么 / 列出历史会话」→ 不传 `conversation_id`。
- 「有没有聊过天气（标题带某词）的会话」→ `keyword`，注意只按标题过滤。
- 「打开这个会话看看我们说了什么」→ 从清单拿到 `id` 后传 `conversation_id`。

## 何时不用
- 查「我是谁、什么角色、什么时候登录」→ `query_cache` 的 `table=hp_v_user_info`；本工具不返回账号资料。
- 查他人或全站会话：做不到，实现按 `id` + `user` 双重隔离，不要尝试猜别人的 `conversation_id`。
- 新建、删除、续写会话做不到，本工具只读；查运行记录 → `query_logs`。

## 用法
- 前置条件：请求带登录态，`ctx.userEmail` 为空时直接返回「无法识别当前用户，不能查询会话」，此时不要继续猜或改查别的工具。
- 清单模式（不传 `conversation_id`）：按 `updated_at` 倒序取本人全部会话，返回 `conversations`（`id`、`title`、`message_count`、`created_at`、`updated_at`，时间为本地 `zh-CN` 格式）、`total`、`returned`。`keyword` 对标题做小写子串匹配，`limit` 默认 20、上限 50；零命中返回「没有匹配的历史会话」。
- 明细模式（传 `conversation_id`）：返回 `id`、`title`、`total_messages`、`returned` 与 `messages`（`role`、`content`、`created_at`）。只取最近 20 条，单条 `content` 超过 500 字符追加「已截断」；多模态数组内容会被还原成对象，工具里非字符串的 `content` 输出为空串，所以图片等多模态消息可能看不到正文。
- 明细模式下 `keyword` 与 `limit` 不生效；会话不存在或无权限时返回错误，并附带「你的会话共 N 个」提示，据此回到清单模式重选 `id`。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `limit` | number | 否 | 仅清单模式：默认 20，收敛到 1~50；明细模式与 `keyword` 一起被忽略 |
| `keyword` | string | 否 | 仅清单模式：对会话 `title` 做大小写不敏感子串匹配；不匹配消息正文；先 trim 再小写化 |
| `conversation_id` | string | 否 | 模式开关：不传或空串走清单；传入则读取该会话消息，需来自清单的 `id`，实现另校验不含 `..`、斜杠、反斜杠 |

## 步骤
1. 先不传 `conversation_id` 列清单，用 `keyword` 缩小范围，把目标会话的 `id` 完整复制下来。
2. 用该 `id` 调明细，检查 `returned` 与 `total_messages`：小于总数说明只拿到最近 20 条，别声称看完全部历史。
3. 逐条引用 `role` 与 `content`，遇到「已截断」标记只概括可见部分；消息为空时说明该条非纯文本，不要补造。
4. 若返回「会话不存在或无权限」，按提示回到清单模式重新取 `id`；若返回「无法识别当前用户」，说明请求未带登录态，如实告知。

## 注意事项
- 只读，`required_permissions` 为空，任何登录用户可用，但依赖 `ctx.userEmail` 隔离。
- 会话正文属于用户私人内容，只在本人询问时查询，不要把消息内容转述给其它场景；标题过滤是大小写不敏感的子串匹配，容易误命中，必要时缩小 `limit`。
- 时间字段是本地时区格式化文本，不是 ISO 时间戳；`message_count` 来自会话头，可能与 `total_messages` 的口径不同，引用时说清是哪个字段。
- 明细固定截断为 20 条 × 500 字符，长对话要分段判断，禁止用模型知识补齐历史。', '{"type":"object","properties":{"limit":{"type":"number","description":"清单模式返回条数，默认 20，最大 50"},"keyword":{"type":"string","description":"按会话标题模糊过滤"},"conversation_id":{"type":"string","description":"会话 ID；传入则读取该会话的消息，不传则列清单"}}}', '[]', 1, 0),
  ('query_ip', '查询 IP 归属地（国家 / 地区 / 城市 / 运营商 / 时区 / 经纬度），不传 `ip` 时先探测本机出口公网 IP。「我的公网 IP 是多少」时用；地理编码用 `amap_search` 的 `action=geocode`。数据源为 `ip-api.com` 等免费公开接口，8 秒超时、约 45 次 / 分钟；需 `cache:view` 权限，只读。', 'read', '["query_ip"]', '# query_ip

查 IP 归属地或本机出口公网 IP，运维高频场景是「服务器出口 IP 是多少」「这个来访 IP 是哪里的」。

## 何时使用
- 「我的公网 IP / 服务器出口 IP 是多少」→ 不传 `ip`。
- 「`8.8.8.8` 是哪里的」「这个 IP 的运营商 / 时区是什么」→ 传 `ip`。
- 判断日志里某个来访地址的归属地时，把地址原样填入 `ip`。

## 何时不用
- 内网地址、需要精确到街道或权威测绘数据的场景 → 免费接口做不到，地理编码/行政区用 `amap_search` 的 `action=geocode` / `amap_search` 的 `action=district`。
- 批量查大量 IP：免费版约 45 次/分钟且单次 8 秒超时，不要循环刷；查本机服务进程与资源 → `query_system_status` / `query_service_status`。
- 查通用网页资料 → `web_search`；查系统运行日志里的来源统计 → `query_logs`；本工具不落库、不缓存结果。

## 用法
- 不传 `ip`（或空串）时先探测本机出口公网 IP：依次请求 `https://api.bigdatacloud.net/data/client-ip`（取 `ipString`）与 `https://ifconfig.me/ip`（纯 IPv4 文本），全部失败返回「未能探测到本机出口公网 IP（外网探测源均不可用）」。
- 拿到目标 IP 后请求 `http://ip-api.com/json/<ip>?lang=zh-CN&fields=...`，`ip` 会做 `encodeURIComponent`，超时 8 秒；仅当响应 `status=success` 才算成功，否则返回「IP 查询失败」并带上接口的 `message`。
- 成功返回 `ip`、`is_local`（未传 `ip` 时为 `true`）、`location`（国家 / 地区 / 城市用 ` / ` 连接，空值为「未知」）、`country`、`country_code`、`region`、`city`、`isp`、`org`、`asn`、`timezone`、`lat`、`lon`；`summary` 里也会标出运营商与「（本机出口公网 IP）」。
- 实现不校验 IP 格式，只 trim 后透传；私有地址或非法字符串通常由接口返回 `status=fail`，此时如实转述失败原因，不要自己推断归属。
- 结果里 `country` 等字段缺失时是空串，`lat` / `lon` 可能缺省；回答按「国家 / 地区 / 城市 + 运营商 + 时区」组织，别把空串说成「无」。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ip` | string | 否 | 要查询的 IP 原文，先 trim 再透传给 `ip-api.com`；实现不做 IPv4/IPv6 格式校验；不传、空串或非字符串则改为探测本机出口公网 IP |

## 步骤
1. 用户给了地址就原样传 `ip`；没给就不传，让工具先探测本机出口 IP。
2. 看 `ok`：探测全部失败或 `status` 非 `success` 时，把错误原因转述给用户，不要改用模型知识猜国家或运营商。
3. 用 `location`、`isp`、`timezone` 与 `is_local` 作答；`is_local=true` 时说明这是本机出口公网 IP，不是用户设备 IP。
4. 需要更精确的地理位置或批量查询时，说明本工具边界，转 `amap_search` 的 `action=geocode` 等专用工具。

## 注意事项
- 只读（`effect=read`）但不读数据库：会向 `ip-api.com`、bigdatacloud、ifconfig.me 发起外部 HTTP 请求，把待查 IP 发给第三方；需 `cache:view` 权限（沿用缓存查看权限码，并非真的查缓存）。
- 免费公开接口无需 API Key，但限 45 次/分钟、单次 8 秒超时，失败要按错误处理，禁止高频重试或编造归属地。
- `ip-api.com` 用的是 `http` 明文地址；`status=fail` 时 `message` 来自接口，照抄即可。
- 返回的经纬度是城市级粗定位，不能当作精确坐标或安全审计证据；内网/保留地址通常查不到，别据此断言「不存在」。', '{"type":"object","properties":{"ip":{"type":"string","description":"要查询的 IPv4/IPv6 地址；不传则查询本机出口公网 IP"}}}', '["cache:view"]', 1, 0),
  ('query_knowledge', '用 BM25 检索项目知识库（`hp_knowledge_docs` 快照），返回片段的 `source` / `title` / `text`。「怎么新增自定义规则」时用，须据片段作答并注明出处；列文档 / 读全文 / 重建索引用 `query_knowledge_docs`，写入用 `manage_knowledge`。`query` 必填，`top_k` 默认 3；只读无权限码。', 'read', '["query_knowledge"]', '# query_knowledge

检索本项目知识库（`hp_knowledge_docs` 内存快照，覆盖 `docs/` 与 `knowledge/` 文档），用于回答「怎么用 / 怎么配置 / 怎么扩展」而不是凭模型记忆编。

## 何时使用
- 「怎么新增一条自定义提醒规则」「守护进程怎么重启」这类操作步骤题。
- 「某个配置项是什么意思」「脚本怎么触发 / 日志怎么看」等本项目自身的用法题。
- 引用开发规范、目录约定、技能说明书内容前，先取权威片段核对。

## 何时不用
- 要列文档清单、读整篇正文、文档改了要重建索引 → `query_knowledge_docs`。
- 要新建/编辑/删除/导入文档 → `manage_knowledge`（严格模式需审批）；本工具一律只读。
- 要看某个源码文件的实际内容 → `read_project_file`；要看项目结构 → `query_project_map`；知识库是文档不是源码。
- 查实时配置值、日志、缓存、运行状态 → `query_cache` 的 `table=hp_env_config` / `query_logs` / `query_cache` / `query_system_status`；查互联网资料 → `web_search`。

## 用法
- `query` 先 trim，空串直接返回「query 不能为空」；用文档里可能出现的术语组合（如「自定义规则 新增」「daemon 重启」），中文按相邻两字切分、英文数字按连续串切分，文件名与标题的词元各加权 3 倍。
- `top_k` 只接受有限数值：`Number(args.top_k)` 有限时取 `Math.floor` 并收敛到 1~5，非数值（含缺省、空串、NaN）回落为 3。
- 索引来自 `hp_knowledge_docs` 的内存快照，首次查询懒加载按 Markdown 标题切块（单片上限 900 字符）；BM25 打分后按得分降序取前 `top_k` 条，返回 `hits`（`source`、`title`、`text`，`text` 再截到 900 字符），不返回分数。
- 零命中返回 `hits=[]` 与 `note=知识库中没有相关片段`，`summary` 为「未命中相关文档」；此时换术语重试，仍无结果就明说文档里没有，不要凭记忆补写。
- 作答须提炼 `text` 并标注 `source` / `title`；需要完整章节时用 `query_knowledge_docs` 的 `action=read`。
- 文档刚被改动而检索结果仍旧时，用 `query_knowledge_docs` 的 `action=reindex` 重载快照并重建索引后再查。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `query` | string | 是 | 检索词，先 trim；Schema 的 `required` 含此项，空串会被实现拒绝并返回「query 不能为空」；建议用文档术语组合而非整句口语 |
| `top_k` | number | 否 | 返回片段数，默认 3；有限数值向下取整后收敛到 1~5，非数值按 3 处理；管理页里出现的 1~10 是另一套接口口径，不适用于本工具 |

## 步骤
1. 把用户问法改写成文档术语填 `query`，需要多点证据时把 `top_k` 调到 4~5。
2. 读 `hits` 的 `source`、`title`、`text`，按相关度顺序提炼结论并注明出处；`text` 被截到 900 字符，别当成整节内容。
3. 零命中时换同义术语或更短的词再查一次；仍为空就告知知识库无相关片段，禁止用模型记忆补造步骤。
4. 结论涉及完整章节时，转 `query_knowledge_docs` 的 `action=read` 读全文；怀疑索引过期时用 `action=reindex` 重建后再查。
5. 用户要改文档时转到 `manage_knowledge`，不要试图用检索词写入内容。

## 注意事项
- 只读，`required_permissions` 为空；BM25 是字面词元匹配，问法与文档用词差太远会零命中。
- 数据源是启动时载入的数据库快照并在进程内缓存，外部直连改库后必须 `reindex` 才可见；不要假设每次调用都重读磁盘文件。
- `text` 固定截断 900 字符且不返回得分，无法据此判断「第几名更权威」，只能按返回顺序参考。
- 返回的是文档片段而非执行结果，配置值、日志、状态等实时数据一律用对应查询工具核实。', '{"type":"object","required":["query"],"properties":{"query":{"type":"string","description":"检索关键词（用文档里可能出现的术语，如「自定义规则 新增」「daemon 重启」）"},"top_k":{"type":"number","description":"返回片段数量（1~5，默认 3）"}}}', '[]', 1, 0),
  ('query_knowledge_docs', '对 RAG 知识库只读管理：`action=list` 列文档、`read` 配 `path` 读正文、`reindex` 重建 BM25 索引。「列出知识库文档」「重建索引」时用；检索片段用 `query_knowledge`，写入用 `manage_knowledge`。`action` 必填且仅三个取值；需 `knowledge-base:view` 权限。', 'read', '["query_knowledge_docs"]', '# query_knowledge_docs

补齐 `query_knowledge` 只能看片段的缺口：列文档清单、读整篇正文、重建检索索引，数据全部来自 `hp_knowledge_docs` 快照。

## 何时使用
- 「知识库里有哪些文档 / 列出文档」→ `action=list`。
- 「读一下 `knowledge/贾维斯开发规范说明.md` 全文」「把这篇文档内容给我」→ `action=read` 配 `path`。
- 「文档刚改了 / 重建知识索引」「检索结果不对，刷新一下索引」→ `action=reindex`。

## 何时不用
- 按关键词找结论 → `query_knowledge`；本工具不检索、不排序，只按路径取全文。
- 新建、编辑、删除、导入文档 → `manage_knowledge`（需要 `knowledge-base:edit`，严格模式下写操作需先建审批单）；本工具不改文档内容。
- 读源码、配置或运行日志 → `read_project_file` / `query_cache` / `query_logs`；`docs/` 下系统文档只读，不能用本工具改写。

## 用法
- `action` 先 trim；只支持 `list` / `read` / `reindex`，空串或其它值返回「不支持的 action：<值>」（实现不单独提示缺失）。
- `action=list`：返回 `count` 与 `docs`（`name`、`path`、`source_dir`、`readonly`、`size`、`updated_at`），用户文档在前、系统文档在后，各按 `path` 排序。
- `action=read`：`path` 必填，空串返回「path 不能为空」；路径归一化（反斜杠转斜杠、去开头 `./`），拒绝绝对路径、`..`、空字节与非 `.md` 后缀；按 `doc_path` 精确匹配快照，找不到返回「文档不存在或路径非法」。
- `action=reindex`：依次 `refreshKnowledgeDocs()` 重载库快照、`resetKnowledgeIndex()`、`buildKnowledgeIndex()`，返回 `chunkCount` 与 `sources`（去重来源数），不改文档内容但替换内存缓存。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `path` | string | 否 | Schema 未标必填，但 `action=read` 强制要求；填 `list` 返回的 `docs[].path`（相对根、`.md` 结尾）；绝对路径、`..`、空字节与非 Markdown 判非法；`list` / `reindex` 忽略 |
| `action` | string | 是 | 枚举 `list` / `read` / `reindex`，先 trim 后精确匹配；Schema 的 `required` 含此项，其它值返回「不支持的 action」 |

## 步骤
1. 先 `action=list` 拿到 `docs`，确认目标 `path` 与 `readonly`；不要凭文件名猜完整路径。
2. `action=read` 时把清单里的 `path` 原样传入；返回「文档不存在或路径非法」就回到清单核对，绝对路径与 `..` 不会被接受。
3. 用户要重建索引时用 `action=reindex`，读返回的 `sources` / `chunkCount` 判断是否有文档参与；随后可再用 `query_knowledge` 验证检索结果。
4. 用户要写入内容时转 `manage_knowledge`；`docs/` 系统文档只读，需先 import 原地改为可编辑状态才能改。

## 注意事项
- 只读文档内容（`effect=read`），需 `knowledge-base:view` 权限；`reindex` 虽不改文档，但会刷新内存快照与索引，属于会改变进程状态的操作，别在无关提问里顺手调用。
- `read` 返回全文不截断，长文档可能占满上下文，优先用 `query_knowledge` 取片段；单文档上限 2MB。
- 来源是数据库快照而非磁盘文件，`read` 只按 `doc_path` 精确匹配；外部直连改库后先 `reindex` 才能看到新内容。
- `path` 有路径穿越校验，不能借它读知识库之外的文件；`list` 返回的 `readonly=true` 表示系统文档，不能编辑或删除。', '{"type":"object","required":["action"],"properties":{"path":{"type":"string","description":"文档相对路径，read 必填（如 knowledge/贾维斯开发规范说明.md）"},"action":{"enum":["list","read","reindex"],"type":"string","description":"操作类型：list 列出文档；read 读取文档正文；reindex 重建索引"}}}', '["knowledge-base:view"]', 1, 0),
  ('query_logs', '查 `hp_run_logs` 运行日志：不传 `log_key` 返回来源清单（`source`、`rows`、`bytes`、`latest`），传入则读该来源末尾 `lines` 行（默认 50、上限 500）。「有哪些日志能看」时用；清空日志用 `manage_logs`。`log_key` 须合法且库里有记录；需 `logs:view` 权限，只读。', 'read', '["query_logs"]', '# query_logs

读 `hp_run_logs` 里按 `source` 聚合的运行日志，典型场景是「系统里有哪些日志能看」「看一下 web_server 最近 100 行排错」。

## 何时使用
- 「系统里都有哪些日志 / 有哪些来源」→ 不传 `log_key`，先拿来源清单。
- 「看一下 `web_server` 最近 100 行」「这个模块报了什么错」→ 从清单取 `source` 原值填 `log_key`，按需调 `lines`。
- 需要按最近写入时间判断哪个模块刚有日志时，用清单里的 `latest`、`rows`、`bytes`。

## 何时不用
- 清空/删除日志 → `manage_logs` 的 `action=clear` / `clear_all`（写操作）；本工具只读。
- 查服务进程是否存活、CPU/内存/守护进程状态 → `query_service_status` / `query_system_status`；日志不等于实时状态。
- 查外部抓取结果、缓存内容、配置项 → `query_cache` 的 `table=hp_external_batch` / `query_cache` / `query_cache` 的 `table=hp_env_config`；查项目文档 → `query_knowledge`。

## 用法
- 清单模式（不传 `log_key`）：`listLogSources()` 对 `hp_run_logs` 按 `source` 聚合，返回 `available_logs`，每项含 `source`、`rows`、`bytes`、`latest`，按 `latest` 倒序；库查询失败返回「日志来源清单查询失败」。
- 读模式（传 `log_key`）：先用 `^[A-Za-z0-9_.:-]{1,64}$` 校验形态（只拦异常入参，不查白名单），不合法直接返回「未知 log_key=...，请先不传参查看库里的来源清单」。
- 校验通过后按 `source` 取最近 `lines` 条（默认 50、上限 500），渲染成 `[时间] [级别] 正文`；`web_access` 按原始多行区块返回，行按时间正序拼进 `content`。返回 `source`、`lines`、`content`。
- 库里该来源一条记录都没有时视为 `missing`，数据库查询报错时带 `error`，两种都回落成「未知 log_key」类错误并提示先查清单；不要反复换 `lines` 重试。
- 作答时按 `content` 里的级别与时间线摘引报错；日志有保留天数（默认 15 天）清理机制，查不到旧记录属正常，不要断言「从未发生」。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `lines` | number | 否 | 读模式取末尾行数，默认 50，实现收敛到 1~500；清单模式不生效；`web_access` 的区块可能多行，条数不等于文本行数 |
| `log_key` | string | 否 | `hp_run_logs.source` 原值，先 trim；不传或空串走清单模式；传入时必须匹配 `^[A-Za-z0-9_.:-]{1,64}$` 且库里有记录 |

## 步骤
1. 不确定来源名时先不传 `log_key` 调一次，把 `available_logs` 里的 `source` 原值完整复制下来。
2. 用该 `source` 作 `log_key`，按需要设 `lines`（≤500）；先看末尾 50 行，不够再调大。
3. 读 `content`，按 `[时间] [级别]` 摘引关键报错与时间点；`web_access` 的原文区块按多行整体理解。
4. 报「未知 log_key」时回到第 1 步核对来源名；报「日志来源清单查询失败」或带「日志库查询失败」时说明库异常，如实告知并停止。
5. 用户要清空日志或要更早的历史（已过保留期）时，说明本工具只读且日志会被定期清理，清空交给 `manage_logs`。

## 注意事项
- 只读（`effect=read`），需 `logs:view` 权限；来源清单是库聚合结果，来源名必须逐字复制，中文别名、日志文件路径都不存在。
- 日志默认保留 15 天（由 `LOG_RETENTION_DAYS` 配置），`bytes` 是正文总字节数不是文件大小；不要把清单统计当成磁盘占用。
- 日志可能包含请求参数、邮箱等敏感信息，只摘引与问题相关的片段，不要整段回显；禁止凭日志空白编造「系统正常」结论。', '{"type":"object","properties":{"lines":{"type":"number","description":"末尾行数，默认 50，最大 500"},"log_key":{"type":"string","description":"hp_run_logs.source 原值，不传则列出库里全部来源"}}}', '["logs:view"]', 1, 0),
  ('query_pages', '读 `hp_nav_items` 全部启用页面，`keyword` 模糊匹配路径 / 中文名 / 用途，返回 `path`、`label`、`in_menu`、`covered_by_tools`。「XX 功能在哪」时用；查文件结构用 `query_project_map`。`covered_by_tools` 非空优先用对应工具代劳；只读无权限码，入口用相对路径链接。', 'read', '["query_pages"]', '# query_pages

Web 页面入口导航：读 `hp_nav_items` 里全部启用的注册项，给出浏览器直连路径与访问信息，典型触发是「XX 功能在哪」「某个页面怎么进」「系统一共有哪些页面」。

## 何时使用
- 用户问某个功能或页面在哪里、怎么打开、URL 是什么。
- 用户要一份全部 Web 页面入口清单，或想确认某页面是否还在侧边栏菜单里。
- 需要先定位「权限申请」「消息模板」等管理页入口，再进行后续人工操作。
- `covered_by_tools` 指向的工具能直接代劳，需要判断该用工具还是给页面链接。

## 何时不用
- 要查项目自身用法、脚本说明、配置项含义，用 `query_knowledge`（列文档清单/读正文用 `query_knowledge_docs`）；要查代码目录与文件，用 `query_project_map`，都不是页面入口问题。
- 用户要的是直接办成某件事（改配置、查状态、查权限），优先用 `query_cache` 的 `table=hp_env_config`、`update_config`、`query_service_status`、`query_cache` 的 `table=hp_roles` 等对应工具或 `covered_by_tools` 列出的工具，别只丢一个链接。
- 要执行脚本用 `list_scripts` / `trigger_script`，要发企微消息用 `send_wecom_message`。
- 本工具不改菜单显隐、不新增页面，也不按当前用户权限裁剪结果。

## 用法
- 不带 `keyword`：返回全部启用页面，`data.pages` 每项含 `path`、`name`（路由名）、`label`（中文名）、`in_menu`、`desc`、`permissions`、`covered_by_tools`，另有 `total` 和 `menu_visible`（所有菜单可见页面的 `path` 数组）；`summary` 给出总数与菜单可见数。
- 带 `keyword`：在 `path`、`name`、`label`、`desc` 上做小写模糊匹配，只返回命中页面，`total` 为命中数；`menu_visible` 始终是全部页面里菜单可见的路径，不受 `keyword` 影响。
- 无命中返回 `ok:false`，并提示「不传 `keyword` 可看全部 N 个页面」，此时去掉关键字或换个更短的词重查。
- 作答时把 `path` 写成相对路径 Markdown 链接 `[label](/path)`，不要写成行内代码，也不要拼 `http://IP:端口`；`in_menu=false` 的页面要明确说「菜单里已收起，直接访问该链接」；`covered_by_tools` 非空时先说明「这事我可以直接帮你做」并调用/告知对应工具，再把入口作为兜底。

## 参数说明
| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `keyword` | string | 否 | 页面中文名、路径、路由名或用途的子串；先 `trim` 再转小写做 `includes` 匹配，大小写不敏感；省略、非字符串或空串返回全部启用页面；无匹配时报错并提示改用空参查看全部 |

## 步骤
1. 判断用户是查具体入口还是要全部页面：具体入口取中文名/路径/用途作 `keyword`，要清单则省略。
2. 调用 `query_pages`，检查 `ok`；`ok:false` 时按提示改用空参或缩短关键词重试。
3. 从 `pages` 取 `path` 与 `label` 组织成相对路径 Markdown 链接，结合 `in_menu` 决定是否提示「菜单里没有」。
4. 若 `covered_by_tools` 非空，优先说明可用工具直接代劳，再附页面链接兜底。
5. 只转述返回字段，不凭模型知识补造页面、路径、权限码或工具名。

## 注意事项
- 只读且 `required_permissions` 为空，任何登录用户都能调用；但返回的是全部启用页面（含超管专属、当前用户无权限的页面），不按用户权限过滤，别把它当成「用户可见菜单」。
- `permissions` 只由单个 `permission_code` 组成（无权限码时为空数组），不要据此宣称列出了完整权限集合；`covered_by_tools` 由库里 JSON 列解析，解析失败为空数组。
- 页面从菜单收起但路由仍在是常态，`in_menu=false` 不等于页面不存在。
- 只给入口，不执行页面内的增删改；涉及副作用的操作要转对应工具并遵守其同意/审批要求。', '{"type":"object","properties":{"keyword":{"type":"string","description":"关键字（中文名 / 路径 / 用途），不传返回全部"}}}', '[]', 1, 0),
  ('query_project_map', '扫 `scripts`、`web`、`sql` 与根目录散文件生成结构索引，只取路径 / 体积 / 首行注释，不读全文。「功能在哪个文件」时用；读正文用 `read_project_file`。`path` 列目录下条目，`keyword` 搜路径或描述，`type` 只看 `dir` / `file`；只读最多 120 条、5 分钟缓存，需 `project:view`。', 'read', '["query_project_map"]', '# query_project_map

项目结构地图：扫描仓库生成「有哪些目录/文件、各是什么」的索引，描述取文件头首行注释，典型触发是「这个功能在哪个文件」「scripts 下有哪些脚本」「web/utils 有哪些模块」。

## 何时使用
- 想了解项目由哪几块组成，或某顶层目录的文件数、子目录数。
- 定位某功能对应的脚本/模块路径，或按关键词搜路径与描述，为读文件做准备。
- 只想看目录或只看文件，需按类型筛结果。

## 何时不用
- 读某个文件正文（带行号）：先本工具定位再用 `read_project_file`，本工具不返回文件内容。
- 查项目用法、脚本说明、配置项含义用 `query_knowledge`；列文档清单/读正文用 `query_knowledge_docs`。
- 执行脚本用 `list_scripts` / `trigger_script`；查页面入口用 `query_pages`；查运行时配置或运行状态用 `query_cache` 的 `table=hp_env_config` / `query_system_status`。

## 用法
- 都不传：顶层概览，只返回第一层条目（`scripts`、`web`、`sql` 及根目录散文件），目录项带 `file_count`、`dir_count`，此时 `truncated=false`。
- 传 `path`：列该前缀下全部条目（`path` 本身及 `path/` 开头），如 `scripts`、`web/utils`；首尾 `/` 会去掉。
- 传 `keyword`：转小写后在 `path` 或 `desc` 上 `includes` 模糊搜，如 `card`、`daemon`、`weather`；可与 `path`、`type` 叠加。
- 传 `type`：只保留 `dir` 或 `file`；其它值静默忽略不报错，等同不过滤。
- 返回 `entries`、`total`、`truncated`；命中超 120 条只返回前 120 条且 `truncated=true`，缩小 `path` 或补 `keyword` 再查。命中 0 条返回 `ok:false`，提示先看顶层概览或加载技能说明书，别编造条目。
- 描述是文件头 2KB 内首个注释行（无注释取首个非空行），最长 100 字符，`#!` 与纯分隔线跳过；读不到或二进制文件 `desc` 为空属正常。

## 参数说明
| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `path` | string | 否 | 目录前缀，相对项目根（如 `scripts`、`web/utils`）；首尾 `/` 去除；省略或空串且不传 `keyword` 时进入顶层概览 |
| `type` | string | 否 | 枚举 `dir` / `file`；仅这两个值生效，其它值被忽略不报错；省略则都看 |
| `keyword` | string | 否 | 按条目 `path` 或 `desc` 模糊搜的子串，转小写匹配；省略或空串不过滤；可与 `path`、`type` 叠加 |

## 步骤
1. 没给范围时空参调用看概览，确定该往哪个目录钻。
2. 按问法选条件：问「某目录下有什么」传 `path`，问「卡片相关在哪」传 `keyword`，只看一类补 `type`。
3. 检查 `ok`：`ok:false` 改为空参看概览或换更短关键词；`truncated=true` 时收窄条件重查，别把部分结果说成全部。
4. 从 `entries` 挑目标 `path`，要正文交给 `read_project_file`（带 `offset`/`limit`），不要凭路径猜内容。

## 注意事项
- 纯只读、不读全文，需 `project:view`；索引有 5 分钟内存缓存，刚新增文件可能暂时查不到。
- 只索引 `scripts`、`web`、`sql` 与根目录 `README.md` / `CHANGELOG` / `CONTRIBUTING.md`；`docs/` 不在索引内，要文档用 `query_knowledge`。
- `node_modules`、`.runtime`、`frontend`、`dist`、`logs` 等目录及图片、`.log`、`.pid`、`.map`、`.pdf` 等后缀一律忽略，查不到属正常。
- 递归最多 4 层、单次最多 120 条、描述最长 100 字符；`desc` 只是首行注释截取，别当完整文档，也不要补造文件名或路径。', '{"type":"object","properties":{"path":{"type":"string","description":"目录前缀（相对项目根，如 scripts / web/utils）；不传则为顶层概览"},"type":{"enum":["dir","file"],"type":"string","description":"只看目录或只看文件，默认都看"},"keyword":{"type":"string","description":"按路径或描述模糊搜索，如 card、daemon、weather"}}}', '["project:view"]', 1, 0),
  ('query_service_status', '返回两段服务状态：`web_service` 读 `web.pid` 用 `kill -0` 判活、`launcher` 用 `lsof` 查 9527 LISTEN 进程，带 `running` / `pid`。「Web 服务起来了吗」时用；启停用 `manage_service`（需 `user_consent_phrase`）。只读无入参，需 `web-service:view`。', 'read', '["query_service_status"]', '# query_service_status

Web 服务运行状态只读快照：并发取两段进程状态并给 `running`、`pid` 与端口标签，典型触发是「Web 服务现在是起来的吗」「9527 端口有没有在监听」。

## 何时使用
- 问 Web 主服务是否在运行、PID 是多少，或 9527 端口是否有进程监听。
- 服务异常时先确认进程是否存活，再决定转 `query_logs` 排障或 `manage_service` 拉起。

## 何时不用
- 查主机名、CPU/内存/磁盘、运行时长、提醒守护进程 `reminder_daemon` / `annual_scheduler` 用 `query_system_status`。
- 启停/重启 Web 服务或守护进程用 `manage_service`（`action=status` 只读，`start`/`stop`/`restart` 需 `user_consent_phrase`）；本工具不改进程状态。
- 查日志用 `query_logs`；查运行时配置用 `query_cache` 的 `table=hp_env_config`；查规则/页面/角色用对应 `query_*` 工具。

## 用法
- 无参数直接调用；返回 `web_service` 与 `launcher` 两段，各含 `running`、`pid`，及写死的 `port` 标签 9527 / 3001。
- `web_service`：读 `.runtime/web.pid`（兼容旧版 `scripts/web.pid`）拿 PID，用 `kill -0` 检查；PID 文件缺失或进程已退出时回退 `lsof -nP -t -iTCP:9527 -sTCP:LISTEN` 反查 9527 端口监听进程，有则 `running=true`、`pid` 为该进程，否则 `running=false`、`pid=null`。
- `launcher`：实现直接用 `lsof` 查 9527 端口 LISTEN 进程，拿到有效 PID 即 `running=true`；它不读 `launcher.pid`、不探测 3001，`port: 3001` 只是写死的标签。故 `launcher.running`/`pid` 实际表示「9527 端口是否有服务监听及其 PID」，别当成 3001 launcher 进程状态；`readWebServiceStatus` 内部读到的 `launcherPid` 本工具未返回。
- 两段在 PID 文件失效时可能来自同一次 9527 端口探测，同时 `running=true` 且 `pid` 相同属正常，不代表两个不同进程。
- `summary` 形如「Web 服务运行中（PID x）/未运行，launcher 运行中（PID x）/未运行」；`running=false`、`pid=null` 如实说未运行。端口标签是常量，不代表做了 3001 连通性检查。

## 参数说明
| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| （无） | — | — | `parameters.properties` 为空，本工具不接受任何参数，直接调用即可；传任何入参都不会生效 |

## 步骤
1. 问服务/端口状态直接调用，无需参数；先看 `summary` 给存活结论，再展开两段 `running`/`pid`。
2. 若两段 `pid` 相同或都为同一 9527 端口 PID，说明是端口探测口径，别解释成「主服务和 launcher 各自独立存活」。
3. 要启停转 `manage_service` 并遵守 `user_consent_phrase` 与确认；看整机资源转 `query_system_status`；排障转 `query_logs`。
4. 只转述返回字段，不凭模型知识补造进程、端口或 PID。

## 注意事项
- 纯只读，需 `web-service:view`；不启动/停止/重启进程。
- 旧口径「3001 launcher 常驻进程（`launcher.pid`）」与实现不符：`launcher` 分支来自 `lsof` 查 9527 端口 LISTEN，不读 `launcher.pid`；按实现表述，别声称查了 3001 进程。
- `running` 只表示 PID 存在或端口有监听，不代表服务健康、接口可用，别断言「一切正常」。
- 依赖 `lsof` 与 `kill -0`，命令不可用或权限不足时可能漏判；`pid=null` 只说明本次没探到，不等于可以自行拉起服务。', '{"type":"object","properties":{}}', '["web-service:view"]', 1, 0),
  ('query_system_status', '无参数只读返回主机状态：`os` / 内核 / CPU 核数 / Node 版本、内存与磁盘占用、运行时长，及 `reminder_daemon`、`annual_scheduler` 存活与 PID。「服务器状态怎么样」时用；启停用 `manage_service`。需 `dashboard:view` 或 `daemon:view`。', 'read', '["query_system_status"]', '# query_system_status

服务器运行状态快照：汇总主机/操作系统/运行时、内存与磁盘占用、运行时长与两个自研守护进程存活情况，典型触发是「服务器现在状态怎么样」「内存还剩多少」「提醒守护进程还活着吗」。

## 何时使用
- 要仪表盘式概览：主机名、操作系统、内核、CPU 核数、Node 版本。
- 问内存/磁盘用了多少、剩多少、占用百分比，或系统开机多久。
- 问提醒守护进程 `reminder_daemon`、年度调度进程 `annual_scheduler` 是否在跑、PID 是多少；服务异常先确认资源是否吃紧。

## 何时不用
- 只关心 9527 主服务 / 3001 launcher 是否存活用 `query_service_status`。
- 启停/重启 Web 服务或守护进程用 `manage_service`（`action=status` 只读，`start`/`stop`/`restart` 需 `user_consent_phrase`）；本工具不改进程状态。
- 查日志排障用 `query_logs`；查运行时配置用 `query_cache` 的 `table=hp_env_config`；查配置数据用对应 `query_*` 工具。

## 用法
- 无参数直接调用；返回 `host`、`os`、`kernel`、`cpu_cores`、`node_version`、`memory`、`disk`、`system_uptime`、`daemons` 九组字段。
- `memory` 含 `total`/`used`/`free`（`x.xx GB` 文本）与 `used_percent`；`disk` 结构相同，`df` 取不到根分区时为 `null`，`summary` 显示「未知」，别编造磁盘数字。
- `system_uptime` 是「x 小时 y 分钟」；`os` 优先取 `/etc/os-release` 的 `PRETTY_NAME`，读不到回退 `os.type()`。
- `daemons.reminder_daemon` 含 `running`、`pid`、`started_at`（本地时间，取不到为空串），依据 `scripts/reminder_daemon.pid`，PID 文件丢失会用 `ps` 匹配 `reminder_daemon.sh` 兜底；`daemons.annual_scheduler` 只含 `running`、`pid`，依据 `scripts/annual_scheduler.pid`，无 `ps` 兜底。
- `summary` 形如「守护进程运行中/未运行，内存占用 X%，磁盘占用 Y%」；`running=false` 或 `pid=null` 如实说未运行。
- 本工具不返回「状态键数量」之类计数，只报上述字段；用户问状态键数量时说明没有该数据，不要估算。

## 参数说明
| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| （无） | — | — | `parameters.properties` 为空，本工具不接受任何参数，直接调用即可；传任何入参都不会生效 |

## 步骤
1. 问服务器/资源/守护进程状态直接调用，无需参数；先读 `summary` 给结论，再按关注点展开 `memory`、`disk`、`system_uptime` 或 `daemons`。
2. `disk=null` 说明磁盘信息本次未取到，别补数字；`started_at` 为空串时只说 PID 与存活状态。
3. 想看 Web 服务进程转 `query_service_status`；想启停转 `manage_service` 并遵守同意与确认；排障转 `query_logs`。
4. 按返回字段转述，不补造 CPU 型号、磁盘总量或进程启动时间。

## 注意事项
- 只读，需 `dashboard:view` 或 `daemon:view`；不启停进程、不改配置。
- 底层读守护进程 PID 文件时会顺带清理残留或按 `ps` 结果补写 PID 文件，这是状态读取的自愈行为，不代表本工具可管理进程。
- 内存来自 `os.totalmem()`/`os.freemem()`、磁盘来自 `df -Pk /`，是整机/根分区口径，不是某进程占用；`used_percent` 为四舍五入整数。
- 两个守护进程判定口径不同：`reminder_daemon` 有 `ps` 兜底，`annual_scheduler` 只看 PID 文件，文件丢失时后者显示未运行；与 `query_service_status` 分工要讲清。', '{"type":"object","properties":{}}', '["dashboard:view","daemon:view"]', 1, 0),
  ('query_workday', '调用 `scripts/tools/workday_query.sh` 判定某日或连续多日是否上班（法定节假日、公司特别假、调休上班日）。「今天 / 明天上班吗」「这周哪几天上班」时用；查规则配置用 `query_cache` 的 `table=hp_custom_rules`，别用模型知识推断周末即放假。`date` 须 `YYYY-MM-DD`、`days` 默认 1 上限 31；只读，返回逐日星期、放假 / 调休与区间汇总。', 'read', '["query_workday"]', '# query_workday

调用 `scripts/tools/workday_query.sh` 判定某日或连续多日是否上班，节假日数据唯一真源是 `hp_holiday_data`，`scripts/holiday_config.sh` 按年从库里惰性加载（国务院通知 + 公司特别假，`is_holiday=1` 放假、`is_holiday=0` 且 `wage=1` 调休上班），典型问法是「今天/明天上班吗」「这周哪几天上班」「最近一个月有哪些假期」。

## 何时使用
- 「今天要上班吗」「2026-10-10 是工作日吗」等单日判断；
- 「这周哪几天要上班」「最近 30 天有哪些假期和调休」等连续区间查询；
- 回答提醒、排班、发薪日之类需要权威日历的场景，不要用模型知识把周六周日直接当休息日。

## 何时不用
- 想看节假日数据本身，用 `query_cache` 的 `target=holiday` 读 `hp_holiday_data`；`scripts/holiday_config.sh` 只剩判断函数，可用 `read_project_file` 读源码；
- 查系统里配了哪些提醒规则/定时推送用 `query_cache` 的 `table=hp_custom_rules`，查运行时配置用 `query_cache` 的 `table=hp_env_config`；
- 查某天日志、服务状态分别用 `query_logs`、`query_system_status`；
- 不要用 `trigger_script` 重复跑 `workday_query.sh`，本工具内部已封装该脚本。

## 用法
无必填参数。只传 `days` 时从今天（`Asia/Shanghai`）起连续查 N 天；传 `date` 且为 `YYYY-MM-DD` 时从该日起查；`date` 缺失或格式不合法都退化为空串，由脚本按今天兜底。`days` 用 `Math.trunc` 截断并夹到 1~31，非数字、0 或负数一律回落 1。工具把 `[date, days]` 传给脚本后要求 stdout 是含 `days` 数组的 JSON：解析失败或数组为空返回 `ok:false`，并附 stdout 前 200 字符；脚本执行异常返回「工作日查询失败」。成功时 `data` 含 `days`（逐日 `date`/`weekday`/`is_workday`/`is_holiday`/`is_adjust_workday`/`holiday_name`）、`range`、`workday_count`、`holidays`、`adjust_workdays`；`summary` 单日直接给「日期 星期 工作日/休息日/放假/调休上班（节日名）」，多日给区间天数、工作日天数、放假名单与调休天数。作答以 `days` 逐条为准，单日看 `is_workday` 与 `is_adjust_workday`，不要只看 `weekday`；调休上班日 `is_workday` 为 true。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `date` | string | 否 | 起始日期，须严格匹配 `YYYY-MM-DD`；缺失或格式不符按空串传给脚本，脚本按今天（`Asia/Shanghai`）兜底；实现只做正则校验，不校验日期是否真实存在 |
| `days` | number | 否 | 连续查询天数，默认 1；有限且大于 0 时取 `Math.trunc` 并夹到上限 31，否则回落 1 |

## 步骤
1. 根据用户问法确定区间：单日不传 `days`，「这周」传 7，「最近一个月」传 30；指定日期传 `date`。
2. 调用 `query_workday`，检查返回 `ok`。
3. `ok:true` 时按 `days` 逐条说明星期、是否工作日、放假/调休及 `holiday_name`，多日用 `summary` 的汇总数字作答。
4. `ok:false` 时如实转述错误：无返回结果先看 stdout 前 200 字符确认是否脚本输出异常；执行失败则提示稍后重试，不要自行编造节假日。

## 注意事项
- 只读工具，权限码 `cache:view`；但内部复用 `runScript`，会往 `hp_trigger_runs` 写一条执行记录，来源记为 system。
- 判定优先级：调休上班（标记 3）> 放假（标记 2）> 周一至周五为工作日；周末默认休息日，别用常识补。
- `date` 只校验格式，`2026-02-30` 这类非法日期会传给脚本自行处理，发现结果异常要提示用户核对日期。
- 一次最多 31 天，需要跨月/全年时分段多次查询再合并，不要一次塞 365 天。', '{"type":"object","properties":{"date":{"type":"string","description":"起始日期 YYYY-MM-DD，不传则从今天开始"},"days":{"type":"number","description":"连续查询天数，默认 1，最大 31"}}}', '["cache:view"]', 1, 0),
  ('read_project_file', '按白名单只读查看项目单个文件（带行号）。「看 `scripts/xxx.sh` 前 80 行」时用，先 `query_project_map` 定位；`docs/` 文档用 `query_knowledge`。只允许 `scripts`、`sql`、`web/` 下指定目录与根目录文档；`path` 必填，超 8000 字符截断。', 'read', '["read_project_file"]', '# read_project_file

按白名单只读查看项目里单个文件的内容（带行号），用于回答「这段逻辑怎么写的」这类必须看源码的问题。

## 何时使用
- 用户问某段代码/脚本的实现细节，且已能给出相对项目根的路径；
- 配合 `query_project_map` 定位文件，用 `offset`/`limit` 分段看长文件；
- 核对 `sql/`、前端组件、工具函数等仓库内真实文本。

## 何时不用
- 想知道有哪些目录/文件、某功能在哪个文件，用 `query_project_map`；
- 检索 `docs/` 文档内容用 `query_knowledge`/`query_knowledge_docs`：白名单不含 `docs/`，本工具读它会被拒；
- 读运行时配置用 `query_cache` 的 `table=hp_env_config`（本工具禁读 `.env` 文件），查日志用 `query_logs`；
- 本工具只读，改配置用 `update_config`，改规则用 `manage_rule`。

## 用法
`path` 先 `path.resolve` 再换回相对路径，越界（`..` 开头或绝对路径）拒绝；文件不存在、是目录、白名单外分别给错，目录提示用 `query_project_map`。允许目录仅 `scripts`、`sql`、`web/utils`、`web/routes`、`web/types`、`web/frontend/src`；根目录仅 `README.md`、`CHANGELOG`、`CONTRIBUTING.md`。任一路径段等于或以 `.env`、`.git`、`.cache`、`.runtime`、`node_modules`、`.codebuddy`、`dist`、`build`、`public` 加点开头（如 `.env.local`）即拒；`.log`、`.pid`、图片、字体、`.map`、`.lock`、`.zip`、`.gz` 后缀一律拒绝。按 `offset`（从 1 开始，非法回落第 1 行）、`limit`（默认 200、上限 500）切片，每行前缀「行号+制表符」；带行号文本超 8000 字符截到 8000 并追加「…（已截断：请缩小 limit 或调大 offset 分段查看）」，`truncated: true`。`data` 含 `path`、`total_lines`、`from_line`、`to_line`、`truncated`、`content`；作答只引用 `content` 原文。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `path` | string | 是 | 相对项目根路径，trim 后为空返回「path 不能为空」；须是白名单目录内文件或根目录白名单散文件；绝对路径/越界返回「路径越界」 |
| `limit` | number | 否 | 读取行数，默认 200；有限且 >0 时 `Math.floor` 并夹到 500，否则回落 200 |
| `offset` | number | 否 | 起始行号，从 1 开始；有限且 >0 时取 `Math.floor(n)-1` 作下标，否则从第 1 行；超总行数时 `content` 为空 |

## 步骤
1. 不确定路径先用 `query_project_map` 查目录与文件名，不要猜。
2. 传 `path` 调用，看 `total_lines` 决定是否分段。
3. `truncated: true` 时缩小 `limit`、调大 `offset` 分多次读取。
4. 报错按类型兜底：不存在核对路径；目录改 `query_project_map`；白名单外按错误列出的目录改路径或换 `query_knowledge`。

## 注意事项
- 只读，权限码 `project:view`；路径穿越由 `path.resolve` + `path.relative` 拦截。
- 白名单不含 `docs/`；根目录只认上述三个文件，其余根目录文件一律拒绝。
- 8000 字符上限作用于带行号文本而非原文件；截断后别当成完整文件作答。
- 禁止段逐段检查，白名单目录里的 `.cache`、`dist` 子目录同样拒绝。', '{"type":"object","required":["path"],"properties":{"path":{"type":"string","description":"相对项目根的文件路径"},"limit":{"type":"number","description":"读取行数，默认 200，最大 500"},"offset":{"type":"number","description":"起始行号（从 1 开始），默认 1"}}}', '["project:view"]', 1, 0),
  ('request_approval', '把副作用操作挂起为人工审批单（`hp_ai_approvals`）而不当场执行。「先别发，等我确认」时用；未要求确认的推送 / 脚本直接用 `send_wecom_message` / `trigger_script`。`tool` 必须是副作用工具白名单之一，`args` 为完整参数、`reason` 必填；严格模式自动建单，建单不等于已执行。', 'action', '["request_approval"]', '# request_approval

把副作用操作挂起为一张人工审批单（`hp_ai_approvals`）而不当场执行；典型触发是「先别发，等我确认」「走一下审批」。

## 何时使用
- 用户明确要求等待确认、审批或影响面较大需要人工把关时；
- 提交 `update_config`、`update_api_item_doc` 等写库操作，希望复核后再生效；
- 让 `send_wecom_message`、`trigger_script`、`manage_service` 这类动作也先挂起。

## 何时不用
- 只读工具（`query_cache` 的 `table=hp_env_config`、`query_logs`、`query_cache` 的 `table=hp_custom_rules` 等）不要建单，直接查；
- 用户没要求确认、待执行的是推送/跑脚本等动作类操作时，直接用 `send_wecom_message`、`trigger_script`；
- `AI_STRICT_SIDE_EFFECTS=true` 时 `MUTATION_TOOLS` 由 agent-loop 自动建单，不要重复调用；
- 查进度别用 `query_cache` 的 `table=hp_permission_requests`，它读页面权限申请，不是 hp_ai_approvals。

## 用法
`tool` 须是 `APPROVABLE_TOOLS`（= `SIDE_EFFECT_TOOLS`）之一：{{APPROVABLE_TOOLS}}；否则返回「不支持审批的工具」并列出可用项。清单由代码常量在载入时注入，新增工具无需改本说明书。`args` 填该工具完整参数，实现不校验、缺省按 `{}` 存；`reason` trim 后必须非空。防重：`listApprovals()`（最多 200 条）里已有 `pending` 且 `tool` 相同、`JSON.stringify(args)` 相同的单，返回其 `approval_id`、`status`、`duplicate: true`。新单写入 hp_ai_approvals，记发起人邮箱与会话 ID，id 形如 `apr_<时间戳>_<随机串>`，`status: pending`，`data` 只有 `approval_id` 与 `status`。作答告知审批单 ID 与待执行内容，强调尚未执行，由超级管理员在「AI 审批」页拍板。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `args` | object | 是 | 待审批工具的完整入参，与直接调用一致；实现取 `args.args ?? {}`，不校验字段，序列化后用于防重比较 |
| `tool` | string | 是 | 待审批工具名，trim 后须属于 `APPROVABLE_TOOLS`（全部副作用工具）；只读工具或不存在的名字一律拒绝 |
| `reason` | string | 是 | 申请理由与影响面，trim 后不能为空；严格模式下 agent-loop 也把它当自动建单理由 |

## 步骤
1. 确认用户要等待确认，定下副作用工具名与完整参数。
2. 填 `tool`、`args`、`reason` 调用 `request_approval`。
3. `duplicate: true` 时告知已有同内容待审批单；否则如实告知新 `approval_id` 与待执行内容。
4. 说明链路：仅超级管理员可通过；通过后 `executeApproval` 用审批人自身权限校验并带 `viaApproval: true` 执行，`executed`/`failed` 回写发起人会话。
5. 本轮回复未送达时，本轮建的单统一作废为 `failed`。

## 注意事项
- 权限码 `ai-approvals:edit`。
- 建单不等于执行：审批人权限不足或不是超级管理员时执行被拒，发起人不能靠审批绕过。
- `args` 不要塞一次性凭证（如 `create_rule` 的 `preview_token`），自动建单会剔除。
- `manage_greetings` 已列入 `APPROVABLE_TOOLS`：用户明确要求走审批时用 `tool=manage_greetings`，`args` 必带 `user_consent_phrase`；未要求审批时直接写库即可。', '{"type":"object","required":["tool","args","reason"],"properties":{"args":{"type":"object","description":"该工具的完整参数（与直接调用时一致）"},"tool":{"type":"string","description":"待审批的工具名，必须是副作用工具之一：{{APPROVABLE_TOOLS}}"},"reason":{"type":"string","description":"申请理由：为什么要做这件事、影响面是什么"}}}', '["ai-approvals:edit"]', 1, 0),
  ('send_wecom_message', '把已有的查询结果或用户原文立即推送到企微群（`hp_webhooks` 里全部机器人）。「把刚才的结果发到群里」时用；定时推送用 `create_rule`，等待确认用 `request_approval`。`content` 与 `user_consent_phrase` 均必填，后者须摘录用户原话、≤100 字；全部成功才 `all_success: true`，不重试。', 'action', '["send_wecom_message"]', '# send_wecom_message

把已有的查询结果或对话内容立即推送到企业微信群（`hp_webhooks` 里配置的全部机器人），典型触发是「把刚才的结果发到群里」「提醒大家明天放假」。

## 何时使用
- 用户明确要求「立即/现在发给群/通知大家」，且已通过只读工具拿到要推送的内容；
- 上游工具返回了结果表、清单、报告，需要原样转发到群；
- 内容来自用户原文，且用户明确要求代为推送。

## 何时不用
- 「查看/有没有/是多少」类查询用 `query_cache` 的 `table=hp_env_config`、`query_logs`、`query_cache` 的 `table=hp_custom_rules`、`query_cache` 的 `table=hp_webhooks` 等只读工具，不要推送；
- 「定时/每天/每周/某时刻推送」用 `create_rule`（先 `preview: true` 生成预览、用户确认后带 `preview_token` 正式创建），本工具只发一次、不排程，建完规则也不要补发；
- 用户要求「等我确认/走审批」时用 `request_approval` 挂起，不要直接发；
- 要脚本取数用 `trigger_script`（只返回文本），改机器人列表用 `manage_webhook`，查已配置机器人用 `query_cache` 的 `table=hp_webhooks`。

## 用法
`content` 去首尾空白后，先把字面 `\\n`/`\\r\\n` 还原成真实换行再 trim；为空返回「content 不能为空」。`user_consent_phrase` 交给 `_consent-guard.ts` 的 `checkConsent`：只校验非空且 ≤100 字，不再匹配「发/通知」等关键词，因此必须如实摘录用户原话，超 100 字判为编造并拒绝。通过后调用 `notifyAllWebhooks(content)`：从 hp_webhooks 读出全部机器人并发推送，`sendWecomMarkdown` 会还原字面 `\\n`、把 Markdown 表格块转成「- **第一列**：其余列用 · 连接」的列表（企微机器人不支持表格，表头与分隔行丢弃）。返回 `ok` 即「全部机器人成功」的布尔值，`data` 只有 `all_success`，`summary` 为「已推送到全部已配置的机器人」或「部分机器人推送失败」。一个机器人都没配置时 `readWebhooks()` 返回空数组，直接返回 `ok:false` / `all_success:false`，此时按「未配置任何 Webhook」说明，别误报成功；异常返回「推送失败：<原因>」。作答以 `summary` 为准，除非 `all_success: true` 不要说「已发到群」。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `content` | string | 是 | 推送正文（Markdown），trim 后把字面 `\\n`/`\\r\\n` 还原为真实换行；为空拒绝；须来自上游工具返回或用户原文，禁止自造；表格会被转成列表 |
| `user_consent_phrase` | string | 是 | 从用户原话摘录的推送意图短语，必填、非空、≤100 字；超 100 字返回「疑似编造」；实现不做关键词匹配，禁止编造整段话 |

## 步骤
1. 确认是「立即推送」而非查询或定时需求；内容未拿到时先用相应只读工具查询，或取用户原文。
2. 从用户原话摘出 ≤100 字短语填 `user_consent_phrase`，`content` 只放已存在的结果。
3. 调用 `send_wecom_message`，看 `all_success`：true 才告诉用户已推送到全部机器人。
4. false 时如实说明部分机器人失败或未配置 Webhook，不要换参数反复重发（副作用工具失败不重试）。
5. 表格类内容预期显示为列表，不要声称企微能渲染表格。

## 注意事项
- 副作用工具（`SIDE_EFFECT_TOOLS`），权限码 `webhook:edit`；agent-loop 强制串行执行，且列入不重试名单，重复调用会造成重复推送。
- 实现内部不二次校验权限，权限由工具可见性过滤与 agent-loop 的 `checkToolPermission` 把关。
- 用户同意按语义意图判断：不要因原话没出现「推送」就编造短语，也不要把「查一下有没有」当推送意图。
- 企微 markdown 不支持表格，工具只做表格转列表与换行还原，不做长度截断；过长正文需自行精简。
- `content` 里不要带密钥等敏感信息：工具没有脱敏逻辑，会原样发到群。', '{"type":"object","required":["content","user_consent_phrase"],"properties":{"content":{"type":"string","description":"推送内容（Markdown），须来自上游工具返回或用户原文"},"user_consent_phrase":{"type":"string","description":"从用户原话中摘录、能体现推送意图的短语，禁止编造"}}}', '["webhook:edit"]', 1, 0),
  ('translate', '调用 MyMemory 免费接口把不超过 500 字符的短文本译成指定语言（无需 API Key）。「这句报错什么意思」「把标题译成英文」时用；超 500 字符需自行分段，本地文档用 `query_knowledge`，最新事实用 `web_search`。`text` 必填，`target` 默认 `zh-CN`、`source` 默认 `auto`；超时 10 秒，命中日限额返回失败。', 'read', '["translate"]', '# translate

调用 MyMemory 免费公开接口做 ≤500 字符短文本互译（无需 API Key），适合把报错信息、标题、接口返回的英文短句快速看懂。

## 何时使用
- 「connection reset by peer 是什么意思」「这句报错怎么翻」；
- 「把「服务已启动」翻成英文」「把这个标题译成中文」；
- 接口返回的英文片段需要即时理解。

## 何时不用
- 超过 500 字符的长文/整篇文档不要一次塞进 `text`：工具直接拒绝，需自行切分后多次调用；取项目文件片段用 `read_project_file`；
- 查本地 `docs/` 文档、知识库用 `query_knowledge`、`query_knowledge_docs`；查最新事实/新闻用 `web_search`；
- 不需要机器翻译的中文问答直接作答；查缓存/配置用 `query_cache`、`query_cache` 的 `table=hp_env_config`，本工具不读写缓存。

## 用法
`text` 去首尾空白后为空返回「缺少待翻译内容（text）」，超过 500 字符返回「单次翻译上限 500 字符，当前 N 字，请分段」（按 trim 后字符数，不是字节）。`target` 空串或省略回退 `zh-CN`；`source` 省略回退 `auto`，但 `auto` 不会真传给 MyMemory——实现按「含中文字符则 `zh-CN`，否则 `en`」做简易判定，故 `source_lang` 只会是 `zh-CN`/`en` 或显式给的语言码；`source`/`target` 无枚举校验，任意字符串原样拼进 `langpair`（`source|target`）。请求 `https://api.mymemory.translated.net/get?q=<编码文本>&langpair=<编码语言对>`，超时 10 秒。接口非 2xx 返回「翻译接口返回 <状态码>，请稍后重试」；网络异常返回「翻译失败：<原因>」；`responseData.translatedText` 为空返回「翻译无结果：<responseDetails>」；译文里出现 `MYMEMORY WARNING`、`QUERY LENGTH LIMIT`、`USAGE LIMIT` 说明触发日限额，返回 `ok:false` 的「翻译接口提示：<译文>」，要如实告知而非当译文。成功 `data` 含 `source_lang`、`target_lang`、`original`、`translated`，`summary` 为「【源 → 目标】译文」；作答用 `translated`，不要自己重写或补造。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `text` | string | 是 | 待翻译文本，trim 后 ≤500 字符；为空或超限直接拒绝；上限按字符数计，不按字节 |
| `source` | string | 否 | 源语言码，默认 `auto`；`auto` 会被实现改为含中文→`zh-CN`、否则→`en`；无枚举校验，可显式传其它语言码 |
| `target` | string | 否 | 目标语言码，默认 `zh-CN`（译成英文传 `en`）；空串回退默认值，无枚举校验 |

## 步骤
1. 确认文本 ≤500 字符；长文本先切成 ≤500 的片段，逐段调用并按顺序拼接。
2. 只填 `text` 默认译成简体中文；要译成英文传 `target: en`，原文非中英时显式传 `source`。
3. 调用 `translate`，`ok:true` 时用 `translated` 作答并可按 `summary` 说明语言方向。
4. 命中限额提示或超时/接口错误时，原样转述错误并建议稍后重试或缩短文本，不要凭模型知识自行翻译顶替。
5. 多段翻译逐段核对 `original` 与 `translated` 对应，别把不同片段的译文串错。

## 注意事项
- 只读工具，权限码 `cache:view`，但实现不读写任何缓存；走外部免费接口，有日限额，10 秒无响应即失败。
- 500 字符是硬上限，工具不自动分段；`text` 会被 trim，含首尾空格的内容会被去掉。
- `source: auto` 只是「是否含中文字符」的二选一判断，不是真实语种识别；日/韩/法文等会误判为 `en`，需显式指定 `source`。
- 译文可能包含接口限额警告，命中时工具返回 `ok:false`，不要把警告当译文展示。
- 语言码无白名单校验，写错会由接口返回无结果，如实反馈。', '{"type":"object","required":["text"],"properties":{"text":{"type":"string","description":"待翻译内容（≤500 字符）"},"source":{"type":"string","description":"源语言代码，默认 auto（自动识别）"},"target":{"type":"string","description":"目标语言代码，默认 zh-CN（英文填 en）"}}}', '["cache:view"]', 1, 0),
  ('trigger_script', '执行 `scripts/` 下的 `.sh` 脚本取数，只回文本、不生成图片（返回数据带图片地址时照常展示），不传 `script_name` 返回清单。「今天天气怎么样 / 今天有新股上市吗」时用（新股走 `ipo_calendar.sh`）；A 股收盘复盘走 `a_share_close.sh`，说明书已给出脚本名时直接执行、不用先取清单；只列清单用 `list_scripts`，定时需求用 `create_rule`。执行需 `user_consent_phrase` 与 `trigger:*:edit`。', 'action', '["trigger_script"]', '# trigger_script

执行 `scripts/` 与 `scripts/tools/` 下的 `.sh` 脚本取数，是脚本执行与取数的唯一入口；不传 `script_name` 时只读返回清单。

## 何时使用
- 「现在跑一下生日提醒脚本」「今天天气怎么样 / 微博热搜有什么 / 今日汇率」；
- 需要脚本取数后用正常文字内容作答（工具只回显数据文本、不生成图片；其中带图片地址要用 Markdown 展示）；
- 不确定有哪些脚本可跑时先取清单。
- 要当日 A 股收盘数据 / 收盘复盘 → `script_name: a_share_close.sh`，用返回的快照生成复盘正文（不推送企微，正文超字符限制）；快照已含指数 / 市场宽度 / 个股三榜 / 板块榜，一次取数即可，同类数据源不重复跑相似脚本。
- 要今日新股申购 / 公布中签 / 上市名单 → `script_name: ipo_calendar.sh`，stdout 即播报正文；无事件时 stdout 为空，答「今日无新股事件」，别当失败。

## 何时不用
- 纯查询用 `query_cache` 的 `table=hp_env_config`、`query_logs`、`query_cache` 的 `table=hp_custom_rules` 等只读工具；
- 只列清单也可用 `list_scripts`（来自 hp_trigger_scripts，带 `can_execute` 标记，与扫描文件系统的清单来源不同）；
- 说明书「何时使用」已给出脚本名时直接执行，不做能力探测式清单查询；答案不需要页面入口时不调用 `query_pages`；
- 看脚本源码用 `read_project_file` 配 `query_project_map`；
- 定时执行用 `create_rule`，推送用 `send_wecom_message`，改配置用 `update_config`，等待确认用 `request_approval`。

## 用法
清单模式：`script_name` 为空时扫描 `scripts` 与 `scripts/tools`，只列字母数字下划线加 `.sh` 的文件，返回 `{ scripts, total }`，不需要同意短语与编辑权限。执行模式：`script_name` 须匹配 `^[a-z0-9_]+\\.sh$`（不含路径），否则拒绝；`user_consent_phrase` 走 `checkConsent`：非空、≤100 字、不做关键词匹配，必须摘录原话。随后在 `scripts/` 或 `scripts/tools/` 定位文件，找不到返回「脚本不存在」；执行前还需 `trigger:*:edit` 或 `skill-map:edit` 权限，缺权限返回「当前用户无权限执行脚本」。`args` 只取前 8 项，每项截到 4096 字符并去掉 `\\0`，非字符串转空串。`scripts/tools/` 脚本统一注入 `CARD_OUTPUT_MODE=data`：跳过 PNG 渲染，只回显取数文本（未接入原始数据的脚本从卡片文字里抽内容），不写图片文件、不入库 hp_card_images；stdout 尾部回显 8000 字符。其它脚本走 `runScript`，30 秒超时；`a_share_close.sh` 例外：180 秒超时、stdout 回显尾部 12000 字符，`tencent_hot.sh` 放开图片地址后全量榜单较长，回显尾部放宽到 16000 字符。执行（含失败）写 hp_trigger_runs，`triggerSource: ai`。`data` 含 `script`、`stdout`/`stderr`（工具脚本 stdout 尾部 8000 字符，`a_share_close.sh` 为 12000、`tencent_hot.sh` 为 16000）；作答把 stdout 整理成正常文字内容，不生成图片、不凭空承诺图片；stdout 带图片地址时用 Markdown 图片语法展示。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `args` | array | 否 | 脚本位置参数（字符串数组），最多 8 项，实现只取前 8；每项截到 4096 字符并去掉 `\\0`，非字符串转空串；无入参时省略 |
| `script_name` | string | 否 | 脚本文件名（不含路径），执行时实现强制要求且须匹配 `^[a-z0-9_]+\\.sh$`；不传/为空走清单模式；实现不做 trim |
| `user_consent_phrase` | string | 否 | 执行时实现强制要求：摘录原话的执行意图短语，非空、≤100 字、禁止编造；清单模式不需要 |

## 步骤
1. 「何时使用」已给出脚本名（收盘复盘 / 新股日历等）就直接执行；只有没给脚本名、确实不确定时，才不传 `script_name` 取清单或用 `list_scripts`。
2. 确认用户明确要执行/取数，从其原话摘 ≤100 字短语填 `user_consent_phrase`。
3. 传 `script_name`（必要时带 `args`）调用；工具依次校验文件名、同意短语、脚本存在、编辑权限。
4. 把 `stdout` 的数据整理成正常文字内容作答，别当完整日志、也不凭空编造图片；有图片地址就照常展示。
5. 失败兜底：脚本不存在→取清单换名；无权限→提示 `trigger:*:edit` 或 `skill-map:edit`；执行异常→如实转述，不重试。

## 注意事项
- 副作用工具，Schema 权限码 `trigger:view` 只决定可见性；执行另需 `trigger:*:edit` 或 `skill-map:edit`。
- 工具脚本强制文本模式：不渲染 PNG、不入库 `hp_card_images`、不生成新图片；库里已有的 `image_url` 会随数据文本返回，必须按 Markdown 图片语法展示。
- `ipo_calendar.sh` 在文本模式下只回显正文、不推送企微；每日 09:10 定时播报由 `create_rule` 的规则负责，别在对话里重复调 `send_wecom_message`。', '{"type":"object","properties":{"script_name":{"type":"string","description":"脚本名（不含路径），如 birthday_reminder.sh / weather_card_gen.sh；不传则返回可用脚本清单"},"user_consent_phrase":{"type":"string","description":"执行时必填：从用户原话中摘录、能体现执行意图的短语，禁止编造"},"args":{"type":"array","items":{"type":"string"},"maxItems":8,"description":"可选：脚本位置参数，仅当脚本需要入参时传（如二维码内容、图表 JSON）"}}}', '["trigger:view"]', 1, 0),
  ('update_api_item_doc', '把审批通过的 Markdown 说明写回 `hp_api_items.doc_markdown`。为接口补说明走审批时用；查 `item_key` 用 `list_apis`。`item_key`、`doc_markdown` 必填，首字符须为 `#`、≤65536 字节；属 `MUTATION_TOOLS`，须超管通过后执行，需 `api-management:edit`。', 'mutation', '["update_api_item_doc"]', '# update_api_item_doc

把审批通过的 Markdown 说明写回 `hp_api_items.doc_markdown`，只更新文档列与 `updated_at`；用于给接口补使用说明。

## 何时使用
- 为接口管理里已存在的条目撰写/更新使用说明，且走人工审批链路；
- 管理员在「AI 审批」页通过后由系统写库，AI 侧通过 `request_approval` 或严格模式提交申请。

## 何时不用
- 拿 `item_key` 用 `list_apis`（只列 enabled）；查分类用 `query_cache` 的 `table=hp_api_categories`，查返回示例用 `query_cache` 的 `table=hp_external_batch`；
- 改配置用 `update_config`，改规则用 `manage_rule`，写技能说明书用 `manage_skill_docs` 的 `action=create`；
- 本工具不能新增接口条目，也不能改 `name`/`method`/`path`，只写 `doc_markdown`；
- 凭猜测的 `item_key` 不要调，先查后写。

## 用法
需 `api-management:edit` 权限，否则返回「当前用户没有接口管理编辑权限」。`item_key`、`doc_markdown` 都 trim：为空分别报错；`doc_markdown` 首字符必须是 `#`（只查首字符），否则返回「必须以 Markdown 标题（#）开头」；按 UTF-8 算字节数，超 65536 返回「超过 65536 字节上限」。校验后执行 `UPDATE hp_api_items SET doc_markdown = ?, updated_at = ? WHERE item_key = ?`；影响行数 0 返回「API 条目不存在」，成功 `data` 为 `{ item_key, bytes }`。审批链路：本工具在 `MUTATION_TOOLS`、`SIDE_EFFECT_TOOLS` 里，严格模式由 agent-loop 自动建单不当场执行；也可 `request_approval` 提交（`tool: update_api_item_doc`）；仅超级管理员可通过，`executeApproval` 用审批人自身权限复核 `api-management:edit` 并带 `viaApproval: true` 调用，结果 `executed`/`failed` 回写发起人会话。AI 不应绕过审批直接写库。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `reason` | string | 否 | 申请理由；实现完全不读取，不写入 `hp_api_items`；严格模式自动建单时 agent-loop 会把它用作审批单理由 |
| `summary` | string | 否 | 一句话摘要；实现完全不读取，不写入 `hp_api_items`，不影响返回值 |
| `item_key` | string | 是 | 接口条目键，trim 后不能为空；须来自 `list_apis`，不可猜测；库里不存在返回「API 条目不存在」 |
| `doc_markdown` | string | 是 | 完整 Markdown 说明，trim 后非空、首字符须为 `#`、UTF-8 ≤65536 字节；只有它与 `updated_at` 落库 |

## 步骤
1. 用 `list_apis` 查出目标 `item_key`，确认条目存在且启用。
2. 撰写完整说明，首行写 `#` 标题，控制在 64KB 内。
3. 通过 `request_approval` 提交 `tool: update_api_item_doc` 与 `args`（含 `item_key`/`doc_markdown`，可附 `reason`/`summary`），或由严格模式建单。
4. 告知审批单 ID 与待更新内容，明确尚未写库；等超级管理员通过。
5. 通过后按返回 `item_key`、`bytes` 报告；`ok:false` 按错误区分原因，别声称已更新。

## 注意事项
- 写库工具（mutation），权限码 `api-management:edit`；`SIDE_EFFECT_TOOLS` 之一，串行执行、失败不重试。
- 落库字段只有 `doc_markdown` 与 `updated_at`，`reason`、`summary` 都不写入。
- `item_key` 猜错不会新建条目，只返回「API 条目不存在」；务必先 `list_apis`。', '{"type":"object","required":["item_key","doc_markdown"],"properties":{"reason":{"type":"string","description":"申请理由，便于审批列表阅读；不会写入数据库"},"summary":{"type":"string","description":"一句话摘要，便于审批列表阅读；不会写入数据库"},"item_key":{"type":"string","description":"API 条目 item_key，必须来自 list_apis，不可猜测"},"doc_markdown":{"type":"string","description":"完整的 Markdown 使用说明，必填，首行必须是 # 标题"}}}', '["api-management:edit"]', 1, 0),
  ('update_config', '修改 `hp_env_config` 中已存在的键（同 Web「系统配置」页）。「把企微机器人地址换一下」时用；只读查键名用 `query_cache` 的 `table=hp_env_config`。`key`、`value` 必填，新增键与值无变化会被拒；敏感键（`KEY` / `SECRET` / `TOKEN` / `PASSWORD` / `WEBHOOK` / `DSN`）只回显脱敏值，写库后立即生效。', 'mutation', '["update_config"]', '# update_config

修改 `hp_env_config`（Web「系统配置」页维护的运行时配置唯一真源）中已存在的某个键，典型场景是「把企微机器人地址换一下」「高德 Key 换成 xxx」「关掉某个开关」。写库后立即生效，无需重启 Web 服务。

## 何时使用
- 用户明确要改某个配置值，且该键已在 `hp_env_config` 里存在；
- 需要清空某配置时把 `value` 传空串；
- 改完说明「写入数据库后立即生效」，巡检 / 调度类键在下一轮循环（60 秒内）刷新。

## 何时不用
- 只读查看配置用 `query_cache` 的 `table=hp_env_config`（敏感键脱敏）；不确定键名先用它查；
- 想新增一个键一律拒绝，错误里会列出现有键的前 20 个；不是本工具能力；
- 改定时规则用 `create_rule`/`manage_rule`，改 Webhook 机器人列表用 `manage_webhook`，改接口文档用 `update_api_item_doc`，改权限用 `manage_rbac`；
- `web/.env` 只保留 `DB_*` 引导连接，本工具不写 `.env`、不需要重启服务。

## 用法
`key`、`value` 都 trim：`key` 为空返回「key 不能为空：先用 query_cache 查看可修改的配置键」，不匹配 `^[A-Za-z0-9_]+$` 返回「key 只能包含字母数字下划线」（允许小写与数字）。随后 `readEnvConfigMap()` 读 `hp_env_config`：`key` 不在其中返回「配置里不存在键 X，不允许新增。现有键（前 20 个）：…」；新值与当前值完全相同返回「X 的新值与当前值相同，无需修改」，不写入。写入用 `upsertEnvConfig({ [key]: value })` 直接写库、值原样保存，不需要为 shell source 补引号。键名命中 `/KEY|SECRET|TOKEN|PASSWORD|WEBHOOK|DSN/i` 视为敏感，`before`/`after` 用 `****` 或「前 4 位 + **** + 后 2 位」脱敏，空值显示「（空）」，不回显密钥原文。返回 `data` 含 `key`、`changed: true`、`before`、`after`、`sensitive`、`restart_hint`（内容为「配置写入 hp_env_config 后立即生效；巡检/调度类键在下一轮循环（60 秒内）刷新」）。作答按脱敏值说明改动并转述生效时机，不要让用户去重启服务。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `key` | string | 是 | 配置键名，trim 后须匹配 `^[A-Za-z0-9_]+$`；必须已存在于 `hp_env_config`，不存在即拒绝新增；先用 `query_cache` 的 `table=hp_env_config` 确认 |
| `value` | string | 是 | 新值，trim 后原样写库；传空串表示清空该配置；与当前值相同会被拒绝 |

## 步骤
1. 先用 `query_cache` 的 `table=hp_env_config`（可带 `keyword`）确认键名存在、看清当前值是否脱敏。
2. 填 `key`、`value` 调用 `update_config`；敏感值不要在对话里复述原文。
3. `ok:true` 时按 `before`/`after`（可能已脱敏）与 `sensitive` 说明改了什么，并转述「立即生效 / 调度键下一轮循环刷新」。
4. `ok:false` 时：键不存在→改查 `query_cache` 的 `table=hp_env_config` 拿正确键名，不要新增；值相同→说明无需修改；字符非法→换成字母数字下划线。

## 注意事项
- 写库工具（mutation），权限码 `config:edit`；在 `MUTATION_TOOLS` 里，严格模式自动建审批单不当场写；也是 `SIDE_EFFECT_TOOLS`，串行不重试。
- 只允许改已存在的键；`validateEnv` 已挡住新增，别承诺能加键。
- 改的是 `hp_env_config` 而非 `.env` 文件；`AI_PERSONA` 等多行正文也是普通配置项，配置写错会影响运行时行为。
- `value` 会被 trim，前后空格会丢失；值原样入库，不要自己再叠引号。
- 敏感判定是键名子串匹配，比 `query_cache` 的 `table=hp_env_config` 的边界正则更宽松，命中即脱敏。', '{"type":"object","required":["key","value"],"properties":{"key":{"type":"string","description":"配置键名（大写下划线，如 AMAP_KEY）；先用 query_cache 确认"},"value":{"type":"string","description":"要写入的值；传空串表示清空该配置"}}}', '["config:edit"]', 1, 0),
  ('web_search', '调用智谱 `/web_search` 联网检索返回标题 / 链接 / 摘要。时效性或本地知识不足时用；站内数据用 `query_logs` / `query_cache`，本地文档用 `query_knowledge`。`query` 必填，`engine` 用智谱官方枚举 `search_std`、`search_pro` 等，其余静默回退 `search_std`；失败不重试。', 'read', '["web_search"]', '# web_search

调用智谱 `/web_search` 做联网检索，返回精简后的标题/链接/媒体/发布日期/摘要，供回答新闻、行情、最新动态等时效性问题。

## 何时使用
- 「今天 A 股大盘怎么样」「GPT-5 发布会有什么新东西」等强时效性问题；
- 问某事件背景、最新价格/版本/公告，需要外部信源；
- 「搜一下/查一下」明确指向互联网信息而非站内数据。

## 何时不用
- 站内数据用 `query_logs`、`query_cache` 的 `table=hp_custom_rules`、`query_cache`、`query_cache` 的 `table=hp_env_config`；
- 本地 `docs/` 文档用 `query_knowledge`、`query_knowledge_docs`，项目源码用 `read_project_file`；
- 工作日/节假日用 `query_workday`，IP 用 `query_ip`，翻译用 `translate`；

## 用法
`query` trim 后为空返回「query 不能为空」。`engine` 经 `normalizeEngine`：trim 转小写后只接受智谱官方枚举 `search_std`、`search_pro`、`search_pro_sogou`、`search_pro_quark`，其余静默回退 `search_std`，不报错。`count` 非数字取 5，数字则 `Math.max(1, Math.min(10, Math.floor(n)))`。`recency` 为非 `noLimit` 的字符串时原样写入 `search_recency_filter`（不校验枚举），否则不下发。请求体固定 `search_engine`、`search_query`、`count`、`content_size: medium`；缺失智谱 /api/paas/v4 配置组或 API Key 时返回对应提示，上游非 2xx 返回「智谱搜索失败：<状态码>」。结果取 `search_result` 前 `count` 条，映射 `title`、`link`、`media`、`publish_date`、`snippet`（截 500 字符加 `…`）；`data` 含 `engine`、`query`、`intents`、`results`。作答只依据 `results` 并附链接。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `count` | number | 否 | 默认 5；`Math.floor` 后夹到 1~10，0 或负数变 1；结果再按此值截断 |
| `query` | string | 是 | 检索关键词或自然语言问题，trim 后不能为空 |
| `engine` | string | 否 | Schema 枚举 `search_std`/`search_pro`/`search_pro_sogou`/`search_pro_quark`；实现按官方枚举生效，其余静默回退 `search_std`；默认 `search_std` |
| `recency` | string | 否 | Schema 枚举 `oneDay`/`oneWeek`/`oneMonth`/`oneYear`/`noLimit`，默认 `noLimit`（不下发过滤）；实现不校验枚举，非 `noLimit` 原样透传 |

## 步骤
1. 确认是时效性/外部信息需求。
2. 组织 `query`；「今天/最新」带 `recency: oneDay`/`oneWeek`，高质量传 `engine: search_pro`。
3. 检查 `ok` 与 `results`，只引用 `title`/`link`/`snippet`。
4. `ok:false` 时：缺 Key→提示补全模型配置；上游报错→稍后重试或缩小查询。

## 注意事项
- 只读，权限码 `ai-web-search:view`；列入 `NO_RETRY_TOOLS`，失败不重试，避免重复计费。
- 夸克 / 搜狗渠道为智谱官方枚举，按次单独计费且需资源包；失败时别承诺已用到该渠道。
- `snippet` 最多 500 字符，`content_size` 固定 `medium`。', '{"type":"object","required":["query"],"properties":{"count":{"type":"number","description":"返回条数，默认 5，最大 10"},"query":{"type":"string","description":"检索关键词或自然语言问题"},"engine":{"enum":["search_std","search_pro","search_pro_sogou","search_pro_quark"],"type":"string","description":"检索引擎，默认 search_std，search_pro 质量更高，search_pro_quark 和 search_pro_sogou 为特定渠道。"},"recency":{"enum":["oneDay","oneWeek","oneMonth","oneYear","noLimit"],"type":"string","description":"时效过滤，默认 noLimit；问\\"今天/最新\\"类问题建议传 oneDay 或 oneWeek"}}}', '["ai-web-search:view"]', 1, 0);

-- manage_greetings：工具注册表有它但技能表漏登记，补一条完整说明书（INSERT IGNORE 幂等）
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `tools`, `content`, `parameters`, `required_permissions`, `enabled`, `is_system`) VALUES
  ('manage_greetings', '写入「节日祝福语」库：`upsert` / `create` / `update` / `delete`，单条或 `items` 批量改分组、名称与正文。「更新立春祝福语」时用；只读清单用 `query_cache` 的 `table=hp_greetings`。需 `greetings:edit` 权限与 `user_consent_phrase`（原话摘录、≤100 字），`items` 最多 50 条。', 'mutation', '["manage_greetings"]', '# manage_greetings

写入「节日祝福语」库：`upsert` / `create` / `update` / `delete`，单条或 `items` 批量改分组、名称与正文。

## 何时使用
- 「更新立春祝福语」「新增一条生日模板」「删掉春节祝福语」这类明确的内容编辑需求。
- 一次要改 / 加多组多条数据时传 `items`。

## 何时不用
- 只读清单、按名称或正文搜索 → `query_cache` 的 `table=hp_greetings`；查三餐寄语用 `query_cache` 的 `table=hp_reminder_quotes`。
- 改消息模板去 Web「消息模板」页；改提醒规则用 `create_rule` / `manage_rule`。
- 用户明确要求审批 → `request_approval`，不要直接写库。

## 用法
- `action` 默认 `upsert`（有则改、无则加），只接受 `upsert` / `create` / `update` / `delete`。
- 单条时直接传 `group` / `name` / `content` / `id`；批量时传 `items` 数组（最多 50 条），元素字段同单条，缺省字段继承顶层（多条时只共享 `group`）。
- 命名型分组 `id` 为 `<group>::<name>`，`birthday` 为 `birthday::<index>` 且 `name` 为空串；`id` 可代替 `group` + `name` 定位。
- `group` 必须是 5 个已登记分组之一；`new_group` / `new_name` 用于改组改名；`delete` 不传 `content`。
- 演算只在内存进行，任一条失败整批不写；全部成功后事务内整表写回 `hp_greetings` 并重建索引。
- `content` 保留换行与 Markdown，单条上限 64KB；`name` 上限 100 字符且不能含 `::`。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `action` | string | 否 | 默认 `upsert`；可选 `create` / `update` / `delete` |
| `items` | array | 否 | 批量条目（最多 50 条），元素字段同下列单条参数，缺省字段继承顶层（多条时只共享 `group`） |
| `group` | string | 否 | 5 个已登记分组之一，如 `solar_terms` / `birthday`；`items` 元素未给 group 时作为公共分组 |
| `name` | string | 否 | 命名型分组必填（或给 `id`），`birthday` 分组不用 |
| `content` | string | 否 | 新正文，可含换行与 Markdown；`delete` 时不传 |
| `id` | string | 否 | `query_cache` 的 `table=hp_greetings` 返回的条目 id，可代替 `group` + `name` |
| `new_name` | string | 否 | 改名后的名称 |
| `new_group` | string | 否 | 改组后的分组 |
| `user_consent_phrase` | string | 是 | 用户原话摘录，≤100 字，禁止编造 |

## 步骤
1. 先用 `query_cache` 的 `table=hp_greetings` 查到目标条目的 `id` / `group` / `name`，避免新建出重复条目。
2. 组织 `action` 与单条参数或 `items`，摘录用户原话填 `user_consent_phrase`。
3. 工具先校验 `greetings:edit` 权限与 consent，再整批演算，全部成功才写库。
4. 按返回的 `changes`（新建 / 更新 / 删除条数）与 `total` 作答。

## 注意事项
- 写动作列在 `SIDE_EFFECT_TOOLS`（串行、失败不重试），但刻意不在 `MUTATION_TOOLS`：等价于 Web 页保存，严格模式不当场建审批单。
- `birthday` 是模板池，`update` / `delete` 必须用 `id` 指定；命名型分组改名后不能与已有条目重名。
- 整表写回，一次 `items` 最多 50 条；`total` 是写库后全库条数，不是本次变更数。', '{"type":"object","properties":{"action":{"enum":["upsert","create","update","delete"],"type":"string","description":"写动作，默认 upsert"},"items":{"type":"array","description":"批量条目（最多 50 条），元素字段同单条参数，缺省字段继承顶层（多条时只共享 group）"},"group":{"type":"string","description":"目标分组，5 个已登记枚举之一；items 元素未给 group 时作为公共分组"},"name":{"type":"string","description":"目标名称，命名型分组必填或给 id"},"content":{"type":"string","description":"新正文，可含换行与 Markdown"},"id":{"type":"string","description":"query_cache 返回的条目 id"},"new_name":{"type":"string","description":"改名后的名称"},"new_group":{"type":"string","description":"改组后的分组"},"user_consent_phrase":{"type":"string","description":"用户原话摘录，不超过 100 字"}}}', '["greetings:edit"]', 1, 0);

-- request_approval：审批工具清单改为 {{APPROVABLE_TOOLS}} 运行时派生，清理历史行里写死的枚举
-- 兼容「补 manage_greetings 前后」两种旧清单；只命中仍带枚举的行，管理页其他改动不被覆盖
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(`description`, '（含 `manage_greetings`）', ''),
    `content` = REPLACE(
      REPLACE(`content`, '`send_wecom_message`、`trigger_script`、`manage_service`、`create_rule`、`annual_update`、`manage_rule`、`update_config`、`manage_rbac`、`manage_logs`、`manage_webhook`、`manage_knowledge`、`update_api_item_doc`、`create_skill_doc`、`manage_greetings`、`skill_store`', '{{APPROVABLE_TOOLS}}'),
      '`send_wecom_message`、`trigger_script`、`manage_service`、`create_rule`、`annual_update`、`manage_rule`、`update_config`、`manage_rbac`、`manage_logs`、`manage_webhook`、`manage_knowledge`、`update_api_item_doc`、`create_skill_doc`、`skill_store`', '{{APPROVABLE_TOOLS}}'),
    `parameters` = JSON_SET(`parameters`, '$.properties.tool.description',
      '待审批的工具名，必须是副作用工具之一：{{APPROVABLE_TOOLS}}')
WHERE `name` = 'request_approval'
  AND (JSON_EXTRACT(`parameters`, '$.properties.tool.description') LIKE '%send_wecom_message / trigger_script / manage_service%'
       OR `content` LIKE '%`send_wecom_message`、`trigger_script`、`manage_service`%');

-- manage_greetings：顶层同名字段作为 items 元素缺省值，同步存量说明书正文与参数 Schema
-- 只命中旧版文案的行，管理页人工改过的正文不被覆盖；重复执行时 REPLACE 无副作用
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(
      REPLACE(
        REPLACE(`content`,
          '- 命名型分组用 `group` + `name` 定位',
          '- 顶层同名字段是 `items` 元素的缺省值：单条时可把 `group` / `name` / `content` 写在顶层、`items` 只放差异字段；多条时只共享顶层 `group`，元素显式给了字段以元素为准（给 `id` 的元素仍由 id 反推分组）。\n- 命名型分组用 `group` + `name` 定位'),
        '| `items` | array | 否 | 批量条目（最多 50），元素字段与顶层单条参数一致；不传时用顶层 `group` / `name` / `content` 等写一条 |',
        '| `items` | array | 否 | 批量条目（最多 50），元素字段与顶层单条参数一致；元素缺省字段继承顶层（多条时只共享 `group`），不传时用顶层字段写一条 |'),
      '| `group` | string | 否 | 5 个枚举之一；给 `id` 时可省略，命名型分组与 `name` 一起定位 |',
      '| `group` | string | 否 | 5 个枚举之一；给 `id` 时可省略，命名型分组与 `name` 一起定位；`items` 元素未给 group 时作为公共分组 |'),
    `parameters` = JSON_SET(`parameters`,
      '$.properties.items.description', '批量写入条目（最多 50 条），元素字段与顶层同名单条参数一致；元素缺省字段继承顶层（多条时只共享 group），不传时用顶层字段写一条',
      '$.properties.group.description', '单条写入时的分组；给 id 时可省略；items 元素未给 group 时作为公共分组')
WHERE `name` = 'manage_greetings'
  AND `content` LIKE '%元素字段与顶层单条参数一致%';

-- trigger_script：补齐新股日历取数入口，同步存量说明书的索引与正文
-- 只命中含收盘快照旧文案且尚无新股日历的行，管理页人工改过的不覆盖；重复执行无副作用
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(`description`,
      '执行 `scripts/` 下的 `.sh` 脚本取数，只返回文本内容、不生图，不传 `script_name` 返回清单。「今天天气怎么样 / 查一下热搜」时用；只列清单用 `list_scripts`，定时需求用 `create_rule`。执行时 `script_name`、`user_consent_phrase` 必填，还需 `trigger:*:edit` 或 `skill-map:edit`。',
      '执行 `scripts/` 下的 `.sh` 脚本取数，只回文本、不生图，不传 `script_name` 返回清单。「今天天气怎么样 / 今天有新股上市吗」时用（新股走 `ipo_calendar.sh`）；只列清单用 `list_scripts`，定时需求用 `create_rule`。执行需 `user_consent_phrase` 与 `trigger:*:edit`。'),
    `content` = REPLACE(
      REPLACE(`content`,
        '- 要当日 A 股收盘数据 / 收盘复盘 → `script_name: a_share_close.sh`，用返回的快照生成复盘正文（不推送企微，正文超字符限制）。',
        '- 要当日 A 股收盘数据 / 收盘复盘 → `script_name: a_share_close.sh`，用返回的快照生成复盘正文（不推送企微，正文超字符限制）。\n- 要今日新股申购 / 公布中签 / 上市名单 → `script_name: ipo_calendar.sh`，stdout 即播报正文；无事件时 stdout 为空，答「今日无新股事件」，别当失败。'),
      '- 工具脚本强制文本模式：不渲染 PNG、不入库 `hp_card_images`、不返回 `image_url`；用户要图片时如实说明只提供文字内容。',
      '- 工具脚本强制文本模式：不渲染 PNG、不入库 `hp_card_images`、不返回 `image_url`；用户要图片时如实说明只提供文字内容。\n- `ipo_calendar.sh` 在文本模式下只回显正文、不推送企微；每日 09:10 定时播报由 `create_rule` 的规则负责，别在对话里重复调 `send_wecom_message`。')
WHERE `name` = 'trigger_script'
  AND `content` LIKE '%要当日 A 股收盘数据%'
  AND `content` NOT LIKE '%ipo_calendar.sh%';

-- 图片规则：工具不生成图片，但返回数据里带图片地址必须照常展示
-- 逐句只命中仍带旧措辞的行，管理页人工改过的其它内容不覆盖；重复执行无副作用
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(`description`,
      '只回文本、不生图，不传 `script_name` 返回清单',
      '只回文本、不生成图片（返回数据带图片地址时照常展示），不传 `script_name` 返回清单')
WHERE `name` = 'trigger_script'
  AND `description` LIKE '%只回文本、不生图%';

UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '（工具只回显数据文本，不生成图片卡片）',
      '（工具只回显数据文本、不生成图片；其中带图片地址要用 Markdown 展示）')
WHERE `name` = 'trigger_script'
  AND `content` LIKE '%（工具只回显数据文本，不生成图片卡片）%';

UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '作答把 stdout 整理成正常文字内容，不承诺图片、只按输出复述。',
      '作答把 stdout 整理成正常文字内容，不生成图片、不凭空承诺图片；stdout 带图片地址时用 Markdown 图片语法展示。')
WHERE `name` = 'trigger_script'
  AND `content` LIKE '%不承诺图片、只按输出复述%';

UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '别当完整日志、也别承诺图片。',
      '别当完整日志、也不凭空编造图片；有图片地址就照常展示。')
WHERE `name` = 'trigger_script'
  AND `content` LIKE '%也别承诺图片%';

UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '用户要图片时如实说明只提供文字内容。',
      '不主动生成图片，但 stdout / 返回数据里带图片地址时必须按 Markdown 图片语法展示。')
WHERE `name` = 'trigger_script'
  AND `content` LIKE '%用户要图片时如实说明只提供文字内容%';

-- 数据层放开 image_url 后修正说明书：库里已有的图片地址会随数据文本返回
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '不返回 `image_url`；不主动生成图片，但 stdout / 返回数据里带图片地址时必须按 Markdown 图片语法展示。',
      '不生成新图片；库里已有的 `image_url` 会随数据文本返回，必须按 Markdown 图片语法展示。')
WHERE `name` = 'trigger_script'
  AND `content` LIKE '%不返回 `image_url`；不主动生成图片%';

-- 数据层放开 image_url 后同步说明书：tencent_hot.sh 的 stdout 回显放宽到 16000 字符
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(
      REPLACE(`content`,
        'stdout 尾部回显 8000 字符。其它脚本走 `runScript`，30 秒超时；`a_share_close.sh` 例外：180 秒超时、stdout 回显尾部 12000 字符。',
        'stdout 尾部回显 8000 字符。其它脚本走 `runScript`，30 秒超时；`a_share_close.sh` 例外：180 秒超时、stdout 回显尾部 12000 字符，`tencent_hot.sh` 放开图片地址后全量榜单较长，回显尾部放宽到 16000 字符。'),
      '（工具脚本 stdout 尾部 8000 字符，`a_share_close.sh` 为 12000）',
      '（工具脚本 stdout 尾部 8000 字符，`a_share_close.sh` 为 12000、`tencent_hot.sh` 为 16000）')
WHERE `name` = 'trigger_script'
  AND `content` NOT LIKE '%`tencent_hot.sh` 为 16000%';

-- 卡片出图下线后同步规则工具说明书：output_mode 改为历史占位字段
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '| `output_mode` | string | 否 | 只有 `text`（默认）/ `card` 生效，其它值回退 `text` |',
      '| `output_mode` | string | 否 | 历史占位字段（卡片出图已下线），传 `card` 不生效，统一输出内容文本 |'),
    `parameters` = JSON_SET(`parameters`, '$.properties.output_mode.description',
      '历史占位字段：卡片出图已下线，统一输出内容文本；传 card 不生效')
WHERE `name` = 'create_rule'
  AND `parameters` -> '$.properties.output_mode.description' NOT LIKE '%卡片出图已下线%';

UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '| `output_mode` | string | 否 | `update` 可选，仅 `text` / `card`。 |',
      '| `output_mode` | string | 否 | `update` 可选，历史占位字段（卡片出图已下线）。 |'),
    `parameters` = JSON_SET(`parameters`, '$.properties.output_mode.description',
      '历史占位字段（update 时可选，卡片出图已下线）')
WHERE `name` = 'manage_rule'
  AND `parameters` -> '$.properties.output_mode.description' NOT LIKE '%卡片出图已下线%';

-- 年度更新年份口径修正：year 可显式指定，默认 12 月取次年、其余月份取当年（与 annual_update.sh 一致）
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(`description`,
      '年份取当前年。',
      '`year` 可显式指定目标年份（4 位数字），不传则 12 月取次年、其余月份取当年。'),
    `parameters` = JSON_SET(`parameters`, '$.properties.year',
      JSON_OBJECT('type', 'string', 'description', '可选目标年份（4 位数字，如 2027）；不传按 12 月取次年、其余月份取当年推导，不占 args 位置'))
WHERE `name` = 'annual_update'
  AND `parameters` -> '$.properties.year' IS NULL;

UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(
      REPLACE(
        REPLACE(`content`,
          '`annual_update` 无参数（`args` 忽略，参数取注册表，未注册报「脚本未注册」）',
          '`annual_update` 主脚本忽略 `args`（未注册报「脚本未注册」）'),
        '`autoArgs` 自动补当前年', '`autoArgs` 自动补目标年份'),
      '`autoArgs` 再补当前年与', '`autoArgs` 再补目标年份与')
WHERE `name` = 'annual_update'
  AND `content` LIKE '%当前年%';

UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '年份由 `buildFinalArgs` 取 `new Date().getFullYear()` 当前年，不会加一年；',
      '年份由 `buildFinalArgs` 的 `resolveAnnualTargetYear()` 推导：12 月取次年（为下一年准备数据），其余月份取当年，与 `scripts/annual_update.sh` 同口径；`year` 为工具级可选参数（4 位数字），显式传时覆盖推导值且不占 `args` 位置，主脚本分支把它作为唯一位置参数传入，非法值报「year 需为 4 位数字年份（如 2027）」。')
WHERE `name` = 'annual_update'
  AND `content` LIKE '%不会加一年%';

UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(
      REPLACE(`content`,
        '| `user_consent_phrase` | string | 否 | 清单模式不需要',
        '| `year` | string | 否 | 目标年份（4 位数字，如 `2027`），不传按「12 月取次年、其余月份取当年」推导；工具级参数，不占 `args` 位置 |\n| `user_consent_phrase` | string | 否 | 清单模式不需要'),
      '年份与 webhook 都不要传。', '用户明确说了年份才传 `year`，webhook 一律不要传。')
WHERE `name` = 'annual_update'
  AND `content` NOT LIKE '%`year` | string | 否 |%';

-- 节假日唯一真源改为 hp_holiday_data：holiday_config.sh 只做判断，不再本地存数据
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '节假日口径来自 `scripts/holiday_config.sh`（国务院通知 + 公司特别假，标记 2 放假、3 调休上班）',
      '节假日数据唯一真源是 `hp_holiday_data`，`scripts/holiday_config.sh` 按年从库里惰性加载（国务院通知 + 公司特别假，`is_holiday=1` 放假、`is_holiday=0` 且 `wage=1` 调休上班）')
WHERE `name` = 'query_workday'
  AND `content` LIKE '%口径来自 `scripts/holiday_config.sh`%';

UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '- 想看节假日表本身或调休规则源文件，用 `read_project_file` 读 `scripts/holiday_config.sh`（在白名单内）；',
      '- 想看节假日数据本身，用 `query_cache` 的 `target=holiday` 读 `hp_holiday_data`；`scripts/holiday_config.sh` 只剩判断函数，可用 `read_project_file` 读源码；')
WHERE `name` = 'query_workday'
  AND `content` LIKE '%节假日表本身或调休规则源文件%';

UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '`generate_holiday_config` 的 `args[0]` 是可选特别假日期，多日期用英文逗号连成一个字符串，不给则脚本自动识别春节前调休日；',
      '`generate_holiday_config` 的 `args[0]` 是可选特别假日期（`MM-DD` / `YYYY-MM-DD`，多日期用英文逗号连成一个字符串），写入 `hp_holiday_data` 而非配置文件，不给且该年尚无公司特别假时脚本自动识别春节前调休日；')
WHERE `name` = 'annual_update'
  AND `content` LIKE '%不给则脚本自动识别春节前调休日%';

UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '`generate_holiday_config` 把多日期拼成一个逗号字符串；',
      '`generate_holiday_config` 把多日期拼成一个逗号字符串（可用 `MM-DD`）；')
WHERE `name` = 'annual_update'
  AND `content` NOT LIKE '%逗号字符串（可用 `MM-DD`）%';

-- 收敛无关工具探路：明确脚本名直接执行，不列清单 / 不查页面 / 不查 IP / 不重复跑同类脚本
-- 只命中带旧版步骤 1 的行，管理页人工改过的其它内容不覆盖；重复执行无副作用
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(`description`,
      '；只列清单用 `list_scripts`，定时需求用 `create_rule`。',
      '；A 股收盘复盘走 `a_share_close.sh`，说明书已给出脚本名时直接执行、不要先取清单或查页面 / IP；只列清单用 `list_scripts`，定时需求用 `create_rule`。'),
    `content` = REPLACE(
      REPLACE(
        REPLACE(`content`,
          '1. 不确定脚本名先不传 `script_name` 取清单，或先 `list_scripts`。',
          '1. 「何时使用」已给出脚本名（收盘复盘 / 新股日历等）就直接执行；只有没给脚本名、确实不确定时，才不传 `script_name` 取清单或用 `list_scripts`。'),
        '- 要当日 A 股收盘数据 / 收盘复盘 → `script_name: a_share_close.sh`，用返回的快照生成复盘正文（不推送企微，正文超字符限制）。',
        '- 要当日 A 股收盘数据 / 收盘复盘 → `script_name: a_share_close.sh`，用返回的快照生成复盘正文（不推送企微，正文超字符限制）；快照已含指数 / 市场宽度 / 个股三榜 / 板块榜，一次取数即可，不要再跑 `stock_market.sh` 等同类脚本凑数据。'),
      '- 看脚本源码用 `read_project_file` 配 `query_project_map`；',
      '- 说明书「何时使用」已给出脚本名时直接执行，不要先取清单、查页面入口或查出口 IP 探路；答案不需要页面链接时也不要调 `query_pages`；\n- 看脚本源码用 `read_project_file` 配 `query_project_map`；')
WHERE `name` = 'trigger_script'
  AND `content` LIKE '%1. 不确定脚本名先不传%';

-- 说明书纪律泛化：去掉点名页面 / IP / 同类脚本的禁令，保留通用的「能力探测 / 重复取数」边界
-- 只命中仍带旧措辞的行，管理页人工改过的其它内容不覆盖；重复执行无副作用
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(`description`,
      '说明书已给出脚本名时直接执行、不要先取清单或查页面 / IP',
      '说明书已给出脚本名时直接执行、不用先取清单'),
    `content` = REPLACE(
      REPLACE(`content`,
        '一次取数即可，不要再跑 `stock_market.sh` 等同类脚本凑数据。',
        '一次取数即可，同类数据源不重复跑相似脚本。'),
      '说明书「何时使用」已给出脚本名时直接执行，不要先取清单、查页面入口或查出口 IP 探路；答案不需要页面链接时也不要调 `query_pages`；',
      '说明书「何时使用」已给出脚本名时直接执行，不做能力探测式清单查询；答案不需要页面入口时不调用 `query_pages`；')
WHERE `name` = 'trigger_script'
  AND `description` LIKE '%不要先取清单或查页面 / IP%';


-- 接口写能力下沉到贾维斯：同步存量说明书里「到页面操作」的旧引导（只命中旧措辞，重复执行安全）
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '- 要新增、启停接口或改接口说明 → 本工具只读，改说明用 `update_api_item_doc`，其余到「接口管理」页操作。',
      '- 要新增、启停接口 → `manage_api_items`；改接口说明 → `update_api_item_doc`；本工具只读。')
WHERE `name` = 'list_apis' AND `content` LIKE '%其余到「接口管理」页操作%';



-- ── 导航写能力下沉到贾维斯：新增 manage_navigation 说明书（INSERT IGNORE 幂等）──
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `tools`, `content`, `parameters`, `required_permissions`, `enabled`, `is_system`) VALUES
  ('manage_navigation', '审批通过后新增 / 修改 / 删除 `hp_nav_groups` 菜单分组与 `hp_nav_items` 页面入口。「把某页放回侧边栏」「改权限码 / 排序」时用；只读清单用 `query_pages`，Web 导航页只读详情。`action` / `target` / `key` 必填，须超管审批通过后执行，需 `config:edit`。', 'mutation', '["manage_navigation"]', '# manage_navigation

审批通过后维护侧边栏分组与页面注册表：写 `hp_nav_groups` / `hp_nav_items` 并失效 `navigation:` 缓存。Web「导航数据管理」页已收敛为只读详情，新增 / 修改 / 删除统一走本工具（人工审批）。

## 何时使用
- 「把运行日志页放回侧边栏」「新增一个页面入口 / 菜单分组」「改某页的权限码、排序、图标、中文名」「删掉某个隐藏页」这类导航配置变更。
- 用户接受走人工审批，愿意等超级管理员在「AI 审批」页拍板。
- 已用 `query_pages` 确认页面路由名 / 路径，或在导航详情页确认分组 key；改动只涉及允许写入的字段。

## 何时不用
- 只查页面入口、直连路径、菜单可见性 → `query_pages`；看某个分组 / 页面的完整字段 →「导航数据管理」页点「查看详情」。
- 改「语言包」里的菜单文案 → `/i18n-messages` 页成对修改 zh / en；本工具只写 `label_key` 等导航列，不写文案。
- 改 RBAC 权限码元数据本身 → `manage_rbac`；本工具只引用 `hp_permissions` 里已存在的权限码。
- 直接调用：第一道守卫就返回「必须走人工审批」，不会写库；不要试图绕过。

## 用法
- 唯一合法路径是审批执行：先用 `request_approval` 提交申请（`tool="manage_navigation"`，`args` 填完整参数，`reason` 写清用途与影响面；该工具需 `ai-approvals:edit`，同工具同参数的待审批单会复用），拿到 `approval_id` 告知用户；超级管理员在「AI 审批」页通过后，以 `viaApproval: true` 的上下文调用本工具才写库。严格模式（`AI_STRICT_SIDE_EFFECTS=true`）下增删改类工具由执行循环自动建单。
- 工具自身第二道校验：审批人权限必须含 `config:edit`，否则报「当前审批人缺少 config:edit 权限」。元数据里的 `required_permissions` 也是它，只决定工具对模型可见。
- `key` 是稳定标识：`target=group` 时填 `group_key`，`target=item` 时填 `route_name`，一律不允许通过其它字段改主键；`create` 时标识已存在报「标识已存在」，`update` 时不存在报「标识不存在」。
- `update` 以库内现有行打底，只覆盖显式传入的白名单字段，漏传不会把其它列清零；`create` 必填 `labelKey`，`target=item` 还必填 `path`（以 `/` 开头）。校验复用 `normalizeNavGroup` / `normalizeNavItem`，与 Web 编辑接口同源。
- `target=item` 显式传入 `groupKey` / `permissionCode` 时会校验存在于 `hp_nav_groups` / `hp_permissions`（`update` 未传则保留库内原值，兼容历史脏数据）；`navigation-admin` 页面禁止删除，只需隐藏请传 `inMenu: false`。
- 成功 `data` 为 `{ action, target, key }`，`summary` 说明已执行的动作；`ok:false` 按错误文案修正参数后重新提交审批，别声称已改。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `action` | string | 是 | `create` / `update` / `delete` |
| `target` | string | 是 | `group`（菜单分组）/ `item`（页面入口） |
| `key` | string | 是 | 分组 `group_key` 或页面 `route_name`，必填且不可通过其它字段改 |
| `labelKey` | string | create 必填 | 文案 i18n key，≤64 字符 |
| `path` | string | `item` 的 create 必填 | 浏览器直连路径，以 `/` 开头，≤128 字符 |
| `labelZh` | string | 否 | 中文名，≤128 字符 |
| `icon` | string | 否 | TDesign 图标名，≤32 字符 |
| `groupKey` | string | 否 | 所属分组 key，非空时必须已存在 |
| `inMenu` | boolean | 否 | 是否在侧边栏显示 |
| `sortOrder` | number | 否 | 展示顺序，夹紧到 MySQL INT 范围 |
| `permissionCode` | string | 否 | 访问所需权限码，非空时必须已存在于 `hp_permissions` |
| `superAdminOnly` | boolean | 否 | 是否仅超级管理员可见 |
| `description` | string | 否 | 页面用途说明，≤255 字符 |
| `coveredByTools` | string[] | 否 | 已覆盖该页能力的工具名，最多 20 个 |
| `enabled` | boolean | 否 | 是否启用，省略时按 true 处理（`update` 会保留库内原值） |
| `reason` | string | 否 | 申请理由；实现完全不读取，不写入导航表 |
| `summary` | string | 否 | 一句话摘要；实现完全不读取，不影响返回值 |

## 步骤
1. 用 `query_pages` 核实页面路由名 / 路径，必要时从导航详情页读分组 key 与现有字段，明确 `action` / `target` / `key`。
2. 只带需要变更的字段（白名单内的 camelCase 名称），`update` 不要重传未变更字段以免误改。
3. 通过 `request_approval` 提交 `tool: manage_navigation` 与 `args`，或由严格模式建单；`reason` 写清影响面（改权限码、菜单显隐会影响谁能看到入口）。
4. 告知审批单 ID 与待改内容，明确尚未写库；等超级管理员通过。
5. 通过后按返回的 `action` / `target` / `key` 报告；`ok:false` 按错误区分原因，别声称已更新。

## 注意事项
- 写库工具（mutation），列入 `MUTATION_TOOLS` / `SIDE_EFFECT_TOOLS`，串行执行、失败不重试。
- `navigation:` 缓存由 `saveNavGroup` / `saveNavItem` / `deleteNavGroup` / `deleteNavItem` 自动失效，前端菜单与路由规则在下一次读导航时生效。
- `permission_code` 是前端路由守卫与菜单裁剪的依据，写错可能让页面对所有人不可见；审批理由里应写明影响面。
- `label_key` 只登记文案 key，别把中文名直接塞进去；文案缺失时页面会回退显示 key 本身。
- `reason`、`summary` 都不写库；实现不读取 `action` / `target` / `key` 之外的非白名单字段。
', '{"type":"object","required":["action","target","key"],"properties":{"action":{"type":"string","enum":["create","update","delete"],"description":"新增 / 修改 / 删除"},"target":{"type":"string","enum":["group","item"],"description":"菜单分组或页面入口"},"key":{"type":"string","description":"稳定标识：分组 group_key 或页面 route_name，必填"},"labelKey":{"type":"string","description":"文案 i18n key，create 必填且 ≤64 字符"},"path":{"type":"string","description":"浏览器直连路径，target=item 的 create 必填，以 / 开头"},"labelZh":{"type":"string","description":"中文名，≤128 字符"},"icon":{"type":"string","description":"TDesign 图标名，≤32 字符"},"groupKey":{"type":"string","description":"所属分组 key，非空时必须已存在"},"inMenu":{"type":"boolean","description":"是否在侧边栏显示"},"sortOrder":{"type":"number","description":"展示顺序"},"permissionCode":{"type":"string","description":"访问所需权限码，非空时必须已存在于 hp_permissions"},"superAdminOnly":{"type":"boolean","description":"是否仅超级管理员可见"},"description":{"type":"string","description":"页面用途说明，≤255 字符"},"coveredByTools":{"type":"array","items":{"type":"string"},"description":"已覆盖该页能力的贾维斯工具名，最多 20 个"},"enabled":{"type":"boolean","description":"是否启用"},"reason":{"type":"string","description":"申请理由，便于审批列表阅读；不会写入数据库"},"summary":{"type":"string","description":"一句话摘要，便于审批列表阅读；不会写入数据库"}}}', '["config:edit"]', 1, 0);

-- 同步存量说明书里「导航只读」的旧引导（只命中旧措辞，重复执行安全）
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`,
      '- 本工具不改菜单显隐、不新增页面，也不按当前用户权限裁剪结果。',
      '- 要改菜单显隐 / 分组 / 页面注册项 → `manage_navigation`（走审批）；本工具只读，也不按当前用户权限裁剪结果。')
WHERE `name` = 'query_pages' AND `content` LIKE '%本工具不改菜单显隐、不新增页面%';

-- query_cache：库内业务表查询收敛为单一 table 路径，清理已合并工具的说明书行
DELETE FROM `hp_ai_skill_docs` WHERE `name` IN (
  'query_rbac', 'query_api_categories', 'query_message_templates', 'query_permission_requests', 'query_greetings', 'query_reminder_quotes', 'query_rules', 'query_webhooks', 'query_api_responses', 'query_config', 'query_current_user');

-- 同步存量 query_cache 说明书（只命中仍带 target 的旧版；重复执行无副作用）
UPDATE `hp_ai_skill_docs`
SET `description` = '按 `table` 查当前管理员权限可见的数据表，不传 `table` 返回表清单（含各表所需权限码）。「看看库里有哪些表 / 查某张表的数据」时用；判定今天是否上班用 `query_workday`。`keyword` 只在本页行内过滤，`limit` 默认 20、上限 200，`offset` 翻页；需 `cache:view`，只读。',
    `content` = '# query_cache

库内业务表查询唯一入口：按 `table` 读当前权限可见的数据表，典型场景是「有哪些角色」「配了哪些规则」「看看节假日数据」。本人历史会话 / 运行日志 / 项目文档 / 脚本取数等非表型数据用各自专用工具（`query_conversations` / `query_logs` / `query_knowledge` / `trigger_script`）。

## 何时使用
- 要查规则、模板、祝福语、寄语、角色权限、接口分类、Webhook、配置键值等站内数据 → 先不传 `table` 看 `available_tables`，再按 `table` 查对应表。
- 要查外部抓取批次 → `table=hp_external_batch` / `hp_external_item`；要查配置 → `table=hp_env_config`（密钥值脱敏）。
- 要查本人身份 → `table=hp_v_user_info`（只需登录态，非超管只返回本人一行）；要查系统公告 → `table=hp_announcements`（需 `messages:view`）。

## 何时不用
- 判定今天/明天是否上班、连续多日节假日与调休 → `query_workday`（走脚本，不用模型推断日期）。
- 要执行只读 SQL、看表结构 → Web「数据库管理」页；本工具只按表名取行，不接 SQL。
- 查接口地址与入参 → `list_apis`；查运行日志 → `query_logs`；查项目文档 → `query_knowledge`。

## 用法
- 两种模式：不传 `table` 返回 `available_tables`（每项含 name / type / comment / approx_rows / required_permission）、`table_count`、`permission_scope` 与 `table_usage`；传 `table` 返回行数据。
- 结果含 `table` / `table_type` / `rows` / `fetched` / `returned` / `limit` / `offset` / `has_more` / `next_offset` / `masked_columns` / `truncated_columns` / `hint`。
- `keyword` 只对当前页行的字符串值做子串过滤，不跨页；`has_more=true` 时带 `next_offset` 再调一次。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `table` | string | 否 | 清单模式返回的表名，仅字母数字下划线；不传走清单模式 |
| `keyword` | string | 否 | 本页行内子串过滤，大小写不敏感 |
| `limit` | number | 否 | 默认 20、上限 200 |
| `offset` | number | 否 | 默认 0、上限 100000，翻页用 `next_offset` |

## 步骤
1. 不确定表名时不传 `table` 调一次，按 `available_tables` 的 `name` / `comment` / `required_permission` 选表。
2. 只带 `table`（必要时加 `keyword` / `limit` / `offset`）。
3. `has_more=true` 用 `next_offset` 翻页；`hint` 有内容时按其提示处理（本人无记录 / 本页无匹配）。

## 注意事项
- 只读，需 `cache:view` 才下发；超级管理员可查全部非排除表，其他管理员按 `required_permission` 权限码逐表硬校验，未映射表需 `database:view`，`login` 表示只需登录态；按用户标识列的表非超管只暴露本人行。
- 验证码 / 会话消息 / 审批单等高敏表已从清单排除，超管也不例外；`password` / `token` / `secret` / `webhook` 等敏感列、`hp_env_config` 的密钥值一律脱敏；超长正文截断、二进制列只回字节数。
- 报错可恢复：「无权查询」给出所需权限码与当前可查表；「表不存在」列出可用表；「涉及敏感数据」不要换表名重试。',
    `parameters` = '{"type":"object","properties":{"table":{"type":"string","description":"按表名查数据：取清单模式 available_tables 里的 name，仅字母数字下划线；不传返回表清单"},"keyword":{"type":"string","description":"对当前页行的字符串值做大小写不敏感子串过滤，不跨页"},"limit":{"type":"number","description":"返回条数，默认 20、上限 200"},"offset":{"type":"number","description":"翻页偏移量，默认 0、上限 100000；has_more=true 时用 next_offset 续查"}}}'
WHERE `name` = 'query_cache' AND (`parameters` LIKE '%"target"%' OR `description` LIKE '%按 `target` 查 12 类数据%');

-- query_cache：首句口径收窄为「库内业务表」，非表型数据指向专用工具（只命中旧措辞，幂等）
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`, '站内数据查询唯一入口：按 `table` 读当前权限可见的数据表，典型场景是「有哪些角色」「配了哪些规则」「看看节假日数据」。', '库内业务表查询唯一入口：按 `table` 读当前权限可见的数据表，典型场景是「有哪些角色」「配了哪些规则」「看看节假日数据」。本人历史会话 / 运行日志 / 项目文档 / 脚本取数等非表型数据用各自专用工具（`query_conversations` / `query_logs` / `query_knowledge` / `trigger_script`）。')
WHERE `name` = 'query_cache' AND `content` LIKE '%站内数据查询唯一入口：%';

-- 其它说明书里对已合并工具的交叉引用统一改指 query_cache 的表名（只命中旧措辞，幂等）
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`query_rbac`', '`query_cache` 的 `table=hp_roles`'), 'query_rbac', 'query_cache'),
    `content` = REPLACE(REPLACE(`content`, '`query_rbac`', '`query_cache` 的 `table=hp_roles`'), 'query_rbac', 'query_cache'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`query_rbac`', '`query_cache` 的 `table=hp_roles`'), 'query_rbac', 'query_cache')
WHERE `name` <> 'query_cache' AND (`description` LIKE '%query_rbac%' OR `content` LIKE '%query_rbac%' OR `parameters` LIKE '%query_rbac%');
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`query_api_categories`', '`query_cache` 的 `table=hp_api_categories`'), 'query_api_categories', 'query_cache'),
    `content` = REPLACE(REPLACE(`content`, '`query_api_categories`', '`query_cache` 的 `table=hp_api_categories`'), 'query_api_categories', 'query_cache'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`query_api_categories`', '`query_cache` 的 `table=hp_api_categories`'), 'query_api_categories', 'query_cache')
WHERE `name` <> 'query_cache' AND (`description` LIKE '%query_api_categories%' OR `content` LIKE '%query_api_categories%' OR `parameters` LIKE '%query_api_categories%');
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`query_message_templates`', '`query_cache` 的 `table=hp_message_templates`'), 'query_message_templates', 'query_cache'),
    `content` = REPLACE(REPLACE(`content`, '`query_message_templates`', '`query_cache` 的 `table=hp_message_templates`'), 'query_message_templates', 'query_cache'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`query_message_templates`', '`query_cache` 的 `table=hp_message_templates`'), 'query_message_templates', 'query_cache')
WHERE `name` <> 'query_cache' AND (`description` LIKE '%query_message_templates%' OR `content` LIKE '%query_message_templates%' OR `parameters` LIKE '%query_message_templates%');
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`query_permission_requests`', '`query_cache` 的 `table=hp_permission_requests`'), 'query_permission_requests', 'query_cache'),
    `content` = REPLACE(REPLACE(`content`, '`query_permission_requests`', '`query_cache` 的 `table=hp_permission_requests`'), 'query_permission_requests', 'query_cache'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`query_permission_requests`', '`query_cache` 的 `table=hp_permission_requests`'), 'query_permission_requests', 'query_cache')
WHERE `name` <> 'query_cache' AND (`description` LIKE '%query_permission_requests%' OR `content` LIKE '%query_permission_requests%' OR `parameters` LIKE '%query_permission_requests%');
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`query_greetings`', '`query_cache` 的 `table=hp_greetings`'), 'query_greetings', 'query_cache'),
    `content` = REPLACE(REPLACE(`content`, '`query_greetings`', '`query_cache` 的 `table=hp_greetings`'), 'query_greetings', 'query_cache'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`query_greetings`', '`query_cache` 的 `table=hp_greetings`'), 'query_greetings', 'query_cache')
WHERE `name` <> 'query_cache' AND (`description` LIKE '%query_greetings%' OR `content` LIKE '%query_greetings%' OR `parameters` LIKE '%query_greetings%');
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`query_reminder_quotes`', '`query_cache` 的 `table=hp_reminder_quotes`'), 'query_reminder_quotes', 'query_cache'),
    `content` = REPLACE(REPLACE(`content`, '`query_reminder_quotes`', '`query_cache` 的 `table=hp_reminder_quotes`'), 'query_reminder_quotes', 'query_cache'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`query_reminder_quotes`', '`query_cache` 的 `table=hp_reminder_quotes`'), 'query_reminder_quotes', 'query_cache')
WHERE `name` <> 'query_cache' AND (`description` LIKE '%query_reminder_quotes%' OR `content` LIKE '%query_reminder_quotes%' OR `parameters` LIKE '%query_reminder_quotes%');
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`query_rules`', '`query_cache` 的 `table=hp_custom_rules`'), 'query_rules', 'query_cache'),
    `content` = REPLACE(REPLACE(`content`, '`query_rules`', '`query_cache` 的 `table=hp_custom_rules`'), 'query_rules', 'query_cache'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`query_rules`', '`query_cache` 的 `table=hp_custom_rules`'), 'query_rules', 'query_cache')
WHERE `name` <> 'query_cache' AND (`description` LIKE '%query_rules%' OR `content` LIKE '%query_rules%' OR `parameters` LIKE '%query_rules%');
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`query_webhooks`', '`query_cache` 的 `table=hp_webhooks`'), 'query_webhooks', 'query_cache'),
    `content` = REPLACE(REPLACE(`content`, '`query_webhooks`', '`query_cache` 的 `table=hp_webhooks`'), 'query_webhooks', 'query_cache'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`query_webhooks`', '`query_cache` 的 `table=hp_webhooks`'), 'query_webhooks', 'query_cache')
WHERE `name` <> 'query_cache' AND (`description` LIKE '%query_webhooks%' OR `content` LIKE '%query_webhooks%' OR `parameters` LIKE '%query_webhooks%');
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`query_api_responses`', '`query_cache` 的 `table=hp_external_batch`'), 'query_api_responses', 'query_cache'),
    `content` = REPLACE(REPLACE(`content`, '`query_api_responses`', '`query_cache` 的 `table=hp_external_batch`'), 'query_api_responses', 'query_cache'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`query_api_responses`', '`query_cache` 的 `table=hp_external_batch`'), 'query_api_responses', 'query_cache')
WHERE `name` <> 'query_cache' AND (`description` LIKE '%query_api_responses%' OR `content` LIKE '%query_api_responses%' OR `parameters` LIKE '%query_api_responses%');
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`query_config`', '`query_cache` 的 `table=hp_env_config`'), 'query_config', 'query_cache'),
    `content` = REPLACE(REPLACE(`content`, '`query_config`', '`query_cache` 的 `table=hp_env_config`'), 'query_config', 'query_cache'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`query_config`', '`query_cache` 的 `table=hp_env_config`'), 'query_config', 'query_cache')
WHERE `name` <> 'query_cache' AND (`description` LIKE '%query_config%' OR `content` LIKE '%query_config%' OR `parameters` LIKE '%query_config%');
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`query_current_user`', '`query_cache` 的 `table=hp_v_user_info`'), 'query_current_user', 'query_cache'),
    `content` = REPLACE(REPLACE(`content`, '`query_current_user`', '`query_cache` 的 `table=hp_v_user_info`'), 'query_current_user', 'query_cache'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`query_current_user`', '`query_cache` 的 `table=hp_v_user_info`'), 'query_current_user', 'query_cache')
WHERE `name` <> 'query_cache' AND (`description` LIKE '%query_current_user%' OR `content` LIKE '%query_current_user%' OR `parameters` LIKE '%query_current_user%');


-- 收敛后清理列举句里冗余的表名表述（只命中旧措辞，幂等）
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`, '`query_logs` / `query_cache` / `query_cache` / `query_cache` 的 `table=hp_external_batch`', '`query_logs` / `query_cache`（按 `table` 选表）'),
    `description` = REPLACE(`description`, '`query_logs` / `query_cache` / `query_cache` / `query_cache` 的 `table=hp_external_batch`', '`query_logs` / `query_cache`（按 `table` 选表）')
WHERE `content` LIKE '%`query_logs` / `query_cache` / `query_cache` / `query_cache` 的 `table=hp_external_batch`%' OR `description` LIKE '%`query_logs` / `query_cache` / `query_cache` / `query_cache` 的 `table=hp_external_batch`%';
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`, '如 `query_logs` / `query_cache`', '如 `query_logs` / `query_cache`'),
    `description` = REPLACE(`description`, '如 `query_logs` / `query_cache`', '如 `query_logs` / `query_cache`')
WHERE `content` LIKE '%如 `query_logs` / `query_cache`%' OR `description` LIKE '%如 `query_logs` / `query_cache`%';
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`, '单条查询直接调 `query_cache` 的 `table=hp_custom_rules` 等工具', '单条查询直接调 `query_cache` 等工具'),
    `description` = REPLACE(`description`, '单条查询直接调 `query_cache` 的 `table=hp_custom_rules` 等工具', '单条查询直接调 `query_cache` 等工具')
WHERE `content` LIKE '%单条查询直接调 `query_cache` 的 `table=hp_custom_rules` 等工具%' OR `description` LIKE '%单条查询直接调 `query_cache` 的 `table=hp_custom_rules` 等工具%';
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`, '（如 `query_cache` 的 `table=hp_custom_rules`、`query_service_status`）', '（如 `query_cache`、`query_service_status`）'),
    `description` = REPLACE(`description`, '（如 `query_cache` 的 `table=hp_custom_rules`、`query_service_status`）', '（如 `query_cache`、`query_service_status`）')
WHERE `content` LIKE '%（如 `query_cache` 的 `table=hp_custom_rules`、`query_service_status`）%' OR `description` LIKE '%（如 `query_cache` 的 `table=hp_custom_rules`、`query_service_status`）%';

UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`, '`read_project_file` / `query_cache` 的 `table=hp_env_config` / `query_logs`', '`read_project_file` / `query_cache` / `query_logs`'),
    `description` = REPLACE(`description`, '`read_project_file` / `query_cache` 的 `table=hp_env_config` / `query_logs`', '`read_project_file` / `query_cache` / `query_logs`')
WHERE `content` LIKE '%`read_project_file` / `query_cache` 的 `table=hp_env_config` / `query_logs`%' OR `description` LIKE '%`read_project_file` / `query_cache` 的 `table=hp_env_config` / `query_logs`%';
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`, '`query_logs` / `query_cache` 的 `table=hp_custom_rules`', '`query_logs` / `query_cache`'),
    `description` = REPLACE(`description`, '`query_logs` / `query_cache` 的 `table=hp_custom_rules`', '`query_logs` / `query_cache`')
WHERE `content` LIKE '%`query_logs` / `query_cache` 的 `table=hp_custom_rules`%' OR `description` LIKE '%`query_logs` / `query_cache` 的 `table=hp_custom_rules`%';


-- query_cache：补齐公告 / 按用户表行级收敛 / 二进制字段隐藏的说明（幂等）
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`, '- 要查本人身份 → `table=hp_v_user_info`（只需登录态，非超管只返回本人一行）。', '- 要查本人身份 → `table=hp_v_user_info`（只需登录态，非超管只返回本人一行）；要查系统公告 → `table=hp_announcements`（需 `messages:view`）。')
WHERE `name` = 'query_cache' AND `content` LIKE '%- 要查本人身份 → `table=hp_v_user_info`（只需登录态，非超管只返回本人一行）。%';
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`, '- 只读，需 `cache:view` 才下发；超级管理员可查全部非排除表，其他管理员按 `required_permission` 权限码逐表硬校验，未映射表需 `database:view`，`login` 表示只需登录态。', '- 只读，需 `cache:view` 才下发；超级管理员可查全部非排除表，其他管理员按 `required_permission` 权限码逐表硬校验，未映射表需 `database:view`，`login` 表示只需登录态；按用户标识列的表非超管只暴露本人行。')
WHERE `name` = 'query_cache' AND `content` LIKE '%- 只读，需 `cache:view` 才下发；超级管理员可查全部非排除表，其他管理员按 `required_permission` 权限码逐表硬校验，未映射表需 `database:view`，`login` 表示只需登录态。%';
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`, '`hp_env_config` 的密钥值一律脱敏；超长正文截断。', '`hp_env_config` 的密钥值一律脱敏；超长正文截断、二进制列只回字节数。')
WHERE `name` = 'query_cache' AND `content` LIKE '%`hp_env_config` 的密钥值一律脱敏；超长正文截断。%';


-- query_cache：移除已下线的 target 报错说明，工具只认 table（幂等）
UPDATE `hp_ai_skill_docs`
SET `content` = REPLACE(`content`, '；`target` 已下线，传了会报错并提示改用 `table`。', '。')
WHERE `name` = 'query_cache' AND `content` LIKE '%`target` 已下线，传了会报错%';

-- ── 技能说明书写能力收敛为单一工具：manage_skill_docs（INSERT IGNORE 幂等）──
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `tools`, `content`, `parameters`, `required_permissions`, `enabled`, `is_system`) VALUES
  ('manage_skill_docs', '把审批通过的技能说明书写入 `hp_ai_skill_docs`：`action=create` 新建、`update` 改说明 / 正文。「新建一个技能说明」「改一版说明书」时用；只读用 `load_skill`，装卸用 `skill_store`。`name` / `description` / `content` 必填，须超管审批通过后执行；需 `ai-skill-docs:edit`。', 'mutation', '["manage_skill_docs"]', '# manage_skill_docs

新建或改写一份 md 技能说明书，唯一真源 `hp_ai_skill_docs`。两种写动作都必须走人工审批，写库后刷新技能与工具快照，下一次对话即生效。

## 何时使用
- 「新建一个技能说明」→ `action=create`；同名已存在时不会覆盖，改用 `action=update`。
- 「改一版 query_cache 说明书」「补上参数边界说明」→ `action=update`，只改 `description` / `content` 两列。

## 何时不用
- 只读清单 / 读某份正文 → `load_skill`；安装 / 卸载（启用 / 停用）、发布技能 → `skill_store`。
- 想改参数 Schema / 权限码 / 启用状态 → 不在本工具字段白名单内，到对应 Web 页处理。

## 用法
- 字段白名单：`create` 只取 `name` / `description` / `content` / `tools`（`effect` 固定 read、`enabled` 固定 true）；`update` 只取 `name` / `description` / `content`，其余列一律不写。
- `tools` 过滤非字符串、非已注册工具、去重并截断到 10 个；`reason` / `summary` 实现不读取、不写库。
- 复用 `validateAiSkillDocBody` 校验；`update` 时说明与正文都没变化直接返回「没有变化，无需写库」。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `action` | string | 是 | `create` 新建 / `update` 改已有说明书，非法值直接报错 |
| `name` | string | 是 | 技能名（小写蛇形）；`update` 时须已存在，先用 `load_skill` 或 `skill_store` 的 list 确认 |
| `description` | string | 是 | 一句话说明，trim 后非空且 ≤200 字，会注入 system prompt |
| `content` | string | 是 | Markdown 正文，建议以 `#` 开头 |
| `tools` | array | 否 | 仅 `create` 生效：声明的工具名，最多 10 个，未注册工具会被过滤 |
| `reason` / `summary` | string | 否 | 申请理由与摘要，实现不读取、不写库 |

## 步骤
1. 用 `load_skill` / `skill_store` 的 list 确认技能名是否已存在，据此选 `action`。
2. 通过 `request_approval` 提交 `tool: manage_skill_docs` 与 `args`（含 `action`），或由严格模式自动建单；`reason` 写清用途与影响面。
3. 告知审批单 ID 与待改内容，明确尚未写库；等超级管理员在「AI 审批」页通过。
4. 通过后按返回的 `name` / `total` 报告；`ok:false` 按错误区分原因，别声称已更新。

## 注意事项
- `MUTATION_TOOLS` / `SIDE_EFFECT_TOOLS` 成员，串行执行、失败不重试；直接调用一律拒绝，只有 `ctx.viaApproval=true` 才写库，审批人还须有 `ai-skill-docs:edit`。
- 需 `ai-skill-docs:edit` 才下发；`create` 的 `effect` 固定 read，不能把巡检 / 群消息引向写操作。
- 内置说明书（is_system=1）可改正文，但不能安装 / 卸载；仓库无 SKILL.md 副本，运行时零文件依赖。', '{"type":"object","required":["action","name","description","content"],"properties":{"action":{"type":"string","enum":["create","update"],"description":"create 新建说明书；update 只改已有说明书的 description / content"},"name":{"type":"string","description":"技能名（小写蛇形）；update 时须已存在，先用 load_skill 或 skill_store 的 list 确认"},"description":{"type":"string","description":"一句话说明，trim 后非空且 ≤200 字，会注入 system prompt"},"content":{"type":"string","description":"Markdown 正文，建议以 # 开头"},"tools":{"type":"array","items":{"type":"string"},"description":"仅 create 生效：说明书声明的工具名，最多 10 个，非已注册工具会被过滤"},"reason":{"type":"string","description":"申请理由，实现不读取、不写库"},"summary":{"type":"string","description":"一句话摘要，实现不读取、不写库"}}}', '["ai-skill-docs:edit"]', 1, 0);

-- 清理已合并的两份旧说明书行（幂等）
DELETE FROM `hp_ai_skill_docs` WHERE `name` IN ('create_skill_doc', 'update_skill_doc');

-- 其它说明书里对旧写工具的交叉引用统一改指 manage_skill_docs 的 action（只命中旧措辞，幂等）
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`create_skill_doc`', '`manage_skill_docs` 的 `action=create`'), 'create_skill_doc', 'manage_skill_docs'),
    `content` = REPLACE(REPLACE(`content`, '`create_skill_doc`', '`manage_skill_docs` 的 `action=create`'), 'create_skill_doc', 'manage_skill_docs'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`create_skill_doc`', '`manage_skill_docs` 的 `action=create`'), 'create_skill_doc', 'manage_skill_docs')
WHERE `description` LIKE '%create_skill_doc%' OR `content` LIKE '%create_skill_doc%' OR `parameters` LIKE '%create_skill_doc%';
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`update_skill_doc`', '`manage_skill_docs` 的 `action=update`'), 'update_skill_doc', 'manage_skill_docs'),
    `content` = REPLACE(REPLACE(`content`, '`update_skill_doc`', '`manage_skill_docs` 的 `action=update`'), 'update_skill_doc', 'manage_skill_docs'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`update_skill_doc`', '`manage_skill_docs` 的 `action=update`'), 'update_skill_doc', 'manage_skill_docs')
WHERE `description` LIKE '%update_skill_doc%' OR `content` LIKE '%update_skill_doc%' OR `parameters` LIKE '%update_skill_doc%';

-- ── 地点类高德工具收敛为单一入口：amap_search（INSERT IGNORE 幂等）──
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `tools`, `content`, `parameters`, `required_permissions`, `enabled`, `is_system`) VALUES
  ('amap_search', '高德地点类查询统一入口：`action=geocode` 地址坐标互转、`district` 行政区划、`inputtips` 输入提示、`poi` POI 搜索。「深圳北站的经纬度」「附近有什么川菜」时用；路线规划用 `amap_route`，出图用 `amap_static_map`。`action` 必填，只读无需权限码。', 'read', '["amap_search"]', '# amap_search

按 `action` 调高德 Web 服务 API 做地点类查询，四种动作共用一份 Key 读取 / 节流 / 地理编码缓存（`_amap-shared.ts`）。

## 何时使用
- 「深圳北站的经纬度」「这个坐标在哪」→ `action=geocode`：传 `address` 正向，传 `location` 逆地理。
- 「深圳的行政区划编码」「深圳有哪些区」→ `action=district`：必填 `keywords`，`subdistrict` 控制下级层级。
- 「深圳有哪些叫市民中心的地方」→ `action=inputtips`：必填 `keywords`，`limit` 默认 8。
- 「附近有什么川菜」「最近的充电桩」→ `action=poi`：必填 `keywords`，给 `location` 走周边，可加 `radius` / `types` / `offset`。

## 何时不用
- 从 A 到 B 多久、公交 / 驾车路线 → `amap_route`；静态地图出图 → `amap_static_map`。
- 「家 / 公司」别名由共享层解析成 `AMAP_HOME_ADDR` / `AMAP_WORK_ADDR`，不用先手工地理编码。

## 用法
- `action` 必填且只认 4 个枚举，非法值报错并列出各动作用途。
- 未配置 `AMAP_KEY` 时统一返回「未配置高德 Key」提示；免费 Key 有 QPS 限制，共享层做 250ms 节流。
- `city` 可提高地理编码 / 输入提示 / 关键字搜索准确度；`location` 支持「经度,纬度」或中文地址（后者先解析成坐标）。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `action` | string | 是 | `geocode` / `district` / `inputtips` / `poi` 四选一 |
| `keywords` | string | 否 | `district` / `inputtips` / `poi` 的查询关键字或行政区名 |
| `address` | string | 否 | `geocode` 正向：地址 → 坐标 |
| `location` | string | 否 | `geocode` 逆地理的坐标，或 `poi` 周边中心点 |
| `city` | string | 否 | 限定城市，提高准确度 |
| `limit` | number | 否 | 仅 `inputtips`：候选条数，默认 8 |
| `subdistrict` | number | 否 | 仅 `district`：下级行政区层级 |
| `types` / `offset` / `radius` | 见说明 | 否 | 仅 `poi`：POI 类型 / 分页偏移 / 周边半径 |

## 步骤
1. 按问题选 `action`，只带该动作需要的参数。
2. 检查 `ok`；失败信息会指出缺哪个参数或 Key 未配置，按提示补齐，不要换动作重试。
3. 要出图或路线时再调 `amap_static_map` / `amap_route`。

## 注意事项
- 只读、无需权限码，不发企微消息；正向地理编码结果写 `hp_cache_amap_geocode` 缓存以省额度。
- 请求经共享层超时 8 秒；接口无响应或 `info` 非 OK 时按各动作文案报错。', '{"type":"object","required":["action"],"properties":{"action":{"type":"string","enum":["geocode","district","inputtips","poi"],"description":"geocode 地址坐标互转；district 行政区划；inputtips 输入提示；poi POI 搜索"},"keywords":{"type":"string","description":"district / inputtips / poi 的查询关键字或行政区名称、adcode"},"address":{"type":"string","description":"仅 geocode 正向：地址 → 坐标"},"location":{"type":"string","description":"geocode 逆地理的坐标（经度,纬度），或 poi 周边中心点（也支持中文地址）"},"city":{"type":"string","description":"限定城市，提高地理编码 / 输入提示 / 关键字搜索准确度"},"limit":{"type":"number","description":"仅 inputtips：候选条数，默认 8"},"subdistrict":{"type":"number","description":"仅 district：下级行政区层级"},"types":{"type":"string","description":"仅 poi：POI 类型编码"},"offset":{"type":"number","description":"仅 poi：分页偏移量"},"radius":{"type":"number","description":"仅 poi：周边搜索半径（米）"}}}', '[]', 1, 0);

-- 清理已合并的四份旧说明书行（幂等）
DELETE FROM `hp_ai_skill_docs` WHERE `name` IN ('amap_geocode', 'amap_district', 'amap_inputtips', 'amap_poi');

-- 其它说明书里对旧高德工具的交叉引用统一改指 amap_search 的 action（只命中旧措辞，幂等）
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`amap_geocode`', '`amap_search` 的 `action=geocode`'), 'amap_geocode', 'amap_search'),
    `content` = REPLACE(REPLACE(`content`, '`amap_geocode`', '`amap_search` 的 `action=geocode`'), 'amap_geocode', 'amap_search'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`amap_geocode`', '`amap_search` 的 `action=geocode`'), 'amap_geocode', 'amap_search')
WHERE `description` LIKE '%amap_geocode%' OR `content` LIKE '%amap_geocode%' OR `parameters` LIKE '%amap_geocode%';
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`amap_district`', '`amap_search` 的 `action=district`'), 'amap_district', 'amap_search'),
    `content` = REPLACE(REPLACE(`content`, '`amap_district`', '`amap_search` 的 `action=district`'), 'amap_district', 'amap_search'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`amap_district`', '`amap_search` 的 `action=district`'), 'amap_district', 'amap_search')
WHERE `description` LIKE '%amap_district%' OR `content` LIKE '%amap_district%' OR `parameters` LIKE '%amap_district%';
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`amap_inputtips`', '`amap_search` 的 `action=inputtips`'), 'amap_inputtips', 'amap_search'),
    `content` = REPLACE(REPLACE(`content`, '`amap_inputtips`', '`amap_search` 的 `action=inputtips`'), 'amap_inputtips', 'amap_search'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`amap_inputtips`', '`amap_search` 的 `action=inputtips`'), 'amap_inputtips', 'amap_search')
WHERE `description` LIKE '%amap_inputtips%' OR `content` LIKE '%amap_inputtips%' OR `parameters` LIKE '%amap_inputtips%';
UPDATE `hp_ai_skill_docs`
SET `description` = REPLACE(REPLACE(`description`, '`amap_poi`', '`amap_search` 的 `action=poi`'), 'amap_poi', 'amap_search'),
    `content` = REPLACE(REPLACE(`content`, '`amap_poi`', '`amap_search` 的 `action=poi`'), 'amap_poi', 'amap_search'),
    `parameters` = REPLACE(REPLACE(`parameters`, '`amap_poi`', '`amap_search` 的 `action=poi`'), 'amap_poi', 'amap_search')
WHERE `description` LIKE '%amap_poi%' OR `content` LIKE '%amap_poi%' OR `parameters` LIKE '%amap_poi%';

-- 收窄 query_cache 返回体积：精简清单、keyword 筛表、columns 列裁剪、单次体积预算（幂等，只命中不含 columns 参数的旧行）
UPDATE `hp_ai_skill_docs`
SET `description` = '按 `table` 查当前管理员权限可见的数据表，不传 `table` 返回精简表清单（可用 `keyword` 按表名/注释筛选）。「看看库里有哪些表 / 查某张表的数据」时用；判定今天是否上班用 `query_workday`。查表时用 `columns` 只取需要的列，`limit` 默认 20、上限 100，单次结果按体积上限裁剪，`truncated_by_budget=true` 时用 `columns` 或 `next_offset` 续查；需 `cache:view`，只读。',
    `content` = '# query_cache

库内业务表查询唯一入口：按 `table` 读当前权限可见的数据表，典型场景是「有哪些角色」「配了哪些规则」「看看节假日数据」。本人历史会话 / 运行日志 / 项目文档 / 脚本取数等非表型数据用各自专用工具（`query_conversations` / `query_logs` / `query_knowledge` / `trigger_script`）。

## 何时使用
- 要查规则、模板、祝福语、寄语、角色权限、接口分类、Webhook、配置键值等站内数据 → 先不传 `table` 看 `available_tables`，再按 `table` 查对应表。
- 要查外部抓取批次 → `table=hp_external_batch` / `hp_external_item`；要查配置 → `table=hp_env_config`（密钥值脱敏）。
- 要查本人身份 → `table=hp_v_user_info`（只需登录态，非超管只返回本人一行）；要查系统公告 → `table=hp_announcements`（需 `messages:view`）。

## 何时不用
- 判定今天/明天是否上班、连续多日节假日与调休 → `query_workday`（走脚本，不用模型推断日期）。
- 要执行只读 SQL、看表结构 → Web「数据库管理」页；本工具只按表名取行，不接 SQL。
- 查接口地址与入参 → `list_apis`；查运行日志 → `query_logs`；查项目文档 → `query_knowledge`。

## 用法
- 两种模式：不传 `table` 返回精简清单 `available_tables`（每项含 name / comment / required_permission）、`table_count` / `total_visible_tables` / `list_keyword`、`permission_scope` 与 `table_usage`；传 `table` 返回行数据。
- 清单模式传 `keyword` 可按表名 / 注释 / 权限码筛出少量相关表，比整份清单更省上下文；`total_visible_tables` 是可见表总数，不代表本次只列出这些表。
- 结果含 `table` / `table_type` / `columns` / `available_columns` / `rows` / `fetched` / `returned` / `limit` / `offset` / `has_more` / `next_offset` / `truncated_by_budget` / `masked_columns` / `truncated_columns` / `hint`。
- 查表时用 `columns` 只取回答所需的列（列名看 `available_columns`），单次结果按体积上限裁剪；`truncated_by_budget=true` 时优先用 `columns` 缩小列，或用 `next_offset` 续查，不要重复整表核对。
- `keyword` 在查表模式只对当前页行的字符串值做子串过滤，不跨页；`has_more=true` 时带 `next_offset` 再调一次。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `table` | string | 否 | 清单模式返回的表名，仅字母数字下划线；不传走清单模式 |
| `keyword` | string | 否 | 清单模式按表名 / 注释 / 权限码筛选表；查表模式只做本页行内子串过滤 |
| `columns` | array | 否 | 只取这些列，最多 10 列，列名见结果的 `available_columns` |
| `limit` | number | 否 | 默认 20、上限 100 |
| `offset` | number | 否 | 默认 0、上限 100000，翻页用 `next_offset` |

## 步骤
1. 不确定表名时不传 `table`，优先带 `keyword` 缩小清单，按 `available_tables` 的 `name` / `comment` / `required_permission` 选表。
2. 只带 `table`，能用 `columns` 就只取需要的列（必要时加 `keyword` / `limit` / `offset`）。
3. `truncated_by_budget=true` 先改用 `columns` 缩小列；`has_more=true` 用 `next_offset` 翻页；`hint` 有内容时按其提示处理。

## 注意事项
- 只读，需 `cache:view` 才下发；超级管理员可查全部非排除表，其他管理员按 `required_permission` 权限码逐表硬校验，未映射表需 `database:view`，`login` 表示只需登录态；按用户标识列的表非超管只暴露本人行。
- 验证码 / 会话消息 / 审批单等高敏表已从清单排除，超管也不例外；`password` / `token` / `secret` / `webhook` 等敏感列、`hp_env_config` 的密钥值一律脱敏；超长正文截断、二进制列只回字节数。
- 单次结果有体积上限，超出会按行截断并置 `truncated_by_budget=true`、`next_offset` 指向未返回的第一行；此时用 `columns` 缩小列或续查，不要反复整表重取。
- 报错可恢复：「无权查询」给出所需权限码与当前可查表；「表不存在」列出可用表；「列名不存在」给出可用列；「涉及敏感数据」不要换表名重试。',
    `parameters` = '{"type":"object","properties":{"table":{"type":"string","description":"按表名查数据：取清单模式 available_tables 里的 name，仅字母数字下划线；不传返回表清单"},"keyword":{"type":"string","description":"清单模式按表名/注释/权限码筛选表；查表模式对当前页行的字符串值做大小写不敏感子串过滤，不跨页"},"columns":{"type":"array","items":{"type":"string"},"description":"只取这些列（最多 10 列，列名见查表结果的 available_columns）；能显著缩小返回体积、避免无关列干扰"},"limit":{"type":"number","description":"返回条数，默认 20、上限 100"},"offset":{"type":"number","description":"翻页偏移量，默认 0、上限 100000；has_more=true 时用 next_offset 续查"}}}'
WHERE `name` = 'query_cache' AND `parameters` NOT LIKE '%"columns"%';


-- manage_greetings：节日日期并入 hp_greetings.date_rule 后，参数 Schema 补 date_rule（幂等）
UPDATE `hp_ai_skill_docs`
SET `parameters` = JSON_SET(
  `parameters`,
  '$.properties.date_rule', CAST('{"type":"string","description":"节日触发日期：special_days 用公历 MM-DD、lunar_festivals 用农历 lunar:MM-DD；空串清除，其它分组忽略"}' AS JSON),
  '$.properties.items.items.properties.date_rule', CAST('{"type":"string","description":"节日触发日期：special_days 用公历 MM-DD、lunar_festivals 用农历 lunar:MM-DD；空串清除，其它分组忽略"}' AS JSON)
)
WHERE `name` = 'manage_greetings' AND `parameters` IS NOT NULL;

SET SESSION sql_mode = @old_sql_mode;

-- manage_city_slug：城市别名清单按行维护工具（INSERT IGNORE 幂等）
INSERT IGNORE INTO `hp_ai_skill_docs`
  (`name`, `description`, `effect`, `tools`, `content`, `parameters`, `required_permissions`, `enabled`, `is_system`) VALUES
  ('manage_city_slug', '按行维护 `hp_env_config.CITY_SLUG_MAP` 的城市别名：`list` 查清单、`upsert` 加/改一行、`delete` 删命中行。「给杭州加个别名」时用；整表长文本不进对话，改完写库并同步 53 号种子。需 `config:edit`，`upsert` 需 `aliases` 与 `slug`，严格模式自动建审批单。', 'mutation', '["manage_city_slug"]', '# manage_city_slug

按行维护 `CITY_SLUG_MAP`（城市名归一化表，每行 别名1|别名2=slug）。取数脚本写库与展示读库共用归一化后的 channel，改一行即影响两端。

## 何时使用
- 「给杭州加个别名」「把 shenzhen 的别名补上」「删掉某城市映射」这类单行维护；
- 不确定现有写法时先 `action=list` 看清单，不要猜别名。

## 何时不用
- 改其它配置键用 `update_config`；整表重排或长文本编辑去「系统配置 → 运行时数据概览」的详情里改；
- 只想看配置状态用 `query_cache` 的 `table=hp_env_config`。

## 步骤
1. `action=list` 确认现有行；
2. `action=upsert` 传 `aliases`（逗号或竖线分隔）与 `slug`，命中同别名或同 slug 的旧行会被替换；`action=delete` 传 `aliases` 或 `slug` 删命中行；
3. 按返回的 `lines_before` / `lines_after` / `changed` 报告；`seed_synced=false` 要提示种子未同步。

## 注意事项
- 别名重复、slug 非法、行格式不合法都会被拒绝，不会写坏清单；
- 拼音撞车的城市不能收表：不同城市落到同一 slug 会互相覆盖外部数据；
- mutation 工具，权限码 `config:edit`；严格模式下自动建审批单，超管通过后执行，写库立即生效。', '{"type":"object","required":["action"],"properties":{"action":{"enum":["list","upsert","delete"],"type":"string","description":"list 列出 / upsert 新增或改一行 / delete 删除命中行"},"aliases":{"type":"string","description":"城市别名，逗号或竖线分隔，如 深圳|深圳市|shenzhen"},"slug":{"type":"string","description":"拼音 slug，小写字母数字连字符，如 shenzhen"}}}', '["config:edit"]', 1, 0);
