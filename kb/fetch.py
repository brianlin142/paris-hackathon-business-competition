"""kb/fetch.py — 抓新聞頁（F38）：遵守 robots.txt、同一網域間隔至少 3 秒、有 User-Agent；原始 HTML 快取在 kb/data/cache/。

User-Agent 沿用爬蟲 repo 的寫法（研究用途、可聯絡的專案名稱）。抓不到或被擋時回傳原因，不丟例外。
"""
import gzip
import hashlib
import ssl
import time
import urllib.error
import urllib.request
import urllib.robotparser
from urllib.parse import urlsplit

UA = "insurance-intel-kb/0.1 (hackathon prototype; respects robots.txt)"
MIN_INTERVAL = 3.0   # 同一網域間隔（秒），工程預設，同爬蟲
TIMEOUT = 20


def _ssl():
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


class Fetcher:
    def __init__(self, cache_dir, ua=UA, min_interval=MIN_INTERVAL, opener=None, sleep=time.sleep, clock=time.monotonic):
        self.cache_dir = cache_dir
        self.ua, self.min_interval = ua, min_interval
        self.ctx = _ssl()
        self.opener = opener or self._open
        self.sleep, self.clock = sleep, clock
        self.last = {}       # 網域 → 上次請求時間
        self.robots = {}     # 網域 → RobotFileParser 或 None（拿不到 robots.txt 時視為允許）

    def _open(self, url):
        req = urllib.request.Request(url, headers={"User-Agent": self.ua, "Accept": "text/html,application/xhtml+xml", "Accept-Encoding": "gzip"})
        with urllib.request.urlopen(req, timeout=TIMEOUT, context=self.ctx) as r:
            body = r.read()
            if r.headers.get("Content-Encoding") == "gzip":
                body = gzip.decompress(body)
            charset = r.headers.get_content_charset() or "utf-8"
            return r.status, body.decode(charset, errors="replace")

    def _wait(self, host):
        t = self.last.get(host)
        if t is not None:
            gap = self.clock() - t
            if gap < self.min_interval:
                self.sleep(self.min_interval - gap)
        self.last[host] = self.clock()

    def allowed(self, url):
        parts = urlsplit(url)
        host = parts.netloc
        if host not in self.robots:
            rp = urllib.robotparser.RobotFileParser()
            try:
                self._wait(host)
                status, text = self.opener("%s://%s/robots.txt" % (parts.scheme, host))
                rp.parse(text.splitlines() if status == 200 else [])
                self.robots[host] = rp
            except Exception:
                self.robots[host] = None
        rp = self.robots[host]
        return True if rp is None else rp.can_fetch(self.ua, url)

    def cache_path(self, url):
        return self.cache_dir / (hashlib.sha256(url.encode()).hexdigest()[:32] + ".html")

    def get(self, url):
        """→ (html 或 None, 原因 或 None)。有快取就用快取。"""
        p = self.cache_path(url)
        if p.exists():
            return p.read_text(encoding="utf-8"), None
        if not url or not url.startswith(("http://", "https://")):
            return None, "no_url"
        if not self.allowed(url):
            return None, "robots_disallow"
        host = urlsplit(url).netloc
        self._wait(host)
        try:
            status, html = self.opener(url)
        except urllib.error.HTTPError as e:
            return None, "http_%d" % e.code
        except Exception as e:
            return None, "error_%s" % type(e).__name__
        if status != 200:
            return None, "http_%d" % status
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        p.write_text(html, encoding="utf-8")
        return html, None
