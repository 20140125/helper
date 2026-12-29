#!/usr/bin/env python3
"""新股日历播报 —— 供 Hermes cron 每日 09:10 执行（no_agent=True）。

播报三类当日事件：**今日申购 / 今日公布中签 / 今日上市**。
stdout 即推送正文；**无消息时输出空字符串 → Hermes 静默，不推送任何内容**。

数据源：东方财富 RPTA_APP_IPOAPPLY（含沪深 + 北交所，含申购日/中签公布日/
        上市日/发行价/中签率/中签号码）
交易日判断：`westock trade-calendar --date YYYY-MM-DD`（A股交易日历，权威口径）。
  · 申购、上市：只在 A股交易日播报（交易所行为，必在交易日）。
  · 公布中签：按自然日播报 —— 中签/配售结果公告常在周日或节假日披露
    （如 2026-12-14 周日），若套用交易日历会漏报，故不受交易日限制。
  命令不可用时退化为周一~周五。
全程 urllib，无第三方依赖；任一数据源失败时按"宁可漏报不误报"处理并打 stderr。
"""
import json
import subprocess
import sys
import time
import urllib.request
from datetime import date, datetime, timedelta

IPO_API = ('https://datacenter-web.eastmoney.com/api/data/v1/get?'
           'reportName=RPTA_APP_IPOAPPLY&columns=ALL&pageNumber=1&pageSize=200'
           '&sortColumns=APPLY_DATE&sortTypes=-1&source=WEB&client=WEB')
HEADERS = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
           'Referer': 'https://data.eastmoney.com/'}

def http_get(url, timeout=20, retries=2):
    for _ in range(retries):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            return urllib.request.urlopen(req, timeout=timeout).read().decode('utf-8', 'replace')
        except Exception:
            time.sleep(1)
    return ''


def is_trading_day(today):
    """以 westock A股交易日历为准；命令不可用时退化为周一~周五。"""
    try:
        out = subprocess.run(
            ['westock', 'trade-calendar', '--date', today],
            capture_output=True, text=True, timeout=30,
        )
        if out.returncode == 0 and today in out.stdout:
            # 匹配 "| 2026-12-09 | 是 |" 这类行
            for line in out.stdout.splitlines():
                if line.strip().startswith('|') and today in line:
                    cells = [c.strip() for c in line.strip().strip('|').split('|')]
                    if len(cells) >= 2 and cells[0] == today:
                        return cells[1] == '是'
    except Exception as e:
        print(f'[warn] westock trade-calendar: {e}', file=sys.stderr)
    # 兜底：仅排除周末（不排除调休上班日，股市休市由上面的权威源处理）
    d = date.fromisoformat(today)
    return d.weekday() < 5


def fetch_ipo():
    raw = http_get(IPO_API)
    if not raw:
        raise RuntimeError('IPO API empty')
    obj = json.loads(raw)
    if not obj.get('success'):
        raise RuntimeError('IPO API: ' + str(obj.get('message')))
    return ((obj.get('result') or {}).get('data') or [])


def fmt_price(v):
    return f'{float(v):.2f} 元' if v else '待定价'


def market_of(code, name_new, trade_market):
    if code.startswith(('92', '83', '87', '43', '920')) or '北交所' in str(name_new or ''):
        return '北交所'
    if str(code).startswith('688'):
        return '科创板'
    if str(code).startswith('30'):
        return '创业板'
    if str(code).startswith(('60', '605')):
        return '沪市主板'
    if str(code).startswith('00'):
        return '深市主板'
    return str(trade_market or '') or '—'


def fmt_rate(v):
    """中签率/配售比例：0.02328204 → 2.33%"""
    try:
        f = float(v)
        return f'{f * 100:.4f}%'.rstrip('0').rstrip('.') if f else None
    except (TypeError, ValueError):
        return None


def ballot_brief(v):
    """中签号码太长，只摘取前几段末位数做摘要。"""
    s = str(v or '').strip()
    if not s or s == 'None':
        return None
    parts = [p.strip() for p in s.split('；') if p.strip()]
    if len(parts) > 3:
        return '；'.join(parts[:3]) + f' …（共 {len(parts)} 段）'
    return s


def build_message(today, rows, trading_day):
    apply_list = [r for r in rows if str(r.get('APPLY_DATE') or '')[:10] == today]
    list_list = [r for r in rows if str(r.get('LISTING_DATE') or '')[:10] == today]
    # 中签/配售结果公告按自然日披露，不受交易日限制；沪深用 BALLOT_NUM_DATE，
    # 北交所用 RESULT_NOTICE_DATE（两者通常同日，去重合并）。
    ballot_rows = {}
    for r in rows:
        for f in ('BALLOT_NUM_DATE', 'RESULT_NOTICE_DATE'):
            if str(r.get(f) or '')[:10] == today:
                ballot_rows[r.get('SECURITY_CODE') or r.get('SECURITY_NAME')] = r
                break
    ballot_list = list(ballot_rows.values())

    # 申购与上市是交易所行为，必在交易日；非交易日即便接口有脏数据也不播。
    if not trading_day:
        apply_list, list_list = [], []
    if not apply_list and not ballot_list and not list_list:
        return ''

    lines = [f'📅 新股日历 · {today}']

    if apply_list:
        lines.append('')
        lines.append(f'**今日申购（{len(apply_list)} 只）**')
        for r in apply_list:
            code = r.get('SECURITY_CODE') or ''
            nm = r.get('SECURITY_NAME') or ''
            mkt = market_of(code, r.get('MARKET_TYPE_NEW'), r.get('TRADE_MARKET'))
            price = fmt_price(r.get('ISSUE_PRICE'))
            apply_code = r.get('APPLY_CODE') or code
            upper = r.get('ONLINE_APPLY_UPPER')
            pe = r.get('AFTER_ISSUE_PE') or r.get('PREDICT_ISSUE_PE')
            extra = []
            if upper:
                extra.append(f'申购上限 {int(upper)} 股')
            if pe:
                extra.append(f'发行市盈率 {float(pe):.2f} 倍')
            lines.append(
                f'- **{nm}（{code}）** · {mkt}｜发行价 {price}｜申购代码 {apply_code}'
                + ('｜' + '、'.join(extra) if extra else '')
            )
            if mkt == '北交所':
                lines.append('  · 全额缴资、比例配售；T+2 出配售结果')
            else:
                pay = str(r.get('BALLOT_PAY_DATE') or '')[:10]
                if pay and pay != 'None':
                    lines.append(f'  · 市值配售、摇号中签；缴款日 {pay}')

    if ballot_list:
        lines.append('')
        lines.append(f'**今日公布中签（{len(ballot_list)} 只）**')
        for r in ballot_list:
            code = r.get('SECURITY_CODE') or ''
            nm = r.get('SECURITY_NAME') or ''
            mkt = market_of(code, r.get('MARKET_TYPE_NEW'), r.get('TRADE_MARKET'))
            price = fmt_price(r.get('ISSUE_PRICE'))
            rate = fmt_rate(r.get('ONLINE_ISSUE_LWR') or r.get('ONLINE_ISSUE_RATIO'))
            head = f'- **{nm}（{code}）** · {mkt}｜发行价 {price}'
            if rate:
                head += f'｜{"中签率" if "北京" not in str(r.get("TRADE_MARKET") or "") and "北交所" not in mkt else "配售比例"} {rate}'
            lines.append(head)
            nums = ballot_brief(r.get('BALLOT_NUM'))
            if nums:
                lines.append(f'  · 中签号：{nums}')
            pay = str(r.get('BALLOT_PAY_DATE') or '')[:10]
            if pay and pay != 'None':
                lines.append(f'  · 中签缴款日 {pay}')
            elif '北交所' in mkt:
                lines.append('  · 全额缴资、比例配售，配售结果已公布')
            else:
                lines.append('  · 摇号中签结果已公布')

    if list_list:
        lines.append('')
        lines.append(f'**今日上市（{len(list_list)} 只）**')
        for r in list_list:
            code = r.get('SECURITY_CODE') or ''
            nm = r.get('SECURITY_NAME') or ''
            mkt = market_of(code, r.get('MARKET_TYPE_NEW'), r.get('TRADE_MARKET'))
            lines.append(f'- **{nm}（{code}）** · {mkt}｜发行价 {fmt_price(r.get("ISSUE_PRICE"))}')

    lines.append('')
    lines.append('数据来源：东方财富新股日历（RPTA_APP_IPOAPPLY）')
    return '\n'.join(lines)


def main():
    today = datetime.now().strftime('%Y-%m-%d')
    trading_day = is_trading_day(today)
    try:
        rows = fetch_ipo()
    except Exception as e:
        print(f'[error] {e}', file=sys.stderr)
        raise  # 非零退出会让 Hermes 发故障告警，避免静默失效
    msg = build_message(today, rows, trading_day)
    if msg:
        sys.stdout.write(msg + '\n')
    # 三类事件均无 → 空 stdout → Hermes 静默，不推送


if __name__ == '__main__':
    main()
