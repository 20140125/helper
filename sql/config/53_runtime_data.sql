-- ============================================================
-- 53. 运行时配置数据（可重复执行，存量库升级时自动补齐）
-- ============================================================
-- 与 32 号初始化种子的区别：本文件的 INSERT 全部带 ON DUPLICATE KEY UPDATE，
--   只补齐缺失或空值的配置项，绝不覆盖配置页上用户已保存的值；例外是
--   SKILL_TEXT_LLM_PROMPT 命中旧措辞的精确升级与末尾对已下线死配置键的清理。
-- 由 helper_database.sql 统一加载（新库），也由 docker/entrypoint.sh 每次启动
--   执行一次（存量库升级补种）。多行正文（CITY_SLUG_MAP / SKILL_TEXT_LLM_PROMPT 等）
--   唯一真源是本文件，32 号种子不再重复保存。
-- 背景：CITY_SLUG_MAP / AIR_QUALITY_LEVELS / SKILL_TEXT_LLM_PROMPT 等被 shell 取数脚本
--   直接读库；存量库若不补齐，城市 channel 会退化、空气质量与规则文本排版会直接失败。
-- ============================================================
SET NAMES utf8mb4;

-- 年度更新窗口内的检查 / 重试间隔：12 月最后两天先判断次年数据是否更新，未更新才替换
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('SCHED_ANNUAL_UPDATE_INTERVAL_MINUTES', '60', '定时任务', '年度更新窗口内检查 / 重试间隔（分钟），默认 60', 0, 61)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);

-- 农历节日 / 特殊节日日期清单：日期只在 hp_env_config 维护，名称对应 hp_greetings 的
-- lunar_festivals / special_days 分类（祝福语正文仍以 hp_greetings 为唯一真源）
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('LUNAR_FESTIVALS', '12-08=腊八节;12-23=小年;01-15=元宵节;02-02=龙抬头;07-07=七夕节;07-15=中元节;09-09=重阳节', '节日提醒配置', '农历节日日期（MM-DD=名称，分号分隔；名称需在 hp_greetings 的 lunar_festivals 分类中存在）', 0, 70)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);

INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('SPECIAL_DAYS', '02-14=情人节;03-08=妇女节;06-01=儿童节;09-10=教师节;10-24=程序员节;12-25=圣诞节', '节日提醒配置', '特殊节日日期（MM-DD=名称，分号分隔；名称需在 hp_greetings 的 special_days 分类中存在）', 0, 71)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);

-- 运行时数据清单：唯一真源是本表的 env_value，脚本内不再保留静态副本
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('CITY_SLUG_MAP', '北京|beijing=beijing
天津|tianjin=tianjin
上海|shanghai=shanghai
重庆|chongqing=chongqing
石家庄|shijiazhuang=shijiazhuang
唐山|tangshan=tangshan
秦皇岛|qinhuangdao=qinhuangdao
邯郸|handan=handan
邢台|xingtai=xingtai
保定|baoding=baoding
张家口|zhangjiakou=zhangjiakou
承德|chengde=chengde
沧州|cangzhou=cangzhou
廊坊|langfang=langfang
衡水|hengshui=hengshui
雄安|xiongan=xiongan
太原|taiyuan=taiyuan
大同|datong=datong
阳泉|yangquan=yangquan
长治|changzhi=changzhi
晋城|jincheng=jincheng
朔州|shuozhou=shuozhou
晋中|jinzhong=jinzhong
运城|yuncheng=yuncheng
忻州|xinzhou=xinzhou
临汾|linfen=linfen
吕梁|lvliang|luliang=lvliang
呼和浩特|huhehaote|hohhot=hohhot
包头|baotou=baotou
乌海|wuhai=wuhai
赤峰|chifeng=chifeng
通辽|tongliao=tongliao
鄂尔多斯|eerduosi|ordos=ordos
呼伦贝尔|hulunbeier|hulunbuir=hulunbuir
巴彦淖尔|bayannaoer=bayannaoer
乌兰察布|wulanchabu=wulanchabu
兴安盟|xinganmeng=xinganmeng
锡林郭勒盟|锡林郭勒|xilinguole|shilingol=xilinguole
阿拉善盟|阿拉善|alashan|alxa=alashan
沈阳|shenyang=shenyang
大连|dalian=dalian
鞍山|anshan=anshan
抚顺|fushun=fushun
本溪|benxi=benxi
丹东|dandong=dandong
锦州|jinzhou=jinzhou
营口|yingkou=yingkou
阜新|fuxin=fuxin
辽阳|liaoyang=liaoyang
盘锦|panjin=panjin
铁岭|tieling=tieling
朝阳|chaoyang=chaoyang
葫芦岛|huludao=huludao
长春|changchun=changchun
吉林|jilin=jilin
四平|siping=siping
辽源|liaoyuan=liaoyuan
通化|tonghua=tonghua
白山|baishan=baishan
松原|songyuan=songyuan
白城|baicheng=baicheng
延边州|延边|yanbian=yanbian
哈尔滨|haerbin|harbin=harbin
齐齐哈尔|qiqihaer=qiqihaer
鸡西|jixi=jixi
鹤岗|hegang=hegang
双鸭山|shuangyashan=shuangyashan
大庆|daqing=daqing
七台河|qitaihe=qitaihe
牡丹江|mudanjiang=mudanjiang
黑河|heihe=heihe
绥化|suihua=suihua
大兴安岭地区|大兴安岭|daxinganling=daxinganling
南京|nanjing=nanjing
无锡|wuxi=wuxi
徐州|xuzhou=xuzhou
常州|changzhou=changzhou
苏州|suzhou=suzhou
南通|nantong=nantong
连云港|lianyungang=lianyungang
淮安|huaian=huaian
盐城|yancheng=yancheng
扬州|yangzhou=yangzhou
镇江|zhenjiang=zhenjiang
宿迁|suqian=suqian
杭州|hangzhou=hangzhou
宁波|ningbo=ningbo
温州|wenzhou=wenzhou
嘉兴|jiaxing=jiaxing
湖州|huzhou=huzhou
绍兴|shaoxing=shaoxing
金华|jinhua=jinhua
衢州|quzhou=quzhou
舟山|zhoushan=zhoushan
台州|taizhou=taizhou
丽水|lishui=lishui
合肥|hefei=hefei
芜湖|wuhu=wuhu
蚌埠|bengbu=bengbu
淮南|huainan=huainan
马鞍山|maanshan=maanshan
淮北|huaibei=huaibei
铜陵|tongling=tongling
安庆|anqing=anqing
黄山|huangshan=huangshan
阜阳|fuyang=fuyang
滁州|chuzhou=chuzhou
六安|luan|liuan=luan
亳州|bozhou=bozhou
池州|chizhou=chizhou
宣城|xuancheng=xuancheng
福州|fuzhou=fuzhou
厦门|xiamen|amoy=xiamen
莆田|putian=putian
三明|sanming=sanming
泉州|quanzhou=quanzhou
漳州|zhangzhou=zhangzhou
南平|nanping=nanping
龙岩|longyan=longyan
宁德|ningde=ningde
南昌|nanchang=nanchang
景德镇|jingdezhen=jingdezhen
萍乡|pingxiang=pingxiang
九江|jiujiang=jiujiang
新余|xinyu=xinyu
鹰潭|yingtan=yingtan
赣州|ganzhou=ganzhou
吉安|jian=jian
宜春|yichun=yichun
上饶|shangrao=shangrao
济南|jinan=jinan
青岛|qingdao=qingdao
淄博|zibo=zibo
枣庄|zaozhuang=zaozhuang
东营|dongying=dongying
烟台|yantai=yantai
潍坊|weifang=weifang
济宁|jining=jining
泰安|taian=taian
威海|weihai=weihai
日照|rizhao=rizhao
临沂|linyi=linyi
德州|dezhou=dezhou
聊城|liaocheng=liaocheng
滨州|binzhou=binzhou
菏泽|heze=heze
郑州|zhengzhou=zhengzhou
开封|kaifeng=kaifeng
洛阳|luoyang=luoyang
平顶山|pingdingshan=pingdingshan
安阳|anyang=anyang
鹤壁|hebi=hebi
新乡|xinxiang=xinxiang
焦作|jiaozuo=jiaozuo
濮阳|puyang=puyang
许昌|xuchang=xuchang
漯河|luohe=luohe
三门峡|sanmenxia=sanmenxia
南阳|nanyang=nanyang
商丘|shangqiu=shangqiu
信阳|xinyang=xinyang
周口|zhoukou=zhoukou
驻马店|zhumadian=zhumadian
济源|jiyuan=jiyuan
武汉|wuhan=wuhan
黄石|huangshi=huangshi
十堰|shiyan=shiyan
宜昌|yichang=yichang
襄阳|xiangyang=xiangyang
鄂州|ezhou=ezhou
荆门|jingmen=jingmen
孝感|xiaogan=xiaogan
荆州|jingzhou=jingzhou
黄冈|huanggang=huanggang
咸宁|xianning=xianning
随州|suizhou=suizhou
恩施州|恩施|enshi=enshi
长沙|changsha=changsha
株洲|zhuzhou=zhuzhou
湘潭|xiangtan=xiangtan
衡阳|hengyang=hengyang
邵阳|shaoyang=shaoyang
岳阳|yueyang=yueyang
常德|changde=changde
张家界|zhangjiajie=zhangjiajie
益阳|yiyang=yiyang
郴州|chenzhou=chenzhou
永州|yongzhou=yongzhou
怀化|huaihua=huaihua
娄底|loudi=loudi
湘西州|湘西|xiangxi=xiangxi
广州|guangzhou=guangzhou
深圳|shenzhen=shenzhen
珠海|zhuhai=zhuhai
汕头|shantou=shantou
佛山|foshan=foshan
韶关|shaoguan=shaoguan
湛江|zhanjiang=zhanjiang
肇庆|zhaoqing=zhaoqing
江门|jiangmen=jiangmen
茂名|maoming=maoming
惠州|huizhou=huizhou
梅州|meizhou=meizhou
汕尾|shanwei=shanwei
河源|heyuan=heyuan
阳江|yangjiang=yangjiang
清远|qingyuan=qingyuan
东莞|dongguan=dongguan
中山|zhongshan=zhongshan
潮州|chaozhou=chaozhou
揭阳|jieyang=jieyang
云浮|yunfu=yunfu
南宁|nanning=nanning
柳州|liuzhou=liuzhou
桂林|guilin=guilin
梧州|wuzhou=wuzhou
北海|beihai=beihai
防城港|fangchenggang=fangchenggang
钦州|qinzhou=qinzhou
贵港|guigang=guigang
百色|baise|bose=baise
贺州|hezhou=hezhou
河池|hechi=hechi
来宾|laibin=laibin
崇左|chongzuo=chongzuo
海口|haikou=haikou
三亚|sanya=sanya
三沙|sansha=sansha
儋州|danzhou=danzhou
成都|chengdu=chengdu
自贡|zigong=zigong
攀枝花|panzhihua=panzhihua
泸州|luzhou=luzhou
德阳|deyang=deyang
绵阳|mianyang=mianyang
广元|guangyuan=guangyuan
遂宁|suining=suining
内江|neijiang=neijiang
乐山|leshan=leshan
南充|nanchong=nanchong
眉山|meishan=meishan
宜宾|yibin=yibin
广安|guangan=guangan
达州|dazhou=dazhou
雅安|yaan=yaan
巴中|bazhong=bazhong
资阳|ziyang=ziyang
阿坝州|阿坝|aba=aba
甘孜州|甘孜|ganzi=ganzi
凉山州|凉山|liangshan=liangshan
贵阳|guiyang=guiyang
六盘水|liupanshui=liupanshui
遵义|zunyi=zunyi
安顺|anshun=anshun
毕节|bijie=bijie
铜仁|tongren=tongren
黔西南州|黔西南|qianxinan=qianxinan
黔东南州|黔东南|qiandongnan=qiandongnan
黔南州|黔南|qiannan=qiannan
昆明|kunming=kunming
曲靖|qujing=qujing
玉溪|yuxi=yuxi
保山|baoshan=baoshan
昭通|zhaotong=zhaotong
丽江|lijiang=lijiang
普洱|puer|puerh=puer
临沧|lincang=lincang
楚雄州|楚雄|chuxiong=chuxiong
红河州|红河|honghe=honghe
文山州|文山|wenshan=wenshan
西双版纳|xishuangbanna=xishuangbanna
大理州|大理|dali=dali
德宏州|德宏|dehong=dehong
怒江州|怒江|nujiang=nujiang
迪庆州|迪庆|diqing=diqing
拉萨|lasa|lhasa=lhasa
日喀则|rikaze|shigatse=rikaze
昌都|changdu|qamdo=changdu
林芝|linzhi|nyingchi=linzhi
山南|shannan=shannan
那曲|naqu|nagqu=naqu
阿里地区|阿里|ali|ngari=ali
西安|xian=xian
铜川|tongchuan=tongchuan
宝鸡|baoji=baoji
咸阳|xianyang=xianyang
渭南|weinan=weinan
延安|yanan=yanan
汉中|hanzhong=hanzhong
榆林|yulin=yulin
安康|ankang=ankang
商洛|shangluo=shangluo
兰州|lanzhou=lanzhou
嘉峪关|jiayuguan=jiayuguan
金昌|jinchang=jinchang
白银|baiyin=baiyin
天水|tianshui=tianshui
武威|wuwei=wuwei
张掖|zhangye=zhangye
平凉|pingliang=pingliang
酒泉|jiuquan=jiuquan
庆阳|qingyang=qingyang
定西|dingxi=dingxi
陇南|longnan=longnan
临夏州|临夏|linxia=linxia
甘南州|甘南|gannan=gannan
西宁|xining=xining
海东|haidong=haidong
海北州|海北|haibei=haibei
黄南州|黄南|huangnan=huangnan
海南州|海南|hainan=hainan
果洛州|果洛|guoluo=guoluo
玉树州|玉树|yushu=yushu
海西州|海西|haixi=haixi
银川|yinchuan=yinchuan
石嘴山|shizuishan=shizuishan
吴忠|wuzhong=wuzhong
固原|guyuan=guyuan
中卫|zhongwei=zhongwei
乌鲁木齐|wulumuqi|urumqi=urumqi
克拉玛依|kelamayi|karamay=karamay
吐鲁番|tulufan|turpan=turpan
哈密|hami|kumul=hami
昌吉州|昌吉|changji=changji
博尔塔拉州|博尔塔拉|bortala=bortala
巴音郭楞州|巴音郭楞|bayinguoleng=bayinguoleng
阿克苏|akesu|aksu=aksu
克孜勒苏州|克孜勒苏|kezilesu=kezilesu
喀什|kashi|kashgar=kashi
和田|hetian|hotan=hetian
伊犁州|伊犁|yili=yili
塔城地区|塔城|tacheng=tacheng
阿勒泰地区|阿勒泰|aletai|altay=aletai
香港|hongkong|xianggang=hongkong
澳门|macau|macao|aomen=macau
台北|taipei=taipei
高雄|kaohsiung=kaohsiung
台中|taichung=taichung
台南|tainan=tainan
新北|xinbei|newtaipei=xinbei
桃园|taoyuan=taoyuan
基隆|jilong|keelung=jilong
新竹|xinzhu=xinzhu
嘉义|jiayi=jiayi
仙桃|xiantao=xiantao
潜江|qianjiang=qianjiang
天门|tianmen=tianmen
神农架|shennongjia=shennongjia
昆山|kunshan=kunshan
常熟|changshu=changshu
张家港|zhangjiagang=zhangjiagang
江阴|jiangyin=jiangyin
宜兴|yixing=yixing
溧阳|liyang=liyang
义乌|yiwu=yiwu
慈溪|cixi=cixi
诸暨|zhuji=zhuji
余姚|yuyao=yuyao
温岭|wenling=wenling
瑞安|ruian=ruian
乐清|yueqing=yueqing
晋江|jinjiang=jinjiang
南安|nanan=nanan
福清|fuqing=fuqing
龙口|longkou=longkou
荣成|rongcheng=rongcheng
滕州|tengzhou=tengzhou
寿光|shouguang=shouguang
高密|gaomi=gaomi
诸城|zhucheng=zhucheng
浏阳|liuyang=liuyang
宁乡|ningxiang=ningxiang
醴陵|liling=liling
都江堰|dujiangyan=dujiangyan
彭州|pengzhou=pengzhou
崇州|chongzhou=chongzhou
邛崃|qionglai=qionglai
什邡|shifang=shifang
广汉|guanghan=guanghan
峨眉山|emeishan=emeishan
阆中|langzhong=langzhong
满洲里|manzhouli=manzhouli
二连浩特|erlianhaote|erenhot=erenhot
绥芬河|suifenhe=suifenhe
珲春|hunchun=hunchun
敦煌|dunhuang=dunhuang
格尔木|geermu|golmud=geermu
九寨沟|jiuzhaigou=jiuzhaigou
香格里拉|xianggelila|shangrila=shangrila', '卡片工具', '城市名归一化表（每行 别名1|别名2|...=拼音slug，多行文本）', 0, 72)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);

INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('HOLIDAY_TIPS', '{"advance_solemn": "✅ 提前安排好工作交接\\n✅ 规划假期行程\\n✅ 提前祝大家{holiday_name}安康！", "advance_normal": "✅ 提前安排好工作交接\\n✅ 规划假期行程\\n✅ 提前祝大家{holiday_name}快乐！", "today_solemn": "✅ 文明祭扫，注意防火\\n✅ 缅怀先人，珍惜当下\\n✅ 踏青养生，注意安全", "today_normal": "✅ 享受假期，放松身心\\n✅ 注意出行安全\\n✅ 合理安排假期时间"}', '节日提醒配置', '节假日祝福 tips 文案（JSON：advance_solemn/advance_normal/today_solemn/today_normal，支持 {holiday_name}）', 0, 73)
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

-- 已下线配置项：已无消费者，存量库直接清理
-- MESSAGE_MODULES（启用模块）/ QUIET_HOURS（免打扰时段）：前者要手填内部 key 且 weather 项无效，
-- 后者命中时静默跳过推送、状态不可见；参考块改为固定四模块，推送不再做全局静默
DELETE FROM `hp_env_config` WHERE `env_key` IN (
  'SKILL_CARD_SEND_ON_WECHAT', 'CARD_WATERMARK', 'MESSAGE_MODULES', 'QUIET_HOURS'
);

-- ── 消息内容配置（品牌落款 / 骨架语言）──
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('BRAND_FOOTER', '💡 *此消息由智能提醒系统发送*', '消息内容配置', '消息统一落款文案，支持企微 Markdown', 0, 95)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);
INSERT INTO `hp_env_config` (`env_key`, `env_value`, `group_name`, `description`, `is_secret`, `sort_order`)
VALUES ('MESSAGE_LANG', 'zh', '消息内容配置', '骨架通用文案语言（zh / en），业务正文仍按模板', 0, 96)
  ON DUPLICATE KEY UPDATE `env_value` = IF(`env_value` = '' OR `env_value` IS NULL, VALUES(`env_value`), `env_value`);
