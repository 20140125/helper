#!/usr/bin/env python3
"""A股收盘数据快照 —— 供 Hermes cron 每工作日 15:00 复盘任务预注入。

stdout 输出结构化纯文本，会作为 context 注入 agent prompt。
设计要点：
  - 以腾讯/新浪接口返回的「交易日期」为准，不假定今天就是交易日（节假日会返回最近交易日）
  - 15:00 触发时做「收盘就绪」检查：等接口时间戳 >= 15:01 再取数，避免拿到盘中快照
  - 东财板块榜常整片不可用，带 host fallback；全挂时标注，由 agent 用个股三榜反推主线
  - 全程 urllib，无第三方依赖；单源失败不影响其余段输出
"""
import json
import re
import sys
import time
import urllib.request
from datetime import datetime

IDX_CODES = 'sh000001,sz399001,sz399006,sh000300,sh000016,sh000688,sh000905,sh000852,bj899050,sh000985'
TENCENT_URL = 'https://qt.gtimg.cn/q=' + IDX_CODES
SINA_IDX_URL = 'https://hq.sinajs.cn/list=sh000001'
EM_URL = ('https://{h}.push2.eastmoney.com/api/qt/clist/get?pn=1&pz=10&po={po}&np=1'
          '&fltt=2&invt=2&fid=f3&fs=m:90+t:2&fields=f3,f14,f104,f105,f128,f136')
SINA_BASE = ('https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/'
             'Market_Center.getHQNodeData?page={page}&num=100&sort={sort}&asc={asc}'
             '&node=hs_a&symbol=&_s_r_a=page')
HEADERS = {'User-Agent': 'Mozilla/5.0', 'Referer': 'https://finance.sina.com.cn'}


def http_get(url, decode='utf-8', timeout=15, retries=2):
    req = urllib.request.Request(url, headers=HEADERS)
    for _ in range(retries):
        try:
            return urllib.request.urlopen(req, timeout=timeout).read().decode(decode, errors='replace')
        except Exception:
            time.sleep(1)
    return ''


def parse_indices():
    """返回 (rows, trade_date, ts_str)。rows: [(name, price, chg, pct, amt_yi)]"""
    raw = http_get(TENCENT_URL, decode='gbk', timeout=20)
    rows, trade_date, ts = [], '', ''
    for line in raw.strip().split('\n'):
        line = line.strip()
        if '="' not in line:
            continue
        body = line.split('="', 1)[1].rstrip('";')
        p = body.split('~')
        if len(p) < 38:
            continue
        try:
            name, price = p[1], p[3]
            chg, pct = p[31], p[32]
            amt_wan = float(p[37])          # 万元
            rows.append((name, price, chg, pct, amt_wan / 1e4))  # -> 亿元
        except (ValueError, IndexError):
            continue
        # 时间戳形如 20261105150200 —— 用正则找，避免字段偏移
        m = re.search(r'\b(20\d{12})\b', body)
        if m and not ts:
            ts = m.group(1)
            trade_date = f'{ts[0:4]}-{ts[4:6]}-{ts[6:8]}'
    return rows, trade_date, ts


def wait_for_close(ts, max_wait=70):
    """15:00 触发时，接口时间戳可能还是盘中。等到 >= 15:01 再取数。"""
    deadline = time.time() + max_wait
    while ts and len(ts) >= 12:
        hhmm = int(ts[8:12])
        if hhmm >= 1501 or time.time() > deadline:
            return
        time.sleep(15)
        _, _, ts = parse_indices()
    return


def fetch_page(page, sort='changepercent', asc=0, retries=2):
    url = SINA_BASE.format(page=page, sort=sort, asc=asc)
    for _ in range(retries):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            return json.load(urllib.request.urlopen(req, timeout=20))
        except Exception:
            time.sleep(1)
    return []


def pct(x):
    try:
        return float(x['changepercent'])
    except (KeyError, TypeError, ValueError):
        return 0.0


def amt(x):
    try:
        return float(x['amount']) / 1e8   # 元 -> 亿元
    except (KeyError, TypeError, ValueError):
        return 0.0


def scan_direction(asc, want_positive, max_pages=60):
    out, page = [], 1
    while page <= max_pages:
        data = fetch_page(page, 'changepercent', asc)
        if not data:
            break
        out += [x for x in data if (pct(x) > 0) == want_positive]
        if (pct(data[-1]) > 0) != want_positive:
            break
        page += 1
    return out


def em_boards(po):
    """东财行业板块榜。返回 (rows, ok)。"""
    for h in ('1', '2', '7', '23'):
        raw = http_get(EM_URL.format(h=h, po=po), timeout=8, retries=1)
        if not raw:
            continue
        try:
            diff = (json.loads(raw).get('data') or {}).get('diff') or []
        except Exception:
            continue
        rows = []
        for d in diff:
            rows.append((d.get('f14', ''), d.get('f3', ''), d.get('f128', '')))
        if rows:
            return rows, True
    return [], False


def main():
    today = datetime.now().strftime('%Y-%m-%d')
    print('=== A股收盘数据快照（cron 预注入）===')
    print('抓取时间: ' + datetime.now().strftime('%Y-%m-%d %H:%M:%S CST'))

    rows, trade_date, ts = parse_indices()
    wait_for_close(ts)
    rows, trade_date, ts = parse_indices()   # 就绪后重取

    # 新浪交叉验证交易日
    sina_raw = http_get(SINA_IDX_URL, decode='gbk', timeout=15)
    sina_date = ''
    m = re.search(r'\b(20\d{2}-\d{2}-\d{2})\b', sina_raw)
    if m:
        sina_date = m.group(1)

    ok_day = bool(trade_date) and (trade_date == today) and (not sina_date or sina_date == today)
    print(f'数据交易日: {trade_date or "未知"}  (腾讯时间戳 {ts or "n/a"}, 新浪 {sina_date or "n/a"})')
    if not ok_day:
        print(f'交易日校验: ⚠️ 非交易日 —— 接口最新交易日 {trade_date or "未知"}，今日 {today}。'
              '请只回复一句「今日 A 股休市（最近交易日 YYYY-MM-DD），无当日复盘」，不要生成复盘报告。')
        return
    print('交易日校验: OK（今日为交易日，数据为当日收盘）')

    print()
    print('--- 指数（收盘/涨跌/幅度/成交额）---')
    for name, price, chg, p, a in rows:
        print(f'{name} {price} {chg} {p}% 额{a:.0f}亿')
    # 两市成交额 = 沪市(上证指数) + 深市(深证成指)，与常见口径一致
    amt_map = {name: a for name, price, chg, p, a in rows}
    sh_amt = amt_map.get('上证指数', 0)
    sz_amt = amt_map.get('深证成指', 0)
    if sh_amt and sz_amt:
        print(f'[参考] 两市总成交额约 {sh_amt + sz_amt:.0f}亿（沪市+深市口径）')

    ups = scan_direction(0, True)
    dns = scan_direction(1, False)
    allx = ups + dns
    print()
    print('--- 市场宽度 ---')
    print(f'上涨{len(ups)} 下跌{len(dns)} '
          f'涨停(≥9.8%){sum(1 for x in allx if pct(x) >= 9.8)} '
          f'跌停(≤-9.8%){sum(1 for x in allx if pct(x) <= -9.8)} '
          f'涨超5%{sum(1 for x in allx if pct(x) >= 5)} '
          f'跌超5%{sum(1 for x in allx if pct(x) <= -5)}')

    def show(title, data, reverse=True, n=10):
        print()
        print(f'--- {title} ---')
        for x in sorted(data, key=pct, reverse=reverse)[:n]:
            print(f'{pct(x):+.2f}%  {x.get("name","")}  {x.get("code","")}  额{amt(x):.1f}亿')

    show('涨幅TOP10', allx, True)
    show('跌幅TOP10', allx, False)
    print()
    print('--- 成交额TOP12 ---')
    for x in sorted(allx, key=amt, reverse=True)[:12]:
        print(f'{pct(x):+.2f}%  {x.get("name","")}  {x.get("code","")}  {amt(x):.1f}亿')

    for label, po in (('板块领涨', 1), ('板块领跌', 0)):
        b, ok = em_boards(po)
        print()
        if not ok:
            print(f'--- {label} --- ⚠️ 东财板块榜接口不可用，请用上方个股三榜反推当日主线板块')
        else:
            print(f'--- {label}（行业）---')
            for name, chg, lead in b:
                print(f'{chg}%  {name}  领涨股:{lead}')

    print()
    print('=== 数据结束 ===')


if __name__ == '__main__':
    main()
