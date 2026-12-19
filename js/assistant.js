/* js/assistant.js — 小助手（F66）：任何一頁按 ⌘K／Ctrl+K 叫出右下角的小對話框，打字或用講的下指令。
 *   parse(text, ctx)：先用規則解析常見指令（開比較表、加入／移除公司、只看差異、跳到某一列、字體、投影、匯出、找相似商品（打開工作台，F72）、換頁、
 *                     問資料庫沒有的事）→ 回傳意圖物件；解析不了回 null。純函式，tools/test_compare.mjs CP11 測。
 *   complex(text, names)：一句話有兩個以上的動作、有挑選條件（不收費用的、成數最高的）、問上市時間或有哪幾張（今年新出的）、點名特定商品 → 規則只會做對一部分，改交給 agent。
 *   解析不了或 complex 才問 agent（skill operate，api/agent.js）：final.actions 由 run() 照做，final.result.reply 顯示在對話框。
 *   useRules(text, it, names)：先讀完整句再分工——整句就是一個簡單指令才由規則做；問問題、一句話有兩段以上的要求、規則只做得對一部分的，交給 agent。純函式，CP11 測。
 *   pageNow(ask)：帶給 agent 的畫面（分頁、表上的商品、表格最下面「條款未載明（n）」收起來的欄位 none、商品開發草稿的起點與修改 patch（F132）、表上的草案欄 drafts（F127））。
 *   isQuestion(text)：問問題（解釋、是什麼、多少、哪張、為什麼、差在哪）→ 交給 agent 回答，順便帶上眼前這張表（page：分頁與表上的商品），回答留在對話框；
 *                     在商品開發分頁、側欄開著時改問側欄（skill product_dev）。純函式，CP11 測。
 *   exportKeys(text, groups, extra)：「只要比較利率就好」「只要客戶結果」→ 對到比較表的分組或欄位，匯出只放這些（預覽直接看到）；純函式，CP11 測。
 *   動作只改網址參數與設定，不改資料（R14）。Esc 關閉，畫面停在它打開的頁。
 *   瀏覽器：靠 window.R、window.API、window.CompareCore、R.compareCtl（js/compare.js）；Node 測試只用 parse()。 */
(function (root) {
  "use strict";
  const CC = () => root.CompareCore;

  // ================= 規則解析 =================
  const ROW_WORDS = [
    ["surrender_schedule", /解約/], ["commission_schedule", /佣金/], ["break_even", /break[\s-]?even|損益兩平/i], ["payback_year", /回本|保本/],   // 佣金、break-even 已經不出列（F76）：會回「這張表沒有這個欄位」
    ["av_ratio", /帳戶價值|拿回/], ["coi", /保險成本|危險保費/], ["gmdb_fee", /保證.{0,2}費/], ["maint_fee", /維護費/], ["account_fee", /後收|管理費|行政費/], ["topup", /追加/], ["front_fee", /前收|費用/], ["switch_fee", /轉換/],
    ["min_guarantee", /最低.{0,4}保證/], ["corridor_mode", /最低比率/], ["death_floor", /保障下限/], ["death_type", /身故|保障/], ["declared_rate", /宣告利率/], ["predetermined_rate", /預定利率/],
    ["loan_ratio", /借款|貸款成數/], ["withdrawal", /提領|撤回/], ["bonus", /加值/], ["payout", /配息|撥回/], ["annuity_age", /年金化/], ["funds", /連結.{0,3}標的/], ["issue_age", /投保年齡/], ["min_amount", /最低保費|最低保額/],
  ];
  const PAGE_WORDS = [["home", /首頁/], ["intel", /新聞|情報/], ["regs", /法規/], ["market", /市場數據|市場/], ["products", /商品資料庫|商品清單|商品列表/],
    ["companies", /競爭公司|公司頁/], ["collab", /協作|任務|聊天/], ["library", /檔案/], ["assistant", /研究助理/], ["chartlab", /製圖/]];
  const NAV = /去|到|打開|開啟|回|切到|換到|進入/;
  const SELF_WORDS = /我們|自家|本公司/g;          // 「幫我們…」不是在指法巴這家公司；只有「開比較表」時才當成法巴
  const REMOVE = /拿掉|移除|刪掉|刪除|去掉|不要|拿走/;
  const ADD = /加入|加上|再加|多加|放進|加進|也比|也加|加(?![值給])/;   // 「加值給付」是欄位，不是加入
  const OPEN_VERB = /比較?|拉出來|列出|叫出|打開|開/;

  /** text → 意圖；ctx：{ onCompare bool }。解析不了回 null。 */
  function parse(text, ctx = {}) {
    const s = String(text || "").trim();
    if (!s) return null;
    const C = CC();
    // 1. 銷量、業績、市占（F145）：單一商品的銷量不公開，公司層級與全業界的業績統計交給 agent 的 market_stats 回答
    if (/銷量|銷售量|賣(了)?多少|業績|市占|市佔|FYP|初年度保費|新契約保費/i.test(s)) return { type: "market" };
    // 2. 投影（「不用投影了」「別投影」也是關）
    if (/(結束|離開|關掉|關閉|退出|取消|停止|不用|不要|別|先不)投影|投影.{0,3}(結束|關掉|關閉|不用|不要)/.test(s)) return { type: "projection", on: false };
    if (/投影/.test(s)) return { type: "projection", on: true };
    // 3. 匯出（匯出的是比較表；名單、個資不是我們有的東西）
    if (/(客戶|保戶).{0,4}(名單|資料|名冊|個資)/.test(s)) return { type: "not_found", topic: "客戶名單" };
    // 精算用（F155）：「匯出給精算」「匯出長表」→ 精算用 Excel；「要 CSV」→ 長表 CSV
    if (/匯出|下載|輸出|存成|列印|印出|印成|export|csv/i.test(s)) return { type: "export", format: /csv/i.test(s) ? "csv" : /精算|長表/.test(s) ? "actuarial" : /pdf|列印|印/i.test(s) ? "pdf" : "xlsx" };
    // 4. 只看差異
    if (/(取消|關掉|關閉|不要)只(看|顯示)差異|(顯示|看)(全部|所有)(欄位)?/.test(s)) return { type: "diff", on: false };
    if (/只(看|顯示).{0,2}(差異|不同|不一樣)|差異就好|有差的/.test(s)) return { type: "diff", on: true };
    // 5. 字體（「字體大小」這個詞本身不算放大；先看小、再看中、最後看大）
    const f = s.replace(/字(體|型)?(的)?大小/g, "字");
    if (/縮小|調小|改小|成小|小一點|字小|小字|字太大/.test(f)) return { type: "font", value: "s" };
    if (/字.{0,6}(中等|中|正常|預設|一般|還原)/.test(f)) return { type: "font", value: "m" };
    if (/放大|調大|改大|成大|大一點|字大|大字|字太小/.test(f)) return { type: "font", value: "l" };
    // 6. 找相似（F72）：打開工作台；說了條件就帶進去。點名公司又不是「找…」的（加入國泰的相似商品、跟國泰相似的拉出來比）走下面的加入、開表
    if (/相似|類似/.test(s) && (/^(幫我)?(尋)?找/.test(s) || !C.findCompanies(s).length)) return { type: "workbench", text: /^(幫我)?(找|尋找|開|打開)?(一下)?(跟|和)?(這張|這個|它)?(的)?(相似|類似)的?(商品|標的)?(工作台)?[。！!]?$/.test(s) ? "" : s };
    // 7. 投資標的
    // 只有「看／比較／打開投資標的」這種指令才算；「最底下投資標的出現條款未載明是什麼意思」是在問別的（2026-12-15 正式網站誤判）
    if (/投資標的|基金|ETF|代操|貨幣帳戶/i.test(s) && !/連結|利率/.test(s) && (s.length <= 10 || /(看|比較?|打開|開啟|列出|叫出|切到|換到)[^，,。]{0,4}(投資標的|標的|基金|ETF)/i.test(s))) return { type: "funds" };
    const companies = C.findCompanies(s);                          // 開比較表用：「我們」＝法巴
    const named = C.findCompanies(s.replace(SELF_WORDS, ""));      // 加入、移除用：只算真的點名的公司
    const row = ROW_WORDS.find(([, re]) => re.test(s));
    const wantsRow = row && (/只看|看一下|看看|跳到|找|看|顯示/.test(s) || (ctx.onCompare && !OPEN_VERB.test(s) && !REMOVE.test(s) && !ADD.test(s)));
    // 8. 跳到某一列：「只看解約費用」「看一下國泰的加值」（比較表一次比全部，公司名不影響跳到哪一列）
    if (wantsRow && !(named.length && (REMOVE.test(s) || ADD.test(s)))) return { type: "focus", key: row[0] };
    // 9. 移除、加入公司
    if (named.length && REMOVE.test(s)) return { type: "remove", companies: named };
    if (named.length && ADD.test(s) && ctx.onCompare) return { type: "add", companies: named };
    // 10. 開比較表：有公司或險種（「加入國泰」不在比較表上時也走這裡）
    const line = C.findLine(s);
    const cur = /美元|美金|外幣|USD/i.test(s) ? "FX" : /台幣|新台幣|TWD/i.test(s) ? "TWD" : null;
    const sub = /變額年金/.test(s) ? "變額年金保險" : /萬能/.test(s) ? "變額萬能壽險" : /變額壽險/.test(s) ? "變額壽險" : null;
    if (companies.length || line) return Object.assign({ type: "open", companies, line, cur }, sub ? { sub } : {});
    if (/比較表|比較頁/.test(s)) return { type: "open", companies: [], line: null, cur };
    // 11. 換頁
    if (NAV.test(s)) { const p = PAGE_WORDS.find(([, re]) => re.test(s)); if (p) return { type: "go", page: p[0] }; }
    return null;
  }

  // ================= 規則做不完整的句子 =================
  // 要先查商品才知道開哪幾張：上市時間（今年新出的）、問有哪幾張（F66）
  const ASKS = /今年|去年|新出|新上市|新推出|剛推出|最近(推出|上市)|新商品|哪幾張|哪些商品|有幾張/;
  const EXPORT_WORDS = /匯出|下載|輸出|存成|列印|印出|印成|export|excel|pdf|csv/i;
  const KINDS = [/只(看|顯示|列|留).{0,3}(差異|不同|不一樣)|有差的/, /匯出|下載|輸出|存成|列印|印出|印成|export|csv/i, /投影/, /字.{0,6}(大|小)|放大|縮小/];
  // 商品名稱的專名：拿掉幣別與險種用語，「享富足外幣變額年金保險」→「享富足」
  const coreOf = (n) => String(n || "").replace(/^(法商)?.{2,6}人壽/, "").replace(/^(外幣計價|新臺幣計價|美元|外幣)+/, "").split(/外幣|美元|澳幣|新臺幣|台幣|變額|萬能|利率變動|分紅|不分紅|年金|終身|壽險|保險|定期|[(（－–-]/)[0];
  // 問問題：要的是答案，不是畫面動作（「解釋年金化年齡」「解約費用是多少」「哪張借款成數最高？」）
  // 講的沒有問號（語音）也要認得：怎麼做到、是真的還是、划算嗎、原因
  const QUESTION = /解釋|說明一下|是什麼|什麼是|甚麼是|什麼意思|啥意思|意思是|為什麼|為何|怎麼|怎樣|如何|憑什麼|是不是|是真的|還是|划算|值得|原因|理由|看法|分析|評估|多少|幾(歲|年|次|個月|成|%)|哪(一|個|張|家|些|幾|裡不同)|是否|有沒有|會不會|能不能|可不可以|差在哪|差別|差異在|差多少|優缺點|優勢|劣勢|特色|適合|比較好|[嗎呢吗][？?。]?$|[？?]/;
  const UI_ONLY = /匯出|下載|輸出|存成|列印|印出|投影|字體|放大|縮小|只看差異|打開|開啟|切到|換到/;
  /** 這句是在問問題（要答案）；「可以幫我匯出嗎」「能不能放大字」是指令，不算。純函式，CP11 測 */
  const isQuestion = (text) => { const s = String(text || "").trim(); return QUESTION.test(s) && !(UI_ONLY.test(s) && !/解釋|是什麼|什麼是|意思|為什麼|多少|哪/.test(s)); };
  /** 先讀完整句，再決定誰做（2026-12-15：「最底下『投資標的』出現『條款未載明（4）』是什麼意思？」被規則抓到「投資標的」就回了操作說明，沒問 AI）。
   *  規則只做「整句就是一個簡單指令」的：問問題、一句話有兩段以上的要求、規則只會做對一部分（complex）→ 交給 AI。
   *  回傳 true＝規則做；names：商品名稱清單。純函式，CP11 測 */
  function useRules(text, it, names = []) {
    if (!it) return false;
    if (it.type === "not_found") return true;                 // 客戶名單：直接說沒有
    if (it.type === "market") return false;                   // 業績統計：問 AI（market_stats）
    if (isQuestion(text)) return false;
    if (String(text).split(/[，,。；;！!？?\n]/).filter((x) => x.replace(/^(好|嗯|那|然後|再|麻煩|請|幫我)+/, "").trim().length >= 2).length >= 2) return false;   // 「…，再…」：不只一件事
    return !complex(text, names);
  }
  /** 開比較表的句子，規則只看公司、險種、幣別；還有別的要求時回 true。names：商品名稱清單（認點名的商品用）。 */
  function complex(text, names = []) {
    const s = String(text || ""), C = CC(), what = C.findCompanies(s).length || C.findLine(s);
    if (!what || !OPEN_VERB.test(s)) return false;
    if (KINDS.some((re) => re.test(s)) || C.hasCondition(s) || ASKS.test(s)) return true;
    return names.some((n) => { const c = coreOf(n); return c.length >= 3 && s.includes(c); });
  }

  /** 開比較表要放哪幾張：跟直接打開比較表同一套挑法——先定一張基準（法巴優先，投資型以變額年金優先），再找同險種、同幣別類（投資型再加同細類）的。
   *  太嚴會讓點名的公司整家不見時才放寬幣別、細類。similar：API.similarProducts（回傳 ids）；list：compareCatalog 的 products；it：{ companies, line, cur, sub? }。回傳商品編號陣列。 */
  async function pick(similar, list, it) {
    const C = CC(), cos = it.companies || [], fx = (p) => C.curClass(p.cur);
    const pool = list.filter((p) => p.line === it.line && (!it.cur || fx(p) === C.curClass(it.cur)) && (!cos.length || cos.includes(p.company)));
    if (!pool.length) return [];
    const want = it.sub || "變額年金保險", lead = ["cardif", ...cos].find((c) => pool.some((p) => p.company === c)) || pool[0].company;
    const own = pool.filter((p) => p.company === lead), base = own.find((p) => p.sub === want) || own[0];
    const need = new Set(cos.length ? pool.map((p) => p.company) : []);
    const sub = it.line === "inv" ? it.sub || base.sub : null, cur = fx(base), all = { line: it.line, company: cos.length ? cos : null };
    let ids = [];
    for (const c of [{ sub, cur }, { sub, cur: it.cur || null }, { cur }, { cur: it.cur || null }]) {
      // 只點名一家：不設基準，才不會被「基準公司少放一張」限制
      ids = await similar({ base: cos.length === 1 ? null : base.id, rule: { name: "小助手", criteria: Object.assign({}, all, c) }, companies: cos, limit: 8 });
      const got = new Set(list.filter((p) => ids.includes(p.id)).map((p) => p.company));
      if (ids.length >= C.MIN && [...need].every((x) => got.has(x))) break;
    }
    return ids;
  }

  // ================= 匯出哪些欄位 =================
  // 「只要比較利率就好」「只要客戶結果」：對到比較表的分組名稱（整組）或欄位名稱 → 只匯出那些；對不到的（「只要新光人壽的」）不算。
  const ONLY = /只(?:要|想|需要)?(?:看|比較?|放|留|匯出|列|印)?(.{1,16}?)(?=就好|就行|就可以|即可|欄位?|部分|$|[，,。！!？?；;\s])/g;
  const TRIM = /^(的|這|那)+|(的|這幾?[欄項列個]|那幾?[欄項列個]|欄位?|部分)+$/g;
  /** text：使用者的話；groups：[{ label, rows:[{ key, label }] }]（比較表的分組，不含 AI 讀條款）；extra：agent 給的 fields。回傳欄位 key 陣列，沒有指定回 null。 */
  function exportKeys(text, groups, extra = []) {
    // 只看說「匯出」那裡開始的話：前面的「只要身故保本的」「只要新光人壽的」是挑商品的條件，不是欄位
    const s = String(text || ""), at = s.search(/匯出|下載|輸出|存成|列印|印出|印成|export/i), terms = [];
    if (at >= 0) for (const m of s.slice(Math.max(0, at - 4)).matchAll(ONLY)) terms.push(...m[1].split(/跟|和|與|及|、|還有|以及/));
    terms.push(...(extra || []));
    // 依序：名稱完全一樣（「費用」是整組）→ 跳到某一列的說法（ROW_WORDS：「解約費用」是解約那一列）→ 名稱包含這個詞 → 這個詞包含名稱（「客戶結果」對到利變壽險的「結果」）
    const keys = new Set(), rows = groups.flatMap((y) => y.rows), by = (f) => (w) => [...groups.filter((y) => f(w, y.label)).flatMap((y) => y.rows), ...rows.filter((r) => f(w, r.label))];
    const TIERS = [by((w, l) => w === l), (w) => { const k = ROW_WORDS.find(([key, re]) => re.test(w) && rows.some((r) => r.key === key)); return k ? rows.filter((r) => r.key === k[0]) : []; },
      by((w, l) => l.includes(w)), by((w, l) => l.length >= 2 && w.includes(l))];
    for (const x of terms) {
      const w = String(x || "").replace(TRIM, "").trim();
      if (w.length < 2) continue;
      for (const f of TIERS) { const hit = f(w); if (hit.length) { hit.forEach((r) => keys.add(r.key)); break; } }
    }
    return keys.size ? [...keys] : null;
  }

  const REFS = /\s*\[(?:P\d+|[A-Z]{1,2}-?[A-Za-z0-9_-]+)\]/g;   // 出處編號 [P485]、[M-rates]：使用者看不懂，拿掉
  /** AI 的回覆扣掉「已打開比較表…」那一句（張數由程式數）與 [P…] 編號，剩下的是在回答問題（「費用差在哪」）；沒有就回 ""。純函式，CP11 測 */
  function answerOf(reply) {
    const s = String(reply || "").replace(REFS, "").replace(/^已(打)?開(啟)?比較表[^。；;]*[。；;]?/, "").trim();
    return s.length >= 8 ? s : "";
  }

  root.AssistantParse = parse;
  root.AssistantAnswerOf = answerOf;
  root.AssistantExportKeys = exportKeys;
  root.AssistantComplex = complex;
  root.AssistantPick = pick;
  root.AssistantIsQuestion = isQuestion;
  root.AssistantUseRules = useRules;
  const R = root.R, doc = root.document;
  if (!R || !doc) return;   // Node 測試只要 parse()

  // ================= 對話框 =================
  const t = (s, p) => (root.I18N ? root.I18N.t(s, p) : s);
  const esc = (s) => R.esc(String(s == null ? "" : s));
  const EXAMPLES = ["把我們的美元利變跟國泰、富邦同類的拉出來比", "只看差異", "只看解約費用", "放大字", "匯出 PDF", "找相似商品"];
  const ICON = {
    spark: `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M11 2.5l1.9 5.1 5.1 1.9-5.1 1.9L11 16.5l-1.9-5.1L4 9.5l5.1-1.9z" fill="currentColor"/><path d="M17.5 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="currentColor" opacity=".7"/></svg>`,
    mic: `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="6.5" y="2" width="5" height="9" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4 8.5a5 5 0 0 0 10 0M9 13.5V16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`,
    send: `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h11M10 4.5 14.5 9 10 13.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    big: `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    small: `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 6.5h-4v-4M9.5 6.5 14 2M2.5 9.5h4v4M6.5 9.5 2 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    x: `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 3.5l7 7M10.5 3.5l-7 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    ok: `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 7.2 5.8 10 11 4.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  };
  const log = [];   // [{ who: "me"|"bot", text, kind?: "act"|"none"|"err", chips? }]
  let box = null, busy = null;
  // 視窗大小（F122）：小＝右下角的小對話框，大＝佔滿右半邊、高度貼齊畫面；記在瀏覽器（radar-asst-size-v1）
  const SIZE_KEY = "radar-asst-size-v1";
  let big = false;
  try { big = localStorage.getItem(SIZE_KEY) === "big"; } catch (e) { /* 無痕模式等情況 */ }
  function setSize(on) {
    big = !!on;
    try { localStorage.setItem(SIZE_KEY, big ? "big" : "small"); } catch (e) { /* 忽略 */ }
    if (!box) return;
    box.classList.toggle("big", big);
    const b = doc.getElementById("asstSz"), label = t(big ? "縮小視窗" : "放大視窗");
    b.innerHTML = big ? ICON.small : ICON.big; b.setAttribute("aria-label", label); b.title = label; b.setAttribute("aria-pressed", String(big));
  }
  const Speech = root.SpeechRecognition || root.webkitSpeechRecognition;

  function mount() {
    if (doc.getElementById("asstFab")) return;
    (doc.getElementById("app") || doc.body).insertAdjacentHTML("beforeend", `<button type="button" class="asst-fab" id="asstFab" aria-label="${t("小助手")}（⌘K）" title="${t("小助手")}（⌘K）">${ICON.spark}</button>
      <section class="asst" id="asst" role="dialog" aria-label="${t("小助手")}" hidden>
        <header class="asst-h"><span class="asst-ic">${ICON.spark}</span><b>${t("小助手")}</b><button type="button" class="asst-x" id="asstSz"></button><button type="button" class="asst-x" id="asstX" aria-label="${t("關閉")}">${ICON.x}</button></header>
        <div class="asst-log" id="asstLog" aria-live="polite"></div>
        <form class="asst-f" id="asstF" autocomplete="off">
          <input id="asstIn" type="text" placeholder="${t("AI 可能會出錯，請查核重要資訊。")}" aria-label="${t("指令")}">
          ${Speech ? `<button type="button" class="asst-mic" id="asstMic" aria-label="${t("用講的")}" aria-pressed="false">${ICON.mic}</button>` : ""}
          <button type="submit" class="asst-go" aria-label="${t("送出")}">${ICON.send}</button>
        </form>
      </section>`);
    box = doc.getElementById("asst");
    doc.getElementById("asstFab").onclick = () => open();
    doc.getElementById("asstX").onclick = () => close();
    doc.getElementById("asstSz").onclick = () => setSize(!big);
    setSize(big);
    doc.getElementById("asstF").onsubmit = (e) => { e.preventDefault(); stopRec(); const i = doc.getElementById("asstIn"); const q = i.value.trim(); if (q) { i.value = ""; ask(q); } };
    doc.getElementById("asstIn").oninput = stopRec;   // 邊講邊改字：停止錄音，免得打的字被蓋掉
    const mic = doc.getElementById("asstMic"); if (mic) mic.onclick = () => listen(mic);
    box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
    draw();
  }
  // 切換中英文：對話框是登入後一直留著的（不在 #view 裡，頁面重畫不會重畫它），所以自己把標題、提示字、按鈕名稱、範例換成新的語言
  function relabel() {
    if (!box) return;
    const name = t("小助手"), fab = doc.getElementById("asstFab");
    fab.setAttribute("aria-label", name + "（⌘K）"); fab.title = name + "（⌘K）";
    box.setAttribute("aria-label", name); box.querySelector(".asst-h b").textContent = name;
    doc.getElementById("asstX").setAttribute("aria-label", t("關閉"));
    const inp = doc.getElementById("asstIn"); inp.placeholder = t("AI 可能會出錯，請查核重要資訊。"); inp.setAttribute("aria-label", t("指令"));
    const mic = doc.getElementById("asstMic"); if (mic) mic.setAttribute("aria-label", t("用講的"));
    box.querySelector(".asst-go").setAttribute("aria-label", t("送出"));
    setSize(big);
    draw();
  }
  root.addEventListener("langchange", relabel);

  function draw() {
    const el = doc.getElementById("asstLog"); if (!el) return;
    el.innerHTML = log.length ? log.map((m, mi) => m.who === "me"
      ? `<div class="asst-m me">${esc(m.text)}</div>`
      : `<div class="asst-m bot ${m.kind || ""}">${m.kind === "act" ? `<span class="asst-ok">${ICON.ok}</span>` : ""}<span>${m.marks && m.marks.length ? markHTML(m.text, m.marks, mi) : esc(R.refText(m.text))}</span></div>${m.chips ? chipsHTML(m.chips) : ""}${m.src && m.src.length && !(m.marks && m.marks.length) ? srcHTML(m.src) : ""}`).join("")
      + (busy ? `<div class="asst-m bot wait"><i></i><i></i><i></i></div>` : "")
      : chipsHTML(EXAMPLES);
    el.querySelectorAll("[data-ex]").forEach((b) => (b.onclick = () => ask(b.dataset.ex)));
    el.querySelectorAll("[data-src]").forEach((b) => (b.onclick = () => openSrc(b.dataset.src)));
    el.querySelectorAll("[data-cite]").forEach((b) => (b.onclick = () => { const [i, k] = b.dataset.cite.split("|"), m = log[+i]; if (m && m.marks) openCite(m.marks[+k]); }));
    el.scrollTop = el.scrollHeight;
  }
  // 回答引用的條款、說明書原文（2026-12-18）：「原文：豐祿人生 條款第 6 頁」，點了在網站的 PDF 檢視器開到那一頁
  const srcName = (id) => { const p = R.prod ? R.prod(id) : null; return p ? coreOf(p.name) || R.pname(p) : id; };
  const DOC_NAME = { clause: "條款", prospectus: "說明書" };
  const srcHTML = (list) => `<div class="asst-ex">${list.map((x) => `<button type="button" data-src="${esc(`${x.id}|${x.doc}|${x.page}`)}">${esc(t("原文：{name} {doc}第 {n} 頁", { name: srcName(x.id), doc: t(DOC_NAME[x.doc] || "條款"), n: x.page }))}</button>`).join("")}</div>`;
  function openSrc(v) {
    const [id, doc, page] = String(v).split("|"), p = R.prod ? R.prod(id) : null; if (!R.openClausePdf || !p) return;
    R.openClausePdf({ pid: id, doc, page: +page || 1, url: doc === "clause" ? p.src : null, name: `${t(DOC_NAME[doc] || "條款")}｜${p.name}` });
  }
  // 回答裡的結論句與引用的數字畫底線（2026-12-19）：點了在網站的 PDF 檢視器開到原文那一句，螢光筆畫出來（同比較表的條款原文，F80／F123）
  // marks 照回答的順序：每一段在剩下的字裡找，找不到就不畫（不讓底線落在不對的地方）
  function markHTML(text, marks, mi) {
    const s = R.refText(text); let at = 0, out = "";
    marks.forEach((x, k) => { const w = R.refText(String((x && x.text) || "")).trim(), i = w ? s.indexOf(w, at) : -1; if (i < 0) return; out += `${esc(s.slice(at, i))}<button type="button" class="asst-cite" data-cite="${mi}|${k}">${esc(w)}</button>`; at = i + w.length; });
    return out + esc(s.slice(at));
  }
  let quotesP = null;
  const quotes = () => (quotesP = quotesP || API.compareQuotes().then((r) => r.data || {}, () => { quotesP = null; return {}; }));
  // 比較表那一格（quick.js 的 field）：用比較表事先算好的螢光筆位置；條款段落（模型回答）：在那一頁找原文那一句，只畫 want
  async function openCite(x) {
    const p = x && R.prod ? R.prod(x.id) : null; if (!p || !R.openClausePdf) return;
    let doc = x.doc || "clause", page = +x.page || 1, hl = null, find = x.quote || null, want = x.want || null;
    if (x.field) { const q = ((await quotes())[x.id] || {})[x.field]; if (q && q.page) { doc = q.doc || "clause"; page = q.page; hl = q.hl || null; find = q.excerpt || null; want = null; } }
    R.openClausePdf({ pid: x.id, doc, page, url: doc === "clause" ? p.src : null, name: `${t(DOC_NAME[doc] || "條款")}｜${p.name}`, hl, find, want });
  }
  const chipsHTML = (list) => `<div class="asst-ex">${list.map((x) => `<button type="button" data-ex="${esc(x)}">${esc(t(x))}</button>`).join("")}</div>`;

  function open() {
    mount();
    box.hidden = false; doc.getElementById("asstFab").hidden = true;
    doc.documentElement.classList.add("asst-open");
    setTimeout(() => doc.getElementById("asstIn").focus(), 0);
  }
  function close() {
    if (!box) return;
    if (busy) { busy.abort(); busy = null; }
    stopRec();
    box.hidden = true; doc.getElementById("asstFab").hidden = false;
    doc.documentElement.classList.remove("asst-open");
  }
  const toggle = () => (box && !box.hidden ? close() : open());

  // ⌘K／Ctrl+K：任何一頁都能叫出來（輸入框裡也可以）
  doc.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === "k" || e.key === "K")) {
      if (!R.session) return;   // 還沒登入
      e.preventDefault(); toggle();
    }
  });

  // ================= 語音（瀏覽器支援時） =================
  // 講話中間停頓不會送出：字先放在輸入框，按送出、Enter 或再按一次麥克風才送。
  // 瀏覽器自己斷掉時接著聽；QUIET 毫秒都沒聲音才關麥克風，字留在框裡不送。
  const QUIET = 15000;
  let rec = null, quiet = 0;
  const micOff = () => { clearTimeout(quiet); const b = doc.getElementById("asstMic"); if (b) { b.setAttribute("aria-pressed", "false"); b.classList.remove("on"); } };
  // 停止錄音，不送出（關對話框、自己打字、按送出）：拿掉回呼，之後才到的辨識結果不會再改輸入框
  function stopRec() {
    const r = rec; rec = null; micOff();
    if (!r) return;
    r.onresult = r.onend = r.onerror = null;
    try { r.abort(); } catch (e) { /* 已停止 */ }
  }
  function listen(btn) {
    if (rec) { rec.done = true; rec.stop(); return; }   // 再按一次：講完了，等最後幾個字辨識完就送出（onend）
    const en = root.I18N && root.I18N.lang === "en";   // I18N.lang 是屬性（getter）
    let r;
    try {
      r = new Speech();
      r.lang = en ? "en-US" : "zh-TW";
      r.interimResults = true; r.continuous = true;
    } catch (e) { return say(t("這個瀏覽器不能用語音"), "err"); }
    const inp = doc.getElementById("asstIn"), wait = () => { clearTimeout(quiet); quiet = setTimeout(() => { stopRec(); inp.focus(); }, QUIET); };
    let before = inp.value.trim();   // 框裡原本的字，加上前幾段已經講的
    r.onresult = (e) => {
      const said = Array.from(e.results).map((x) => x[0].transcript).join("").trim();
      inp.value = before + (en && before && said ? " " : "") + said; inp.scrollLeft = inp.scrollWidth;
      if (!r.done) wait();
    };
    r.onerror = (e) => {
      if (e.error === "no-speech") return;   // 只是沒聲音，onend 會接著聽
      if (e.error === "not-allowed") say(t("麥克風沒有權限"), "err");
      stopRec();
    };
    r.onend = () => {
      if (rec !== r) return;
      if (!r.done) { before = inp.value.trim(); try { r.start(); } catch (e) { stopRec(); } return; }
      rec = null; micOff();
      const q = inp.value.trim(); if (q) { inp.value = ""; ask(q); }
    };
    rec = r; btn.setAttribute("aria-pressed", "true"); btn.classList.add("on"); wait();
    try { r.start(); } catch (e) { stopRec(); }
  }

  // ================= 執行 =================
  const say = (text, kind) => { log.push({ who: "bot", text, kind }); draw(); };
  // 換了一張比較表：對話框收起來，不蓋住表格（畫面跟直接打開比較表一樣）；結果改在底下的提示說，按「繼續問」回到對話
  function opened(lines) {
    lines.forEach(([text, kind]) => say(text, kind));
    if (!box || box.hidden) return;
    close();
    R.toast(lines.map((x) => x[0]).join(root.I18N && root.I18N.lang === "en" ? ". " : "，"), { label: t("繼續問"), fn: open });
  }
  const ctl = () => R.compareCtl;
  const onCompare = () => R.current() === "compare" && ctl() && ctl().state().tab !== "dev" && !ctl().state().blank;
  let cat = null;
  const catalog = async () => cat || (cat = (await root.API.compareCatalog()).data);
  const names = (ids, list) => ids.map((id) => list.find((p) => p.id === id)).filter(Boolean);
  const coLabel = (ps) => { const n = {}; ps.forEach((p) => (n[p.company_name] = (n[p.company_name] || 0) + 1)); return Object.entries(n).map(([k, v]) => `${t(k)} ${v}`).join("、"); };
  async function toCompare() { if (onCompare()) return ctl().ready(); const w = ctl().next(); R.go("compare"); return w; }
  // 做完動作等比較表畫好；沒做成（找不到商品、載入失敗、逾時）回 false
  async function doThen(fn) { const w = ctl().next(); fn(); return w; }
  const FAIL = () => say(t("這一步沒做成，請再說一次"), "err");

  async function ask(q) {
    const PA = R.positionAgent;   // 商品開發分頁、側欄開著：改規格、試版本這類的話交給側欄（F95）
    const it = parse(q, { onCompare: onCompare() }), qa = isQuestion(q);
    // 商品開發分頁、側欄開著：改規格、試版本，以及任何問題、規則聽不懂的話，都交給側欄（它看得到草稿）
    if (PA && PA.active() && R.current() === "compare" && ctl() && ctl().state().tab === "dev" && (PA.wants(q) || qa || !it)) { close(); PA.ask(q); return; }
    log.push({ who: "me", text: q }); draw();
    try {
      if (useRules(q, it, (await catalog()).products.map((p) => p.name))) return await run(it, q);
      // 問問題（「解約費用是多少」）：規則只會跳到那一列，答案要問 AI；先跳到那一列，邊等邊看
      if (qa && it && it.type === "focus" && onCompare()) ctl().focus(it.key);
      await askAgent(q, qa ? (onCompare() || !it || it.type !== "open" ? null : it) : it);   // 問問題、AI 沒回應：不照字面做（表上問問題不要自己換一張表）
    } catch (e) { say(t("這一步沒做成，請再說一次"), "err"); }
  }

  async function run(it, q) {
    const C = CC();
    if (it.type === "not_found") return say(t("資料庫沒有這項資料"), "none");
    if (it.type === "market") return say(t("單一商品的銷量不公開；該公司同一險別的每月初年度保費與市占，在商品頁下方的「公司業績」"), "none");   // AI 沒回應時
    if (it.type === "font") { R.setFontSize(it.value); return say(t("字體已調成{n}", { n: t({ s: "小", m: "中", l: "大" }[it.value]) }), "act"); }
    if (it.type === "go") { R.go(it.page); return say(t("已打開「{n}」", { n: t(PAGE_NAME[it.page] || it.page) }), "act"); }
    if (it.type === "funds" && !ctl().hasFunds) return say(t("投資標的在比較表最下面：點開「投資標的」，再點「建立此產品投資標的比較表」"), "none");   // 模擬的標的停用（F113）；真實標的在投資型比較表的「投資標的」組（F111）
    if (it.type === "funds") return (await doThen(() => ctl().openFunds())) ? say(t("已打開投資標的比較"), "act") : FAIL();
    if (it.type === "open") return openCompare(it);
    if (!(await toCompare())) return FAIL();
    const st = ctl().state();
    // 投資標的分頁上說「加入／拿掉某家保險公司」：開那幾家的保險商品比較（不把保險商品塞進投資標的表）
    if (st.tab === "funds" && (it.type === "add" || it.type === "remove")) {
      if (it.type === "remove") return say(t("表上沒有這家公司的商品"), "none");
      return openCompare({ companies: it.companies, line: null, cur: null });
    }
    if (it.type === "diff") { ctl().onlyDiff(it.on); return say(t(it.on ? "已切到只看差異" : "已顯示全部欄位"), "act"); }
    if (it.type === "projection") { if (it.on) close(); ctl().projection(it.on); if (!it.on) say(t("已結束投影"), "act"); return; }
    if (it.type === "export") return say(await doExport(it.format, q), "act");
    if (it.type === "focus") { const label = ctl().focus(it.key); return label ? say(t("已跳到「{n}」", { n: t(label) }), "act") : say(t("這張表沒有這個欄位"), "none"); }
    if (it.type === "workbench") { close(); R.openWorkbench({ kind: st.tab === "funds" ? "funds" : "insurance", base: st.ids[0], text: it.text }); return say(t("已打開相似商品工作台"), "act"); }
    if (it.type === "remove") {
      const list = (await catalog()).products, ids = st.ids.filter((id) => { const p = list.find((x) => x.id === id); return p && it.companies.includes(p.company); });
      if (!ids.length) return say(t("表上沒有這家公司的商品"), "none");
      if (st.ids.length - ids.length < C.MIN) return say(t("至少要留 2 張"), "none");
      let n = 0;
      if (!(await doThen(() => (n = ctl().remove(ids))))) return FAIL();
      return say(t("已移除 {n} 張商品", { n }), "act");
    }
    if (it.type === "add") {
      const list = (await catalog()).products, base = st.ids[0];
      let ids = [];
      try { ids = (await root.API.similarProducts({ base, companies: it.companies, limit: C.MAX })).data.ids; } catch (e) { /* 換下面的條件 */ }
      let add = ids.filter((id) => !st.ids.includes(id) && it.companies.includes((list.find((p) => p.id === id) || {}).company));
      if (!add.length) {   // 條件太嚴：改成同險種、指定公司
        const b = list.find((p) => p.id === base) || {};
        const r = (await root.API.similarProducts({ rule: { name: "小助手", criteria: { line: b.line || null, company: it.companies } }, companies: it.companies, limit: C.MAX })).data.ids;
        add = r.filter((id) => !st.ids.includes(id));
      }
      // 每家先放一張，再補到上限
      const per = {}; add = add.filter((id) => { const co = (list.find((p) => p.id === id) || {}).company; per[co] = (per[co] || 0) + 1; return per[co] <= 2; });
      const room = C.MAX - st.ids.length;
      if (!add.length) return say(t("找不到這家公司的同類商品"), "none");
      if (room <= 0) return say(t("已經 10 張了，先移除幾張再加"), "none");
      add = add.slice(0, room);
      if (!(await doThen(() => ctl().add(add)))) return FAIL();
      return say(t("已加入 {n} 張商品：{c}", { n: add.length, c: coLabel(names(add, list)) }), "act");
    }
  }

  // 匯出：句子裡說了只要哪些欄位，就只匯出那些（預覽直接看到）。回傳要顯示的一句話
  async function doExport(format, q, fields) {
    const T = ctl().table(), keys = T ? exportKeys(q, T.groups.filter((g) => g.id !== "ai"), fields) : null;
    if (format === "actuarial" || format === "csv") {   // 精算用（F155）；投資標的表沒有精算用格式
      if (T && T.kind === "funds") return t("投資標的比較表沒有精算用格式");
      await ctl().exportAs(format, keys || undefined);
      const csv = format === "csv";
      return keys ? t(csv ? "已下載長表 CSV（{n} 個欄位）" : "已開啟精算用 Excel 預覽（{n} 個欄位）", { n: keys.length }) : t(csv ? "已下載長表 CSV" : "已開啟精算用 Excel 預覽");
    }
    await ctl().exportAs(format, keys || undefined);
    const pdf = format === "pdf";
    return keys ? t(pdf ? "已開啟列印（PDF，{n} 個欄位）" : "已開啟 Excel 預覽（{n} 個欄位）", { n: keys.length }) : t(pdf ? "已開啟列印（PDF）" : "已開啟 Excel 預覽");
  }

  /** 打開了幾張、哪幾家，一律由程式數（AI 會數錯）；指定的公司沒有這類商品：照實說，不默默略過。 */
  function openedLines(ids, list, companies) {
    const got = new Set(names(ids, list).map((p) => p.company)), miss = (companies || []).filter((c) => !got.has(c));
    return [[t("已打開比較表：{n} 張（{c}）", { n: ids.length, c: coLabel(names(ids, list)) }), "act"],
      ...(miss.length ? [[t("{c}沒有這類商品", { c: miss.map((c) => t(CC().coName(c))).join("、") }), "none"]] : [])];
  }

  async function openCompare(it) {
    const C = CC(), list = (await catalog()).products;
    if (!it.companies.length && !it.line && !it.cur) return (await doThen(() => R.go("compare"))) ? opened([[t("已打開比較表"), "act"]]) : FAIL();
    // 沒說險種：沿用目前比較表的險種，否則投資型（不做跨險種比較）
    let line = it.line;
    if (!line && onCompare() && ctl().state().tab === "ins") { const b = list.find((p) => p.id === ctl().state().ids[0]); line = b && b.line; }
    line = line || "inv";
    const ids = await pick(async (o) => (await root.API.similarProducts(o)).data.ids, list, Object.assign({}, it, { line }));
    if (ids.length < C.MIN) return say(t("找不到符合的商品"), "none");
    if (!(await doThen(() => ctl().open(ids)))) return FAIL();
    opened(openedLines(ids, list, it.companies));
  }

  // ================= 解析不了：問 agent（skill operate） =================
  async function askAgent(q, simple) {
    if (busy) busy.abort();   // 上一題還在跑：新的一題取代它
    const ac = (busy = new AbortController()); draw();
    let fin = null, vf = null;
    try {
      const page = pageNow(isQuestion(q) || !simple);
      await root.API.agent(Object.assign({ request: q, skill: "operate", model: R.AI && R.AI.model ? R.AI.model() : undefined }, page ? { page } : {}), {
        accessCode: R.AI && R.AI.code ? R.AI.code() : "", signal: ac.signal,
        onEvent: (ev) => { if (ev.type === "final") fin = ev; else if (ev.type === "verify") vf = ev; } });
    } catch (e) { /* 連不上、沒額度、被取消：下面處理 */ }
    if (busy === ac) busy = null;
    if (ac.signal.aborted) { draw(); return; }   // 關掉對話框或換了一題：不做任何動作
    if (!fin && simple && simple.type === "open") { say(t("AI 沒有回應，先只照公司與險種挑，其他條件沒有套用"), "none"); return run(simple); }
    if (!fin && simple && simple.type !== "not_found") { say(t("AI 沒有回應，先照字面做了一部分"), "none"); return run(simple, q); }
    if (!fin) { log.push({ who: "bot", text: t("這句我還不會，可以這樣說："), kind: "none", chips: EXAMPLES.slice(0, 4) }); return draw(); }
    // 使用者沒說要匯出，AI 卻匯出了（「費用差在哪」被當成匯出費用，2026-12-15 實測）：不做
    const res = fin.result || {}, acts = (fin.actions || []).filter((a) => a.action !== "export" || EXPORT_WORDS.test(q));
    // 說了要匯出、AI 卻漏了匯出這一步：程式補上（放最後，表開好才匯出）
    if (!res.not_found && simple && simple.type === "export" && !acts.some((a) => a.action === "export")) acts.push({ action: "export", format: simple.format });
    let exp = null;
    for (const a of acts) { if (ac.signal.aborted) return; try { const r = await apply(a, q); if (a.action === "export") exp = r; } catch (e) { /* 一個動作失敗不影響其他 */ } }
    const line = [res.not_found ? t("資料庫沒有這項資料") : String(res.reply || "").replace(REFS, "").trim() || t("好了"), res.not_found ? "none" : acts.length ? "act" : ""];
    const shown = !res.not_found && acts.filter((a) => a.action === "open_compare").pop();
    const said = res.not_found ? "" : answerOf(res.reply);
    if (shown && R.compareCtl.state().on) {
      const ls = [...openedLines(shown.ids || [], (await catalog()).products, CC().findCompanies(q)), ...(acts.some((a) => a.action === "only_diff" && (a.value === true || a.value === "on")) ? [[t("已切到只看差異"), "act"]] : []), ...(exp ? [[exp, "act"]] : [])];
      if (said) { ls.forEach(([x, k]) => say(x, k)); say(said, ""); } else opened(ls);   // 有回答問題（費用差在哪）：對話框留著給使用者讀
    }
    else { if (!(exp && acts.length === 1)) say(...line); if (exp && !res.not_found) say(exp, "act"); }
    if (!res.not_found) cite(fin, vf);
  }
  /** 回答下面接「原文」按鈕；程式查證有數字在查到的資料裡找不到時，明講是哪幾個數字（2026-12-18） */
  function cite(fin, vf) {
    const src = (fin.sources || []).filter((x) => x && /^P\d+$/.test(x.id) && DOC_NAME[x.doc] && x.page > 0), last = [...log].reverse().find((m) => m.who === "bot");
    if (src.length && last) last.src = src;
    const marks = (fin.marks || []).filter((x) => x && /^P\d+$/.test(x.id) && x.text);   // 結論句與數字的底線（markHTML）：掛在顯示回答的那一則
    const host = marks.length && [...log].reverse().find((m) => m.who === "bot" && R.refText(m.text).includes(R.refText(marks[0].text).trim()));
    if (host) host.marks = marks;
    const nums = [...new Set(((vf && vf.flagged) || []).flatMap((f) => (f.problems || []).map((x) => (String(x).match(/^數字 (\S+) 在這次的工具結果裡找不到/) || [])[1]).filter(Boolean)))];
    if (nums.length) say(t("這幾個數字在查到的資料裡找不到，請核對：{list}", { list: nums.slice(0, 6).join("、") }), "none");
    else draw();
  }

  /** 使用者眼前的畫面，跟問題一起送給 agent（「這張表」指哪幾張）；ask：在問問題，伺服器先把這張表算好給模型 */
  function pageNow(ask) {
    if (R.current() !== "compare" || !ctl()) return null;
    const st = ctl().state();
    // 商品開發分頁：起點、險種、試算條件、草稿的修改（F132）。修改只有白名單供應商看得到（R24，伺服器 api/_agent/operate.js 決定）；沒有白名單時，問改動的影響由程式直接回答
    if (st.tab === "dev") { const d = R.positionState ? R.positionState() || {} : {}, sc = d.scenario || {}, edited = Object.keys(d.patch || {}).length > 0; return { tab: "dev", ids: [], base: d.base_id || undefined, type: d.type || undefined, premium: sc.premium || undefined, currency: sc.currency || undefined, r: sc.r ?? undefined, hold: sc.hold ?? undefined, edited, ...(edited ? { patch: d.patch } : {}), ask }; }
    if (st.blank || !(st.ids || []).length) return null;
    // 表格最下面收起來的「條款未載明（n）」是哪幾個欄位（跟 js/compare.js 的 noValue 同一個判斷）：使用者會問「那是什麼意思」
    const T = ctl().table && ctl().table(), none = T ? T.groups.flatMap((g) => g.rows.filter((r) => Object.values(r.cells || {}).every((c) => c.missing || c.na))).map((r) => String(r.label)) : [];
    // 表上的草案欄（F127）：名稱、原版、改了哪幾格（原版 → 草案）。伺服器送模型前去識別化、只走白名單供應商（R24），而且告訴模型草案不是市場商品
    const rows = T ? T.groups.flatMap((g) => g.rows) : [], drafts = T && T.drafts ? T.products.filter((p) => p.is_draft && !p.lost).slice(0, 9).map((p) => ({ name: String(p.name).slice(0, 40), base: T.drafts.base_id,
      changes: rows.filter((r) => ["changed", "blank"].includes((r.cells[p.id] || {}).draft)).slice(0, 30).map((r) => ({ field: String(r.label).slice(0, 40), from: String(r.cells[p.id].from ?? "").slice(0, 80), to: String(r.cells[p.id].display).slice(0, 80) })) })) : [];
    return Object.assign({ tab: st.tab, ids: st.ids.filter((x) => !/^draft:/.test(x)).slice(0, 10), ask }, none.length ? { none: none.slice(0, 40) } : {}, drafts.length ? { drafts } : {});
  }

  async function apply(a, q) {
    const c = ctl();
    const on = a.value === true || a.value === "on";
    switch (a.action) {
      case "open_compare": { const w = c.next(); c.open(a.ids || []); return w; }
      case "open_funds": { if (!c.hasFunds) return null; const w = c.next(); c.openFunds(a.ids); return w; }
      case "add_products": { await toCompare(); const w = c.next(); c.add(a.ids || []); return w; }
      case "remove_products": {
        await toCompare();
        let ids = a.ids || [];
        if (!ids.length && a.company) { const list = (await catalog()).products; ids = c.state().ids.filter((id) => (list.find((p) => p.id === id) || {}).company === a.company); }
        const w = c.next(); return c.remove(ids) ? w : null;
      }
      case "only_diff": await toCompare(); return c.onlyDiff(on);
      case "font": return a.value === "xl" ? (await toCompare(), close(), c.projection(true)) : R.setFontSize(a.value);
      case "projection": await toCompare(); if (on) close(); return c.projection(on);
      case "export": await toCompare(); return doExport(a.format || "xlsx", q, a.fields);
      case "go": return R.go(a.page);
    }
  }

  const PAGE_NAME = { home: "首頁", intel: "新聞動態", regs: "法規動態", market: "市場數據", products: "商品資料庫", companies: "競爭公司", collab: "團隊協作", library: "檔案", assistant: "AI 研究助理", chartlab: "AI 製圖助手" };

  R.assistant = { open, close, toggle, ask, parse, setSize };
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", mount); else mount();
})(typeof window !== "undefined" ? window : globalThis);
