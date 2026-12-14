/* api/agent.js — AI agent（F43，本機和 Vercel 都能跑；線上沒有知識庫，kb_search 回 local_only）。
 *   GET  /api/agent → { ok, skills:[{name, description, output}], tools:[名稱], budget, errors }
 *   POST /api/agent { request, skill?, model? }（skill "similar" 改給 input：{ kind, base, same:[屬性], text }，F72） → NDJSON 串流，一行一個事件：
 *        {type:"skill",name,by} {type:"step",step,tool,args,summary,ms,error?} {type:"final",skill,result,…} {type:"verify",ok,flagged,…} 或 {type:"error",error}
 * 團隊密碼照 api/ai.js 的檢查。模型呼叫經 api/_ai/providers.js（F42）。 */
import { authorized } from "./ai.js";
import { order } from "./_ai/providers.js";
import { runAgent, BUDGET } from "./_agent/loop.js";
import { loadAll } from "./_agent/skills.js";
import { prepare } from "./_agent/similar.js";
import { prepareOperate } from "./_agent/operate.js";
import { plan } from "./_rag/plan.js";
import { TOOLS } from "../agent/tools/index.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const NDJSON = { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" };

export function GET(req) {
  const { skills, errors } = loadAll();
  return json({ ok: order().length > 0, authorized: authorized(req), skills: [...skills.values()].map((s) => ({ name: s.name, description: s.description, output: s.output })),
    tools: TOOLS.map((t) => t.name), budget: BUDGET, ...(errors.length ? { errors } : {}) });
}

export async function POST(req) {
  if (!order().length) return json({ error: "no_key" }, 503);
  if (!authorized(req)) return json({ error: "unauthorized" }, 401);
  let body;
  try { body = await req.json(); } catch (e) { return json({ error: "bad_request" }, 400); }
  let similar = null;
  if (body && body.skill === "similar") {
    try { similar = prepare(body.input); } catch (e) { return json({ error: "bad_request", message: e.message }, 400); }
  }
  const request = similar ? similar.request : body && typeof body.request === "string" ? body.request.trim() : "";
  if (!request || (!similar && request.length > 4000)) return json({ error: "bad_request", message: "request 要 1–4000 字" }, 400);
  const fast = similar ? {} : body.skill === "operate" ? prepareOperate(request) : plan(request, body.skill || undefined);   // 問條款、說明書內容的：先檢索好再問模型（F83）
  const ac = new AbortController(), enc = new TextEncoder();
  const out = new ReadableStream({
    async start(controller) {
      const send = (o) => { try { controller.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch (e) {} };
      try {
        await runAgent({ ...(similar || {}), request, skill: body.skill || undefined, ...fast, picked: body.model, signal: ac.signal, emit: (ev) => send(ev) });
      } catch (e) {
        if (e.code !== "cancelled") send({ type: "error", error: e.code || "upstream_error", message: e.code === "bad_skill" ? e.message : undefined });
      }
      try { controller.close(); } catch (e) {}
    },
    cancel() { ac.abort(); },
  });
  return new Response(out, { headers: NDJSON });
}
