/*
 * js/files.js － 檔案上傳（聊天附件、「檔案」頁），伺服器帳號模式才會用到
 *
 * 檔案本體放雲端（api/files.js → Vercel Blob），瀏覽器只留中繼資料 { id, name, type, size, url, path, by, at }（README R12）。
 * Blob 模式：向 api/v1/files/token 拿短效權杖，用 @vercel/blob 的 client put 直接傳到 Blob（CDN 載入，不需要打包工具）。
 * 記憶體模式（ACCT_MEMORY=1 的本機開發與測試）：直接 PUT 到 api/v1/files/put。
 * 本機模式（沒有伺服器帳號）不用這支：js/collab.js 存 IndexedDB、js/library.js 存 data URL，維持原本行為（README R5）。
 * migrate()：把這台電腦以前存在本機的檔案（data URL、IndexedDB 附件）搬到雲端，成功後刪掉本機內容（F31），可以重跑。
 */
(function () {
  const R = window.R;
  const T = (s, v) => window.I18N.t(s, v);
  const BLOB_CLIENT = "https://cdn.jsdelivr.net/npm/@vercel/blob@2.9.0/client/+esm";
  const LIB_UP = "radar-library-uploads-v1";
  let st = null;   // api/v1/files/status 的結果：{ enabled, mode, max_bytes }

  const token = () => (R.authToken ? R.authToken() : null);
  async function call(method, path, body) {
    const res = await fetch("api/v1/files/" + path, { method, cache: "no-store", headers: { "content-type": "application/json", authorization: "Bearer " + token() }, body: body ? JSON.stringify(body) : undefined });
    const j = await res.json().catch(() => null);
    if (res.ok && j && j.data) return j.data;
    const err = new Error((j && j.error && j.error.message) || T("上傳失敗，請再試一次")); err.status = res.status; err.code = j && j.error && j.error.code;
    throw err;
  }

  const files = {
    MAX: 10 * 1024 * 1024,
    /** 伺服器帳號模式而且檔案儲存已設定 */
    ready: () => !!(token() && st && st.enabled),
    /** 伺服器帳號模式但檔案儲存還沒設定 */
    notConfigured: () => !!(token() && st && !st.enabled),
    async status(force) {
      if (!token()) { st = null; return null; }
      if (st && !force) return st;
      try { st = await call("GET", "status"); } catch (e) { st = { enabled: false, mode: null, error: e.message }; }
      if (st.max_bytes) files.MAX = st.max_bytes;
      window.dispatchEvent(new CustomEvent("filestatus"));
      return st;
    },
    /** 上傳一個檔案（File 或 Blob），回傳中繼資料；失敗時 throw，訊息可以直接顯示 */
    async upload(file, { scope, id, name } = {}) {
      name = name || file.name || "file";
      if (file.size > files.MAX) throw new Error(T("「{n}」超過 10MB，請壓縮後再上傳", { n: name }));
      const tk = await call("POST", "token", { id, name, size: file.size, type: file.type || "", scope });
      let url;
      if (tk.mode === "blob") {
        const { put } = await import(BLOB_CLIENT);
        const r = await put(tk.pathname, file, { access: "public", token: tk.token, contentType: file.type || undefined, multipart: file.size > 5 * 1024 * 1024 });
        url = r.url;
      } else {
        const res = await fetch(tk.upload_url, { method: "PUT", headers: { "content-type": file.type || "application/octet-stream", authorization: "Bearer " + token() }, body: file });
        const j = await res.json().catch(() => null);
        if (!res.ok || !j || !j.data) throw new Error((j && j.error && j.error.message) || T("上傳失敗，請再試一次"));
        url = j.data.url;
      }
      return { id: tk.id, name, type: file.type || "", size: file.size, url, path: tk.pathname, by: tk.by, at: new Date().toISOString() };
    },
    remove: (id) => call("POST", "delete", { id }),

    // ---------- F31：搬移舊資料 ----------
    async migrate() {
      if (!files.ready()) return { moved: 0, skipped: true };
      let moved = 0;
      // 1.「檔案」頁：本機紀錄裡的 data URL → 上傳到雲端（路徑固定，重跑會覆蓋不會多一份）→ 紀錄改存網址
      let list; try { list = JSON.parse(localStorage.getItem(LIB_UP) || "[]") || []; } catch (e) { list = []; }
      for (const u of list.filter((x) => x.b64 && !x.deleted)) {
        try {
          const blob = await (await fetch(u.b64)).blob();
          const meta = await files.upload(blob, { scope: "library", id: u.id, name: u.name });
          Object.assign(u, { url: meta.url, path: meta.path }); delete u.b64; delete u.legacy;
          moved++;
        } catch (e) { console.warn("搬移檔案失敗：", u.name, e.message); }
      }
      if (moved) { try { localStorage.setItem(LIB_UP, JSON.stringify(list)); } catch (e) {} window.dispatchEvent(new CustomEvent("syncdirty")); }
      // 2. 聊天附件與任務提交的附件：IndexedDB 裡的檔案 → 上傳 → 訊息改存網址 → 刪掉本機檔案
      if (R.collab && R.collab._migrateFiles) moved += await R.collab._migrateFiles(async (rec) => files.upload(rec.blob, { scope: "chat", id: rec.id, name: rec.name }));
      return { moved };
    },
    reset() { st = null; },
  };
  R.files = files;
})();
