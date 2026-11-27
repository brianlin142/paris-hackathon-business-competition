"""kb/config.py — 知識庫的設定：讀網站 repo 根目錄的 .env（跟 npm run dev 同一個檔）。

只把值交給程式使用，絕不印出值（R15）。shell 的環境變數優先於 .env（跟 Node --env-file 一樣）。
"""
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LINE = re.compile(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$")


def _value(rest):
    v = rest.strip()
    m = re.match(r"^([\"'`])(.*?)\1", v)
    if m:
        return m.group(2)
    return re.sub(r"(^|\s)#.*$", "", v).strip()


def load_env(path=None):
    """解析 .env → dict（後面的同名設定蓋掉前面的）。檔案不存在時回空 dict。"""
    p = Path(path) if path else ROOT / ".env"
    out = {}
    if not p.exists():
        return out
    for raw in p.read_text(encoding="utf-8").splitlines():
        if raw.lstrip().startswith("#"):
            continue
        m = LINE.match(raw)
        if m:
            out[m.group(1)] = _value(m.group(2))
    return out


_ENV = None


def get(name, default=""):
    """shell 環境變數 → .env → default；空字串當成沒設。"""
    global _ENV
    if _ENV is None:
        _ENV = load_env()
    v = os.environ.get(name)
    if v is None or not v.strip():
        v = _ENV.get(name, "")
    return v.strip() if v and v.strip() else default


def _path(v, base=ROOT):
    p = Path(v).expanduser()
    return p if p.is_absolute() else (base / p).resolve()


def crawler_db():
    """爬蟲的 intel.db（唯讀）。沒設時找網站 repo 旁邊的 Market-Insight-Platform。"""
    return _path(get("CRAWLER_DB_PATH", "../Market-Insight-Platform/data/intel.db"))


def kb_db():
    return _path(get("KB_DB_PATH", "kb/data/kb.db"))


def data_dir():
    return kb_db().parent


def ollama_host():
    return get("OLLAMA_HOST", "http://localhost:11434").rstrip("/")


def embed_model():
    return get("EMBED_MODEL", "bge-m3")


def site_api():
    """知識卡要經過網站的模型出口（npm run dev 的 /api/ai），讓所有模型呼叫都走同一個出口（F42）。"""
    return "http://localhost:%s/api/ai" % get("PORT", "3000")
