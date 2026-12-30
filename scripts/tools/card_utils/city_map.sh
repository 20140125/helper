#!/bin/bash
# ======================================
# card_utils 子模块：城市名归一化（中文/拼音 → 统一 slug）
# ======================================
# 被 card_utils.sh 主入口 source，也被 fetch_real_weather.sh 直接 source；禁止直接执行
# 提供：normalize_city_slug
# ======================================
#
# 用途：归一化值作为 hp_external_batch / hp_external_item 的 channel。
#   fetch_real_weather.sh、air_quality.sh 在 collect 写库和展示读库时都用这个值，
#   读写两端必须一致：若直接用入参原样，"深圳" / "深圳市" / "shenzhen" 会落成
#   三个 channel，collect 写进去的数据展示端读不到。本模块把同一城市的不同写法
#   收敛到同一个 channel（API 请求仍用中文原名，不受影响）。
#   配置 / jq / db_query 不可用时静默降级，只做 1~3 步清洗，中文原名即 channel。
#
# 归一化顺序：
#   1. 去首尾空白 + 转小写
#   2. 空格 / 下划线 → "-"（兼容 "New York" → new-york）
#   3. 去行政后缀：市 / 县 / 区 / 省（深圳市 → 深圳）
#   4. 查 hp_env_config.CITY_SLUG_MAP 做中文 ↔ 拼音映射（深圳 → shenzhen）
#   5. 配置中没有的城市原样返回，保证不劣化原有行为
#
# 覆盖范围：
#   - 映射表唯一真源是 hp_env_config.CITY_SLUG_MAP，内容以该配置为准
#     （含直辖市、地级市、地区、盟、自治州及热门县级市 / 省直管县）
#   - 配置外的城市（多数县、县级市）保持原文作 channel：中文写法之间已合并
#     （"惠州市" → "惠州"），只有"中文 vs 手写拼音"并存时才可能出现两个 channel
#
# 维护约定（重要）：
#   1. 拼音按普通话读音；多音字按地名习惯读音（六安 luan、蚌埠 bengbu、
#      亳州 bozhou、雅安 yaan、百色 baise）
#   2. **拼音撞车的城市不收表**：不同城市若拼音完全相同，会被归并成同一 channel，
#      两个城市的数据互相覆盖，后果比多一个 channel 严重。已知撞车（只收前者）：
#        苏州(suzhou) / 宿州 · 福州(fuzhou) / 抚州 · 宜春(yichun) / 伊春
#        台州(taizhou) / 泰州 · 榆林(yulin) / 玉林
#   3. 归一化值只用于 hp_external_* 的 channel，不参与 API 请求与 URL slug；
#      新增城市在 hp_env_config.CITY_SLUG_MAP 里加一行
#      （每行 别名1|别名2|...=slug，先命中者优先）
#
# 更新：2026-12-30

# 中文 ↔ 拼音映射表唯一真源：hp_env_config.CITY_SLUG_MAP
# 格式：每行 别名1|别名2|...=slug（别名含中文名、拼音、英文名）
# 首次调用时查库展开成关联数组，进程内缓存；配置缺失时静默降级为「不归一化」
declare -A _CITY_SLUG_ALIASES=()
_CITY_SLUG_MAP_LOADED=0

_load_city_slug_map() {
    [ "$_CITY_SLUG_MAP_LOADED" -eq 1 ] && return 0
    command -v jq >/dev/null 2>&1 || return 1
    if ! declare -F db_query >/dev/null 2>&1; then
        [ -n "${PROJECT_DIR:-}" ] || return 1
        source "${PROJECT_DIR}/cache_db.sh"
    fi
    local raw
    raw=$(db_query "SELECT env_value FROM hp_env_config WHERE env_key = 'CITY_SLUG_MAP'" 2>/dev/null \
        | jq -r '.[0].env_value // empty' 2>/dev/null) || raw=''
    [ -n "$raw" ] || return 1

    local aliases slug alias
    while IFS='=' read -r aliases slug; do
        [ -n "$aliases" ] && [ -n "$slug" ] || continue
        while IFS= read -r alias; do
            [ -n "$alias" ] || continue
            [ -n "${_CITY_SLUG_ALIASES[$alias]:-}" ] || _CITY_SLUG_ALIASES["$alias"]="$slug"
        done < <(printf '%s' "$aliases" | tr '|' '\n')
    done <<< "$raw"
    _CITY_SLUG_MAP_LOADED=1
    return 0
}

# 参数: $1=归一化后的城市名（已小写、已去行政后缀）
# 输出: 命中配置则输出 slug；未命中输出空
_city_slug_lookup() {
    _load_city_slug_map || { printf ''; return 0; }
    printf '%s' "${_CITY_SLUG_ALIASES[$1]:-}"
}

# 城市名归一化
# 参数: $1=城市名（中文 / 拼音 / 英文均可，可带"市/县/区/省"后缀）
# 输出: 归一化 slug（小写、空格转 "-"）；配置中未收录的城市原样返回
# 用法: slug=$(normalize_city_slug "深圳市")   # → shenzhen
normalize_city_slug() {
    local city="${1:-}"
    if [ -z "${city}" ]; then
        printf ''
        return 0
    fi

    # 1+2. 去首尾空白 + 转小写 + 空格/下划线转 "-"
    city=$(printf '%s' "${city}" \
        | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' \
        | tr '[:upper:]' '[:lower:]' | tr ' _' '--')

    # 3. 去行政后缀：深圳市 → 深圳（避免"市"字导致多一个 channel）
    city=$(printf '%s' "${city}" | sed -e 's/市$//' -e 's/县$//' -e 's/区$//' -e 's/省$//')

    # 4. 查配置映射表；未命中则原样返回
    # 必须在本进程先加载：_city_slug_lookup 的命令替换是子 shell，在其中加载的话
    # 关联数组与 _CITY_SLUG_MAP_LOADED 会随子 shell 一起丢失，变成每次调用都查库。
    # 加载失败也标记为已尝试（空数组 = 不归一化），避免同一进程反复起 db_query。
    if [ "$_CITY_SLUG_MAP_LOADED" -eq 0 ]; then
        _load_city_slug_map || _CITY_SLUG_MAP_LOADED=1
    fi
    local slug
    slug=$(_city_slug_lookup "${city}")
    printf '%s' "${slug:-${city}}"
}
