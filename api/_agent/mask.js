/* api/_agent/mask.js — 商品開發 agent 送模型前的去識別化（F102、R24）。
 *   makeMask({ products, terms }) → { mask(text), unmask(text), deep(物件), undeep(物件), table }
 *   一定換掉：本公司名稱 →「本公司」；本公司商品的全名、簡稱、品牌（例如「享富足」）→「本公司商品001」…；使用者在側欄「代號表」登記的詞 →「專案代號A」…。
 *   由長到短替換；公司代碼 cardif 換成 self。不換：競品公司與商品名稱（公開資料）、商品編號 P###、規格數值。
 *   換回時「本公司」寫「法巴」。deep() 走過整個物件只換字串，跳過 Claude 的 thinking 區塊與簽章（signature、data），簽章改了會失效。
 *   pii(text) → 命中的個資種類或 null：身分證字號、手機、Email。命中就不送模型。 */
const SELF_NAMES = ["法商法國巴黎人壽保險股份有限公司台灣分公司", "法商法國巴黎人壽保險股份有限公司", "法商法國巴黎人壽", "法國巴黎人壽", "BNP Paribas Cardif", "BNP Paribas", "巴黎人壽", "法國巴黎", "Cardif", "法巴"];
const SKIP = new Set(["signature", "data", "thinking"]);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const letters = (i) => (i < 26 ? String.fromCharCode(65 + i) : letters(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

export function makeMask({ products = [], terms = [] } = {}) {
  const own = new Set();
  for (const p of products.filter((x) => x.co === "cardif")) {
    for (const n of [p.name, p.short]) if (n && n.length >= 3) own.add(n);
    const brand = String(p.short || "").replace(/(?:外幣|美元|新臺幣|台幣)?(?:變額|利率變動|美元|外幣).*$/, "").replace(/\(.*$/, "");
    if (brand.length >= 3) own.add(brand);
  }
  const table = [];   // [原文, 代號]
  for (const n of SELF_NAMES) table.push([n, "本公司"]);
  [...own].sort().forEach((n, i) => table.push([n, "本公司商品" + String(i + 1).padStart(3, "0")]));
  [...new Set(terms.map((x) => String(x || "").trim()).filter((x) => x.length >= 2))].forEach((n, i) => table.push([n, "專案代號" + letters(i)]));
  const fwd = table.slice().sort((a, b) => b[0].length - a[0].length), re = fwd.length ? new RegExp(fwd.map(([n]) => esc(n)).join("|"), "gi") : null, by = new Map(fwd.map(([n, c]) => [n.toLowerCase(), c]));
  const back = new Map(table.filter(([, c]) => c !== "本公司").map(([n, c]) => [c, n])); back.set("本公司", "法巴");
  const codes = [...back.keys()].sort((a, b) => b.length - a.length), reBack = new RegExp(codes.map(esc).join("|"), "g");
  const mask = (s) => { if (typeof s !== "string") return s; const t = s.replace(/\bcardif\b/g, "self"); return re ? t.replace(re, (m) => by.get(m.toLowerCase()) || m) : t; };   // 公司代碼先換，不然會被「Cardif」換成「本公司」
  const unmask = (s) => (typeof s !== "string" ? s : s.replace(reBack, (m) => back.get(m)).replace(/\bself\b/g, "cardif"));
  const walk = (f) => function go(x, k) { if (SKIP.has(k)) return x; if (typeof x === "string") return f(x); if (Array.isArray(x)) return x.map((v) => go(v)); if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([kk, v]) => [kk, x.type === "thinking" || x.type === "redacted_thinking" ? v : go(v, kk)])); return x; };
  return { mask, unmask, deep: walk(mask), undeep: walk(unmask), table };
}

export function pii(text) {
  const s = String(text || "");
  if (/\b[A-Z][12]\d{8}\b/.test(s)) return "身分證字號";
  if (/(?<!\d)09\d{2}-?\d{3}-?\d{3}(?!\d)/.test(s)) return "手機號碼";
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(s)) return "Email";
  return null;
}
