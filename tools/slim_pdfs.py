"""tools/slim_pdfs.py — 把大份的商品說明書壓小，畫面不變（F78）

    python3 -m venv /tmp/slim && /tmp/slim/bin/pip install pikepdf pymupdf
    /tmp/slim/bin/python tools/slim_pdfs.py [P511 P633 …]     不寫編號就是全部超過 1.25 MB 的
    node --env-file=.env tools/host_pdfs.mjs --slim data/prospectus/pdf/slim     上傳，寫進 data/pdf-hosted.json

輸入 data/prospectus/prospectus.json 的 file（本機下載好的原檔，不改）；輸出 data/prospectus/pdf/slim/<編號>-prospectus.pdf（不進 git）。
無損：只拿掉螢幕報讀用的結構標籤（Word 存的、沒壓縮，占法巴檔案約 75%），其餘重新壓緊；圖片與字型不動。
每一頁跟原檔比像素與文字，有一頁不同、頁數或書籤不同、或沒有變小，就不留那一份。全部跑一次約 25 分鐘。"""
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data/prospectus/pdf/slim")
BIG = 1280 * 1024  # api/pdf.js 的 HEAD：第一段就放得下的不用壓
DPI = 110


def slim(src, out):
    import pikepdf
    pikepdf.settings.set_flate_compression_level(9)
    with pikepdf.open(src) as pdf:
        for key in ("/StructTreeRoot", "/MarkInfo"):
            if key in pdf.Root:
                del pdf.Root[key]
        for page in pdf.pages:
            if "/StructParents" in page:
                del page["/StructParents"]
        for obj in pdf.objects:
            if isinstance(obj, pikepdf.Dictionary):
                if "/SE" in obj and "/Title" in obj:  # 書籤指到標籤的（凱基），不拿掉標籤會整棵留著
                    del obj["/SE"]
                if "/StructParent" in obj:
                    del obj["/StructParent"]
        pdf.save(out, object_stream_mode=pikepdf.ObjectStreamMode.generate, compress_streams=True, recompress_flate=True)


def differs(src, out):
    """跟原檔不一樣的地方；一樣回 None。"""
    import pymupdf
    a, b = pymupdf.open(src), pymupdf.open(out)
    if len(a) != len(b):
        return "頁數不同"
    if [t[:3] for t in a.get_toc()] != [t[:3] for t in b.get_toc()]:
        return "書籤不同"
    for i in range(len(a)):
        x, y = a[i].get_pixmap(dpi=DPI), b[i].get_pixmap(dpi=DPI)
        if (x.w, x.h) != (y.w, y.h) or x.samples != y.samples:
            return f"第 {i + 1} 頁畫面不同"
        if a[i].get_text("words") != b[i].get_text("words"):
            return f"第 {i + 1} 頁文字不同"
    return None


def one(job):
    pid, src = job
    out = os.path.join(OUT, f"{pid}-prospectus.pdf")
    tmp = out + ".tmp"
    try:
        slim(src, tmp)
        bad = differs(src, tmp) or ("沒有變小" if os.path.getsize(tmp) >= os.path.getsize(src) else None)
    except Exception as e:  # 一份壞掉不影響其他份
        bad = repr(e)[:200]
    if bad:
        for f in (tmp, out):
            if os.path.exists(f):
                os.remove(f)
        return pid, os.path.getsize(src), 0, bad
    os.replace(tmp, out)
    return pid, os.path.getsize(src), os.path.getsize(out), None


def main():
    with open(os.path.join(ROOT, "data/prospectus/prospectus.json"), encoding="utf-8") as f:
        docs = json.load(f)
    want = set(sys.argv[1:])
    jobs = []
    for pid, d in docs.items():
        src = os.path.join(ROOT, d.get("file") or "") if isinstance(d, dict) else ""
        if d.get("status") == "ok" and os.path.isfile(src) and os.path.getsize(src) > BIG and (not want or pid in want):
            jobs.append((pid, src))
    os.makedirs(OUT, exist_ok=True)
    before = after = kept = 0
    with ProcessPoolExecutor() as ex:
        for pid, a, b, bad in ex.map(one, jobs):
            print(f"{pid}　{a / 1e6:.1f} → {b / 1e6:.1f} MB" if not bad else f"{pid}　不用：{bad}", flush=True)
            if not bad:
                before, after, kept = before + a, after + b, kept + 1
    print(f"{kept}／{len(jobs)} 份，{before / 1e6:.0f} → {after / 1e6:.0f} MB，在 {OUT}")


if __name__ == "__main__":
    main()
