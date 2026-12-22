/* api/_ai/providers.js — 模型出口（F42）：所有模型呼叫都經過這裡。
 * 依 AI_PROVIDERS 的順序（沒設時 ollama,gemini,nvidia,groq,anthropic；2026-12-22 起 Ollama 的 DeepSeek 排第一，F180）挑「有金鑰的」供應商；
 * 前一家失敗（429、5xx、金鑰錯、連不上、逾時…）而且還沒送出任何文字時，自動換下一家。
 * 支援工具呼叫（給 api/agent.js）：Gemini、NVIDIA、Groq 用 OpenAI 相容介面，Ollama 用原生 /api/chat；Claude 用 Messages API 的 tool_use（F95），
 * 但 Claude 不加入其他 agent 的自動輪替（tools:false），只有指定 route（商品開發 agent 的白名單）時才拿來跑工具。
 * 訊息格式統一用 OpenAI 的寫法：{role:"system"|"user"|"assistant"|"tool", content, tool_calls?, tool_call_id?, name?}
 * 回傳 { text, toolCalls:[{id,name,args}], stop, provider, model, usage:{in,out}, ms, attempts }；失敗 throw { code, attempts }。 */
import Anthropic from "@anthropic-ai/sdk";

const env = (k) => String(process.env[k] || "").trim();
export const MAX_TOKENS = 16000;
export const FIRST_BYTE_MS = 30000; // 等回應最多 30 秒就換下一家（工程預設；2026-11-27 實測 Gemini 忙碌時會一直不回）
const CLAUDE = "claude-opus-5-5";
const EFFORT = { quick: "low", default: "medium" };

// 預設模型：2026-11-27 用 tools/probe_ai.mjs 實測工具呼叫與串流可用（見 docs/plan-知識庫與Agent.md）
export const PROVIDERS = {
  gemini: {
    label: "Google Gemini", kind: "openai", keyEnv: "GEMINI_API_KEY", tools: true, vision: true, signed: true, // signed：工具呼叫帶 thought_signature
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: () => env("GEMINI_MODEL") || "gemini-3.5-flash",          // 實測：串流、工具呼叫、第二輪都可用
    quick: () => env("GEMINI_MODEL_QUICK") || "gemini-3.1-flash-lite", // gemini-flash-latest、3.8-flash 當天 503 忙碌；2.5-flash 已 404
  },
  groq: {
    label: "Groq", kind: "openai", keyEnv: "GROQ_API_KEY", tools: true, vision: false, small: true, // small：每分鐘 token 少，長內容會被拒
    base: "https://api.groq.com/openai/v1",
    model: () => env("GROQ_MODEL") || "openai/gpt-oss-120b",
    quick: () => env("GROQ_MODEL") || "openai/gpt-oss-20b",
  },
  nvidia: {
    label: "NVIDIA", kind: "openai", keyEnv: "NVIDIA_API_KEY", tools: true, vision: false,
    extra: { max_tokens: MAX_TOKENS, reasoning_effort: "low" }, // 不給 max_tokens 有的模型會被切短；不調低思考每次要 10–60 秒（2026-12-12 實測）
    base: "https://integrate.api.nvidia.com/v1",
    // 2026-12-12 用工作台的真題比過：inkling-2-mini 一題 21–52 秒、引用幾乎都對；nemotron 120B、glm-5.3-flash、minimax 常想超過 60 秒；nemotron bolt 會編原文
    model: () => env("NVIDIA_MODEL") || "thinkingmachines/inkling-2-mini",
    quick: () => env("NVIDIA_MODEL_QUICK") || env("NVIDIA_MODEL") || "thinkingmachines/inkling-2-mini",
  },
  ollama: {
    label: "Ollama Cloud", kind: "ollama", keyEnv: "OLLAMA_API_KEY", tools: true, vision: true,
    url: "https://ollama.com/api/chat",
    model: () => env("OLLAMA_MODEL") || "deepseek-v4.1-flash:1214",   // 2026-12-22 改用最新版（F180）；考卷與 1017 比過：答對 32／33 對 32／33、找相似商品慢約五成（tools/eval_agent.mjs）
    quick: () => env("OLLAMA_MODEL_QUICK") || "glm-5.3-flash",    // 翻譯、摘要、分類
    visionModel: () => env("OLLAMA_MODEL_VISION") || "kimi-k3",   // 上傳 DM 圖片的規格抽取
    think: () => (!env("OLLAMA_THINK") || env("OLLAMA_THINK") === "off" ? false : env("OLLAMA_THINK")), // 思考程度，預設關掉：找相似商品一題 68 秒 → 29 秒，答對率差不多（2026-12-14）；關不掉的模型 Ollama 會用最低的
  },
  anthropic: { label: "Claude", kind: "anthropic", keyEnv: "ANTHROPIC_API_KEY", tools: false, vision: true, model: () => CLAUDE, quick: () => CLAUDE },   // tools:false＝不進自動輪替；指定 route 時照樣可以用工具（F95）
};
const DEFAULT_ORDER = ["ollama", "gemini", "nvidia", "groq", "anthropic"];   // 2026-12-22 起預設 DeepSeek（Ollama）第一（F180）；原本 gemini,nvidia,groq,ollama,anthropic

// Ollama 的可選模型（AI 連線狀態視窗）；可用 OLLAMA_MODELS="id|名稱|說明,…" 覆寫
const OLLAMA_CHOICES = [
  ["deepseek-v4.1-flash:1214", "DeepSeek V4.1 Flash 1214", "推薦：最新版，預設用這個"],
  ["deepseek-v4.1-flash:1017", "DeepSeek V4.1 Flash 1017", "上一版，比 1214 快"],
  ["deepseek-v4-pro:0813", "DeepSeek V4 Pro", "分析品質好"],
  ["kimi-k3", "Kimi K3", "回答最詳細、可讀圖片，速度較慢"],
  ["glm-5.3", "GLM 5.3", "品質與速度平衡"],
  ["glm-5.3-flash", "GLM 5.3 Flash", "最快，適合翻譯、摘要"],
  ["deepseek-v4.1-flash", "DeepSeek V4.1 Flash", "快速"],
];
export const OLLAMA_VISION = new Set(["kimi-k3", "gemma4:31b"]);

export const hasKey = (id) => Boolean(PROVIDERS[id] && env(PROVIDERS[id].keyEnv));
/** 實際會用的供應商順序（只留有金鑰的）。 */
export function order() {
  const want = env("AI_PROVIDERS") ? env("AI_PROVIDERS").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean) : DEFAULT_ORDER;
  return [...new Set(want)].filter((id) => PROVIDERS[id] && hasKey(id));
}
/** 健康檢查用：順序與每家的狀態（不含金鑰）。 */
export const describe = () => order().map((id) => ({ id, label: PROVIDERS[id].label, model: PROVIDERS[id].model(), quick: PROVIDERS[id].quick(), tools: PROVIDERS[id].tools }));

/** 使用者可選的模型：auto＋各家（Ollama 的 id 沿用舊值，其他家加前綴 gemini:、groq:）。 */
export function choices() {
  const ids = order(), out = [];
  for (const id of ids) {
    const p = PROVIDERS[id];
    if (id === "ollama") {
      const list = env("OLLAMA_MODELS") ? env("OLLAMA_MODELS").split(",").map((x) => x.split("|").map((y) => y.trim())).filter((x) => x[0]) : OLLAMA_CHOICES;
      for (const [m, label, note] of list) out.push({ id: m, label: label || m, note: note || "", provider: id });
    } else if (id !== "anthropic") {
      for (const m of [...new Set([p.model(), p.quick()])]) out.push({ id: id + ":" + m, label: p.label + " · " + m, note: m === p.quick() && m !== p.model() ? "短任務用" : "", provider: id });
    }
  }
  if (!out.length) return [];
  const names = ids.map((id) => PROVIDERS[id].label).join(" → ");
  return [{ id: "auto", label: "自動（依任務挑選）", note: "依序使用 " + names + "，前一個忙碌或失敗就自動換下一個", provider: null }].concat(out);
}

// ---------- 錯誤 ----------
const fail = (code, status, detail, retryAfter) => Object.assign(new Error(code), { code, status, detail, ...(retryAfter ? { retryAfter } : {}) });
// 429 時供應商說要等幾秒（Groq：「try again in 9.3s」；Gemini：retryDelay "20s"；或 Retry-After 標頭）
export const retryAfterOf = (res, body) => {
  const h = res && res.headers && Number(res.headers.get("retry-after"));
  if (h > 0) return h;
  const m = String(body || "").match(/try again in ([\d.]+)(ms|s)\b/i) || String(body || "").match(/"retryDelay"\s*:\s*"([\d.]+)(s)"/);
  return m ? (m[2] === "ms" ? Number(m[1]) / 1000 : Number(m[1])) : 0;
};
export const MAX_RETRY_WAIT = 20; // 全部供應商都 429、其中一家說等 ≤20 秒就好時，等一下再試那一家一次（工程預設）
const codeFor = (status, body) => {
  if (status === 429) return "rate_limited";
  if (status === 402) return "no_credit";
  if (status === 401 || status === 403 || /api[ _-]?key|API_KEY_INVALID|unauthori[sz]ed/i.test(body || "")) return "server_auth";
  if (status === 400 || status === 404 || status === 413 || status === 422) return "bad_request";
  if (status === 503 || status === 529) return "overloaded";
  return "upstream_error";
};
// 錯誤訊息裡如果帶到金鑰就遮掉（寫進 log 前）
const redact = (s) => Object.values(PROVIDERS).reduce((a, p) => (env(p.keyEnv) ? a.split(env(p.keyEnv)).join("***") : a), String(s || "")).slice(0, 300);

// 第一個位元組逾時：連上了但遲遲沒回就中止，交給下一家
function withTimeout(signal, ms) {
  const ac = new AbortController();
  const onAbort = () => ac.abort();
  if (signal) { if (signal.aborted) ac.abort(); else signal.addEventListener("abort", onAbort, { once: true }); }
  const stop = () => { ac.timedOut = true; ac.abort(); };
  let t = setTimeout(stop, ms);
  return { signal: ac.signal, ac, extend: (more) => { clearTimeout(t); if (more > 0) t = setTimeout(stop, more); }, done: () => { clearTimeout(t); if (signal) signal.removeEventListener("abort", onAbort); } };
}
async function* lines(body) {
  const dec = new TextDecoder(); let buf = "";
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) yield line; }
  }
  if (buf.trim()) yield buf.trim();
}
const parseArgs = (a) => { if (a && typeof a === "object") return a; try { return JSON.parse(a || "{}"); } catch (e) { return { _raw: String(a) }; } };

// ---------- 各家的呼叫 ----------
const toOpenAITools = (tools) => tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description || "", parameters: t.schema || t.parameters || { type: "object", properties: {} } } }));

async function callOpenAI(p, model, { messages, images, tools, onText, onOpen, signal }) {
  // thought_signature 只有 Gemini 認得，換到別家時拿掉，免得被當成不認得的欄位擋下
  const msgs = messages.map(({ anthropic, ...m }) => (m.tool_calls && !p.signed ? { ...m, tool_calls: m.tool_calls.map(({ extra_content, ...c }) => c) } : m));   // anthropic：Claude 原樣的回應內容，只有 Claude 認得
  if (images && images.length) {
    const last = msgs[msgs.length - 1];
    last.content = [{ type: "text", text: String(last.content) }, ...images.map((im) => ({ type: "image_url", image_url: { url: "data:" + im.media_type + ";base64," + im.data } }))];
  }
  const body = { model, messages: msgs, stream: true, stream_options: { include_usage: true }, ...(p.extra || {}) };
  if (tools && tools.length) body.tools = toOpenAITools(tools);
  const res = await fetch(p.base + "/chat/completions", { method: "POST", signal, headers: { "content-type": "application/json", authorization: "Bearer " + env(p.keyEnv) }, body: JSON.stringify(body) });
  if (!res.ok) { const t = await res.text().catch(() => ""); throw fail(codeFor(res.status, t), res.status, redact(t), res.status === 429 ? retryAfterOf(res, t) : 0); }
  onOpen && onOpen();
  let text = "", stop = null; const calls = []; const usage = { in: 0, out: 0 };
  for await (const line of lines(res.body)) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (data === "[DONE]") break;
    const ev = JSON.parse(data);
    if (ev.error) throw fail(codeFor(ev.error.code, ev.error.message), ev.error.code, redact(ev.error.message));
    if (ev.usage) { usage.in = ev.usage.prompt_tokens || usage.in; usage.out = ev.usage.completion_tokens || usage.out; }
    for (const ch of ev.choices || []) {
      const d = ch.delta || {};
      if (d.content) { text += d.content; onText && onText(d.content); }
      for (const tc of d.tool_calls || []) {
        const i = typeof tc.index === "number" ? tc.index : calls.length;
        const c = calls[i] || (calls[i] = { id: "", name: "", args: "", extra: null });
        if (tc.id) c.id = tc.id;
        if (tc.extra_content) c.extra = { ...(c.extra || {}), ...tc.extra_content }; // Gemini 3 的 thought_signature，下一輪要原樣送回
        if (tc.function && tc.function.name) c.name += tc.function.name;
        if (tc.function && tc.function.arguments != null) c.args += typeof tc.function.arguments === "string" ? tc.function.arguments : JSON.stringify(tc.function.arguments);
      }
      if (ch.finish_reason) stop = ch.finish_reason;
    }
  }
  const toolCalls = calls.filter(Boolean).map((c, i) => ({ id: c.id || "call_" + i, name: c.name, args: parseArgs(c.args), ...(c.extra ? { extra: c.extra } : {}) }));
  return { text, toolCalls, stop: stop === "length" ? "max_tokens" : toolCalls.length ? "tool_use" : "end_turn", usage };
}

// Ollama 原生格式：tool 結果用 {role:"tool", content, tool_name}；assistant 的 tool_calls 的 arguments 是物件
function toOllamaMessages(messages) {
  const names = {};
  return messages.map((m) => {
    if (m.role === "assistant" && m.tool_calls) {
      for (const c of m.tool_calls) names[c.id] = c.function.name;
      return { role: "assistant", content: m.content || "", tool_calls: m.tool_calls.map((c) => ({ function: { name: c.function.name, arguments: parseArgs(c.function.arguments) } })) };
    }
    if (m.role === "tool") return { role: "tool", content: String(m.content), tool_name: m.name || names[m.tool_call_id] || "" };
    return { role: m.role, content: m.content };
  });
}

async function callOllama(p, model, { messages, images, tools, onText, onOpen, signal }) {
  const msgs = toOllamaMessages(messages);
  if (images && images.length) msgs[msgs.length - 1].images = images.map((im) => im.data);
  const body = { model, messages: msgs, stream: true, think: p.think(), options: { num_predict: MAX_TOKENS } };
  if (tools && tools.length) body.tools = toOpenAITools(tools);
  const res = await fetch(p.url, { method: "POST", signal, headers: { "content-type": "application/json", authorization: "Bearer " + env(p.keyEnv) }, body: JSON.stringify(body) });
  if (!res.ok) { const t = await res.text().catch(() => ""); throw fail(codeFor(res.status, t), res.status, redact(t), res.status === 429 ? retryAfterOf(res, t) : 0); }
  onOpen && onOpen();
  let text = "", reason = null; const toolCalls = []; const usage = { in: 0, out: 0 };
  for await (const line of lines(res.body)) {
    const ev = JSON.parse(line);
    if (ev.error) throw fail("upstream_error", 0, redact(ev.error));
    const m = ev.message || {};
    if (m.content) { text += m.content; onText && onText(m.content); }
    for (const c of m.tool_calls || []) toolCalls.push({ id: "call_" + toolCalls.length, name: c.function.name, args: parseArgs(c.function.arguments) });
    if (ev.done) { reason = ev.done_reason; usage.in = ev.prompt_eval_count || 0; usage.out = ev.eval_count || 0; }
  }
  return { text, toolCalls, stop: reason === "length" ? "max_tokens" : toolCalls.length ? "tool_use" : "end_turn", usage };
}

let _claude = null;
/** OpenAI 寫法的訊息 → Claude 的 { system, messages }：tool 訊息變成 user 的 tool_result；Claude 自己上一輪的回應（含 thinking）原樣帶回（m.anthropic），
 *  別家產生的工具呼叫轉成 tool_use。同一個角色連續的訊息合成一則。 */
export function toAnthropic(messages) {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n"), out = [];
  const push = (role, blocks) => { if (!blocks.length) return; const last = out[out.length - 1]; if (last && last.role === role) last.content.push(...blocks); else out.push({ role, content: blocks.slice() }); };
  const text = (t) => (t ? [{ type: "text", text: String(t) }] : []);
  for (const m of messages) {
    if (m.role === "system") continue;
    if (m.role === "tool") { push("user", [{ type: "tool_result", tool_use_id: m.tool_call_id, content: String(m.content || "（空白）") }]); continue; }
    if (m.role === "assistant") {
      if (Array.isArray(m.anthropic)) { push("assistant", m.anthropic); continue; }
      push("assistant", text(m.content).concat((m.tool_calls || []).map((c) => ({ type: "tool_use", id: c.id, name: c.function.name, input: parseArgs(c.function.arguments) })))); continue;
    }
    push("user", Array.isArray(m.content) ? m.content : text(m.content || "（空白）"));
  }
  return { system, messages: out };
}
async function callAnthropic(p, model, { messages, images, tools, tier, onText, onOpen, signal }) {
  const client = (_claude = _claude || new Anthropic());
  const { system, messages: msgs } = toAnthropic(messages);
  if (images && images.length) {
    const last = msgs[msgs.length - 1];
    last.content = [...images.map((im) => ({ type: "image", source: { type: "base64", media_type: im.media_type, data: im.data } })), ...last.content];
  }
  const stream = client.beta.messages.stream({
    model, max_tokens: MAX_TOKENS, output_config: { effort: EFFORT[tier] || EFFORT.default },
    betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", // Claude 的安全分類器誤擋時，伺服器端自動改由備援模型接手
    ...(system ? { system } : {}), messages: msgs,
    ...(tools && tools.length ? { tools: tools.map((t) => ({ name: t.name, description: t.description || "", input_schema: t.schema || t.parameters || { type: "object", properties: {} } })) } : {}),
  }, { signal });
  let text = "";
  try {
    for await (const ev of stream) if ((onOpen && onOpen(), onOpen = null), ev.type === "content_block_delta" && ev.delta.type === "text_delta") { text += ev.delta.text; onText && onText(ev.delta.text); }
    const msg = await stream.finalMessage();
    if (msg.stop_reason === "refusal") throw fail("refused", 0, "");
    if (msg.stop_reason === "max_tokens" && msg.content.some((b) => b.type === "tool_use")) throw fail("upstream_error", 0, "工具參數被 max_tokens 截斷");   // 截斷的參數不能拿去執行
    const toolCalls = msg.content.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, name: b.name, args: b.input || {} }));
    return { text, toolCalls, raw: msg.content, stop: msg.stop_reason, usage: { in: msg.usage.input_tokens || 0, out: msg.usage.output_tokens || 0 } };
  } catch (e) {
    if (e.code) throw e;
    if (e instanceof Anthropic.APIUserAbortError) throw fail("cancelled", 0, "");
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw fail("server_auth", e.status, "");
    if (e instanceof Anthropic.RateLimitError) throw fail("rate_limited", 429, "");
    if (e instanceof Anthropic.BadRequestError) throw fail("bad_request", 400, redact(e.message));
    if (e instanceof Anthropic.APIError && e.status === 529) throw fail("overloaded", 529, "");
    throw fail("upstream_error", e.status || 0, redact(e.message));
  }
}
const CALL = { openai: callOpenAI, ollama: callOllama, anthropic: callAnthropic };

/** 把模型這一輪的結果轉成下一輪要放回去的 assistant 訊息（含 Gemini 的 extra_content）。 */
export const assistantMessage = (r) => ({
  role: "assistant", content: r.text || "",
  ...(r.raw ? { anthropic: r.raw } : {}),   // Claude：下一輪原樣帶回（thinking 區塊不能改）
  ...(r.toolCalls && r.toolCalls.length ? { tool_calls: r.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) }, ...(c.extra ? { extra_content: c.extra } : {}) })) } : {}),
});
/** 工具結果訊息。 */
export const toolMessage = (call, content) => ({ role: "tool", tool_call_id: call.id, name: call.name, content: typeof content === "string" ? content : JSON.stringify(content) });

// Gemini 一次呼叫多個工具時只有第一個帶 thought_signature（2026-12-12 實測），所以一則訊息裡有一個帶就算 Gemini 的
const foreignToolCalls = (messages) => (messages || []).some((m) => m.role === "assistant" && (m.tool_calls || []).length && !m.tool_calls.some((c) => c.extra_content && c.extra_content.google));

/** 這次要試的 [供應商, 模型] 清單。picked 是使用者在介面選的模型 id（choices() 裡的）。
 *  backup（工作台，F72）：各家主要模型 → 各家短任務模型當備援（Gemini 免費方案每個模型各算次數）→ 裝不下長內容的（small）；avoid：不要再試的「供應商:模型」（全部都在裡面就照常試）。 */
export function plan({ tier, images, picked, tools, only, prefer, messages, backup, avoid } = {}) {
  const hasImg = Boolean(images && images.length), wantTools = Boolean(tools && tools.length);
  let ids = order().filter((id) => (!hasImg || PROVIDERS[id].vision) && (!wantTools || PROVIDERS[id].tools));
  if (only) ids = ids.filter((id) => [].concat(only).includes(id));
  // 對話紀錄裡有別家產生的工具呼叫（沒有 Gemini 的 thought_signature）→ Gemini 會回 400，跳過它（2026-11-27 實測）
  if (foreignToolCalls(messages)) ids = ids.filter((id) => id !== "gemini");
  const pick = picked && picked !== "auto" ? choices().find((c) => c.id === picked) : null;
  const modelFor = (id) => {
    const p = PROVIDERS[id];
    if (id === "ollama") {
      const chosen = pick && pick.provider === "ollama" ? pick.id : null;
      if (hasImg) return chosen && OLLAMA_VISION.has(chosen) ? chosen : p.visionModel();
      return chosen || (tier === "quick" ? p.quick() : p.model());
    }
    if (pick && pick.provider === id) return pick.id.slice(id.length + 1);
    return tier === "quick" ? p.quick() : p.model();
  };
  if (pick && ids.includes(pick.provider)) ids = [pick.provider].concat(ids.filter((id) => id !== pick.provider));
  if (prefer && ids.includes(prefer)) ids = [prefer].concat(ids.filter((id) => id !== prefer)); // agent：同一次執行優先沿用上一輪成功的供應商
  let all = ids.map((id) => ({ provider: id, model: modelFor(id) }));
  if (backup && !hasImg) {
    const big = ids.filter((id) => !PROVIDERS[id].small), quick = (list) => list.map((id) => ({ provider: id, model: PROVIDERS[id].quick() })), small = ids.filter((id) => PROVIDERS[id].small);
    all = [...all.filter((x) => big.includes(x.provider)), ...quick(big), ...all.filter((x) => small.includes(x.provider)), ...quick(small)].filter((x, i, a) => a.findIndex((y) => y.provider === x.provider && y.model === x.model) === i);
  }
  const left = avoid && avoid.size ? all.filter((x) => !avoid.has(`${x.provider}:${x.model}`)) : all;
  return left.length ? left : all;
}

// 開始回應後整段最多等多久（totalMs，0 是不限）：agent 的工作台用，卡住就換下一個模型，不會等到 Vercel 300 秒
/** 呼叫模型；前一家失敗而且還沒送出文字時換下一家。onText(片段) 收到串流文字。 */
export async function complete({ messages, tier, images, picked, tools, onText, signal, only, route, prefer, firstByteMs = FIRST_BYTE_MS, totalMs = 0, retried = false, backup, avoid } = {}) {
  const steps = route || plan({ tier, images, picked, tools, only, prefer, messages, backup, avoid }); // route：直接指定 [{provider, model}]（tools/probe_ai.mjs 用）
  if (!steps.length) throw Object.assign(fail("no_key", 503, ""), { attempts: [] });
  const attempts = [], t0 = Date.now();
  let first = null;
  for (const { provider, model } of steps) {
    const p = PROVIDERS[provider], t = withTimeout(signal, firstByteMs), t1 = Date.now();
    let sent = false;
    try {
      const r = await CALL[p.kind](p, model, { messages, images, tools, tier, signal: t.signal, onOpen: () => t.extend(totalMs ? totalMs - (Date.now() - t1) : 0), onText: (s) => { sent = true; onText && onText(s); } });
      t.done();
      attempts.push({ provider, model, ok: true, ms: Date.now() - t1 });
      const out = { ...r, provider, model, ms: Date.now() - t0, attempts };
      console.log("[ai]", JSON.stringify({ provider, model, in: r.usage.in, out: r.usage.out, ms: out.ms, tools: r.toolCalls.length, fallback: attempts.length - 1 }));
      return out;
    } catch (e) {
      t.done();
      if (signal && signal.aborted) throw Object.assign(fail("cancelled", 0, ""), { attempts });
      const code = t.ac.timedOut ? "timeout" : e.code || (e.name === "AbortError" ? "timeout" : "upstream_error");
      attempts.push({ provider, model, ok: false, code, status: e.status || 0, ms: Date.now() - t1, ...(e.retryAfter ? { retryAfter: e.retryAfter } : {}) });
      console.error("[ai] " + provider + " " + model + " 失敗：" + code + " " + (e.status || "") + " " + redact(e.detail || e.message));
      first = first || code;
      if (sent) throw Object.assign(fail(code === "timeout" ? "upstream_error" : code, 0, ""), { attempts, partial: true }); // 已經送出文字就不換，避免內容重複
    }
  }
  // 全部失敗：如果有一家是 429 而且說等一下就好（≤ MAX_RETRY_WAIT 秒），等完再試那一家一次
  const wait = attempts.filter((a) => a.code === "rate_limited" && a.retryAfter && a.retryAfter <= MAX_RETRY_WAIT).sort((a, b) => a.retryAfter - b.retryAfter)[0];
  if (wait && !retried && !(signal && signal.aborted)) {
    await new Promise((r) => setTimeout(r, Math.ceil((wait.retryAfter + 0.5) * 1000)));
    try {
      const r = await complete({ messages, tier, images, picked, tools, onText, signal, route: [{ provider: wait.provider, model: wait.model }], firstByteMs, retried: true });
      r.attempts = attempts.concat(r.attempts);
      return r;
    } catch (e2) { attempts.push(...(e2.attempts || [])); }
  }
  throw Object.assign(fail(first === "timeout" ? "upstream_error" : first, 0, ""), { attempts });
}
