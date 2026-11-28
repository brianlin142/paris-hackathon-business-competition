"""kb/extract.py — 從 HTML 抽正文（F38）。

優先用 trafilatura（Apache-2.0）；沒裝時用標準函式庫 html.parser 的簡易抽取：取 <article> 裡、或整頁最長的一群 <p>。
抽到的正文太短（< MIN_TEXT 字）視為失敗，呼叫端退回標題＋導言。
"""
import re
from html.parser import HTMLParser

MIN_TEXT = 120

try:
    import trafilatura  # noqa: F401
    HAVE_TRAFILATURA = True
except ImportError:
    HAVE_TRAFILATURA = False


class _P(HTMLParser):
    SKIP = {"script", "style", "nav", "footer", "header", "aside", "form", "noscript"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skip = 0
        self.in_article = 0
        self.in_p = False
        self.buf = ""
        self.paras = []   # (in_article, text)

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self.skip += 1
        elif tag == "article":
            self.in_article += 1
        elif tag in ("p", "pre"):   # 保發中心的法規內文放在 <pre>
            self.in_p, self.buf, self.tag = True, "", tag

    def handle_endtag(self, tag):
        if tag in self.SKIP and self.skip:
            self.skip -= 1
        elif tag == "article" and self.in_article:
            self.in_article -= 1
        elif tag in ("p", "pre") and self.in_p:
            t = "\n".join(re.sub(r"[ \t\u3000]+", " ", l).strip() for l in self.buf.splitlines() if l.strip()) if tag == "pre" else re.sub(r"\s+", " ", self.buf).strip()
            if t:
                self.paras.append((self.in_article > 0, t))
            self.in_p = False

    def handle_data(self, data):
        if self.in_p and not self.skip:
            self.buf += data


def simple(html):
    p = _P()
    try:
        p.feed(html)
    except Exception:
        return ""
    inside = [t for a, t in p.paras if a]
    paras = inside if sum(map(len, inside)) >= MIN_TEXT else [t for _, t in p.paras]
    return "\n\n".join(t for t in paras if len(t) >= 15)


def extract(html, url=None):
    """→ (正文, 方法)。抽不到回 ("", 方法)。"""
    if not html:
        return "", "none"
    if HAVE_TRAFILATURA:
        # 先求精準；抽不到再放寬（表格裡的內文，例如保發中心法規頁）
        for opts in ({"include_tables": False, "favor_precision": True}, {"include_tables": True, "favor_recall": True}):
            try:
                t = trafilatura.extract(html, url=url, include_comments=False, **opts) or ""
                if len(t) >= MIN_TEXT:
                    return t, "trafilatura"
            except Exception:
                pass
    t = simple(html)
    return (t, "simple") if len(t) >= MIN_TEXT else ("", "simple")


def html_to_text(html):
    """HTML 片段（RSS 的 description）→ 純文字：<br>、<p>、<div>、<li> 換行，其他標籤拿掉。"""
    import html as _html
    s = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", "", html or "")
    s = re.sub(r"(?i)<br\s*/?>|</(p|div|li|tr|h\d)>", "\n", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = _html.unescape(s).replace("　", " ")
    lines = [re.sub(r"[ \t]+", " ", l).strip() for l in s.splitlines()]
    return "\n".join(l for l in lines if l)
