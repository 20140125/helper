#!/bin/bash
# ======================================
# card_utils 子模块：SVG 模板 & 文本出口
# ======================================
# 被 card_utils.sh 主入口 source，禁止直接执行
# 依赖主入口导出的常量：CARD_WIDTH / CARD_FONT / CARD_WATERMARK
# 提供：svg_header / svg_footer / svg_list_row / render_card / calc_list_height
# ======================================

# 生成 SVG 头部（渐变背景 + 标题 + 副标题 + 分隔线）
# 参数: $1=高度 $2=渐变色1 $3=渐变色2 $4=标题 $5=副标题
svg_header() {
  local h="$1" bg1="$2" bg2="$3" title="$4" subtitle="$5"
  cat <<EOF
<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${h}" viewBox="0 0 ${CARD_WIDTH} ${h}">
  <defs><linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" style="stop-color:${bg1}"/><stop offset="100%" style="stop-color:${bg2}"/></linearGradient></defs>
  <rect width="${CARD_WIDTH}" height="${h}" fill="url(#bg)"/>
  <circle cx="960" cy="100" r="140" fill="#ffffff08"/>
  <text x="70" y="85" font-family="${CARD_FONT}" font-size="44" font-weight="700" fill="#ffffffee">${title}</text>
  <text x="70" y="135" font-family="${CARD_FONT}" font-size="26" fill="#ffffff70">${subtitle}</text>
  <line x1="70" y1="170" x2="1010" y2="170" stroke="#ffffff20" stroke-width="1"/>
EOF
}

# 生成 SVG 尾部（分隔线 + 数据来源 + 水印 + 闭合）
# 参数: $1=高度 $2=数据来源文字
svg_footer() {
  local h="$1" source="$2"
  cat <<EOF
  <line x1="70" y1="$((h-55))" x2="1010" y2="$((h-55))" stroke="#ffffff15" stroke-width="1"/>
  <text x="540" y="$((h-20))" font-family="${CARD_FONT}" font-size="22" fill="#ffffff50" text-anchor="middle">${source}</text>
  <text x="1050" y="$((h-10))" font-family="${CARD_FONT}" font-size="18" fill="#ffffff25" text-anchor="end">${CARD_WATERMARK}</text>
</svg>
EOF
}

# 生成一行列表项 SVG（序号 + 标题 + 右侧文字）
# 参数:
#   $1 = 序号(01-10)
#   $2 = y坐标
#   $3 = 标题
#   $4 = 右侧文字（可为空字符串）
#   $5 = 右侧文字颜色（可选，默认 #ffffff99）
#   $6 = 卡片背景填充色（可选，默认 #ffffff0a；传 "highlight" 可切到 #ffffff12 高亮底）
#   $7 = 标题颜色（可选，默认 #ffffffdd；Top3 场景可传 #ffffff）
#   $8 = 行高（可选，默认 78）
#   $9 = 边框描边色（可选，默认 #ffffff15）
svg_list_row() {
  local num="$1" y="$2" title="$3" right_text="$4"
  local right_color="${5:-#ffffff99}"
  local bg_color="${6:-#ffffff0a}"
  local title_color="${7:-#ffffffdd}"
  local row_h="${8:-78}"
  local stroke_color="${9:-#ffffff15}"
  # 兼容别名：调用方可传 "highlight" 快捷切到高亮底
  [ "$bg_color" = "highlight" ] && bg_color="#ffffff12"
  # 文字基线：默认行高 78 → y+48；其它行高按比例对齐（垂直居中 + 字号矫正）
  local text_y=$((y + row_h * 48 / 78))
  cat <<EOF
  <rect x="50" y="${y}" width="980" height="${row_h}" fill="${bg_color}" stroke="${stroke_color}" stroke-width="1"/>
  <text x="85" y="${text_y}" font-family="${CARD_FONT}" font-size="28" font-weight="600" fill="${title_color}">${num}  ${title}</text>
  <text x="970" y="${text_y}" font-family="${CARD_FONT}" font-size="22" fill="${right_color}" text-anchor="end">${right_text}</text>
EOF
}

# 分组小标题行（多 channel 榜单用：如「热搜」「电视剧」）
# 参数：
#   $1 = y坐标
#   $2 = 分组名
#   $3 = 右侧说明（可为空，如条数）
#   $4 = 行高（可选，默认 52）
#   $5 = 标题色（可选，默认 #ffffffcc）
svg_group_title() {
  local y="$1" name="$2" right_text="${3:-}" row_h="${4:-52}" color="${5:-#ffffffcc}"
  local text_y=$((y + row_h * 34 / 52))
  cat <<EOF
  <rect x="50" y="${y}" width="980" height="${row_h}" fill="#ffffff14" stroke="#ffffff20" stroke-width="1"/>
  <text x="85" y="${text_y}" font-family="${CARD_FONT}" font-size="30" font-weight="700" fill="${color}">${name}</text>
  <text x="970" y="${text_y}" font-family="${CARD_FONT}" font-size="20" fill="#ffffff80" text-anchor="end">${right_text}</text>
EOF
}

# 文本模式兜底：把 SVG 里的 <text> 抽成纯文本行，作为问答内容返回
# 参数: $1=SVG 文件路径
# 返回: 取到文字=0；文件为空 / 无文字=1
# 说明: 部分卡片脚本没接入 emit_raw（正文在拼 SVG 时才成形），
#       CARD_OUTPUT_MODE=data 时不渲染 PNG，直接从 SVG 取文字交回贾维斯作答。
emit_svg_text() {
  local svg_file="$1"
  [ -s "$svg_file" ] || return 1
  # 只做字符串抽取，不用 XML 解析器：SVG 可能含外链 / 实体，避免 XXE 一类风险
  python3 - "$svg_file" 2>/dev/null <<'PY'
import re, sys, html
raw = open(sys.argv[1], encoding='utf-8', errors='ignore').read()
lines = []
for node in re.findall(r'<text[^>]*>.*?</text>', raw, re.S):
    text = html.unescape(re.sub(r'<[^>]+>', '', node)).strip()
    if text:
        lines.append(text)
out = '\n'.join(lines)
print(out)
sys.exit(0 if out.strip() else 1)
PY
}

# ==========================================
# 统一文本出口（PNG 卡片生成 / 企微图片推送已下线）
# ==========================================
# 参数: $1=SVG 文件路径；$2=输出 PNG 路径（兼容旧调用签名，不再写文件）；$3/$4 忽略
# 说明: 各业务脚本末尾统一调用本函数。SVG 拼装仍保留（svg_header / svg_list_row 等），
#       因为未接入 emit_raw 的脚本靠 emit_svg_text 从 SVG 抽文字作为 data 模式兜底；
#       接入了 emit_raw 的脚本由 flush_raw_output 直接吐原始数据文本并退出。
render_card() {
  local svg_file="$1"
  if command -v flush_raw_output >/dev/null 2>&1 && [ -s "${CARD_RAW_FILE:-}" ]; then
    flush_raw_output
  fi
  if emit_svg_text "$svg_file"; then
    exit 0
  fi
  echo "FAILED: 文本输出未取到内容"
  return 1
}

# 计算 Top10 列表卡片高度
# 参数: $1=条目数量 $2=行高(可选,默认92) $3=起始y(可选,默认195) $4=底部留白(可选,默认70)
calc_list_height() {
  local count="${1:-10}" row_h="${2:-92}" start_y="${3:-195}" padding="${4:-70}"
  echo $(( start_y + count * row_h + padding ))
}
