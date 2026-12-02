// Study 2 participant numbers (Cloudflare Pages Function + D1):
//   POST /api/assign?study=2          the next participant number: {number: "P07"} (P01..P99, then P100...)
//   POST /api/assign?study=2&test=1   the research team's next test number: {number: "test3"}
// A counter row per series in the same D1 database as the study data, incremented in one statement, so two people
// signing up at once never get the same number. Same access rules as /api/data (study key unless OPEN_ACCESS).
let schema = null;
const ensureSchema = db => schema ??= db.prepare("CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL)").run()
  .catch(e => { schema = null; throw e; });

const normalizeKey = k => String(k || "").normalize("NFKC").replace(/[​-‍⁠﻿]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
function sameKey(a, b) {
  const x = new TextEncoder().encode(normalizeKey(a)), y = new TextEncoder().encode(normalizeKey(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
function corsHeaders(request) {
  const origin = request.headers.get("Origin"), self = new URL(request.url).origin;
  const ok = !origin || origin === self || /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
  return ok ? { "Access-Control-Allow-Origin": origin || self, "Access-Control-Allow-Headers": "X-Study-Key, Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Max-Age": "86400", Vary: "Origin" } : null;
}

export async function onRequest({ request, env }) {
  const cors = corsHeaders(request);
  const reply = (body, status = 200, headers = {}) => new Response(body, { status, headers: { ...(cors || {}), "Cache-Control": "no-store", ...headers } });
  if (!cors) return reply("origin not allowed", 403);
  if (request.method === "OPTIONS") return reply(null, 204);
  if (request.method !== "POST") return reply("not allowed", 405);
  if (!env.DB) return reply("study storage isn't set up: no DB binding", 503);
  if (env.OPEN_ACCESS !== "true") {
    if (!env.STUDY_KEY) return reply("study storage isn't set up: no STUDY_KEY secret", 503);
    if (!sameKey(request.headers.get("X-Study-Key"), env.STUDY_KEY)) return reply("wrong or missing study key", 401);
  }
  const q = new URL(request.url).searchParams;
  if (q.get("study") !== "2") return reply("unknown study", 400);
  const test = q.get("test") === "1", name = test ? "study2-test" : "study2";
  await ensureSchema(env.DB);
  const row = await env.DB.prepare("INSERT INTO counters (name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1 RETURNING value")
    .bind(name).first();
  const n = row.value;
  const number = test ? `test${n}` : `P${String(n).padStart(2, "0")}`;
  return reply(JSON.stringify({ number }), 200, { "Content-Type": "application/json" });
}
