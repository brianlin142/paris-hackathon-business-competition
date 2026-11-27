/* api/ai.js — AI 代理伺服器（Vercel Function）
 * 前端把 prompt 送到這裡，這裡用藏在環境變數裡的 API 金鑰呼叫模型，再把文字以串流回傳。
 * 模型供應商（擇一，兩個都設時用 Ollama）：
 *   OLLAMA_API_KEY     Ollama Cloud（https://ollama.com）；模型可用 OLLAMA_MODEL、OLLAMA_MODEL_QUICK、OLLAMA_MODEL_VISION 覆寫
 *   ANTHROPIC_API_KEY  Claude
 * ACCESS_CODE（團隊密碼，建議設定）
 * 回傳格式（NDJSON，一行一個 JSON）：{"t":"文字片段"} … 最後 {"done":true,"stop":"end_turn"} 或 {"error":"代碼"}
 */
import Anthropic from "@anthropic-ai/sdk";
import { createHash, timingSafeEqual } from "node:crypto";
import { version } from "./_acct/version.js";

const MODEL = "claude-opus-5-5";
// 前端的 tier：quick 用於短任務（翻譯、摘要、分類），default 用於報告與分析
const EFFORT = { quick: "low", default: "medium" };
const MAX_TOKENS = 16000;
const LIMITS = { messages: 40, chars: 400000, images: 4, imageB64: 4500000 };
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

let _client = null;
const client = () => (_client = _client || new Anthropic()); // 從 ANTHROPIC_API_KEY 讀取金鑰；只有用 Claude 時才建立

// Ollama Cloud：預設模型依 2026-10-15 實測（繁體中文品質與速度）挑選
const OLLAMA = {
  url: "https://ollama.com/api/chat",
  model: () => process.env.OLLAMA_MODEL || "deepseek-v4-pro:0813",        // 報告、分析
  quick: () => process.env.OLLAMA_MODEL_QUICK || "glm-5.3-flash",         // 翻譯、摘要、分類
  vision: () => process.env.OLLAMA_MODEL_VISION || "kimi-k3",             // 上傳 DM 圖片的規格抽取
};
// 使用者可選的模型（AI 連線狀態視窗）；auto＝依任務自動挑選。可用 OLLAMA_MODELS="id|名稱|說明,…" 覆寫
const DEFAULT_CHOICES = [
  ["auto", "自動（依任務挑選）", "報告用 DeepSeek V4 Pro、短任務用 GLM 5.3 Flash、圖片用 Kimi K3"],
  ["deepseek-v4-pro:0813", "DeepSeek V4 Pro", "推薦：分析品質好、速度快"],
  ["kimi-k3", "Kimi K3", "回答最詳細、可讀圖片，速度較慢"],
  ["glm-5.3", "GLM 5.3", "品質與速度平衡"],
  ["glm-5.3-flash", "GLM 5.3 Flash", "最快，適合翻譯、摘要"],
  ["deepseek-v4.1-flash", "DeepSeek V4.1 Flash", "快速"],
];
const VISION = new Set(["kimi-k3", "gemma4:31b"]);
const choices = () => (process.env.OLLAMA_MODELS
  ? [DEFAULT_CHOICES[0]].concat(process.env.OLLAMA_MODELS.split(",").map((x) => x.split("|").map((y) => y.trim())).filter((x) => x[0]))
  : DEFAULT_CHOICES).map(([id, label, note]) => ({ id, label: label || id, note: note || "" }));
const provider = () => (process.env.OLLAMA_API_KEY ? "ollama" : process.env.ANTHROPIC_API_KEY ? "anthropic" : null);

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

const digest = (s) => createHash("sha256").update(String(s)).digest();
const authorized = (req) => {
  const code = process.env.ACCESS_CODE;
  if (!code) return true;
  return timingSafeEqual(digest(req.headers.get("x-access-code") || ""), digest(code));
};

// 前端送來的 messages：[{role, content: string}]，最後一則必須是 user
const buildMessages = (raw, images) => {
  if (!Array.isArray(raw) || !raw.length || raw.length > LIMITS.messages) return null;
  let chars = 0;
  const out = [];
  for (const m of raw) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string" || !m.content.trim()) return null;
    chars += m.content.length;
    const prev = out[out.length - 1];
    if (prev && prev.role === m.role) prev.content += "\n\n" + m.content; // 合併連續同角色訊息
    else out.push({ role: m.role, content: m.content });
  }
  if (chars > LIMITS.chars || out[0].role !== "user" || out[out.length - 1].role !== "user") return null;
  if (images != null) {
    if (!Array.isArray(images) || images.length > LIMITS.images) return null;
    for (const im of images) if (!im || !IMAGE_TYPES.includes(im.media_type) || typeof im.data !== "string" || im.data.length > LIMITS.imageB64) return null;
    if (images.length) {
      const last = out[out.length - 1];
      last.content = [
        ...images.map((im) => ({ type: "image", source: { type: "base64", media_type: im.media_type, data: im.data } })),
        { type: "text", text: last.content },
      ];
    }
  }
  return out;
};

const errorCode = (e) => {
  if (e instanceof Anthropic.APIUserAbortError) return "cancelled";
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return "server_auth";
  if (e instanceof Anthropic.RateLimitError) return "rate_limited";
  if (e instanceof Anthropic.BadRequestError) return "bad_request";
  if (e instanceof Anthropic.APIConnectionError) return "upstream_error";
  if (e instanceof Anthropic.APIError && e.status === 529) return "overloaded";
  return "upstream_error";
};

// 健康檢查：前端開啟時呼叫，判斷要用即時 AI 還是示範模式；version 是這個部署的程式版本（F33）
export function GET(req) {
  return json({ ok: Boolean(provider()), provider: provider(), needCode: Boolean(process.env.ACCESS_CODE), authorized: authorized(req),
    models: provider() === "ollama" ? choices() : [], version: version() });
}

const NDJSON = { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" };

// Ollama：訊息格式是 {role, content, images:[base64]}，串流回傳每行 {message:{content}, done, done_reason}
function ollamaStream(messages, images, tier, picked) {
  const msgs = messages.map((m) => ({ role: m.role, content: m.content }));
  if (images && images.length) msgs[msgs.length - 1].images = images.map((im) => im.data);
  // 使用者選的模型（必須在清單內）優先；有圖片時要用能讀圖的模型
  const chosen = picked && picked !== "auto" && choices().some((c) => c.id === picked) ? picked : null;
  const model = images && images.length ? (chosen && VISION.has(chosen) ? chosen : OLLAMA.vision())
    : chosen || (tier === "quick" ? OLLAMA.quick() : OLLAMA.model());
  const ac = new AbortController();
  const enc = new TextEncoder(), dec = new TextDecoder();
  const out = new ReadableStream({
    async start(controller) {
      const send = (o) => { try { controller.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch (e) {} };
      try {
        const res = await fetch(OLLAMA.url, {
          method: "POST", signal: ac.signal,
          headers: { "content-type": "application/json", authorization: "Bearer " + process.env.OLLAMA_API_KEY },
          body: JSON.stringify({ model, messages: msgs, stream: true, options: { num_predict: MAX_TOKENS } }),
        });
        if (!res.ok) {
          console.error("Ollama error:", res.status, (await res.text().catch(() => "")).slice(0, 300));
          send({ error: res.status === 401 || res.status === 403 ? "server_auth" : res.status === 429 ? "rate_limited" : res.status === 400 ? "bad_request" : "upstream_error" });
        } else {
          let buf = "", reason = null;
          for await (const chunk of res.body) {
            buf += dec.decode(chunk, { stream: true });
            let i;
            while ((i = buf.indexOf("\n")) >= 0) {
              const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
              if (!line) continue;
              const ev = JSON.parse(line);
              if (ev.error) throw new Error(ev.error);
              if (ev.message && ev.message.content) send({ t: ev.message.content });
              if (ev.done) reason = ev.done_reason;
            }
          }
          send({ done: true, stop: reason === "length" ? "max_tokens" : "end_turn" });
        }
      } catch (e) {
        if (!ac.signal.aborted) { console.error("Ollama error:", e); send({ error: "upstream_error" }); }
      }
      try { controller.close(); } catch (e) {}
    },
    cancel() { ac.abort(); },
  });
  return new Response(out, { headers: NDJSON });
}

export async function POST(req) {
  if (!provider()) return json({ error: "no_key" }, 503);
  if (!authorized(req)) return json({ error: "unauthorized" }, 401);
  let body;
  try { body = await req.json(); } catch (e) { return json({ error: "bad_request" }, 400); }
  if (provider() === "ollama") {
    const plain = buildMessages(body && body.messages, null);   // 先檢查格式（不把圖片塞進 content）
    if (!plain || (body.images != null && !buildMessages(body.messages, body.images))) return json({ error: "bad_request" }, 400);
    return ollamaStream(plain, body.images, body.tier, body.model);
  }
  const messages = buildMessages(body && body.messages, body && body.images);
  if (!messages) return json({ error: "bad_request" }, 400);

  const stream = client().beta.messages.stream({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    output_config: { effort: EFFORT[body.tier] || EFFORT.default },
    // 若 Claude 的安全分類器誤擋，伺服器端自動改由建議的備援模型接手
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages,
  });

  const enc = new TextEncoder();
  const out = new ReadableStream({
    async start(controller) {
      const send = (o) => { try { controller.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch (e) {} }; // 連線已關閉時忽略
      try {
        for await (const ev of stream) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") send({ t: ev.delta.text });
        }
        const msg = await stream.finalMessage();
        if (msg.stop_reason === "refusal") send({ error: "refused" });
        else send({ done: true, stop: msg.stop_reason });
      } catch (e) {
        const code = errorCode(e);
        if (code !== "cancelled") { console.error("AI error:", e); send({ error: code }); }
      }
      try { controller.close(); } catch (e) {}
    },
    cancel() { stream.abort(); }, // 使用者按「停止」或關掉頁面
  });
  return new Response(out, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
