/* tools/test_agent.mjs — 模型出口與 agent 的測試（不需要網路、不花額度）：node tools/test_agent.mjs
 * 對應 README變更_20261127_第三份_知識庫與Agent.md 第 6 節。目前：AG04 供應商切換＋模型出口（F42）的其他行為。
 * AG01–AG03、AG05、SK01、SK02 之後做 F43–F45 時加在這裡。全部用假的 fetch（固定腳本）。 */
for (const k of ["AI_PROVIDERS", "GEMINI_API_KEY", "GEMINI_MODEL", "GEMINI_MODEL_QUICK", "GROQ_API_KEY", "GROQ_MODEL", "OLLAMA_API_KEY", "OLLAMA_MODEL", "OLLAMA_MODEL_QUICK", "OLLAMA_MODEL_VISION", "OLLAMA_MODELS", "ANTHROPIC_API_KEY", "ACCESS_CODE"]) delete process.env[k];
const P = await import("../api/_ai/providers.js");
const ai = await import("../api/ai.js");

let pass = 0, bad = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("✓", name); } else { bad++; console.log("✗", name, extra); } };
const keys = (o) => { for (const k of ["GEMINI_API_KEY", "GROQ_API_KEY", "OLLAMA_API_KEY", "ANTHROPIC_API_KEY", "AI_PROVIDERS"]) delete process.env[k]; Object.assign(process.env, o); };
const FAKE = { GEMINI_API_KEY: "fake-gem-111", GROQ_API_KEY: "fake-groq-222", OLLAMA_API_KEY: "fake-oll-333" };
console.log = ((log) => (...a) => { if (!String(a[0]).startsWith("[ai]")) log(...a); })(console.log); // 安靜：不印每次呼叫的紀錄
console.error = () => {};

// ---------- 假的供應商 ----------
const stream = (parts) => new ReadableStream({ start(c) { const e = new TextEncoder(); for (const p of parts) c.enqueue(e.encode(p)); c.close(); } });
const sse = (events) => new Response(stream(events.map((e) => "data: " + JSON.stringify(e) + "\n\n").concat(["data: [DONE]\n\n"])), { status: 200, headers: { "content-type": "text/event-stream" } });
const openaiText = (text, usage = { prompt_tokens: 10, completion_tokens: 3 }) => sse([{ choices: [{ delta: { content: text.slice(0, 2) } }] }, { choices: [{ delta: { content: text.slice(2) }, finish_reason: "stop" }] }, { choices: [], usage }]);
const ollamaText = (text) => new Response(stream([JSON.stringify({ message: { content: text } }) + "\n", JSON.stringify({ done: true, done_reason: "stop", prompt_eval_count: 7, eval_count: 2 }) + "\n"]), { status: 200 });
const err = (status, body) => new Response(JSON.stringify(body || { error: { message: "x" } }), { status });
let calls = [];
const route = (handlers) => { calls = []; globalThis.fetch = async (url, init = {}) => {
  const body = init.body ? JSON.parse(init.body) : null;
  const who = url.includes("generativelanguage") ? "gemini" : url.includes("groq") ? "groq" : url.includes("ollama.com") ? "ollama" : "other";
  calls.push({ who, url, body, auth: (init.headers || {}).authorization });
  const h = handlers[who];
  if (!h) throw new TypeError("fetch failed");
  return typeof h === "function" ? h(body, init) : h();
}; };
const msgs = [{ role: "user", content: "宣告利率水準如何？" }];

// ---------- 供應商順序 ----------
keys({ OLLAMA_API_KEY: "x" });
check("順序：只有 Ollama 金鑰（正式網站現況）→ 只用 ollama，跟改版前一樣", JSON.stringify(P.order()) === '["ollama"]');
keys(FAKE);
check("順序：沒設 AI_PROVIDERS、三家都有金鑰 → gemini → groq → ollama", P.order().join() === "gemini,groq,ollama");
keys({ ...FAKE, AI_PROVIDERS: "groq, ollama,unknown,groq" });
check("順序：AI_PROVIDERS=groq,ollama（忽略不認得的名稱、重複的名稱）", P.order().join() === "groq,ollama");
keys({ GROQ_API_KEY: "x", AI_PROVIDERS: "gemini,groq" });
check("順序：AI_PROVIDERS 裡沒有金鑰的供應商跳過", P.order().join() === "groq");
keys({});
check("順序：沒有任何金鑰 → 空的", P.order().length === 0);

// ---------- AG04 供應商切換 ----------
keys(FAKE);
route({ gemini: () => err(429), groq: () => openaiText("回答甲") });
let r = await P.complete({ messages: msgs });
check("AG04 第一個供應商回 429 → 換下一個，結果標示實際使用的供應商", r.provider === "groq" && r.text === "回答甲" && calls.map((c) => c.who).join() === "gemini,groq", JSON.stringify({ p: r.provider, calls: calls.map((c) => c.who) }));
check("AG04 結果記錄每一次嘗試（第一次 rate_limited）", r.attempts.length === 2 && r.attempts[0].code === "rate_limited" && r.attempts[1].ok);
route({ gemini: () => err(400, [{ error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } }]), groq: () => openaiText("回答乙") });
r = await P.complete({ messages: msgs });
check("AG04 金鑰錯（Gemini 回 400 API key not valid）→ 換 Groq", r.provider === "groq" && r.attempts[0].code === "server_auth");
route({ gemini: () => err(503), groq: () => err(500), ollama: () => ollamaText("回答丙") });
r = await P.complete({ messages: msgs });
check("AG04 503、500 都換，最後用 Ollama", r.provider === "ollama" && r.text === "回答丙");
route({ gemini: () => { throw new TypeError("fetch failed"); }, groq: () => openaiText("回答丁") });
r = await P.complete({ messages: msgs });
check("AG04 連不上也換", r.provider === "groq");
route({ gemini: (b, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" })))), groq: () => openaiText("回答戊") });
r = await P.complete({ messages: msgs, firstByteMs: 50 });
check("AG04 逾時（第一家一直不回）→ 換下一家", r.provider === "groq" && r.attempts[0].code === "timeout");
route({ gemini: () => err(402, { error: "Add usage credits" }), groq: () => err(429), ollama: () => err(402) });
let e = await P.complete({ messages: msgs }).catch((x) => x);
check("AG04 全部失敗 → 回第一家的錯誤代碼，記錄三次嘗試", e.code === "no_credit" && e.attempts.length === 3, e.code);
route({ gemini: () => new Response(stream(['data: {"choices":[{"delta":{"content":"一半"}}]}\n\n', "data: {broken"]), { status: 200 }), groq: () => openaiText("不該用到") });
let got = "";
e = await P.complete({ messages: msgs, onText: (t) => (got += t) }).catch((x) => x);
check("AG04 已經送出文字後才出錯 → 不換（避免內容重複），回錯誤", e.code && e.partial === true && got === "一半" && calls.length === 1);

// ---------- 模型選擇 ----------
route({ gemini: () => openaiText("好") });
r = await P.complete({ messages: msgs, tier: "quick" });
check("短任務用各家的 quick 模型（Gemini 預設 gemini-3.1-flash-lite）", calls[0].body.model === "gemini-3.1-flash-lite" && r.model === "gemini-3.1-flash-lite");
route({ gemini: () => openaiText("好") });
r = await P.complete({ messages: msgs });
check("一般任務用主力模型（Gemini 預設 gemini-3.5-flash）", calls[0].body.model === "gemini-3.5-flash");
check("金鑰放在 Authorization 標頭", calls[0].auth === "Bearer fake-gem-111");
route({ groq: () => openaiText("好") });
r = await P.complete({ messages: msgs, picked: "groq:openai/gpt-oss-20b" });
check("使用者選了 Groq 的模型 → Groq 先試、用那個模型", calls[0].who === "groq" && calls[0].body.model === "openai/gpt-oss-20b");
route({ ollama: () => ollamaText("好") });
r = await P.complete({ messages: msgs, picked: "kimi-k3" });
check("使用者選了 Ollama 的模型（舊的 id，localStorage 不用改）→ Ollama 先試", calls[0].who === "ollama" && calls[0].body.model === "kimi-k3");
route({ gemini: () => err(429), ollama: () => ollamaText("好") });
r = await P.complete({ messages: msgs, images: [{ media_type: "image/png", data: "AAAA" }] });
check("有圖片時跳過不能讀圖的 Groq，Ollama 用讀圖模型", calls.map((c) => c.who).join() === "gemini,ollama" && calls[1].body.model === "kimi-k3" && calls[1].body.messages.at(-1).images[0] === "AAAA");
check("Gemini 的圖片用 data URL 放進 content", calls[0].body.messages.at(-1).content[1].image_url.url === "data:image/png;base64,AAAA");

// ---------- 工具呼叫 ----------
const TOOL = { name: "get_rates", description: "查宣告利率", schema: { type: "object", properties: { company: { type: "string" } } } };
route({ gemini: () => sse([
  { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", type: "function", function: { name: "get_rates", arguments: '{"comp' } }], extra_content: undefined } }] },
  { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'any":"cardif"}' }, extra_content: { google: { thought_signature: "SIG" } } }] }, finish_reason: "tool_calls" }] },
]) });
r = await P.complete({ messages: msgs, tools: [TOOL] });
check("工具呼叫：分段送來的參數拼回 JSON", r.toolCalls.length === 1 && r.toolCalls[0].name === "get_rates" && r.toolCalls[0].args.company === "cardif" && r.stop === "tool_use");
check("工具定義用 OpenAI 格式送出", calls[0].body.tools[0].type === "function" && calls[0].body.tools[0].function.parameters.type === "object");
const am = P.assistantMessage(r);
check("下一輪的 assistant 訊息原樣帶回 Gemini 的 thought_signature", am.tool_calls[0].extra_content.google.thought_signature === "SIG" && am.tool_calls[0].function.arguments === '{"company":"cardif"}');
route({ ollama: (b) => { calls.body = b; return new Response(stream([JSON.stringify({ message: { content: "", tool_calls: [{ function: { name: "get_rates", arguments: { company: "fubon" } } }] } }) + "\n", JSON.stringify({ done: true, done_reason: "stop" }) + "\n"]), { status: 200 }); } });
r = await P.complete({ messages: msgs.concat([am, P.toolMessage(am.tool_calls[0], { median: 3.85 })]), tools: [TOOL], only: "ollama" });
check("Ollama 的工具呼叫（arguments 是物件）", r.toolCalls[0].name === "get_rates" && r.toolCalls[0].args.company === "fubon");
const om = calls[0].body.messages;
check("送給 Ollama 的歷史轉成原生格式（tool_name、arguments 物件）", om[1].tool_calls[0].function.arguments.company === "cardif" && om[2].role === "tool" && om[2].tool_name === "get_rates");
keys({ ANTHROPIC_API_KEY: "x" });
e = await P.complete({ messages: msgs, tools: [TOOL] }).catch((x) => x);
check("要工具時跳過不支援工具的 Claude（只有 Claude 時回 no_key）", e.code === "no_key");

// ---------- api/ai.js ----------
keys(FAKE);
let h = await (await ai.GET(new Request("http://x/api/ai"))).json();
check("GET：provider 是第一家、providers 列順序與模型", h.provider === "gemini" && h.providers.map((p) => p.id).join() === "gemini,groq,ollama" && h.providers[0].model === "gemini-3.5-flash");
check("GET：原有欄位都在（ok、needCode、authorized、models、version）", h.ok === true && "needCode" in h && h.authorized === true && Array.isArray(h.models) && "version" in h);
check("GET：models 有 auto＋各家（Ollama 沿用舊 id）", h.models[0].id === "auto" && h.models.some((m) => m.id === "gemini:gemini-3.5-flash") && h.models.some((m) => m.id === "deepseek-v4-pro:0813"));
check("GET：回應不含任何金鑰", !Object.values(FAKE).some((k) => JSON.stringify(h).includes(k)));
const post = async (body) => {
  const res = await ai.POST(new Request("http://x/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, lines: (await res.text()).trim().split("\n").map((l) => JSON.parse(l)) };
};
route({ gemini: () => err(429), groq: () => openaiText("你好世界") });
let p = await post({ messages: msgs, tier: "default" });
const done = p.lines.at(-1);
check("POST：串流文字格式不變（{t}…{done}）", p.lines.filter((l) => l.t).map((l) => l.t).join("") === "你好世界" && done.done === true && done.stop === "end_turn");
check("POST：最後一行帶實際供應商、模型、token、切換紀錄", done.provider === "groq" && done.model === "openai/gpt-oss-120b" && done.usage.in === 10 && done.fallback[0].provider === "gemini" && done.fallback[0].code === "rate_limited");
route({ gemini: () => err(429), groq: () => err(429), ollama: () => err(429) });
p = await post({ messages: msgs });
check("POST：全部失敗 → {error:\"rate_limited\"}", p.lines.at(-1).error === "rate_limited");
p = await post({ messages: [{ role: "assistant", content: "x" }] });
check("POST：格式錯誤 400（照舊）", p.status === 400);
keys({});
p = await post({ messages: msgs });
check("POST：沒有金鑰 503 no_key（照舊）", p.status === 503 && p.lines[0].error === "no_key");
keys({ ...FAKE, ACCESS_CODE: "team" });
p = await post({ messages: msgs });
check("POST：團隊密碼錯 401（照舊）", p.status === 401);
delete process.env.ACCESS_CODE;

console.log(`\n${pass} 通過，${bad} 失敗`);
process.exitCode = bad ? 1 : 0;
