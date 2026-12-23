/* api/ai.js — AI 代理伺服器（Vercel Function）
 * 前端把 prompt 送到這裡，這裡用藏在環境變數裡的 API 金鑰呼叫模型，再把文字以串流回傳。
 * 模型呼叫都經過 api/_ai/providers.js（F42）：依 AI_PROVIDERS 的順序（沒設時 ollama,gemini,nvidia,groq,anthropic，F180）用有金鑰的供應商，
 * 前一家失敗或 429 就換下一家。金鑰：GEMINI_API_KEY、NVIDIA_API_KEY、GROQ_API_KEY、OLLAMA_API_KEY、ANTHROPIC_API_KEY。
 * ACCESS_CODE（團隊密碼，建議設定）；已經登入網站的人（帶 Authorization: Bearer 登入 token）不用再輸入團隊密碼（F185）
 * 一般模式的聊天（F84）：body.docs = { q: 這一題, prev: [前幾題] } 時，先找條款與說明書的段落（api/_rag/plan.js passages()）附在最後一則訊息後面；最後一行多 docs（附了哪些商品）。
 * 回傳格式（NDJSON，一行一個 JSON）：{"t":"文字片段"} … 最後 {"done":true,"stop":"end_turn","provider","model","usage","ms","fallback"} 或 {"error":"代碼"}
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { version, deploy } from "./_acct/version.js";
import { order, describe, choices, complete } from "./_ai/providers.js";
import { signedIn } from "./acct.js";

const LIMITS = { messages: 40, chars: 400000, images: 4, imageB64: 4500000 };
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

const provider = () => order()[0] || null;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

const digest = (s) => createHash("sha256").update(String(s)).digest();
export const authorized = (req) => {
  const code = process.env.ACCESS_CODE;
  if (!code || signedIn(req)) return true;
  return timingSafeEqual(digest(req.headers.get("x-access-code") || ""), digest(code));
};

// 前端送來的 messages：[{role, content: string}]，最後一則必須是 user；images：[{media_type, data(base64)}]
const checkMessages = (raw, images) => {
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
  }
  return out;
};

const checkDocs = (d) => d == null || (typeof d === "object" && typeof d.q === "string" && d.q.length <= 20000 && (d.prev == null || (Array.isArray(d.prev) && d.prev.length <= 5 && d.prev.every((x) => typeof x === "string"))));

// 健康檢查：前端開啟時呼叫，判斷要用即時 AI 還是示範模式；version 是這個部署的程式版本（F33）；providers 是順序與模型（不含金鑰）
export function GET(req) {
  return json({ ok: Boolean(provider()), provider: provider(), providers: describe(), needCode: Boolean(process.env.ACCESS_CODE), authorized: authorized(req),
    models: choices(), version: version(), deploy: deploy() });
}

const NDJSON = { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" };

export async function POST(req) {
  if (!provider()) return json({ error: "no_key" }, 503);
  if (!authorized(req)) return json({ error: "unauthorized" }, 401);
  let body;
  try { body = await req.json(); } catch (e) { return json({ error: "bad_request" }, 400); }
  const messages = checkMessages(body && body.messages, body && body.images);
  if (!messages || !checkDocs(body.docs)) return json({ error: "bad_request" }, 400);
  const images = body.images && body.images.length ? body.images : null;

  const ac = new AbortController();
  const enc = new TextEncoder();
  const out = new ReadableStream({
    async start(controller) {
      const send = (o) => { try { controller.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch (e) {} }; // 連線已關閉時忽略
      try {
        let docs = null;
        if (body.docs) { // 用到才載入索引；載入或檢索失敗就照沒有段落的方式回答
          docs = await import("./_rag/plan.js").then((m) => m.passages(body.docs.q, body.docs.prev || [])).catch((e) => { console.error("[rag]", e.message); return null; });
          if (docs) messages[messages.length - 1].content += "\n\n" + docs.text;
        }
        const r = await complete({ messages, images, tier: body.tier, picked: body.model, signal: ac.signal, onText: (t) => send({ t }) });
        const fallback = r.attempts.filter((a) => !a.ok).map((a) => ({ provider: a.provider, model: a.model, code: a.code }));
        send({ done: true, stop: r.stop === "max_tokens" ? "max_tokens" : "end_turn", provider: r.provider, model: r.model, usage: r.usage, ms: r.ms, ...(docs ? { docs: docs.refs } : {}), ...(fallback.length ? { fallback } : {}) });
      } catch (e) {
        if (e.code !== "cancelled") send({ error: e.code || "upstream_error" });
      }
      try { controller.close(); } catch (e) {}
    },
    cancel() { ac.abort(); }, // 使用者按「停止」或關掉頁面
  });
  return new Response(out, { headers: NDJSON });
}
