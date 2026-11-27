/* tools/probe_ai.mjs — 實測模型供應商（F42）：node --env-file=.env tools/probe_ai.mjs [供應商:模型 …]
 * 每家（或指定的模型）測三件事：串流文字、工具呼叫、帶工具結果的第二輪。只印結果、耗時、token，不印金鑰。
 * 會真的呼叫模型（花一點免費額度）；不在 CLAUDE.md 的 commit 前檢查裡。 */
import { PROVIDERS, order, hasKey, complete, assistantMessage, toolMessage } from "../api/_ai/providers.js";

const TOOL = { name: "get_rate", description: "查某家保險公司美元利變商品的宣告利率中位數（百分比）", schema: { type: "object", properties: { company: { type: "string", description: "公司代碼，例如 cardif" } }, required: ["company"] } };
const targets = process.argv.slice(2).length
  ? process.argv.slice(2).map((x) => { const i = x.indexOf(":"); return { provider: x.slice(0, i), model: x.slice(i + 1) }; })
  : Object.keys(PROVIDERS).filter(hasKey).flatMap((id) => [...new Set([PROVIDERS[id].model(), PROVIDERS[id].quick()])].map((model) => ({ provider: id, model })));

console.log("供應商順序（AI_PROVIDERS，只列有金鑰的）：" + (order().join(" → ") || "（沒有）"));
const row = (r) => (r.ok ? "✓" : "✗") + " " + r.what.padEnd(8) + (r.ok ? `${String(r.ms).padStart(6)}ms  in ${r.in} out ${r.out}  ${r.note || ""}` : `  ${r.code}${r.status ? " " + r.status : ""}`);
for (const route of targets) {
  console.log("\n" + route.provider + " · " + route.model);
  const run = async (what, opts, check) => {
    try {
      let streamed = 0;
      const r = await complete({ route: [route], onText: () => streamed++, ...opts });
      const note = check(r, streamed);
      console.log(row({ what, ok: !note.startsWith("✗"), ms: r.ms, in: r.usage.in, out: r.usage.out, note: note.replace(/^✗ ?/, "") }));
      return r;
    } catch (e) { console.log(row({ what, ok: false, code: e.code, status: (e.attempts && e.attempts[0] && e.attempts[0].status) || 0 })); return null; }
  };
  await run("串流", { messages: [{ role: "user", content: "用繁體中文回答，只回兩個字：你好" }] }, (r, n) => (n > 0 ? `收到 ${n} 段：「${r.text.trim().slice(0, 20)}」` : "✗ 沒有串流文字"));
  const ask = [{ role: "system", content: "你只能用工具查資料，不要猜。" }, { role: "user", content: "法巴（cardif）美元利變商品的宣告利率中位數是多少？" }];
  const r1 = await run("工具呼叫", { messages: ask, tools: [TOOL] }, (r) => (r.toolCalls.length ? `呼叫 ${r.toolCalls[0].name}(${JSON.stringify(r.toolCalls[0].args)})` : "✗ 沒有呼叫工具：" + r.text.slice(0, 40)));
  if (r1 && r1.toolCalls.length) {
    const c = r1.toolCalls[0];
    const msgs = ask.concat([assistantMessage(r1), toolMessage(c, { company: "cardif", median: 3.85, unit: "%", id: "R-cardif" })]);
    await run("第二輪", { messages: msgs, tools: [TOOL] }, (r) => (/3\.85/.test(r.text) ? "用到工具結果 3.85" : "✗ 沒用到工具結果：" + r.text.slice(0, 40)));
  }
}
