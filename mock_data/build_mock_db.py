"""
把 mock_data/*.csv ＋ 手工示範資料，組成前端可以直接載入的 mock/mock-db.js
執行：python mock_data/build_mock_db.py   （要先跑過 generate_mock.py）
輸出：mock/mock-db.js  →  window.MOCK_DB = {...}
欄位名稱、列舉值完全依照 docs/backend-spec.md。
is_mock=false 的事件是真實新聞（附原文連結）；其餘都是模擬資料。
"""
import csv
import json
import os
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "mock", "mock-db.js")
TS = "2026-10-05T09:00:00+08:00"


def read_csv(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as fp:
        rows = list(csv.DictReader(fp))
    for r in rows:
        for k, v in list(r.items()):
            if k == "is_mock":
                r[k] = v == "true"
            elif k in ("policies", "premium_twd", "avg_premium_twd"):
                r[k] = int(v)
    return rows


banks = read_csv("banks.csv")
self_products = read_csv("self_products.csv")
bank_sales = read_csv("bank_sales.csv")
segments_raw = read_csv("customer_segments.csv")
BANK_NAME = {b["id"]: b["name"] for b in banks}

# ---------- companies ----------
companies = [
    {"id": "cardif", "name": "法國巴黎人壽", "short_name": "法巴", "is_self": True, "group_name": "BNP Paribas Cardif"},
    {"id": "allianz", "name": "安聯人壽", "short_name": "安聯", "is_self": False, "group_name": "Allianz"},
    {"id": "prudential", "name": "保誠人壽", "short_name": "保誠", "is_self": False, "group_name": "Prudential"},
    {"id": "chubb", "name": "安達人壽", "short_name": "安達", "is_self": False, "group_name": "Chubb"},
    {"id": "aia", "name": "友邦人壽", "short_name": "友邦", "is_self": False, "group_name": "AIA"},
    {"id": "cathay", "name": "國泰人壽", "short_name": "國泰", "is_self": False, "group_name": "國泰金控"},
    {"id": "fubon", "name": "富邦人壽", "short_name": "富邦", "is_self": False, "group_name": "富邦金控"},
    {"id": "kgi", "name": "凱基人壽", "short_name": "凱基", "is_self": False, "group_name": "開發金控"},
    {"id": "nanshan", "name": "南山人壽", "short_name": "南山", "is_self": False, "group_name": "南山"},
    {"id": "taishin", "name": "台新人壽", "short_name": "台新", "is_self": False, "group_name": "台新新光金控"},
]

# ---------- products（自家來自 CSV，競品為手工示範） ----------
products = []
for p in self_products:
    products.append({"id": p["id"], "company_id": "cardif", "name": p["name"], "line": p["line"],
                     "currency": p["currency"], "channels": ["bank"], "status": "on_sale",
                     "launch_date": p["launch_month"] + "-01", "end_date": None,
                     "source_url": None, "is_mock": True})
RIVALS = [
    ("r_allianz_inv", "allianz", "投資型變額年金（模擬）", "investment", "USD"),
    ("r_allianz_par", "allianz", "美元分紅終身壽險（模擬）", "participating", "USD"),
    ("r_prudential_inv", "prudential", "投資型壽險（模擬）", "investment", "USD"),
    ("r_cathay_mtg", "cathay", "房貸定期壽險（模擬）", "mortgage_term", "TWD"),
    ("r_kgi_usd", "kgi", "美元利變終身壽險（模擬）", "usd_interest", "USD"),
    ("r_fubon_ann", "fubon", "美元利變年金（模擬）", "annuity", "USD"),
    ("r_nanshan_par", "nanshan", "分紅終身壽險（模擬）", "participating", "TWD"),
    ("r_taishin_usd", "taishin", "美元利變終身壽險（模擬）", "usd_interest", "USD"),
]
for pid, cid, name, line, cur in RIVALS:
    products.append({"id": pid, "company_id": cid, "name": name, "line": line, "currency": cur,
                     "channels": ["bank", "agent"], "status": "on_sale", "launch_date": "2025-03-01",
                     "end_date": None, "source_url": None, "is_mock": True})

# ---------- product_versions（每張 1–2 版，用來展示差異） ----------
def spec(**kw):
    base = {"issue_age": "0-75", "pay_years": [6, 10, 20], "min_premium": 30000,
            "fee_front_pct": None, "mgmt_fee_pct": None, "surrender_fee": None,
            "declared_rate_pct": None, "guaranteed": None, "fund_count": None, "dividend_type": None}
    base.update(kw)
    return base

product_versions = [
    {"id": "v_allianz_inv_1", "product_id": "r_allianz_inv", "captured_at": "2026-06-01T00:00:00+08:00",
     "specs": spec(min_premium=100000, fee_front_pct=3.0, mgmt_fee_pct=1.5, surrender_fee="前5年 5/4/3/2/1%", fund_count=120)},
    {"id": "v_allianz_inv_2", "product_id": "r_allianz_inv", "captured_at": "2026-09-15T00:00:00+08:00",
     "specs": spec(min_premium=100000, fee_front_pct=3.0, mgmt_fee_pct=1.2, surrender_fee="前4年 4/3/2/1%", fund_count=135)},
    {"id": "v_allianz_par_1", "product_id": "r_allianz_par", "captured_at": "2026-07-01T00:00:00+08:00",
     "specs": spec(pay_years=[6, 10], min_premium=3000, guaranteed="保證給付＋非保證紅利", dividend_type="增額繳清／現金")},
    {"id": "v_cathay_mtg_1", "product_id": "r_cathay_mtg", "captured_at": "2026-03-01T00:00:00+08:00",
     "specs": spec(issue_age="20-65", pay_years=[10, 20, 30], min_premium=3000, guaranteed="保額隨房貸遞減")},
    {"id": "v_cathay_mtg_2", "product_id": "r_cathay_mtg", "captured_at": "2026-09-01T00:00:00+08:00",
     "specs": spec(issue_age="20-70", pay_years=[10, 20, 30], min_premium=2000, guaranteed="保額隨房貸遞減，附健康加值")},
    {"id": "v_kgi_usd_1", "product_id": "r_kgi_usd", "captured_at": "2026-08-01T00:00:00+08:00",
     "specs": spec(pay_years=[2, 6], min_premium=1000, declared_rate_pct=4.15)},
    {"id": "v_kgi_usd_2", "product_id": "r_kgi_usd", "captured_at": "2026-09-01T00:00:00+08:00",
     "specs": spec(pay_years=[2, 6], min_premium=1000, declared_rate_pct=4.00)},
    {"id": "v_par_01_1", "product_id": "p_par_01", "captured_at": "2026-01-01T00:00:00+08:00",
     "specs": spec(pay_years=[6, 10, 20], min_premium=3000, guaranteed="保證給付＋非保證紅利", dividend_type="增額繳清")},
    {"id": "v_mtg_01_1", "product_id": "p_mtg_01", "captured_at": "2026-01-01T00:00:00+08:00",
     "specs": spec(issue_age="20-65", pay_years=[10, 20, 30], min_premium=2500, guaranteed="保額隨房貸遞減")},
]
for v in product_versions:
    v.update({"doc_url": None, "is_mock": True})

# ---------- declared_rates（12 個月） ----------
MONTHS12 = [f"2025-{m:02d}" for m in (10, 11, 12)] + [f"2026-{m:02d}" for m in range(1, 10)]
RATE_BASE = {"p_usd_01": 4.10, "p_ann_01": 4.25, "r_kgi_usd": 4.15, "r_fubon_ann": 4.20, "r_taishin_usd": 4.05}
declared_rates = []
for pid, base in RATE_BASE.items():
    cur = next(p["currency"] for p in products if p["id"] == pid)
    for i, m in enumerate(MONTHS12):
        r = base
        if pid == "r_kgi_usd" and m >= "2026-09":
            r = base - 0.15                      # 模擬：凱基 9 月調降 → rate_change 事件
        if pid == "r_fubon_ann" and m >= "2026-08":
            r = base + 0.10                      # 模擬：富邦 8 月調升
        declared_rates.append({"product_id": pid, "month": m, "rate_pct": round(r, 2), "currency": cur})

# ---------- premium_samples（標準被保人 40 歲男、20 年繳、保額 100 萬） ----------
premium_samples = [
    {"product_id": pid, "age": 40, "gender": "M", "pay_years": 20, "sum_insured": 1_000_000, "annual_premium": prem}
    for pid, prem in [("p_par_01", 52_800), ("r_allianz_par", 50_900), ("r_nanshan_par", 55_300),
                      ("p_mtg_01", 3_150), ("r_cathay_mtg", 2_780)]
]

# ---------- fund_lineups ----------
def fund(pid, code, name, cls, first, last):
    return {"product_id": pid, "fund_code": code, "fund_name": name, "asset_class": cls,
            "first_seen": first, "last_seen": last}

fund_lineups = [
    fund("p_inv_01", "F001", "全球股票基金（模擬）", "equity", "2024-01-01", "2026-09-30"),
    fund("p_inv_01", "F002", "美國投資等級債基金（模擬）", "bond", "2024-01-01", "2026-09-30"),
    fund("p_inv_01", "F003", "亞洲高股息基金（模擬）", "equity", "2024-01-01", "2026-06-30"),
    fund("p_inv_01", "F004", "全球多重資產基金（模擬）", "multi_asset", "2026-07-01", "2026-09-30"),
    fund("r_prudential_inv", "P101", "AI 科技主題基金（模擬）", "equity", "2026-09-01", "2026-09-30"),
    fund("r_prudential_inv", "P102", "全球半導體基金（模擬）", "equity", "2026-09-01", "2026-09-30"),
    fund("r_prudential_inv", "P103", "電動車主題基金（模擬）", "equity", "2026-09-01", "2026-09-30"),
    fund("r_prudential_inv", "P090", "新興市場債基金（模擬）", "bond", "2024-05-01", "2026-08-31"),
    fund("r_allianz_inv", "A201", "收益成長基金（模擬）", "multi_asset", "2025-01-01", "2026-09-30"),
]

# ---------- market_stats（真實公開數字） ----------
market_stats = [
    {"period": "2025", "metric": "new_premium_total", "dimension": "all", "value": 1_007_400_000_000, "unit": "TWD",
     "source": "聯合報 2026 引壽險公會統計", "source_url": "https://udn.com/news/story/7239/9275783"},
    {"period": "2025", "metric": "channel_share", "dimension": "bank", "value": 40.23, "unit": "pct",
     "source": "聯合報 2026 引壽險公會統計", "source_url": "https://udn.com/news/story/7239/9275783"},
    {"period": "2026H1", "metric": "new_premium_yoy", "dimension": "all", "value": 51.6, "unit": "pct",
     "source": "聯合報 2026", "source_url": "https://udn.com/news/story/7239/9632910"},
    {"period": "2026H1", "metric": "new_premium_yoy", "dimension": "annuity", "value": 111.6, "unit": "pct",
     "source": "聯合報 2026", "source_url": "https://udn.com/news/story/7239/9632910"},
]
for s in market_stats:
    s["is_mock"] = False

# ---------- 由銷量資料計算 A1–A4 的實際數字，寫進 sales_alert 事件 ----------
prem = defaultdict(int)       # (bank, month, line) -> premium
pol = defaultdict(int)        # (bank, month, line) -> policies
tot = defaultdict(int)        # (bank, month) -> premium
for r in bank_sales:
    prem[(r["bank_id"], r["month"], r["line"])] += r["premium_twd"]
    pol[(r["bank_id"], r["month"], r["line"])] += r["policies"]
    tot[(r["bank_id"], r["month"])] += r["premium_twd"]

def share(b, m, line):
    return round(prem[(b, m, line)] / tot[(b, m)] * 100, 1)

a1_from, a1_to = share("b_hncb", "2026-06", "investment"), share("b_hncb", "2026-09", "investment")
a2_from, a2_to = pol[("b_sinopac", "2026-07", "participating")], pol[("b_sinopac", "2026-09", "participating")]
a3_from, a3_to = pol[("b_tcb", "2026-08", "mortgage_term")], pol[("b_tcb", "2026-09", "mortgage_term")]
a3_pct = round((a3_to / a3_from - 1) * 100)

def age60(before):
    num = den = 0
    for r in segments_raw:
        if r["line"] != "investment" or (r["month"] >= "2026-05") == before:
            continue
        den += r["policies"]
        num += r["policies"] if r["age_band"] == "60+" else 0
    return round(num / den * 100, 1)

a4_from, a4_to = age60(True), age60(False)

# ---------- events ----------
def ev(id, type, title, summary, impact_text, impact_dir, importance, lines, company_ids, roles,
       sources, published_at, is_mock, product_ids=None, detail=None, confidence=0.8):
    return {"id": id, "type": type, "title": title, "summary": summary,
            "impact_text": impact_text, "impact_dir": impact_dir, "importance": importance,
            "lines": lines, "company_ids": company_ids, "product_ids": product_ids or [],
            "roles": roles, "sources": sources, "detail": detail or {},
            "ai_confidence": confidence, "is_mock": is_mock,
            "published_at": published_at, "created_at": published_at, "dedup_key": id}

def src(title, url, at):
    return [{"title": title, "url": url, "published_at": at}]

MOCK_SRC = lambda at: src("模擬資料", None, at)

events = [
    # ---- 真實新聞（is_mock=False） ----
    ev("evt_real_01", "new_product", "安聯人壽宣布 2026 年 7 月推出首張分紅保單",
       "投資型龍頭安聯人壽 2025 年 FYP 約 773 億元，宣布跨入分紅保單市場。",
       "直接進入法巴分紅保單戰場，且與法巴共用銀保通路客群", "negative", 5,
       ["participating"], ["allianz"], ["pm", "actuary", "marketing", "exec"],
       src("工商時報", "https://www.ctee.com.tw/news/20260314700016-430503", "2026-03-14T08:00:00+08:00"),
       "2026-03-14T08:00:00+08:00", False, ["r_allianz_par"], confidence=0.9),
    ev("evt_real_02", "news", "法巴人壽獲准辦理財富管理業務，推出高資產投資型商品",
       "法巴人壽獲准辦理財富管理業務，推出門檻 300 萬元的高資產投資型商品，提供 VIP／VVIP 服務。",
       "自家動態：高資產客群布局，可作為通路銷售主打", "positive", 3,
       ["investment"], ["cardif"], ["marketing", "channel", "investment", "exec"],
       src("聯合報", "https://udn.com/news/story/7239/9497168", "2026-05-20T08:00:00+08:00"),
       "2026-05-20T08:00:00+08:00", False, ["p_inv_02"], confidence=0.95),
    ev("evt_real_03", "regulation", "IFRS 17 與 TW-ICS 上路，各家商品轉向保障型、分紅與投資型",
       "2026 年起 IFRS 17 與新一代清償能力制度上路，壽險業商品策略轉向低保證、分紅與投資型。",
       "競爭將集中在法巴主力的投資型與分紅險，商品設計需重新檢視資本耗用", "neutral", 4,
       ["participating", "investment"], [], ["pm", "actuary", "exec"],
       src("工商時報", "https://www.ctee.com.tw/news/20260103700086-430305", "2026-01-03T08:00:00+08:00"),
       "2026-01-03T08:00:00+08:00", False, confidence=0.85),
    ev("evt_real_04", "news", "2026 上半年壽險新契約保費年增 51.6%，年金險年增 111.6%",
       "美元利變型與投資型商品是主要成長動能，年金險倍數成長。",
       "年金與美元利變市場快速擴大，法巴需確認是否跟進", "positive", 4,
       ["annuity", "usd_interest"], [], ["marketing", "exec", "pm"],
       src("聯合報", "https://udn.com/news/story/7239/9632910", "2026-08-10T08:00:00+08:00"),
       "2026-08-10T08:00:00+08:00", False, confidence=0.9),
    ev("evt_real_05", "news", "2025 年銀行通路賣保單占比 40.23%，創近四年新高",
       "銀行通路新契約保費逾 4,000 億元，占整體市場四成。",
       "法巴高度倚賴銀保通路，銀行端競爭將更激烈", "neutral", 3,
       [], [], ["channel", "marketing", "exec"],
       src("聯合報", "https://udn.com/news/story/7239/9275783", "2026-02-05T08:00:00+08:00"),
       "2026-02-05T08:00:00+08:00", False, confidence=0.9),
    # ---- 銷量異常（模擬，數字由銷量資料計算） ----
    ev("evt_alert_a1", "sales_alert", f"華南銀行投資型保費占比 3 個月從 {a1_from}% 降到 {a1_to}%",
       f"華南銀行投資型保費占比由 2026/06 的 {a1_from}% 下滑至 2026/09 的 {a1_to}%，同期其他銀行大致持平。",
       "可能被競品分紅新品分流，建議與該行理專溝通並推出投資型加碼方案", "negative", 5,
       ["investment"], ["cardif"], ["channel", "marketing", "exec"], MOCK_SRC("2026-10-01T09:00:00+08:00"),
       "2026-10-01T09:00:00+08:00", True,
       detail={"bank_id": "b_hncb", "metric": "premium_share", "from": a1_from, "to": a1_to,
               "period": ["2026-06", "2026-09"], "suggested_actions": [
                   "安排通路顧問駐點，了解理專改推哪家商品", "提供投資型與分紅的搭配銷售話術", "檢視該行投資型標的是否缺熱門主題"]}),
    ev("evt_alert_a2", "sales_alert", f"永豐銀行分紅險件數兩個月從 {a2_from} 件增至 {a2_to} 件",
       "新分紅商品於 2026/08 上市後，永豐銀行銷量明顯高於其他銀行。",
       "成功經驗可複製到其他銀行", "positive", 4,
       ["participating"], ["cardif"], ["marketing", "pm", "channel", "exec"], MOCK_SRC("2026-10-01T09:05:00+08:00"),
       "2026-10-01T09:05:00+08:00", True, ["p_par_02"],
       detail={"bank_id": "b_sinopac", "metric": "policies", "from": a2_from, "to": a2_to,
               "period": ["2026-07", "2026-09"], "suggested_actions": [
                   "整理永豐的銷售做法做成案例", "優先在合作金庫、兆豐複製教育訓練"]}),
    ev("evt_alert_a3", "sales_alert", f"合作金庫房貸壽險 9 月件數月減 {abs(a3_pct)}%",
       f"合作金庫房貸壽險由 8 月 {a3_from} 件降至 9 月 {a3_to} 件，同月國泰人壽調整房貸壽險條件。",
       "房貸壽險是法巴市占前二的主場，需評估費率是否跟進", "negative", 5,
       ["mortgage_term"], ["cardif", "cathay"], ["channel", "pm", "actuary", "exec"], MOCK_SRC("2026-10-01T09:10:00+08:00"),
       "2026-10-01T09:10:00+08:00", True, ["p_mtg_01", "r_cathay_mtg"],
       detail={"bank_id": "b_tcb", "metric": "policies_mom", "from": a3_from, "to": a3_to,
               "period": ["2026-08", "2026-09"], "suggested_actions": [
                   "轉交精算評估房貸壽險費率", "比較國泰新版條件與法巴差異，更新一頁比較卡"]}),
    ev("evt_alert_a4", "sales_alert", f"投資型買家 60 歲以上比例由 {a4_from}% 升至 {a4_to}%",
       "高資產投資型商品 2026/05 上市後，投資型客群明顯往高齡、高資產移動。",
       "需配合高齡友善與適合度評估流程，並調整銷售素材", "neutral", 3,
       ["investment"], ["cardif"], ["channel", "investment", "marketing"], MOCK_SRC("2026-10-01T09:15:00+08:00"),
       "2026-10-01T09:15:00+08:00", True,
       detail={"metric": "age_60_plus_share", "from": a4_from, "to": a4_to, "period": ["2025-01~2026-04", "2026-05~2026-09"]}),
    # ---- 其他模擬事件 ----
    ev("evt_mock_01", "rate_change", "【模擬】凱基人壽美元利變壽險宣告利率 4.15% → 4.00%",
       "9 月宣告利率調降 0.15 個百分點。", "法巴美元利變商品相對吸引力提高", "positive", 4,
       ["usd_interest"], ["kgi"], ["actuary", "pm", "channel"], MOCK_SRC("2026-09-01T10:00:00+08:00"),
       "2026-09-01T10:00:00+08:00", True, ["r_kgi_usd"], detail={"from": 4.15, "to": 4.00}),
    ev("evt_mock_02", "rate_change", "【模擬】富邦人壽美元利變年金宣告利率 4.20% → 4.30%",
       "8 月宣告利率調升 0.10 個百分點。", "年金市場競爭加劇，法巴年金商品宣告利率落後", "negative", 4,
       ["annuity"], ["fubon"], ["actuary", "pm", "marketing"], MOCK_SRC("2026-08-01T10:00:00+08:00"),
       "2026-08-01T10:00:00+08:00", True, ["r_fubon_ann"], detail={"from": 4.20, "to": 4.30}),
    ev("evt_mock_03", "product_change", "【模擬】安聯投資型變額年金管理費 1.5% → 1.2%，標的增至 135 檔",
       "同時縮短解約費用期間為 4 年。", "投資型費用優勢被拉近，影響法巴投資型銷售", "negative", 5,
       ["investment"], ["allianz"], ["pm", "actuary", "investment", "channel"], MOCK_SRC("2026-09-15T10:00:00+08:00"),
       "2026-09-15T10:00:00+08:00", True, ["r_allianz_inv"],
       detail={"version_from": "v_allianz_inv_1", "version_to": "v_allianz_inv_2"}),
    ev("evt_mock_04", "product_change", "【模擬】國泰人壽房貸壽險放寬投保年齡、最低保費降至 2,000 元",
       "投保年齡上限由 65 歲放寬至 70 歲，並附健康加值。", "直接衝擊法巴房貸壽險主場", "negative", 5,
       ["mortgage_term"], ["cathay"], ["pm", "actuary", "channel", "exec"], MOCK_SRC("2026-09-01T11:00:00+08:00"),
       "2026-09-01T11:00:00+08:00", True, ["r_cathay_mtg"],
       detail={"version_from": "v_cathay_mtg_1", "version_to": "v_cathay_mtg_2"}),
    ev("evt_mock_05", "fund_change", "【模擬】保誠投資型新增 3 檔 AI／科技主題基金，下架 1 檔新興市場債",
       "9 月標的調整。", "法巴下次半年標的檢視可參考熱門主題", "neutral", 3,
       ["investment"], ["prudential"], ["investment", "pm"], MOCK_SRC("2026-09-02T10:00:00+08:00"),
       "2026-09-02T10:00:00+08:00", True, ["r_prudential_inv"],
       detail={"added": ["P101", "P102", "P103"], "removed": ["P090"]}),
    ev("evt_mock_06", "regulation", "【模擬】外幣保單匯率風險揭露規定修正草案預告",
       "要求銷售外幣保單時加強匯率風險說明。", "美元利變、年金與分紅商品的 DM 與銷售流程需調整", "neutral", 3,
       ["usd_interest", "annuity", "participating"], [], ["pm", "marketing", "channel"], MOCK_SRC("2026-09-20T10:00:00+08:00"),
       "2026-09-20T10:00:00+08:00", True),
    ev("evt_mock_07", "news", "【模擬】友邦人壽推出年底美元保單加碼活動",
       "10–12 月投保美元保單享首年保費回饋。", "年底衝刺季，競品行銷力道增加", "negative", 3,
       ["usd_interest"], ["aia"], ["marketing", "channel"], MOCK_SRC("2026-10-02T10:00:00+08:00"),
       "2026-10-02T10:00:00+08:00", True, detail={"tags": ["campaign"]}),
    ev("evt_mock_08", "news", "【模擬】台新人壽與兩家公股銀行簽訂銀保合作",
       "擴大銀行通路布局。", "可能進入法巴既有合作銀行", "negative", 3,
       [], ["taishin"], ["channel", "exec"], MOCK_SRC("2026-09-25T10:00:00+08:00"),
       "2026-09-25T10:00:00+08:00", True),
    ev("evt_mock_09", "news", "【模擬】南山人壽公布分紅保單紅利實現率",
       "多數商品實現率超過 100%。", "分紅保單比較時，實現率是重要賣點", "neutral", 2,
       ["participating"], ["nanshan"], ["pm", "actuary"], MOCK_SRC("2026-09-10T10:00:00+08:00"),
       "2026-09-10T10:00:00+08:00", True),
]
events.sort(key=lambda e: e["published_at"], reverse=True)

# ---------- handoffs ----------
handoffs = [
    {"id": "h_001", "event_id": "evt_mock_04", "from_role": "pm", "to_role": "actuary", "created_by": "u_pm",
     "assignee": "u_actuary", "status": "in_progress", "note": "請評估房貸壽險最低保費是否可降到 2,000 元",
     "created_at": "2026-09-02T10:00:00+08:00", "updated_at": "2026-09-05T15:00:00+08:00"},
    {"id": "h_002", "event_id": "evt_mock_03", "from_role": "pm", "to_role": "actuary", "created_by": "u_pm",
     "assignee": None, "status": "open", "note": "安聯管理費降到 1.2%，我們的投資型費用結構要不要調？",
     "created_at": "2026-09-16T09:30:00+08:00", "updated_at": "2026-09-16T09:30:00+08:00"},
    {"id": "h_003", "event_id": "evt_alert_a1", "from_role": "channel", "to_role": "marketing", "created_by": "u_channel",
     "assignee": "u_marketing", "status": "done", "note": "華南銀行投資型下滑，需要行銷素材支援",
     "created_at": "2026-10-01T11:00:00+08:00", "updated_at": "2026-10-03T17:00:00+08:00"},
]

# ---------- ai_reports（預先產生的 AI 內容） ----------
ai_reports = [
    {"id": "rep_weekly_zh", "kind": "weekly", "role": "exec", "scope_key": "2026-W40", "lang": "zh",
     "content_md": "## 本週重點\n1. 國泰房貸壽險放寬條件，合作金庫房貸壽險 9 月月減逾三成，已轉交精算評估。\n"
                   "2. 安聯投資型管理費降至 1.2%，華南銀行投資型占比同步下滑。\n"
                   "3. 永豐銀行新分紅商品銷量亮眼，建議複製到其他銀行。\n\n## 建議行動\n"
                   "- 精算於兩週內回覆房貸壽險費率評估\n- 通路整理永豐成功案例",
     "sources": [{"event_id": "evt_mock_04"}, {"event_id": "evt_alert_a3"}, {"event_id": "evt_mock_03"},
                 {"event_id": "evt_alert_a1"}, {"event_id": "evt_alert_a2"}],
     "model": "mock", "created_at": TS},
    {"id": "rep_weekly_en", "kind": "weekly", "role": "exec", "scope_key": "2026-W40", "lang": "en",
     "content_md": "## Highlights\n1. Cathay relaxed mortgage term terms; our mortgage policies at TCB fell over 30% MoM.\n"
                   "2. Allianz cut its investment-linked management fee to 1.2%.\n3. New participating product performing strongly at SinoPac.",
     "sources": [{"event_id": "evt_mock_04"}, {"event_id": "evt_mock_03"}, {"event_id": "evt_alert_a2"}],
     "model": "mock", "created_at": TS},
    {"id": "rep_battle_mtg", "kind": "battle_card", "role": "channel", "scope_key": "p_mtg_01|r_cathay_mtg", "lang": "zh",
     "content_md": "## 法巴房貸壽險A vs 國泰房貸定期壽險\n**我們的優勢**：理賠流程快、銀行端系統整合深\n"
                   "**對方的優勢**：最低保費 2,000 元、投保年齡放寬到 70 歲\n**建議話術**：強調保額隨房貸遞減的設計更貼近實際負債",
     "sources": [{"product_version_id": "v_mtg_01_1"}, {"product_version_id": "v_cathay_mtg_2"}],
     "model": "mock", "created_at": TS},
]
for r in ai_reports:
    r["confidence"] = 0.7
    r["is_mock"] = True

# ---------- customer_segments：彙總成季度，減少檔案大小 ----------
def quarter(m):
    y, mm = m.split("-")
    return f"{y}-Q{(int(mm) - 1) // 3 + 1}"

agg = defaultdict(lambda: [0, 0])
for r in segments_raw:
    k = (r["bank_id"], quarter(r["month"]), r["line"], r["age_band"], r["gender"])
    agg[k][0] += r["policies"]
    agg[k][1] += r["policies"] * r["avg_premium_twd"]
customer_segments = [
    {"bank_id": k[0], "quarter": k[1], "line": k[2], "age_band": k[3], "gender": k[4],
     "policies": v[0], "avg_premium_twd": round(v[1] / v[0]) if v[0] else 0, "is_mock": True}
    for k, v in sorted(agg.items())
]

profiles = [
    {"user_id": "u_pm", "name": "商品PM 示範帳號", "role": "pm"},
    {"user_id": "u_actuary", "name": "精算 示範帳號", "role": "actuary"},
    {"user_id": "u_marketing", "name": "行銷 示範帳號", "role": "marketing"},
    {"user_id": "u_channel", "name": "通路 示範帳號", "role": "channel"},
    {"user_id": "u_investment", "name": "投資型商品 示範帳號", "role": "investment"},
    {"user_id": "u_exec", "name": "主管 示範帳號", "role": "exec"},
]

db = {
    "meta": {"generated_at": TS, "note": "前端 mock 資料庫，欄位依 docs/backend-spec.md"},
    "companies": companies, "products": products, "product_versions": product_versions,
    "declared_rates": declared_rates, "premium_samples": premium_samples, "fund_lineups": fund_lineups,
    "events": events, "market_stats": market_stats, "banks": banks, "bank_sales": bank_sales,
    "customer_segments": customer_segments, "handoffs": handoffs, "ai_reports": ai_reports,
    "profiles": profiles,
}

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", encoding="utf-8") as fp:
    fp.write("// 自動產生，請勿手改。重新產生：python mock_data/build_mock_db.py\n")
    fp.write("window.MOCK_DB = ")
    json.dump(db, fp, ensure_ascii=False, separators=(",", ":"))
    fp.write(";\n")

print("written", OUT, f"{os.path.getsize(OUT) / 1024:.0f} KB")
for k, v in db.items():
    if isinstance(v, list):
        print(f"  {k}: {len(v)}")
print("A1", a1_from, "->", a1_to, "| A2", a2_from, "->", a2_to, "| A3", a3_from, "->", a3_to, f"({a3_pct}%)",
      "| A4", a4_from, "->", a4_to)
