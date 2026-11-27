"""kb/chunk.py — 切段（F40）。

- 新聞、法規：依段落切，每段上限 MAX_CHARS（工程預設約 500 字），太長的段落在句號處再切；段首加出處路徑。
- 條款：依條文切（clause_articles 已經切好），出處「公司 > 商品名 > 第 N 條 標題」，保留頁碼；太長的條文分成幾部分。
- 知識卡本身也當一段。
"""
import re

MAX_CHARS = 500   # 工程預設：研究的 512 token
MIN_CHARS = 40    # 太短的段落併進下一段

SENT = re.compile(r"(?<=[。！？；!?;])")


def _split_long(p, limit):
    if len(p) <= limit:
        return [p]
    out, cur = [], ""
    for s in [x for x in SENT.split(p) if x]:
        while len(s) > limit:  # 一句就超過上限：硬切
            if cur:
                out.append(cur)
                cur = ""
            out.append(s[:limit])
            s = s[limit:]
        if len(cur) + len(s) > limit and cur:
            out.append(cur)
            cur = ""
        cur += s
    if cur:
        out.append(cur)
    return out


def paragraphs(text, limit=MAX_CHARS):
    """全文 → 段落清單（每段 ≤ limit 字）。"""
    paras = [re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n|\n", text or "")]
    paras = [p for p in paras if p]
    merged, buf = [], ""
    for p in paras:
        if buf and len(buf) + len(p) + 1 > limit:
            merged.append(buf)
            buf = ""
        buf = (buf + "\n" + p) if buf else p
        if len(buf) >= MIN_CHARS and len(buf) >= limit * 0.6:
            merged.append(buf)
            buf = ""
    if buf:
        if merged and len(buf) < MIN_CHARS and len(merged[-1]) + len(buf) + 1 <= limit:
            merged[-1] += "\n" + buf
        else:
            merged.append(buf)
    out = []
    for p in merged:
        out.extend(_split_long(p, limit))
    return out


def doc_chunks(doc, text, limit=MAX_CHARS):
    """新聞／法規 → [{ord, path, text, page}]。"""
    src = doc.get("source") or "來源不明"
    title = doc.get("title") or ""
    return [{"ord": i, "path": "%s > 〈%s〉 > 第 %d 段" % (src, title, i + 1), "text": p, "page": None}
            for i, p in enumerate(paragraphs(text, limit))]


def clause_chunks(doc, articles, limit=MAX_CHARS * 3):
    """條款 → 每條一段（太長分部分）。articles：[{kind, article_no, title, text, page_start}]。"""
    co, prod = doc.get("company_name") or doc.get("company") or "", doc.get("product") or doc.get("title") or ""
    out = []
    for a in articles:
        if a.get("kind") == "article" and a.get("article_no") is not None:
            label = "第 %s 條 %s" % (a["article_no"], (a.get("title") or "").strip())
        elif a.get("kind") == "preamble":
            label = "條款前言"
        else:
            label = (a.get("title") or "附表").strip()
        parts = _split_long(re.sub(r"[ \t]+", " ", a.get("text") or "").strip(), limit)
        for k, t in enumerate(parts):
            suffix = "（第 %d 部分）" % (k + 1) if len(parts) > 1 else ""
            out.append({"ord": len(out), "path": "%s > %s > %s%s" % (co, prod, label.strip(), suffix), "text": t, "page": a.get("page_start")})
    return out


def card_chunk(doc, card, ord_):
    """知識卡 → 一段（摘要、重點、影響、數字）。"""
    lines = [card.get("summary", "")]
    lines += ["・" + p for p in card.get("points", [])]
    if card.get("impact"):
        lines.append("對法巴的影響：" + card["impact"])
    for n in card.get("numbers", []):
        lines.append("數字：%s %s（%s）" % (n.get("value"), n.get("unit", ""), n.get("what", "")))
    return {"ord": ord_, "path": "%s > 〈%s〉 > 知識卡" % (doc.get("source") or "", doc.get("title") or ""), "text": "\n".join(x for x in lines if x), "page": None}
