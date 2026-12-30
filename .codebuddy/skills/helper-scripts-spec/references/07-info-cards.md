# 7. 信息卡片脚本（`scripts/tools/`）

> ⚠️ **PNG 出图已下线**：`rsvg-convert` 渲染与企微图片推送已移除，脚本统一输出内容文本。
> SVG 拼装（`card_utils.sh` + `svg_header` / `svg_list_row` 等）仍保留，因为 `emit_svg_text`
> 靠它给未接入 `emit_raw` 的脚本做文本兜底；本文的渲染规格部分仅作历史资料。

`scripts/tools/` 下是一类取数脚本——抓数据 → 拼 SVG → 输出内容文本（`flush_raw_output` 或 `emit_svg_text`）。这类脚本与常规提醒脚本有几点显著不同，独立约定如下。

## 何时遵循本文件

- 在 `scripts/tools/` 下新增任何卡片生成脚本（天气、排行、行情、新闻等）
- 修改 `card_utils.sh` 公共库
- 修 SVG 渲染相关 bug（字体乱码、tofu、emoji 乱码）

仅改 `is_cn_workday.sh` 这类纯数据工具不需要遵循这里，回到通用规范即可。

## 1. 必须用 `card_utils.sh` 而非手写 SVG

```bash
#!/bin/bash
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/card_utils.sh"
```

原因：30+ 个卡片的视觉一致性（字体、渐变、水印、行高）全靠这一个文件。任何想"只改我这个卡片的行高"的冲动都应该被压制——要改就改 `card_utils.sh` 的默认值，影响全局。

常用 API（详细签名见 `../../info-cards/references/card-spec.md`）：

| 函数 | 作用 |
|------|------|
| `svg_header h bg1 bg2 title subtitle` | 渐变头部（含标题 / 副标题 / 分隔线） |
| `svg_list_row num y title right` | 单行列表项 |
| `svg_footer h source` | 数据来源 + 水印 + 闭合 |
| `calc_list_height count` | 根据条目数计算总高度 |
| `render_card svg_file png_file` | 统一文本出口（PNG 渲染已下线） |
| `fetch_url url [timeout]` | 带 UA 和超时的 curl |
| `get_date_str` / `get_datetime_str` | 中文日期串 |

## 2. 输出契约（文本）

```bash
# 各脚本末尾统一交给 render_card：输出暂存数据或从 SVG 抽出的文字，并退出
render_card "$SVG_FILE" "$OUTPUT_FILE"
```

`card.sh` 强制 `CARD_OUTPUT_MODE=data`，`trigger_script` 也注入 data 模式；`render_card` 只做文本出口，
不再写 PNG、不再 `echo` 图片路径。stdout 是内容文本，调用方按文本消息回显；定时推送由
`custom_rules/skill_text.sh` 交给 LLM 排版 Markdown 后发送。

## 3. log_utils.sh 可以 source

取数脚本**可以且推荐** `source log_utils.sh`——`log_utils._log` 把日志写到 **stderr** 并入库，
**不走 stdout**，不会污染文本输出通道。日志里不要混进 stdout 契约内容。

## 4. SVG 文本兜底注意点

- **禁止 emoji**：历史上 `rsvg-convert` 不支持彩色 emoji 字体；文本抽取同样会出现方块。符号用 Unicode 几何字符（▲ ▼ ● ★）或实体引用。
- **时区显式**：所有 `date` 命令加 `TZ=Asia/Shanghai`，cron 被 systemd 启动时继承的是 UTC。
- **XML 特殊字符转义**：API 返回的标题里的 `& < > " '` 要在拼进 SVG 前转义。
- **影视综艺去重**：`中配版` / `中文版` / `国语版` 是同一部剧，按主标题去重保留第一个。

## 5. 定时任务不在脚本里

这类脚本的"工作日才推""价格变动才推"等闸门**不写在脚本内部**，由 cron 外层控制（通过 `is_cn_workday.sh` 等工具脚本的退出码判断）。脚本本身永远是"调我我就出图"。这样手动触发不会被业务规则误拦。

详情（当前 cron 配置、油价缓存机制）见 `../../info-cards/references/schedule.md`。
