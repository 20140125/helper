-- ============================================================
-- 49. 技能表单下拉字典 + 贾维斯工具注册表
-- ============================================================
-- 数据来源：
--   hp_ai_skill_dict —— 技能表单下拉的选项字典（副作用等级 / 特殊选项），可在库里改文案、调顺序、停用
--   hp_ai_tools      —— 贾维斯工具清单（由 web/utils/ai-chat/tools 注册表导出），下拉与写入校验的唯一真源
-- 真源：两张表均由数据库维护，改选项不用改前端代码；服务启动会把代码里新增的工具 INSERT IGNORE 补齐，
--       不会覆盖库里已有的启用状态与说明。
-- 幂等：CREATE TABLE IF NOT EXISTS + INSERT IGNORE，不删表、不覆盖管理页 / 数据库里维护过的数据。
-- ============================================================
SET NAMES utf8mb4;
SET @old_sql_mode = @@SESSION.sql_mode;
SET SESSION sql_mode = '';

CREATE TABLE IF NOT EXISTS `hp_ai_skill_dict` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `dict_type`   VARCHAR(64)  NOT NULL COMMENT '字典类型：skill_effect / skill_scope',
  `item_key`    VARCHAR(64)  NOT NULL COMMENT '选项值',
  `label_zh`    VARCHAR(100) NOT NULL COMMENT '中文标签',
  `label_en`    VARCHAR(100) NOT NULL COMMENT '英文标签',
  `sort_order`  INT          NOT NULL DEFAULT 0 COMMENT '展示顺序',
  `enabled`     TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '0=停用，不出现在下拉且校验拒绝',
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_dict_item` (`dict_type`, `item_key`),
  KEY `idx_dict_type` (`dict_type`, `enabled`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='技能表单下拉选项字典（数据库真源）';

CREATE TABLE IF NOT EXISTS `hp_ai_tools` (
  `id`                   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name`                 VARCHAR(191) NOT NULL COMMENT '工具名（与 ToolImpl.name 一致）',
  `description`          TEXT         NOT NULL COMMENT '工具说明（供下拉展示）',
  `required_permissions` JSON         NOT NULL COMMENT '工具所需权限码数组',
  `enabled`              TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '0=停用，不出现在下拉且校验拒绝',
  `is_system`            TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '1=由代码注册表同步 / 0=数据库手工新增',
  `sort_order`           INT          NOT NULL DEFAULT 0 COMMENT '展示顺序',
  `created_at`           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tool_name` (`name`),
  KEY `idx_tool_enabled` (`enabled`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='贾维斯工具注册表（技能表单下拉与校验真源）';

INSERT IGNORE INTO `hp_ai_skill_dict` (`dict_type`, `item_key`, `label_zh`, `label_en`, `sort_order`, `enabled`) VALUES
  ('skill_effect', 'read', '只读（查询类说明）', 'read (query only)', 10, 1),
  ('skill_effect', 'action', '动作（推送 / 跑脚本 / 出图）', 'action (push / run / render)', 20, 1),
  ('skill_effect', 'mutation', '写入（改系统数据）', 'mutation (write system data)', 30, 1),
  ('skill_scope', '__all__', '不限制（所有人可加载）', 'No restriction (everyone)', 10, 1);

INSERT IGNORE INTO `hp_ai_tools` (`name`, `description`, `required_permissions`, `enabled`, `is_system`, `sort_order`) VALUES
  ('amap_district', '高德行政区划查询：返回省/市/区的 adcode、级别与中心坐标，可选带回下级行政区。问"XX 的行政区划编码""深圳有哪些区""XX 属于哪个市"时用；subdistrict=1 会带上子级。', '[]', 1, 1, 0),
  ('amap_geocode', '高德地理编码：地址 → 坐标（传 address），或坐标 → 详细地址（传 location）。返回坐标、格式化地址、所属省市区与 adcode；问"XX 的坐标""这个经纬度是哪儿"时用。地址解析结果会缓存，重复查询不额外消耗额度。', '[]', 1, 1, 0),
  ('amap_inputtips', '高德输入提示：给关键字返回候选地点（名称 / 所属区县 / 详细地址，部分带坐标）。用户描述模糊、需要确认"具体是哪个地点"时用；不传 city 则全国范围检索。只要候选名字，不查商户详情（详情走 amap_poi）。', '[]', 1, 1, 0),
  ('amap_poi', '高德 POI 搜索：按关键字查地点，给 location 时按该点周边查找（可指定半径）。返回名称、地址、距离、类型、坐标与电话；问"附近有什么吃的""最近的加油站在哪"时用。禁止凭模型知识编造商户与地址；用法与限制见 amap 技能。', '[]', 1, 1, 0),
  ('amap_route', '高德路线规划：返回距离、预计耗时与关键步骤；起点终点支持中文地址或"经度,纬度"。问"从 A 到 B 多久""开车多少公里"时用本工具，禁止凭模型知识估算路程与耗时。出行方式（mode）与当前 Key 的开通限制见 amap 技能。', '[]', 1, 1, 0),
  ('amap_static_map', '生成一张高德静态地图图片（返回本站图片地址，可直接展示给用户）。location 支持中文地址或"经度,纬度"，多个点用 | 分隔；可选 zoom / size / traffic。用户要"看看在哪""出张地图""标一下位置"时用；不要自己描述经纬度代替出图。', '[]', 1, 1, 0),
  ('annual_update', '执行「年度数据更新」脚本（跨年维护专用，平时不要调用）；不传 tool 只返回清单。tool：annual_update（主脚本，无参数）/ get_holidays / generate_holiday_config（args[0]=特别假日期）/ update_month_config / send_update_notification（args=[holiday_status, special_holiday, month_status]，状态只能填「✅ 成功」或「❌ 失败」）。args 按声明顺序传，多日期用英文逗号连接成一个字符串；年份由系统取当前年，不要传。', '["trigger:annual-update:view"]', 1, 1, 0),
  ('card_skill', '调用「卡片技能」运行 scripts/tools/ 下的脚本，取外部实时数据或生成 PNG 卡片；不传 skill_key 返回可用清单。用户要看具体数值或榜单条目（“上证多少点”“热搜第一条是什么”“黄金涨了多少”）时必须同时传 mode="data"；只传 skill_key 会去渲染图片，你只能拿到图片地址，回答不出数值；用户明确要图片时才不传 mode。完整技能 key、多榜单参数（params.channel / params.category）、别名与踩坑：先调 load_skill(name="card-skill") 取回说明书再调本工具；不确定用哪个 key 时先不传 skill_key 看清单。注意：不要复用上一轮的 skill_key；仅传该技能声明过的 params；不要直译口语为 key。', '["skill-map:view", "skill-map:edit"]', 1, 1, 0),
  ('create_rule', '新增一条自定义提醒规则并立即生效。必填 name / type / time，message 与 template_id 至少给一个。
【两步确认】用户用自然语言描述要新建提醒时，必须先以 preview=true 调用本工具只做解析（不写入），把返回的 preview 原文展示给用户并询问是否确认；用户确认后，再用完全相同的字段并带上 preview_token 正式写入。不要跳过预览直接写入（除非用户明确说"直接建 / 不用确认"）。
【定时推送 ≠ 立即推送】建完即止，禁止再调 send_wecom_message 补发一条。
字段口径（type×condition 搭配、template_id 清单、占位符与排版限制）加载 reminder-rules 技能后再调。', '["rules:edit"]', 1, 1, 0),
  ('delegate_task', '把「要查很多数据、但只要一句结论」的子任务委派给子 Agent：子 Agent 在独立上下文里自行调用只读工具、消化原始返回，只把 300 字内的结论交回给你，避免大量原始数据挤占你的上下文。适用：日志筛查、长列表提炼、批量统计、多条件交叉比对——即需要连续 3 次以上同类工具调用的任务。不适用：单次就能查完的简单查询，这类场景直接调对应工具，不要委派。', '[]', 1, 1, 0),
  ('list_apis', '列出"接口管理"中已配置的可用接口元数据（id、名称、方法、路径、描述）', '["api-management:view"]', 1, 1, 0),
  ('list_scripts', '列出「脚本触发」页中当前用户可见的脚本清单（key、脚本文件名、分类、是否可执行）。只返回清单不执行；用户想执行某个任务时用 trigger_script。', '["trigger:view"]', 1, 1, 0),
  ('load_skill', '列出或加载「md 技能」说明书（SKILL.md）：问「有哪些技能 / 都有哪几个技能可以用」时用本工具；不传 name 返回可用技能清单（名称 + 一句话说明）；传 name 返回该技能的完整操作步骤，按文档里写的工具与顺序执行。说明书按能力方向收敛：data-read / data-write / project-read / actions，另有 amap / card-skill / reminder-rules 等专题卡；适用多步套路与易混场景，单条查询不必加载。与 card_skill 区分：card_skill 跑脚本取外部数据/出图，本工具只取回 hp_ai_skill_docs 里的说明书正文，无副作用。', '[]', 1, 1, 0),
  ('manage_cache', '整文件覆写 hp_kv_state 里的状态键（覆盖原内容，不可撤销）。action 只有 write：必传 filename（.json 结尾，可带子目录）与 content；只能改已存在的文件，不能新建。改角色 / 用户授权用 manage_rbac，不要直接改 rbac.json / users.json。不确定文件名先用 query_cache 不带参数看列表；写之前跟用户复述要改哪个文件与影响。', '["cache:edit"]', 1, 1, 0),
  ('manage_knowledge', '写入 RAG 知识库：新建/编辑/删除 knowledge/ 下的用户文档，或导入系统文档副本。所有 action 都会改变知识库内容，strict 模式下需审批。docs/ 系统文档只读，不能删除或覆盖；要改先 import 成 knowledge/ 用户文档。新建文档名不含 .md，建议使用中文短标题；写完会自动重建索引，新内容本轮即可被 query_knowledge 命中。只查看文档清单/正文或重建索引用 query_knowledge_docs。', '["knowledge-base:edit"]', 1, 1, 0),
  ('manage_logs', '清空系统运行日志（不可恢复，写入前先想清楚）。action：clear（必传 log_key）/ clear_all（全部）。log_key 必须是 query_logs 清单里的 source 原值，不确定时先用 query_logs 不带参数看列表。清空范围、体积确认与审批见 data-write 技能。', '["logs:edit"]', 1, 1, 0),
  ('manage_rbac', '管理角色与用户授权：分配 / 收回角色、新建角色、调整角色权限。不确定 role_id 或权限码时先用 query_rbac 查清单，禁止编造。操作口径与影响面（内置角色不可删、改权限影响该角色下所有人）加载 data-write 技能后再调。', '["rbac:roles:edit", "rbac:users:edit"]', 1, 1, 0),
  ('manage_rule', '修改 / 停用启用 / 删除已有的自定义提醒规则。需要 rule_id：不确定时先 query_rules 查清单，不要用名称猜测。action：update（改字段，只传要改的）/ toggle（启用停用，enabled 不传则取反）/ delete（不可恢复）。字段口径与陷阱（time 格式、condition 要求、删除前确认）加载 reminder-rules 技能后再调。', '["rules:edit"]', 1, 1, 0),
  ('manage_service', '启停 / 重启 Web 服务（9527）与提醒守护进程，或查询运行状态。action=status 为只读；start / stop / restart 需 user_consent_phrase（摘录用户原话，禁止编造）与对应权限。restart web 借道 launcher 延迟约 8 秒执行，回答先说完，之后刷新页面即可；stop web 会连 launcher（3001）一起停，之后无法再用本工具拉起，须用户手动启动，务必确认意图。只看状态用 query_service_status / query_system_status；排障顺序见 data-read 技能；启停口径见 actions 技能。', '["web-service:view", "daemon:view"]', 1, 1, 0),
  ('manage_webhook', '新增 / 修改 / 删除企业微信机器人（Webhook）。action：create（必传 name + url）、update（必传 id，再传要改的 name / url / style）、delete（必传 id，不可恢复）。id 形如 webhook_xxx，不确定时先调 query_webhooks 查清单，不要用名称猜 id。url 必须是完整地址：带 `*` 的脱敏串会被拒绝。删除前先跟用户确认删的是哪一个。', '["webhook:edit"]', 1, 1, 0),
  ('query_api_categories', '查询「接口管理」的接口分类列表（category_key、名称、描述）及各分类下已启用的接口数量。查具体接口条目用 list_apis。', '["api-category:view"]', 1, 1, 0),
  ('query_api_responses', '查询外部接口抓取结果（天气/黄历/星座/热搜/行情等数据源的最终落库数据，来自 hp_external_batch / hp_external_item）。不传 filename 时列出可用抓取批次（来源类型、大小、更新时间），可用 api / keyword 过滤；传 filename 返回该批次内容（超长会截断）。只查库里已有的抓取结果，不会发起新的网络请求；要最新数据请用 card_skill 重新执行对应技能。', '["cache:view"]', 1, 1, 0),
  ('query_cache', '查系统缓存数据（全部来自数据库缓存表；不含对话记录）。不传 target 返回可用类型列表。查 API 接口用 list_apis；查提醒寄语用 query_reminder_quotes；查自定义规则用 query_rules。', '["cache:view"]', 1, 1, 0),
  ('query_config', '查询「系统配置」（.env）的键与值。含 KEY / SECRET / TOKEN / PASSWORD / WEBHOOK 等敏感特征的键只返回脱敏值，不泄露真实密钥。只读，不能修改配置。', '["config:view"]', 1, 1, 0),
  ('query_conversations', '查询当前用户自己的 AI 历史会话记录（即左侧「历史会话」的数据）。不传 conversation_id 时列出会话清单（标题、消息数、创建/更新时间），可用 keyword 按标题过滤；传 conversation_id 返回该会话最近的消息（内容会截断）。只能查询当前登录用户本人的会话，无法读取他人会话；只读，不能新建/删除会话。', '[]', 1, 1, 0),
  ('query_current_user', '查询当前登录用户是谁：返回邮箱、是否超级管理员、角色、首次登录与最近登录时间。用于回答「我是谁」「现在登录的用户是谁」「我是什么角色」「我的账号信息」等问题。只读，且只返回当前用户本人的信息，不能查询其他用户。', '[]', 1, 1, 0),
  ('query_greetings', '查询「节日祝福语」库内容。group 可选：solar_terms=节气、holidays=节日、lunar_festivals=农历节日、special_days=特殊日子、birthday=生日模板；keyword 按名称/内容模糊匹配。', '["greetings:view"]', 1, 1, 0),
  ('query_ip', '查询 IP 归属地（国家/地区/城市/运营商/时区），不传 ip 时返回本机出口公网 IP 及其归属。数据源为免费公开接口（ip-api.com / bigdatacloud），无需 API Key。问"我的公网 IP 是多少""这个 IP 哪里的""访问来源是哪"时用本工具，不要用模型知识猜。', '["cache:view"]', 1, 1, 0),
  ('query_knowledge_docs', '查看 RAG 知识库文档清单、读取文档正文、重建索引。只读管理，不改变文档内容。list 返回 knowledge/ 与 docs/ 下已索引文档；read 传相对路径；reindex 重建 BM25 索引。要新建/编辑/删除/导入文档请用 manage_knowledge（严格模式需审批）。', '["knowledge-base:view"]', 1, 1, 0),
  ('query_knowledge', '检索本项目知识库（docs/ + knowledge/ 文档，数据库快照），回答「怎么用 / 怎么配置 / 怎么扩展」类问题。凡涉及本项目自身用法、脚本说明、配置项含义、开发规范的提问，优先用它取权威文档，不要凭模型记忆作答。返回的是文档片段，需自行提炼成结论并注明出处。若要列文档/读正文/重建索引用 query_knowledge_docs；新建/编辑/删除用 manage_knowledge。', '[]', 1, 1, 0),
  ('query_logs', '查系统运行日志。不传 log_key 先返回库里实际存在的来源清单（source / rows / bytes / latest），再传 log_key 读末尾 N 行；log_key 必须是清单里的 source 原值。排查套路（缓存 / 接口原始响应、长日志提炼）见 data-read 技能。', '["logs:view"]', 1, 1, 0),
  ('query_message_templates', '查询「消息模板」配置：不传 type 返回所有消息类型（type）及其风格（style）清单；传 type 返回该类型下各风格的内容预览；同时传 style 返回该模板完整内容（超长会截断）。模板里的 {xxx} 是占位符，会在发送时替换为真实数据。', '["templates:view"]', 1, 1, 0),
  ('query_pages', '查 Web 页面的入口路径。用户问「XX 功能在哪 / 某个页面怎么进」时用；不传 keyword 返回全部页面。返回每个页面的 path（浏览器直连用）、中文名、是否在侧边栏菜单可见、所需权限、以及是否已有贾维斯工具能直接代劳。in_menu=false 表示入口已收起，必须告诉用户「菜单里没有，直接访问 /xxx」。covered_by_tools 非空时优先说「这事我可以直接帮你做」，把页面入口作为兜底。给出入口时把 path 写成 Markdown 链接 [页面中文名](/path)，用户点一下就能跳转到该页面；不要把路径写进行内代码或拼成 http://IP:端口 的完整地址，一律用相对路径链接。', '[]', 1, 1, 0),
  ('query_permission_requests', '查询权限申请记录（申请人邮箱、目标页面、原因、状态、审批人与时间）。status 默认 pending（待审批），可选 approved / rejected / all。只读，不能审批。', '["rbac:requests:view"]', 1, 1, 0),
  ('query_project_map', '查项目结构：有哪些目录与文件、各自是什么（取自首行注释的一句话描述）。不传参数返回顶层概览（各目录的文件数 / 子目录数）；传 path 列出该目录下条目；传 keyword 按路径或描述模糊搜。回答「这个功能在哪个文件 / scripts 下有什么脚本 / web/utils 有哪些模块」时用本工具；要文档内容用 query_knowledge，要看某个文件的具体内容用 read_project_file。只读，不返回文件内容；看不到 frontend/、node_modules/ 等已排除目录属正常。', '["project:view"]', 1, 1, 0),
  ('query_rbac', '查询 RBAC 权限体系：target=roles 查角色及其权限码；users 查用户-角色绑定；permissions 查权限码清单（分组/名称/类型）；overview 查整体概览（角色数/用户数/权限码数）。只读，不做任何增删改；权限申请记录用 query_permission_requests。', '["rbac:roles:view", "rbac:users:view", "rbac:permissions:view"]', 1, 1, 0),
  ('query_reminder_quotes', '查询提醒寄语库（三餐贴士、营养建议、周末问候等），可按场景关键词过滤', '["reminder-quotes:view"]', 1, 1, 0),
  ('query_rules', '查询系统已配置的自定义规则（每条规则定义触发时间和行为）', '["rules:view"]', 1, 1, 0),
  ('query_service_status', '查询 Web 服务运行状态：9527 主服务进程（web.pid）与 3001 launcher 常驻拉起进程（launcher.pid）是否存活、PID 是多少。只读工具，不能启停服务；查服务器资源/守护进程用 query_system_status。', '["web-service:view"]', 1, 1, 0),
  ('query_system_status', '查询系统运行状态：主机名/操作系统/CPU 核数、内存与磁盘占用、系统运行时长、提醒守护进程（reminder_daemon）与年度调度进程（annual_scheduler）是否在跑、状态键数量。查 Web 服务（9527/3001 端口）进程状态用 query_service_status。', '["dashboard:view", "daemon:view"]', 1, 1, 0),
  ('query_webhooks', '查询已配置的企业微信 Webhook 列表（名称、消息风格、创建时间）。出于安全考虑 URL 只展示到路径，不含 key 等敏感参数。实际推送消息用 send_wecom_message（需用户明确要求推送）。', '["webhook:view"]', 1, 1, 0),
  ('query_workday', '查询某日或连续多日是否为工作日（含法定节假日、公司特别假、调休上班日）。不传 date 时从今天开始；days 为查询天数（默认 1，最大 31）。返回每天的星期、是否工作日、是否放假、是否调休及节日名称。问"今天/明天上班吗""这周哪几天上班""最近有什么假期"时用本工具，不要用模型知识推断。', '["cache:view"]', 1, 1, 0),
  ('read_project_file', '只读查看项目里某个文件的内容（带行号）。先用 query_project_map 定位文件，再用本工具看内容；直接猜路径容易落空。参数：path（相对项目根，如 scripts/reminder_daemon.sh）、offset（起始行号，从 1 开始）、limit（行数，默认 200，最大 500）。只能读 scripts/ docs/ sql/ web/utils web/routes web/types web/frontend/src 与根目录 README；.env、.cache、node_modules、日志与图片一律拒绝。内容超过 8000 字符会截断，此时应缩小 offset/limit 分段看，不要整文件通读。', '["project:view"]', 1, 1, 0),
  ('request_approval', '为一次副作用操作创建人工审批单（不立即执行）。当用户明确要求「先别执行 / 等我确认 / 走审批」，或你判断该操作影响面较大时，用它建单而不是直接执行。建单后告知用户审批单 ID 与待执行内容，由用户在审批列表里通过或驳回。', '["ai-approvals:edit"]', 1, 1, 0),
  ('send_wecom_message', '把【已有的】查询结果或对话内容【立即】推送到企微群，需 user_consent_phrase（摘录用户原话，禁止编造）。「查看 / 有没有」类查询禁止调用本工具，改用查询工具。【定时 / 每天 / 某时刻推送】禁止用本工具，只能用 create_rule 建规则，建完不要补发。content 必须来自上游工具返回或用户原文，禁止自造。推送规范与企微排版限制见 actions 技能。', '["webhook:edit"]', 1, 1, 0),
  ('translate', '短句翻译（中英互译，默认译为简体中文），使用免费公开接口 MyMemory，无需 API Key。text 为待翻译内容（≤500 字符），target 为目标语言（zh-CN / en 等），source 为源语言（默认 auto）。适合翻译报错信息、英文标题、接口返回的英文内容；长文请分段调用。', '["cache:view"]', 1, 1, 0),
  ('trigger_script', '执行 scripts/（含 scripts/tools/）下的 .sh 脚本（仅允许字母数字下划线命名）。按用户语义意图判断：用户明确要求执行某项任务（如"生日提醒发一下""跑下每周总结"）即可调用，不要求特定动词；纯查询/查看意图不要调用本工具。注意：热搜/天气/行情/黄历等"卡片技能"优先用 card_skill（能传参数、返回卡片图），本工具只做兜底执行。', '["trigger:view"]', 1, 1, 0),
  ('update_config', '修改系统配置（web/.env）中**已存在**的某个键。不确定键名时先用 query_config 查。禁止凭空新增键：key 不在现有配置里会被拒绝（配置写错可能让服务起不来）。敏感键（KEY / SECRET / TOKEN / PASSWORD / WEBHOOK）写入成功后只回显脱敏值，不会把密钥原文带进对话。多数配置需要重启 Web 服务才生效，改完要提醒用户。', '["config:edit"]', 1, 1, 0),
  ('web_search', '联网搜索（适用于search-std,search-pro,search-pro-quark,search-pro-sogou模型的推理）。当用户问到时效性信息（新闻、行情、最新动态、某事件背景）或本地知识不足时使用。默认 search-std 性价比高；需要更高质量结果时用 search-pro。不要用本工具做站内查询（站内日志/规则/缓存请用对应工具）。', '["ai-web-search:view"]', 1, 1, 0);


-- ── 接口文档审批写回工具（幂等补充）──
INSERT IGNORE INTO `hp_ai_tools` (`name`, `description`, `required_permissions`, `enabled`, `is_system`, `sort_order`) VALUES
  ('update_api_item_doc', '把审批通过的 Markdown 使用说明写回 hp_api_items.doc_markdown。AI 不直接调用本工具，应使用 request_approval 提交申请；管理员在 AI 审批页通过后由系统执行。item_key 必须来自 list_apis，doc_markdown 必填且首行必须是 Markdown 标题。', '["api-management:edit"]', 1, 1, 0);

-- ── 方向通用入口（能力由技能说明书里的 capability 配置块声明，新增能力不用加工具文件）──
INSERT IGNORE INTO `hp_ai_tools` (`name`, `description`, `required_permissions`, `enabled`, `is_system`, `sort_order`) VALUES
  ('data_read', '方向通用入口（读系统数据）：capability 指定技能说明书 data-read 里声明的能力名，params 按能力的 params 声明传值；不传 capability 返回可用能力清单。只执行只读步骤，权限由底层工具在代码里校验。', '[]', 1, 1, 0),
  ('data_write', '方向通用入口（写系统数据）：capability 指定技能说明书 data-write 里声明的能力名；严格模式下自动建审批单，执行权限按每个步骤底层工具校验。', '[]', 1, 1, 0),
  ('project_read', '方向通用入口（读项目内容）：capability 指定技能说明书 project-read 里声明的能力名，params 按能力的 params 声明传值；不传 capability 返回可用能力清单。', '[]', 1, 1, 0),
  ('action_run', '方向通用入口（动作执行）：capability 指定技能说明书 actions 里声明的能力名，需要 consent 的动作要把用户原话摘录作为参数传入；用户要求挂起审批时改用 request_approval。', '[]', 1, 1, 0),
  ('skill_store', '技能库：action=list 列出可安装技能及安装状态；install 安装后贾维斯立即可以使用该技能（技能索引 + 四个方向通用入口的能力）；uninstall 卸载用户安装的技能；publish 把现有说明书登记成技能包。内置说明书不允许卸载，严格模式下写动作需先建审批单。', '["ai-skill-docs:edit"]', 1, 1, 0);

-- ── 一次性文案同步：说明书按能力方向收敛后，工具描述里的旧技能名改指方向文档 ──
-- 上方 INSERT IGNORE 只补缺失行，不覆盖已有说明；这里按工具名精确替换旧引用，
-- 只作用于 is_system=1 的种子行。REPLACE 对已同步过的文案是空操作，重复执行安全。
UPDATE `hp_ai_tools` SET `description` = REPLACE(`description`,
  '清空范围、体积确认与审批见 log-audit 技能。', '清空范围、体积确认与审批见 data-write 技能。')
 WHERE `name` = 'manage_logs' AND `is_system` = 1;
UPDATE `hp_ai_tools` SET `description` = REPLACE(`description`,
  '加载 rbac-manage 技能后再调。', '加载 data-write 技能后再调。')
 WHERE `name` = 'manage_rbac' AND `is_system` = 1;
UPDATE `hp_ai_tools` SET `description` = REPLACE(`description`,
  '排障顺序见 ops-troubleshoot 技能。', '排障顺序见 data-read 技能；启停口径见 actions 技能。')
 WHERE `name` = 'manage_service' AND `is_system` = 1;
UPDATE `hp_ai_tools` SET `description` = REPLACE(`description`,
  '排查套路（缓存 / 接口原始响应、长日志提炼）见 log-audit 技能。', '排查套路（缓存 / 接口原始响应、长日志提炼）见 data-read 技能。')
 WHERE `name` = 'query_logs' AND `is_system` = 1;
UPDATE `hp_ai_tools` SET `description` = REPLACE(`description`,
  '推送规范与企微排版限制见 wecom-push 技能。', '推送规范与企微排版限制见 actions 技能。')
 WHERE `name` = 'send_wecom_message' AND `is_system` = 1;
UPDATE `hp_ai_tools` SET `description` = REPLACE(`description`,
  '适用多步套路（业务查询汇总 / 排障 / 建规则 / 出卡片 / 推企微），单条查询不必加载。',
  '说明书按能力方向收敛：data-read / data-write / project-read / actions，另有 amap / card-skill / reminder-rules 等专题卡；适用多步套路与易混场景，单条查询不必加载。')
 WHERE `name` = 'load_skill' AND `is_system` = 1;

SET SESSION sql_mode = @old_sql_mode;
