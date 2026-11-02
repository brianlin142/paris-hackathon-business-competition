/*
 * js/task-refs.js － 任務的「相關資料」：從整個網站挑出負責人可能要看的內容，每個都是可以直接點過去的連結。
 * 範圍：資料庫檔案、市場數據各區塊、新聞、法規、商品、競爭公司、其他資料頁。
 * AI 看的是名稱和簡短說明（新聞與法規含摘要、檔案含工作表名稱），不看完整內容；用分析用的模型，先想需要什麼再挑。
 * 沒連上 AI 或 AI 出錯時改用關鍵字比對（不含新聞與法規）。
 */
(function () {
  const R = window.R, D = R.D;
  const T = (s, v) => window.I18N.t(s, v);
  const MAX = 6, RULE_MAX = 4, GIST_CHARS = 80;   // 關鍵字比對比較粗略，列少一點
  const FILE_ICON = { xlsx: "📊", docx: "📄", csv: "🧾" };
  // 資料頁：取自主選單，略過帳戶類和本來就列得更細的頁面（市場數據、資料庫、競爭公司、AI 可信度）
  const SKIP_PAGES = new Set(["market", "library", "companies", "trust"]);
  const PAGE_KW = { intel: ["新聞", "動態"], regs: ["法規", "函釋", "監理"], products: ["商品規格", "競品商品", "比較"], assistant: ["研究助理"], chartlab: ["圖表", "畫圖", "製圖"] };
  const MARKET_KW = {
    income: ["保費收入", "市占", "市場規模"], channel: ["通路結構", "銀行通路"], fx: ["外幣"], supply: ["商品供給"], growth: ["成長率"], keep: ["繼續率"], monthly: ["每月保費"], annual: ["歷年"],
    rates: ["宣告利率", "利變"], mech: ["條款", "機制", "撥回", "提解"], aud_age: ["借款人"], aud_loan: ["房貸金額"], aud_terms: ["房貸條件", "核貸", "成數"], aud_stock: ["房貸存量"], aud_pop: ["人口", "高齡"],
    ust: ["美債", "公債", "殖利率", "總經"], fed: ["聯準會", "Fed", "升息", "降息"], spread: ["利差"], cbc: ["央行", "總經"], usdtwd: ["匯率", "新台幣"], curve: ["殖利率曲線"], assets: ["資產報酬", "股市", "波動"],
  };

  function catalog() {
    const out = (window.LIBRARY_FILES || []).map((f) => ({ id: "file:" + f.id, icon: FILE_ICON[f.type] || "📁", label: f.name, desc: `內部檔案（${f.dept}）：${f.desc}${f.sheets ? `工作表：${f.sheets.map((x) => x.name).join("、")}` : ""}`, href: R.library.link(f.id), kw: f.keywords, roles: f.roles }));
    (R.marketItems ? R.marketItems() : []).forEach((x) => out.push({ id: "market:" + x.id, icon: "📈", label: `${T("市場數據")}｜${T(x.title)}`, desc: "市場數據圖表：" + x.title, href: "#market?item=" + x.id, kw: MARKET_KW[x.id] || [x.title] }));
    R.allNews().forEach((n) => out.push({ id: "news:" + n.id, icon: "📰", label: n.t, desc: `新聞 ${n.d}（${n.cat}）：${n.t}。${(n.gist || "").slice(0, GIST_CHARS)}`, href: "#intel?news=" + encodeURIComponent(n.id), kw: [] }));
    D.REGS.forEach((g) => out.push({ id: "reg:" + g.id, icon: "⚖️", label: g.t, desc: `法規 ${g.d || ""}（${g.topic || ""}）：${g.t}。${(g.gist || "").slice(0, GIST_CHARS)}`, href: "#regs?reg=" + encodeURIComponent(g.id), kw: [] }));
    R.allProducts().forEach((p) => out.push({ id: "prod:" + p.id, icon: "📦", label: p.name, desc: `商品：${R.coName(p.co)}｜${p.name}｜${D.LINES[p.line].name}（${p.sub || ""}）｜${p.cur || ""}｜${p.status || ""}`, href: "#product?id=" + encodeURIComponent(p.id), kw: [p.name] }));
    D.COMPANIES.forEach((c) => out.push({ id: "co:" + c.id, icon: "🏢", label: `${T("競爭公司")}｜${c.name}`, desc: "公司檔案與商品：" + c.name, href: "#companies?co=" + encodeURIComponent(c.id), kw: [c.name, c.name.replace(/(人壽|保險).*$/, "")].filter((k) => k.length > 1) }));
    R.NAV.filter((g) => g.items && g.h !== "帳戶").flatMap((g) => g.items).filter((p) => !SKIP_PAGES.has(p.id)).forEach((p) => out.push({ id: "page:" + p.id, icon: "🧭", label: T(p.t), desc: `網站頁面：${p.t}，${p.d}`, href: "#" + p.id, kw: PAGE_KW[p.id] || [] }));
    return out;
  }

  // 沒有 AI 時：關鍵字有命中才列，負責人部門的檔案排前面
  const match = (list, text, role) => list
    .map((x) => { const hits = x.kw.filter((k) => text.toLowerCase().includes(k.toLowerCase())).length; return { id: x.id, why: "", score: hits ? hits * 2 + ((x.roles || []).includes(role) ? 1 : 0) : 0 }; })
    .filter((x) => x.score).sort((a, b) => b.score - a.score).slice(0, RULE_MAX).map(({ id, why }) => ({ id, why }));

  R.taskRefs = {
    resolve: (files) => { const all = catalog(); return files.map((x) => ({ ...all.find((c) => c.id === x.id), why: x.why })).filter((x) => x.id); },
    async suggest({ title, desc, role, roleName }) {
      const list = catalog(), text = `${title}\n${desc || ""}`, rule = match(list, text, role);
      try {
        const r = await R.AI.run({ feature: "任務資料建議", json: true, cache: false, demo: { files: rule }, prompt: `同事被指派了一個任務，請幫他把公司網站上相關的資料找齊。
先想清楚要完成這個任務需要哪些資訊（數據、競品、法規、內部文件），再逐項從清單找對應的資料。不要只比對字面，也要想到間接相關的，例如利率任務也會用到美債、利差和定價假設。來源哪一類有用就選哪一類，不用每類都選。
只輸出 JSON：{"needs":["需要的資訊，每項 10 字內"],"files":[{"id":"編號","why":"理由，12 字內"}]}
規則：最多 ${MAX} 個，最重要的排前面；真的用得上才列，沒有就回 {"needs":[],"files":[]}；編號只能用清單裡的。

負責人角色：${roleName}
任務：${text}

可選資料（編號｜說明）：
${list.map((x) => `${x.id}｜${x.desc}`).join("\n")}` });
        const got = r.data && Array.isArray(r.data.files) ? r.data.files : [], ids = new Set(list.map((x) => x.id));
        const files = got.filter((x, i) => x && ids.has(x.id) && got.findIndex((y) => y && y.id === x.id) === i).slice(0, MAX).map((x) => ({ id: x.id, why: String(x.why || "").slice(0, 20) }));
        return { files, live: !r.demo };
      } catch (e) { return { files: rule, live: false }; }
    },
  };
})();
