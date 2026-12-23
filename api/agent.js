/* api/agent.js — AI agent（F43，本機和 Vercel 都能跑；線上沒有知識庫，kb_search 回 local_only）。
 *   GET  /api/agent → { ok, skills:[{name, description, output}], tools:[名稱], budget, dev_agent（商品開發側欄能不能用）, errors }
 *   POST /api/agent { request, skill?, model? }（skill "similar" 改給 input：{ kind, base, same:[屬性], text }，F72；skill "operate" 可帶 page：使用者正在看的比較表，api/_agent/operate.js） → NDJSON 串流，一行一個事件：
 *        {type:"skill",name,by} {type:"step",step,tool,args,summary,ms,error?} {type:"final",skill,result,…} {type:"verify",ok,flagged,…} 或 {type:"error",error}
 *        operate 在商品開發分頁問草稿改動的影響、白名單又沒有可用的供應商時（F132、R24），prepareOperate 給 direct：不呼叫模型，直接回 final（by:"program"，reply 是程式寫的影響說明）
 *   POST { request, skill:"product_dev", draft:{ type, base_id, patch, scenario, terms } }（商品開發分頁的側欄，F95–F102）：
 *        DEV_AGENT_ENABLED 不是 1 → 503 dev_agent_off；白名單裡沒有可用的供應商 → 503 no_allowed_provider；草稿不對 → 400 bad_draft；請求有個資 → 400 pii。
 *        final 多帶 proposals（提議卡）、versions／versions_base（版本表），都是程式算的；伺服器寫一行 [dev-agent] 紀錄（遮罩後）。
 * 團隊密碼照 api/ai.js 的檢查（登入的人不用團隊密碼，F185）。模型呼叫經 api/_ai/providers.js（F42）。 */
import { authorized } from "./ai.js";
import { order } from "./_ai/providers.js";
import { runAgent, BUDGET } from "./_agent/loop.js";
import { loadAll } from "./_agent/skills.js";
import { prepare } from "./_agent/similar.js";
import { prepareOperate } from "./_agent/operate.js";
import { plan } from "./_rag/plan.js";
import { TOOLS } from "../agent/tools/index.js";
import { enabled as devEnabled, routeFor, checkDraft, prepareDev, pii, logLine } from "./_agent/dev.js";
import { evaluateState } from "./_agent/position.js";
import { scopeOf } from "../agent/tools/dev.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const NDJSON = { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" };

export function GET(req) {
  const { skills, errors } = loadAll();
  return json({ ok: order().length > 0, authorized: authorized(req), skills: [...skills.values()].map((s) => ({ name: s.name, description: s.description, output: s.output })),
    tools: TOOLS.map((t) => t.name), budget: BUDGET, dev_agent: devEnabled() && routeFor().route.length > 0, ...(errors.length ? { errors } : {}) });
}

export async function POST(req) {
  let body;
  try { body = await req.clone().json(); } catch (e) { body = null; }
  if (body && body.skill === "product_dev") return devPost(req, body);
  if (!order().length) return json({ error: "no_key" }, 503);
  if (!authorized(req)) return json({ error: "unauthorized" }, 401);
  if (!body) return json({ error: "bad_request" }, 400);
  let similar = null;
  if (body && body.skill === "similar") {
    try { similar = prepare(body.input); } catch (e) { return json({ error: "bad_request", message: e.message }, 400); }
  }
  const request = similar ? similar.request : body && typeof body.request === "string" ? body.request.trim() : "";
  if (!request || (!similar && request.length > 4000)) return json({ error: "bad_request", message: "request 要 1–4000 字" }, 400);
  const fast = similar ? {} : body.skill === "operate" ? prepareOperate(request, body.page, body.history, body.where) : plan(request, body.skill || undefined);   // 問條款、說明書內容的：先檢索好再問模型（F83）
  const ac = new AbortController(), enc = new TextEncoder();
  if (fast.direct) {   // 程式直接回答，不問模型：只有草稿的修改、白名單又沒有可用的供應商時（R24）
    const d = typeof fast.direct === "string" ? { reply: fast.direct } : fast.direct;
    const lines = [{ type: "skill", name: "operate", by: "program" }, { type: "final", skill: "operate", output: "operate", result: { reply: d.reply }, ...(d.marks && d.marks.length ? { marks: d.marks } : {}), by: "program", tool_calls: 0, rounds: 0, tokens: 0, refs: [] }, { type: "verify", ok: true, flagged: [] }];
    return new Response(lines.map((o) => JSON.stringify(o)).join("\n") + "\n", { headers: NDJSON });
  }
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

// ---------- 商品開發分頁（F95–F102） ----------
const who = async (req) => { try { const a = await import("./acct.js"); return a.enabled() ? (await a.authed(req)).id || "unknown" : "local"; } catch (e) { return "unknown"; } };
async function devPost(req, body) {
  if (!devEnabled()) return json({ error: "dev_agent_off" }, 503);
  if (!authorized(req)) return json({ error: "unauthorized" }, 401);
  const t0 = Date.now(), { route, blocked } = routeFor();
  if (!route.length) { logLine({ blocked: { why: "no_allowed_provider", providers: blocked }, t0 }); return json({ error: "no_allowed_provider", blocked }, 503); }
  const request = typeof body.request === "string" ? body.request.trim() : "";
  if (!request || request.length > 2000) return json({ error: "bad_request", message: "request 要 1–2000 字" }, 400);
  const bad = checkDraft(body.draft); if (bad) return json({ error: "bad_draft", message: bad }, 400);
  const hit = pii(request); if (hit) { logLine({ blocked: { why: "pii", kind: hit }, t0 }); return json({ error: "pii", message: hit }, 400); }
  let prep; try { prep = prepareDev(body.draft, request); } catch (e) { return json({ error: "bad_draft", message: e.message }, 400); }
  const user = await who(req), ac = new AbortController(), enc = new TextEncoder();
  const out = new ReadableStream({
    async start(controller) {
      let firstMs = null;
      const send = (o) => { if (firstMs == null) firstMs = Date.now() - t0; try { controller.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch (e) {} };
      try {
        send({ type: "scope", note: scopeOf(evaluateState(prep.ctx.draft)).note });   // 範圍句由程式組，側欄放在回話旁的圓框 i
        const done = await runAgent({ ...prep, request, signal: ac.signal, emit: send });
        logLine({ prep, user, request, steps: done.steps, final: done, t0, firstMs });
      } catch (e) {
        if (e.code !== "cancelled") send({ type: "error", error: e.code || "upstream_error" });
        logLine({ prep, user, request, t0, firstMs, blocked: { why: e.code || "upstream_error" } });
      }
      try { controller.close(); } catch (e) {}
    },
    cancel() { ac.abort(); },
  });
  return new Response(out, { headers: NDJSON });
}
