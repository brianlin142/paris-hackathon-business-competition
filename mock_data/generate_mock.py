"""
法巴 3-1 商品情報雷達｜銀行銷量與客戶輪廓假資料產生器
------------------------------------------------------------
* 所有資料皆為模擬（is_mock=true），不代表法巴或任何銀行的真實業績。
* 固定 seed，重跑結果一致。執行：python generate_mock.py
* 輸出：banks.csv / self_products.csv / bank_sales.csv / customer_segments.csv
* 金額單位：新台幣元（美元商品已用 1 USD = 31 TWD 換算）

刻意設計給 demo 用的異常（詳見 README.md）：
  A1 華南銀行：投資型保費占比 2026/06 約 47% → 09 約 28%
  A2 永豐銀行：2026/08 新分紅商品上市後，分紅險件數暴增
  A3 合作金庫：2026/09 房貸壽險件數月減約 35%
  A4 全體：2026/05 高資產投資型上市後，投資型買家 60 歲以上比例、平均保費上升
"""
import csv
import math
import os
import random

random.seed(20261106)
OUT = os.path.dirname(os.path.abspath(__file__))

BANKS = [
    # id, name, size（相對規模）
    ("b_hncb", "華南銀行", 1.3),
    ("b_tcb", "合作金庫", 1.2),
    ("b_chb", "彰化銀行", 0.9),
    ("b_mega", "兆豐銀行", 1.0),
    ("b_sinopac", "永豐銀行", 1.1),
    ("b_feib", "遠東商銀", 0.6),
    ("b_dbs", "星展銀行", 0.7),
    ("b_scb", "渣打銀行", 0.8),
]

# id, name, line, currency, launch(YYYY-MM), 每家銀行每月基準件數, 平均年繳保費(TWD)
PRODUCTS = [
    ("p_inv_01", "變額年金保險A（模擬）", "investment", "USD", "2023-01", 70, 620_000),
    ("p_inv_02", "高資產投資型（模擬）", "investment", "USD", "2026-05", 6, 3_600_000),
    ("p_par_01", "美元分紅終身壽險A（模擬）", "participating", "USD", "2023-06", 25, 280_000),
    ("p_par_02", "美元分紅終身壽險B（模擬，2026H2新品）", "participating", "USD", "2026-08", 18, 310_000),
    ("p_mtg_01", "房貸壽險A（模擬）", "mortgage_term", "TWD", "2020-01", 140, 18_000),
    ("p_usd_01", "美元利變終身壽險A（模擬）", "usd_interest", "USD", "2022-01", 45, 240_000),
    ("p_ann_01", "美元利變年金A（模擬）", "annuity", "USD", "2022-01", 20, 900_000),
    ("p_hlt_01", "房貸族健康附約（模擬）", "health", "TWD", "2026-09", 30, 6_000),
]

MONTHS = [f"{y}-{m:02d}" for y in (2025, 2026) for m in range(1, 13)
          if not (y == 2026 and m > 9)]

# 銀保季節性：1 月開門紅、6/12 月衝刺、2 月春節淡季
SEASON = {1: 1.15, 2: 0.80, 3: 1.00, 4: 0.95, 5: 1.00, 6: 1.10,
          7: 0.95, 8: 0.95, 9: 1.00, 10: 1.00, 11: 1.05, 12: 1.20}

# 各險種年成長趨勢（呼應 2026 上半年年金險大增、美元利變為主要動能）
YOY = {"investment": 0.12, "participating": 0.15, "mortgage_term": 0.03,
       "usd_interest": 0.35, "annuity": 0.95, "health": 0.0}

AGE_BANDS = ["20-29", "30-39", "40-49", "50-59", "60+"]
AGE_DIST = {  # 各險種投保年齡分布
    "investment":    [0.05, 0.15, 0.27, 0.30, 0.23],
    "participating": [0.08, 0.22, 0.30, 0.25, 0.15],
    "mortgage_term": [0.12, 0.40, 0.33, 0.12, 0.03],
    "usd_interest":  [0.07, 0.20, 0.28, 0.28, 0.17],
    "annuity":       [0.03, 0.10, 0.22, 0.33, 0.32],
    "health":        [0.12, 0.40, 0.33, 0.12, 0.03],
}
FEMALE_RATIO = {"investment": 0.55, "participating": 0.52, "mortgage_term": 0.45,
                "usd_interest": 0.56, "annuity": 0.60, "health": 0.46}


def month_idx(m):
    y, mm = map(int, m.split("-"))
    return (y - 2025) * 12 + (mm - 1)


def noise(sd=0.08):
    return math.exp(random.gauss(0, sd))


def anomaly(bank_id, line, pid, m):
    """回傳件數乘數，用來注入 demo 異常。"""
    f = 1.0
    # A1 華南銀行：投資型 7–9 月逐月下滑（假設競品安聯分紅新品搶客）
    if bank_id == "b_hncb" and line == "investment":
        f *= {"2026-07": 0.85, "2026-08": 0.68, "2026-09": 0.62}.get(m, 1.0)
    # A2 永豐銀行：新分紅商品上市爆量
    if bank_id == "b_sinopac" and pid == "p_par_02":
        f *= {"2026-08": 3.2, "2026-09": 3.8}.get(m, 1.0)
    # A3 合作金庫：房貸壽險 9 月掉量（假設競品推出更低費率房貸壽險）
    if bank_id == "b_tcb" and line == "mortgage_term" and m == "2026-09":
        f *= 0.62
    return f


def main():
    with open(os.path.join(OUT, "banks.csv"), "w", newline="", encoding="utf-8") as fp:
        w = csv.writer(fp)
        w.writerow(["id", "name", "is_mock"])
        for bid, name, _ in BANKS:
            w.writerow([bid, name, "true"])

    with open(os.path.join(OUT, "self_products.csv"), "w", newline="", encoding="utf-8") as fp:
        w = csv.writer(fp)
        w.writerow(["id", "company_id", "name", "line", "currency", "launch_month", "is_mock"])
        for pid, name, line, cur, launch, *_ in PRODUCTS:
            w.writerow([pid, "cardif", name, line, cur, launch, "true"])

    sales_rows, seg_rows = [], []
    for bid, _, size in BANKS:
        bank_bias = {p[0]: noise(0.15) for p in PRODUCTS}  # 每家銀行各商品偏好不同
        for m in MONTHS:
            if m < PRODUCTS[0][4]:
                continue
            t = month_idx(m)
            season = SEASON[int(m[-2:])]
            for pid, _, line, _, launch, base, avg_prem in PRODUCTS:
                if m < launch:
                    continue
                trend = (1 + YOY[line]) ** (t / 12)
                ramp = min(1.0, 0.5 + 0.25 * (month_idx(m) - month_idx(launch)))  # 新品上市爬坡
                n = base * size * bank_bias[pid] * season * trend * ramp * noise()
                n *= anomaly(bid, line, pid, m)
                policies = max(0, round(n))
                # A4：高資產商品上市後，投資型平均保費微幅上升
                prem_factor = 1.0
                if line == "investment" and m >= "2026-05":
                    prem_factor = 1.08
                premium = round(policies * avg_prem * prem_factor * noise(0.06))
                sales_rows.append([bid, m, line, pid, policies, premium, "true"])

                # 客戶輪廓：把件數拆到年齡層 × 性別（去識別化彙總）
                dist = list(AGE_DIST[line])
                if line == "investment" and m >= "2026-05":  # A4：買家年齡上移
                    dist = [0.04, 0.12, 0.24, 0.30, 0.30]
                for ai, band in enumerate(AGE_BANDS):
                    for gender, gshare in (("F", FEMALE_RATIO[line]), ("M", 1 - FEMALE_RATIO[line])):
                        c = round(policies * dist[ai] * gshare * noise(0.1))
                        if c == 0:
                            continue
                        age_prem = avg_prem * prem_factor * (0.7 + 0.15 * ai)  # 年紀越大保費越高
                        seg_rows.append([bid, m, line, pid, band, gender, c,
                                         round(age_prem * noise(0.08)), "true"])

    with open(os.path.join(OUT, "bank_sales.csv"), "w", newline="", encoding="utf-8") as fp:
        w = csv.writer(fp)
        w.writerow(["bank_id", "month", "line", "product_id", "policies", "premium_twd", "is_mock"])
        w.writerows(sales_rows)

    with open(os.path.join(OUT, "customer_segments.csv"), "w", newline="", encoding="utf-8") as fp:
        w = csv.writer(fp)
        w.writerow(["bank_id", "month", "line", "product_id", "age_band", "gender",
                    "policies", "avg_premium_twd", "is_mock"])
        w.writerows(seg_rows)

    print(f"bank_sales: {len(sales_rows)} rows, customer_segments: {len(seg_rows)} rows")


if __name__ == "__main__":
    main()
