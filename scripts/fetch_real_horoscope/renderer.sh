#!/bin/bash
# ======================================
# fetch_real_horoscope - 渲染器子模块
# ======================================
# 由主脚本 fetch_real_horoscope.sh source 加载
# 不设置 SCRIPT_DIR / LOG_FILE（由主脚本统一管理）
# 依赖：log_utils / fetcher.sh 的 json_get_*、python3
#
# 5 个周期按 type 分发：today/tomorrow/week/month/year
# 周 / 月 / 年运接口字段可能是数组或对象（年运 career/love/finance 为数组、
# mima 为 {info, text}），统一走 _horoscope_pick 压平成文本再渲染。
# ======================================

# -----------------------------------------
# 通用字段提取：兼容 str / number / list / dict
# 参数：$1=接口原生 JSON $2=字段名；stdout 输出压平后的文本（无该字段输出空）
# 说明：年运 career / love / health / finance 是数组，mima 是对象，
#       json_get_string 只认 "key": "..." 会导致整段年运为空；
#       与 horoscope_card.sh 的 _flatten 保持同样的压平口径。
# -----------------------------------------
_horoscope_pick() {
    local response="$1" key="$2"
    printf '%s' "$response" | python3 -c '
import json, sys
try:
    doc = json.load(sys.stdin)
except Exception:
    sys.exit(0)
if not isinstance(doc, dict):
    sys.exit(0)

def flatten(v):
    if v is None:
        return ""
    if isinstance(v, (str, int, float)):
        return str(v).strip()
    if isinstance(v, list):
        return "\n\n".join(p for p in (flatten(x) for x in v) if p)
    if isinstance(v, dict):
        if "info" in v or "text" in v:
            return "\n\n".join(p for p in (flatten(v.get("info")), flatten(v.get("text"))) if p)
        return "\n\n".join("%s：%s" % (k, s)
                           for k, s in ((k, flatten(x)) for k, x in v.items()) if s)
    return str(v)

sys.stdout.write(flatten(doc.get(sys.argv[1])))
' "$key"
}

# -----------------------------------------
# 渲染器：today / tomorrow（结构相同，仅标题不同）
# 聚合数据字段：summary, all, love, work, money, health, color, number, QFriend
# -----------------------------------------
_render_horoscope_day() {
    local zodiac_cn="$1"
    local label="$2"
    local response="$3"

    log_info "🧩 解析日度运势字段..."
    local summary=$(json_get_string "$response" summary)
    local love=$(json_get_string "$response" love)
    local work=$(json_get_string "$response" work)
    local money=$(json_get_string "$response" money)
    local health=$(json_get_string "$response" health)
    local color=$(json_get_string "$response" color)
    local number=$(json_get_number "$response" number)
    local QFriend=$(json_get_string "$response" QFriend)
    local all=$(json_get_string "$response" all)

    if [ -z "$summary" ] && [ -z "$all" ]; then
        log_warning "⚠️  关键字段（summary/all）均为空，API 结构可能已变更"
    fi

    cat << HOROSCOPE
## ✨ ${label}星座运势（${zodiac_cn}）

> **综合运势**：${all:-运势平稳}

**详细运势**：
- 💕 爱情运：${love}
- 💼 事业运：${work}
- 💰 财运：${money}
- 💪 健康运：${health}

**幸运提示**：
- 🎨 幸运色：${color}
- 🔢 幸运数字：${number}
- 🤝 速配星座：${QFriend}

**${label}概述**：${summary}
HOROSCOPE
}

# -----------------------------------------
# 渲染器：week（周运）
# 聚合数据返回字段：date, weekth(本周期), health, job, love, money, work
# -----------------------------------------
_render_horoscope_week() {
    local zodiac_cn="$1"
    local label="$2"
    local response="$3"

    log_info "🧩 解析周运字段..."
    local date_str=$(_horoscope_pick "$response" date)
    local weekth=$(_horoscope_pick "$response" weekth)
    local health=$(_horoscope_pick "$response" health)
    local job=$(_horoscope_pick "$response" job)
    local love=$(_horoscope_pick "$response" love)
    local money=$(_horoscope_pick "$response" money)
    local work=$(_horoscope_pick "$response" work)

    cat << HOROSCOPE
## ✨ ${label}星座运势（${zodiac_cn}）

> 周期：${date_str}${weekth:+（第${weekth}周）}

- 💕 爱情：${love}
- 💼 工作：${work}
- 💰 财运：${money}
- 💪 健康：${health}
- 🧩 求职：${job}
HOROSCOPE
}

# -----------------------------------------
# 渲染器：month（月运）
# 聚合数据返回字段：date, mN(本月第几月), all, love, money, work, happyMagic(开运秘籍)
# -----------------------------------------
_render_horoscope_month() {
    local zodiac_cn="$1"
    local label="$2"
    local response="$3"

    log_info "🧩 解析月运字段..."
    local date_str=$(_horoscope_pick "$response" date)
    local month_n=$(_horoscope_pick "$response" mN)
    local all=$(_horoscope_pick "$response" all)
    local love=$(_horoscope_pick "$response" love)
    local money=$(_horoscope_pick "$response" money)
    local work=$(_horoscope_pick "$response" work)
    local happy_magic=$(_horoscope_pick "$response" happyMagic)

    cat << HOROSCOPE
## ✨ ${label}星座运势（${zodiac_cn}）

> 周期：${date_str}${month_n:+（${month_n}月）}

**综合**：${all}

- 💕 爱情：${love}
- 💼 事业：${work}
- 💰 财运：${money}

**开运秘籍**：${happy_magic}
HOROSCOPE
}

# -----------------------------------------
# 渲染器：year（年运）
# 聚合数据返回字段：date, career(事业), love, health, finance(财务), mima(幸运密码)
# 说明：career/love/health/finance 为字符串数组，mima 为 {info, text} 对象
# -----------------------------------------
_render_horoscope_year() {
    local zodiac_cn="$1"
    local label="$2"
    local response="$3"

    log_info "🧩 解析年运字段..."
    local date_str=$(_horoscope_pick "$response" date)
    local career=$(_horoscope_pick "$response" career)
    local love=$(_horoscope_pick "$response" love)
    local health=$(_horoscope_pick "$response" health)
    local finance=$(_horoscope_pick "$response" finance)
    local mima=$(_horoscope_pick "$response" mima)

    cat << HOROSCOPE
## ✨ ${label}星座运势（${zodiac_cn}）

> 周期：${date_str}

**💼 事业**：${career}

**💕 爱情**：${love}

**💰 财务**：${finance}

**💪 健康**：${health}

**幸运密码**：${mima}
HOROSCOPE
}
