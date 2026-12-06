import { normalizeKey, KEY_STORE, takeKeyFromLink, copyShareLink, parseLog, summarizeCompanion, companionSummaryFile } from "./study.js";
// Posture study dashboard (dashboard.html): every participant's sessions, read from the study data API
// (functions/api/data) with the study key. Scores are the study model's held posture score (0-100, 100 = the
// participant's calibrated posture), from each session's summary.json and scored CSV.
// Companion sessions (chrome.html) are listed separately, from each one's .summary.json (or, for a recording without one,
// summarized here from the recording).
// Study 2 (participants s2-P01, s2-P02...; the team's test runs s2-test1...) has its own view: active vs passive groups,
// a participant table, each participant over time and CSV exports. Study 1's views never include s2- participants.
// ?data=local (on this Mac) reads serve.py's data/ folder instead of the hosted study data; the dashboard only reads.
const q = new URLSearchParams(location.search);
const LOCAL = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(location.hostname);
const LOCAL_DATA = LOCAL && q.get("data") === "local";
const API = q.has("api") ? q.get("api") : LOCAL ? "https://posture-buddy.pages.dev" : "";
takeKeyFromLink();   // opened from a shared link: save the key, clear it from the address bar
const $ = id => document.getElementById(id);
const SVGNS = "http://www.w3.org/2000/svg";
const COLOR = { passive: "var(--passive)", active: "var(--active)" };
const pct = x => x == null ? "–" : `${Math.round(x * 100)}%`;
const score = x => x == null ? "–" : Math.round(x * 100);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let key = "";
try { key = localStorage.getItem(KEY_STORE) || ""; } catch {}
$("key").value = key;

async function api(path, as = "json") {
  const r = await fetch(LOCAL_DATA ? `data/${path}` : `${API}/api/data/${path}`, { headers: { "X-Study-Key": normalizeKey(key) }, cache: "no-store" });
  if (r.status === 401) throw new Error("the study key doesn't match (capitals and extra spaces don't matter; press Show to check what's typed)");
  if (r.status === 503) throw new Error("study storage isn't set up yet");
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return as === "json" ? r.json() : r.text();
}

// ---- data ----
// For each participant: order, and per session (by condition) the summary stats.
async function loadAll() {
  const list = await api("");
  const people = await Promise.all(list.map(async ({ participant }) => {
    if (participant.startsWith("s2-")) {   // Study 2: companion sessions and study2.json only
      const files = await api(`${participant}/`) ?? [];
      const s2 = files.some(f => f.name === "study2.json") ? await api(`${participant}/study2.json`).catch(() => null) : null;
      return { pid: participant, study2: s2 || {}, companion: await companionSessions(participant, files) };
    }
    const [info, summary, files] = await Promise.all([api(`${participant}/participant.json`), api(`${participant}/summary.json`), api(`${participant}/`)]);
    const sessions = {};
    for (const [n, s] of Object.entries(summary?.sessions ?? {})) {
      sessions[s.condition] = {
        n: +n, condition: s.condition, scored: s.seconds != null, startedAt: s.startedAt,
        score: s.meanHeldScore, poor: s.secondsHeld ? s.secondsHeldPoor / s.secondsHeld : null,
        ignored: s.seconds ? (s.seconds - s.secondsHeld) / s.seconds : null, present: s.presentShare,
        seconds: s.seconds, ignoredBy: s.secondsIgnored, meanHealth: s.meanHealth, finalHealth: s.finalHealth,
        cameraCheck: s.cameraCheck, note: s.note, calibratedFrom: s.calibratedFrom,
      };
    }
    return { pid: participant, order: info?.order ?? "?", sessions, companion: await companionSessions(participant, files ?? []) };
  }));
  return people.sort((a, b) => a.pid.localeCompare(b.pid, undefined, { numeric: true }));
}

// A participant's companion sessions: each recording's summary, or one made here from the recording if it has none.
async function companionSessions(pid, files) {
  const names = new Set(files.map(f => f.name));
  const logs = files.filter(f => /^companion_.*\.jsonl$/.test(f.name));
  const out = await Promise.all(logs.map(async ({ name: file, updated }) => {
    const sum = names.has(companionSummaryFile(file)) ? await api(`${pid}/${companionSummaryFile(file)}`).catch(() => null) : null;
    if (sum) return sum;
    const text = await api(`${pid}/${file}`, "text").catch(() => null);
    return text ? { ...summarizeCompanion(parseLog(text), file), updatedAt: updated } : null;   // last saved: is it still running?
  }));
  return out.filter(Boolean).map(s => ({ ...s, participant: pid }));
}

// ---- tooltip ----
function tooltip(container) {
  const tip = Object.assign(document.createElement("div"), { className: "tip" });
  container.append(tip);
  return {
    show(html, x, y) {
      tip.innerHTML = html; tip.style.display = "block";
      const w = container.clientWidth, tw = tip.offsetWidth;
      tip.style.left = `${Math.min(Math.max(0, x + 12), w - tw)}px`; tip.style.top = `${Math.max(0, y - tip.offsetHeight - 10)}px`;
    },
    hide() { tip.style.display = "none"; },
  };
}
const el = (name, attrs = {}, parent) => {
  const e = document.createElementNS(SVGNS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.append(e);
  return e;
};

// ---- overview tiles ----
function renderTiles(people) {
  const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  const p = people.map(x => x.sessions.passive?.score).filter(x => x != null);
  const a = people.map(x => x.sessions.active?.score).filter(x => x != null);
  const paired = people.filter(x => x.sessions.passive?.score != null && x.sessions.active?.score != null);
  const diff = mean(paired.map(x => x.sessions.active.score - x.sessions.passive.score));
  const scored = people.reduce((n, x) => n + Object.values(x.sessions).filter(s => s.scored).length, 0);
  const tile = (label, value, note = "") => `<div class="card tile"><div class="label">${label}</div><div class="value">${value}</div><div class="note">${note}</div></div>`;
  const comp = people.flatMap(x => x.companion);
  const hours = comp.reduce((n, c) => n + c.seconds, 0) / 3600;
  $("tiles").innerHTML =
    tile("Participants", people.length, `${paired.length} with both sessions scored`) +
    tile("Companion sessions", comp.length, `${hours < 10 ? hours.toFixed(1) : Math.round(hours)} h in all`) +
    tile("Sessions scored", scored) +
    tile("Mean score, passive", score(mean(p)), `${p.length} sessions`) +
    tile("Mean score, active", score(mean(a)), `${a.length} sessions`) +
    tile("Active − passive", diff == null ? "–" : `${diff >= 0 ? "+" : "−"}${Math.abs(Math.round(diff * 100))}`, "mean within participant, points");
}

// ---- dumbbell: passive vs active mean score per participant ----
function renderDumbbell(people) {
  const box = $("dumbbell");
  box.replaceChildren();
  const rows = people.filter(x => x.sessions.passive?.score != null || x.sessions.active?.score != null);
  if (!rows.length) { box.innerHTML = `<p class="muted">No scored sessions yet.</p>`; return; }
  const all = rows.flatMap(x => [x.sessions.passive?.score, x.sessions.active?.score]).filter(v => v != null);
  const lo = Math.min(0.5, Math.floor(Math.min(...all) * 10) / 10), hi = 1;
  const W = 1000, L = 90, R = 24, RH = 30, T = 8, H = T + rows.length * RH + 28;
  const X = v => L + (v - lo) / (hi - lo) * (W - L - R);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Mean posture score per participant, passive vs active" }, box);
  for (let v = Math.ceil(lo * 10) / 10; v <= hi + 1e-9; v += 0.1) {
    el("line", { x1: X(v), x2: X(v), y1: T, y2: H - 22, stroke: "var(--grid)", "stroke-width": 1 }, svg);
    el("text", { x: X(v), y: H - 6, "text-anchor": "middle" }, svg).textContent = Math.round(v * 100);
  }
  const tip = tooltip(box);
  rows.forEach((p, i) => {
    const y = T + i * RH + RH / 2, ps = p.sessions.passive?.score, as = p.sessions.active?.score;
    el("text", { x: L - 12, y: y + 4, "text-anchor": "end", class: "label-strong" }, svg).textContent = p.pid;
    if (ps != null && as != null) el("line", { x1: X(ps), x2: X(as), y1: y, y2: y, stroke: "var(--text-muted)", "stroke-width": 2, "stroke-linecap": "round" }, svg);
    for (const cond of ["passive", "active"]) {
      const s = p.sessions[cond];
      if (s?.score == null) continue;
      const dot = el("circle", { cx: X(s.score), cy: y, r: 6, fill: COLOR[cond], stroke: "var(--surface-1)", "stroke-width": 2 }, svg);
      const hit = el("circle", { cx: X(s.score), cy: y, r: 14, fill: "transparent", style: "cursor:pointer" }, svg);
      hit.addEventListener("mousemove", e => {
        const r = box.getBoundingClientRect();
        tip.show(`<b>${esc(p.pid)}</b> · ${cond} (session ${s.n})<br><span class="k">Mean score</span> ${score(s.score)} · <span class="k">poor posture</span> ${pct(s.poor)}<br><span class="k">ignored</span> ${pct(s.ignored)} · <span class="k">in view</span> ${pct(s.present)}`, e.clientX - r.left, e.clientY - r.top);
        dot.setAttribute("r", 7);
      });
      hit.addEventListener("mouseleave", () => { tip.hide(); dot.setAttribute("r", 6); });
      hit.addEventListener("click", () => showDetail(p));
    }
  });
}

// ---- table (also the accessible view of the chart) ----
function renderTable(people) {
  const status = p => study(p) + (p.companion.length ? ` · ${p.companion.length} companion session${p.companion.length > 1 ? "s" : ""}` : "");
  const study = p => {
    const s = Object.values(p.sessions), scored = s.filter(x => x.scored);
    if (!s.length) return "no study sessions";
    if (scored.length === 2) return "both sessions scored";
    if (scored.length === 1) return `session ${scored[0].n} scored` + (s.length > 1 ? `; session ${s.find(x => !x.scored).n} not scored` : "");
    return `session ${s.map(x => x.n).join(", ")} recorded; not scored`;
  };
  const cell = (s, f) => s ? f(s) : "–";
  $("table").innerHTML = `<thead><tr><th>Participant</th><th>Order</th><th>Passive score</th><th>Passive poor</th>
    <th>Active score</th><th>Active poor</th><th>Active − passive</th><th>Status</th></tr></thead><tbody>` +
    people.map(p => {
      const ps = p.sessions.passive, as = p.sessions.active;
      const d = ps?.score != null && as?.score != null ? Math.round((as.score - ps.score) * 100) : null;
      return `<tr data-pid="${esc(p.pid)}"><td>${esc(p.pid)}</td><td>${p.order === "A" ? "A: passive → active" : p.order === "B" ? "B: active → passive" : "?"}</td>
        <td>${cell(ps, s => score(s.score))}</td><td>${cell(ps, s => pct(s.poor))}</td>
        <td>${cell(as, s => score(s.score))}</td><td>${cell(as, s => pct(s.poor))}</td>
        <td>${d == null ? "–" : (d >= 0 ? "+" : "−") + Math.abs(d)}</td><td class="muted">${status(p)}</td></tr>`;
    }).join("") + `</tbody>`;
  $("table").querySelectorAll("tbody tr").forEach(tr => tr.onclick = () => showDetail(people.find(p => p.pid === tr.dataset.pid)));
}

// ---- companion sessions ----
const dur = s => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`; };
const mins = s => s ? `${Math.round(s / 60)} min` : "–";
const secs = s => s == null ? "–" : s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
// Breaks, from sessions with break detection (reminders, confirmed breaks, prompted or not) or older ones (reminders,
// breaks finished with the countdown).
function breakStats(s) {
  const b = s.breaks || {};
  if (b.detected) return { reminders: b.reminders ?? 0, breaks: b.confirmed ?? 0, prompted: `${b.prompted ?? 0} / ${b.unprompted ?? 0}`, median: b.medianSecondsFromReminder,
    marks: (b.list || []).map(x => ({ t: x.t, text: `break: ${x.rule?.replaceAll("_", " ")}, ${secs(x.seconds)}${x.prompted ? `, ${secs(x.sinceReminder)} after reminder ${x.reminder}` : ", unprompted"}` })) };
  return { reminders: b.reminders ?? 0, breaks: b.done ?? 0, prompted: "–", median: null,
    marks: (s.breakEvents || []).filter(e => e.name === "started").map(e => ({ t: e.t, text: "break started" })) };
}
function renderCompanion(people) {
  const rows = people.flatMap(p => p.companion).sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
  if (!rows.length) { $("companionTable").innerHTML = `<tbody><tr><td class="muted" style="text-align:left">No companion sessions yet.</td></tr></tbody>`; return; }
  $("companionTable").innerHTML = `<thead><tr><th>Participant</th><th>Started</th><th>Mode</th><th>Length</th><th>In view</th><th title="Reading unreliable: nothing scored">Paused</th><th>Score</th>
    <th>Good ≥ 90</th><th>Poor &lt; 75</th><th>Happy blob</th><th>Distressed blob</th><th>Reminders</th><th>Breaks</th><th title="Breaks after a reminder in their cycle / without one">Prompted / unprompted</th>
    <th title="Median time from the reminder's start to the break's start">Reminder → break</th><th>Status</th></tr></thead><tbody>` +
    rows.map((s, i) => {
      const b = breakStats(s);
      const live = !s.ended && Date.now() - Date.parse(s.updatedAt) < 3 * 60e3;
      return `<tr data-i="${i}"><td>${esc(s.participant)}</td><td>${s.startedAt ? new Date(s.startedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "–"}</td>
        <td><i class="dot" style="background:${COLOR[s.mode] || "var(--text-muted)"}"></i>${esc(s.mode || "?")}</td><td>${dur(s.seconds)}</td><td>${pct(s.presentShare)}</td>
        <td>${s.readingChecks ? pct(s.pausedShare) : "–"}</td>
        <td>${score(s.meanScore)}</td><td>${pct(s.goodShare)}</td><td>${pct(s.poorShare)}</td><td>${mins(s.joySeconds)}</td><td>${mins(s.distressSeconds)}</td>
        <td>${s.breakEveryMin ? b.reminders : "off"}</td><td>${b.breaks}</td><td>${b.prompted}</td><td>${secs(b.median)}</td>
        <td class="muted">${s.ended ? "ended" : live ? "running" : "stopped (tab closed?)"}</td></tr>`;
    }).join("") + `</tbody>`;
  $("companionTable").querySelectorAll("tbody tr[data-i]").forEach(tr => tr.onclick = () => {
    $("companionTable").querySelectorAll("tbody tr").forEach(r => r.classList.toggle("sel", r === tr));
    showCompanion(rows[+tr.dataset.i]);
  });
}

function showCompanion(s) {
  $("companionDetail").hidden = false;
  $("companionTitle").textContent = `${s.participant} · ${s.mode} · ${s.startedAt ? new Date(s.startedAt).toLocaleString() : ""}`;
  const b = s.breaks || {}, bs = breakStats(s);
  const paused = s.readingChecks && s.pausedSeconds ? Object.entries(s.pausedSeconds).filter(([, n]) => n).map(([k, n]) => `${k.replaceAll("_", " ")} ${secs(n)}`).join(", ") : "";
  $("companionNote").textContent = `Score per minute (scored time in view only; gaps: nobody in view, or the reading paused). Dashed lines: 90 (good) and 75 (poor). ` +
    (paused ? `Paused: ${paused}. ` : "") +
    (b.detected ? `Reminders every ${s.breakEveryMin} min: ${b.reminders ?? 0} shown, ${b.cyclesWithoutBreak ?? 0} cycles ended without a break. ` +
      `Breaks: ${b.confirmed ?? 0} confirmed (${b.prompted ?? 0} prompted, ${b.unprompted ?? 0} unprompted), ${b.unconfirmed ?? 0} unconfirmed, mean ${secs(b.meanBreakSeconds)}. Along the top: ○ reminders, ▼ breaks.`
    : s.breakEveryMin ? `Breaks every ${s.breakEveryMin} min: ${b.reminders ?? 0} reminders, ${b.started ?? 0} started, ${b.done ?? 0} finished, ${b.snoozed ?? 0} snoozed, ${b.skipped ?? 0} skipped. Marks along the top: breaks taken.` : "Movement breaks were off.");
  const box = $("companionChart");
  box.replaceChildren();
  const pts = (s.minutes || []).map((m, i) => ({ min: i + 0.5, v: m.score }));
  const vals = pts.map(p => p.v).filter(v => v != null);
  if (!vals.length) { box.innerHTML = `<p class="muted">No posture recorded in this session.</p>`; return; }
  const step = Math.min(...vals) < 0.4 ? 0.2 : 0.1, lo = Math.min(0.5, Math.floor(Math.min(...vals) / step + 1e-9) * step), hi = 1;
  const maxMin = Math.max(5, Math.ceil(s.seconds / 60));
  const tick = [1, 2, 5, 10, 15, 30, 60, 120].find(t => maxMin / t <= 10);
  const W = 1000, H = 280, L = 40, R = 70, T = 18, B = 28;
  const X = m => L + m / maxMin * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Posture score per minute over the companion session" }, box);
  for (let v = lo; v <= hi + 1e-9; v += step) {
    el("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: "var(--grid)", "stroke-width": 1 }, svg);
    el("text", { x: L - 8, y: Y(v) + 4, "text-anchor": "end" }, svg).textContent = Math.round(v * 100);
  }
  for (const [v, label] of [[0.9, "good"], [0.75, "poor"]]) {
    if (v < lo) continue;
    el("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: "var(--text-muted)", "stroke-width": 1, "stroke-dasharray": "4 4" }, svg);
    el("text", { x: W - R + 8, y: Y(v) + 4 }, svg).textContent = `${Math.round(v * 100)} ${label}`;
  }
  for (let m = 0; m <= maxMin; m += tick) el("text", { x: X(m), y: H - 6, "text-anchor": "middle" }, svg).textContent = m < 60 || m % 60 ? `${m} min` : `${m / 60} h`;
  // Along the top: reminders shown (open circles) and breaks taken (triangles).
  for (const e of (s.breakEvents || []).filter(e => e.name === "reminder"))
    el("circle", { cx: X(e.t / 60), cy: T - 8, r: 4, fill: "none", stroke: "var(--text-muted)", "stroke-width": 1.5 }, svg);
  for (const m of bs.marks)
    el("path", { d: `M${X(m.t / 60) - 5},${T - 12}L${X(m.t / 60) + 5},${T - 12}L${X(m.t / 60)},${T - 4}Z`, fill: "var(--text-secondary)" }, svg);
  let d = "", pen = false;
  for (const p of pts) { if (p.v == null) { pen = false; continue; } d += `${pen ? "L" : "M"}${X(p.min).toFixed(1)},${Y(p.v).toFixed(1)}`; pen = true; }
  const color = COLOR[s.mode] || "var(--text-secondary)";
  el("path", { d, fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
  if (pts.filter(p => p.v != null).length === 1) { const p = pts.find(p => p.v != null); el("circle", { cx: X(p.min), cy: Y(p.v), r: 4, fill: color }, svg); }
  const cross = el("line", { y1: T, y2: H - B, stroke: "var(--text-muted)", "stroke-width": 1, visibility: "hidden" }, svg);
  const mark = el("circle", { r: 5, fill: color, stroke: "var(--surface-1)", "stroke-width": 2, visibility: "hidden" }, svg);
  const hit = el("rect", { x: L, y: T - 14, width: W - L - R, height: H - T - B + 14, fill: "transparent" }, svg);
  const tip = tooltip(box);
  hit.addEventListener("mousemove", e => {
    const r = svg.getBoundingClientRect(), mx = (e.clientX - r.left) / r.width * W;
    const i = Math.min(pts.length - 1, Math.max(0, Math.floor((mx - L) / (W - L - R) * maxMin)));
    const p = pts[i], m = s.minutes[i];
    cross.setAttribute("x1", X(p.min)); cross.setAttribute("x2", X(p.min)); cross.setAttribute("visibility", "visible");
    if (p.v != null) { mark.setAttribute("cx", X(p.min)); mark.setAttribute("cy", Y(p.v)); mark.setAttribute("visibility", "visible"); } else mark.setAttribute("visibility", "hidden");
    const ev = [...(s.breakEvents || []).filter(e => e.name === "reminder" && Math.floor(e.t / 60) === i).map(e => `reminder ${e.n ?? ""}`.trim()),
      ...bs.marks.filter(x => Math.floor(x.t / 60) === i).map(x => x.text)];
    const br = box.getBoundingClientRect();
    tip.show(`<b>Minute ${i + 1}</b><br><span class="k">Score</span> ${p.v != null ? score(p.v) : "–"} · <span class="k">in view</span> ${pct(m.present)}` + (m.paused ? ` · <span class="k">paused</span> ${pct(m.paused)}` : "") +
      (ev.length ? `<br><span class="k">${esc(ev.join(", "))}</span>` : ""), e.clientX - br.left, e.clientY - br.top);
  });
  hit.addEventListener("mouseleave", () => { tip.hide(); cross.setAttribute("visibility", "hidden"); mark.setAttribute("visibility", "hidden"); });
  $("companionDetail").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// ---- detail: one participant, any metric over time for each session ----
function parseCsv(text) {
  const [head, ...lines] = text.trim().split("\n");
  const cols = head.split(",");
  return lines.map(l => { const v = l.split(","); return Object.fromEntries(cols.map((c, i) => [c, v[i]])); });
}

// Metrics in the scored CSVs. kind: "pct" (0..1 shown as 0-100) or "deg" (signed degrees).
const METRICS = {
  score:        { label: "Posture score", kind: "pct", note: "100 = their calibrated posture; higher is better" },
  sevTrunk:     { label: "Trunk slump", kind: "pct", note: "0 = as calibrated, 100 = clearly slumped or reclined; lower is better" },
  sevStack:     { label: "Ear–shoulder–hip stack", kind: "pct", note: "0 = as calibrated, 100 = clearly out of line; lower is better" },
  sevLateral:   { label: "Side balance", kind: "pct", note: "0 = as calibrated, 100 = clearly leaning to one side; lower is better" },
  sevHead:      { label: "Forward head", kind: "pct", note: "0 = as calibrated, 100 = clearly forward; lower is better" },
  sevShoulders: { label: "Shoulders", kind: "pct", note: "0 = as calibrated, 100 = clearly rounded forward or raised; lower is better" },
  health:       { label: "Display health", kind: "pct", noSource: true, note: "the study model's display health (linear decline, recovery); higher is better" },
  headRoll:     { label: "Head tilt", kind: "deg", note: "degrees from calibration; + = tipped to the participant's right" },
  shoulderTilt: { label: "Shoulder tilt", kind: "deg", note: "degrees from calibration; + = right shoulder lower" },
};
const DIMENSIONS = ["sevTrunk", "sevStack", "sevLateral", "sevHead", "sevShoulders"];
const view = { p: null, sessions: [], metric: "score", source: "held", bin: 15, all: false };
$("metric").innerHTML = Object.entries(METRICS).map(([k, m]) => `<option value="${k}">${m.label}</option>`).join("");

// Mean of a metric per time bin. Held: only seconds the study model counted; 4 s average: every second in view.
function series(metric, source, bin) {
  const m = METRICS[metric];
  return view.sessions.map(s => {
    const col = m.noSource ? metric : `${source}_${metric}`, out = [];
    for (const r of s.rows) {
      const b = Math.floor((+r.t - 1) / bin);
      out[b] ??= { sum: 0, n: 0 };
      const ok = m.noSource ? true : source === "held" ? r.status === "held" : r.present === "1";
      if (ok && r[col] !== "" && r[col] != null) { out[b].sum += +r[col]; out[b].n++; }
    }
    return { cond: s.cond, n: s.n, points: Array.from(out, (x, i) => ({ min: (i * bin + bin / 2) / 60, v: x && x.n ? x.sum / x.n : null })) };
  });
}

async function showDetail(p) {
  $("detail").hidden = false;
  $("table").querySelectorAll("tbody tr").forEach(tr => tr.classList.toggle("sel", tr.dataset.pid === p.pid));
  $("detailTitle").textContent = `${p.pid} · order ${p.order === "A" ? "A (passive → active)" : p.order === "B" ? "B (active → passive)" : "?"}`;
  $("timeline").innerHTML = `<p class="muted">Loading…</p>`;
  view.p = p; view.sessions = [];
  for (const cond of ["passive", "active"]) {
    const s = p.sessions[cond];
    if (!s?.scored) continue;
    const text = await api(`${p.pid}/session${s.n}_scored.csv`, "text").catch(() => null);
    if (text) view.sessions.push({ cond, n: s.n, rows: parseCsv(text) });
  }
  renderDetailCharts();
  renderSessionCards(p);
  $("detail").scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderDetailCharts() {
  const m = METRICS[view.metric];
  $("source").disabled = view.all ? false : !!m.noSource;
  $("metric").disabled = view.all;
  const gaps = view.source === "held" ? "Gaps are moments the study model ignored (out of view, stretching or reaching, moving quickly, settling back)." : "Gaps are moments nobody was in view.";
  const res = view.bin >= 60 ? "1 min" : `${view.bin} s`;
  $("timeline").hidden = view.all; $("multiples").hidden = !view.all;
  if (view.all) {
    $("metricNote").textContent = `Each posture dimension, 0 = as calibrated, 100 = clearly off; lower is better. Averaged over ${res}. ${gaps}`;
    $("multiples").replaceChildren(...DIMENSIONS.map(k => {
      const cell = Object.assign(document.createElement("div"), { className: "chart" });
      cell.innerHTML = `<div class="mtitle">${METRICS[k].label}</div>`;
      drawLine(cell, series(k, view.source, view.bin), k, view.bin, { height: 190, compact: true });
      return cell;
    }));
  } else {
    $("metricNote").textContent = `${m.label}: ${m.note}. Averaged over ${res}. ${m.noSource ? "" : gaps}`;
    $("timeline").replaceChildren();
    drawLine($("timeline"), series(view.metric, view.source, view.bin), view.metric, view.bin, { height: 300 });
  }
}

// One line chart: both sessions over the 22 minutes, with a crosshair tooltip.
function drawLine(box, data, metric, bin, { height, compact = false }) {
  const m = METRICS[metric];
  if (!data.length) { box.insertAdjacentHTML("beforeend", `<p class="muted">No scored sessions for this participant yet.</p>`); return; }
  const vals = data.flatMap(s => s.points.map(p => p.v)).filter(v => v != null);
  if (!vals.length) { box.insertAdjacentHTML("beforeend", `<p class="muted">No data for this metric.</p>`); return; }
  let lo, hi, step;
  if (m.kind === "deg") {
    const a = Math.max(10, Math.ceil(Math.max(...vals.map(Math.abs)) / 5) * 5);
    lo = -a; hi = a; step = a / 2;
  } else if (metric === "score" || metric === "health") {
    lo = Math.min(metric === "health" ? 0 : 0.5, Math.floor(Math.min(...vals) * 10) / 10); hi = 1; step = (hi - lo) > 0.6 ? 0.2 : 0.1;
  } else {
    lo = 0; hi = Math.max(0.3, Math.ceil(Math.max(...vals) * 10) / 10); step = hi > 0.6 ? 0.2 : 0.1;
  }
  const fmt = v => m.kind === "deg" ? `${v > 0 ? "+" : ""}${Math.round(v)}°` : `${Math.round(v * 100)}`;
  const maxMin = Math.max(22, ...data.flatMap(s => s.points.map(p => p.min)));
  const W = compact ? 520 : 1000, H = height, L = compact ? 40 : 40, R = compact ? 12 : 70, T = 10, B = 28;   // small charts drawn at their real size, so text stays legible
  const X = mm => L + mm / maxMin * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${m.label} over each session` }, box);
  for (let v = lo; v <= hi + 1e-9; v += step) {
    el("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: v === 0 && m.kind === "deg" ? "var(--text-muted)" : "var(--grid)", "stroke-width": 1 }, svg);
    el("text", { x: L - 8, y: Y(v) + 4, "text-anchor": "end" }, svg).textContent = fmt(v);
  }
  for (let mm = 0; mm <= maxMin; mm += compact ? 4 : 2) el("text", { x: X(mm), y: H - 6, "text-anchor": "middle" }, svg).textContent = `${mm} min`;
  for (const s of data) {
    let d = "", pen = false;
    for (const p of s.points) {
      if (p.v == null) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${X(p.min).toFixed(1)},${Y(p.v).toFixed(1)}`; pen = true;
    }
    el("path", { d, fill: "none", stroke: COLOR[s.cond], "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
    const last = [...s.points].reverse().find(p => p.v != null);
    if (last && !compact) el("text", { x: X(last.min) + 8, y: Y(last.v) + 4, class: "label-strong" }, svg).textContent = s.cond;   // direct label
  }
  const cross = el("line", { y1: T, y2: H - B, stroke: "var(--text-muted)", "stroke-width": 1, visibility: "hidden" }, svg);
  const marks = data.map(s => el("circle", { r: 5, fill: COLOR[s.cond], stroke: "var(--surface-1)", "stroke-width": 2, visibility: "hidden" }, svg));
  const hit = el("rect", { x: L, y: T, width: W - L - R, height: H - T - B, fill: "transparent" }, svg);
  const tip = tooltip(box);
  hit.addEventListener("mousemove", e => {
    const r = svg.getBoundingClientRect(), mx = (e.clientX - r.left) / r.width * W;
    const i = Math.max(0, Math.round(((mx - L) / (W - L - R) * maxMin * 60 - bin / 2) / bin));
    const mm = (i * bin + bin / 2) / 60;
    cross.setAttribute("x1", X(mm)); cross.setAttribute("x2", X(mm)); cross.setAttribute("visibility", "visible");
    let html = `<b>${m.label} · ${Math.floor(mm)}:${String(Math.round((mm % 1) * 60)).padStart(2, "0")}</b>`;
    data.forEach((s, k) => {
      const p = s.points[i];
      if (p?.v != null) { marks[k].setAttribute("cx", X(p.min)); marks[k].setAttribute("cy", Y(p.v)); marks[k].setAttribute("visibility", "visible"); }
      else marks[k].setAttribute("visibility", "hidden");
      html += `<br><span class="k">${s.cond} (session ${s.n})</span> ${p?.v != null ? fmt(p.v) : "–"}`;
    });
    const br = box.getBoundingClientRect();
    tip.show(html, e.clientX - br.left, e.clientY - br.top);
  });
  hit.addEventListener("mouseleave", () => { tip.hide(); cross.setAttribute("visibility", "hidden"); marks.forEach(c => c.setAttribute("visibility", "hidden")); });
}

$("metric").onchange = e => { view.metric = e.target.value; renderDetailCharts(); };
$("source").onchange = e => { view.source = e.target.value; renderDetailCharts(); };
$("bin").onchange = e => { view.bin = +e.target.value; renderDetailCharts(); };
$("allMetrics").onchange = e => { view.all = e.target.checked; renderDetailCharts(); };

function renderSessionCards(p) {
  const card = cond => {
    const s = p.sessions[cond];
    if (!s) return `<div class="card"><h3><i style="background:${COLOR[cond]}"></i>${cond}</h3><p class="muted">Not recorded yet.</p></div>`;
    const ig = s.ignoredBy || {}, mins = x => x == null ? "–" : `${(x / 60).toFixed(1)} min`;
    const cc = s.cameraCheck;
    return `<div class="card"><h3><i style="background:${COLOR[cond]}"></i>${cond} · session ${s.n}</h3>
      ${s.scored ? `<div class="kv">
        <span>Mean score</span><span>${score(s.score)}</span>
        <span>Poor posture (of held time)</span><span>${pct(s.poor)}</span>
        <span>In view</span><span>${pct(s.present)}</span>
        <span>Ignored: out of view</span><span>${mins(ig.outOfView)}</span>
        <span>Ignored: stretching or reaching</span><span>${mins(ig.stretchingOrReaching)}</span>
        <span>Ignored: moving quickly</span><span>${mins(ig.movingQuickly)}</span>
        <span>Display health, mean / end</span><span>${score(s.meanHealth)} / ${score(s.finalHealth)}</span>
        <span>Camera check: shoulder width</span><span>${cc ? `${Math.round(cc.shoulderWidthPx)} px` : "–"}</span>
        <span>Scored against calibration</span><span>${esc(s.calibratedFrom || "–")}</span>
      </div>` : `<p class="muted">${esc(s.note || "Not scored yet.")}</p>`}
      ${s.startedAt ? `<p class="sub" style="margin-top:8px">Started ${new Date(s.startedAt).toLocaleString()}</p>` : ""}</div>`;
  };
  $("sessionCards").innerHTML = card("passive") + card("active");
}

// ---- Study 2: active vs passive groups, participant table, each participant over time, CSV exports ----
// Participants are s2-P01, s2-P02...; everything else under s2- (s2-test1...) is the research team's test data, shown
// only under Test data. Every value comes from the sessions' .summary.json and the participant's study2.json.
const S2_PARTICIPANT = /^s2-P\d+$/;
const GOAL_S = 2 * 3600;
const MIN_RATE_S = 15 * 60;   // breaks per hour only once a participant has this much use, so a few minutes can't skew it
const s2 = { all: [], set: "participants", sel: null };
const numberOf = pid => pid.replace(/^s2-/, "");
// A participant's group before any session says so (as companion.js groupFor): new participants are active; P01-P13,
// who signed up while the groups alternated, odd active and even passive; test numbers active.
const groupOfNumber = n => { const k = parseInt(n.replace(/\D/g, ""), 10) || 0; return !/^test/.test(n) && k <= 13 && k % 2 === 0 ? "passive" : "active"; };
const median = a => { if (!a.length) return null; const v = [...a].sort((x, y) => x - y), m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const meanOf = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const day = iso => iso ? new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" }) : "–";
const when = iso => iso ? new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "–";
const hours = sec => sec >= 3600 ? `${(sec / 3600).toFixed(1)} h` : `${Math.round(sec / 60)} min`;
const groupDot = g => `<i class="dot" style="background:${COLOR[g] || "var(--text-muted)"}"></i>${esc(g)}`;

// One participant's totals over all their sessions.
function s2Person(p) {
  const test = !S2_PARTICIPANT.test(p.pid);
  // A session recorded as a test never counts toward a participant's results.
  const sessions = p.companion.filter(s => test || !s.test).sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
  const number = numberOf(p.pid);
  const modes = [...new Set(sessions.map(s => s.mode).filter(Boolean))];
  const group = modes.length === 1 ? modes[0] : modes.length > 1 ? "mixed" : groupOfNumber(number);
  const total = f => sessions.reduce((a, s) => a + (f(s) || 0), 0);
  const use = total(s => s.useSeconds);
  // Score and shares pooled over scored seconds (older summaries without scoredSeconds: weighted by time in view).
  const w = s => s.scoredSeconds ?? s.useSeconds ?? 0;
  const pooled = k => { const xs = sessions.filter(s => s[k] != null && w(s) > 0), W = xs.reduce((a, s) => a + w(s), 0); return W ? xs.reduce((a, s) => a + s[k] * w(s), 0) / W : null; };
  const detected = sessions.filter(s => s.breaks?.detected);
  const list = detected.flatMap(s => s.breaks.list || []);
  const confirmed = total(s => s.breaks?.detected ? s.breaks.confirmed : 0);
  const prompted = list.filter(b => b.prompted);
  const sumKeys = f => sessions.reduce((a, s) => { for (const [k, v] of Object.entries(f(s) || {})) a[k] = (a[k] || 0) + (v || 0); return a; }, {});
  return {
    pid: p.pid, number, test, group, sessions, extraTests: p.companion.length - sessions.length, study2: p.study2 || {},
    use, seconds: total(s => s.seconds), meanScore: pooled("meanScore"), poorShare: pooled("poorShare"), goodShare: pooled("goodShare"),
    confirmed, unconfirmed: total(s => s.breaks?.unconfirmed), reminders: total(s => s.breaks?.reminders),
    breaksPerHour: use >= MIN_RATE_S ? confirmed / (use / 3600) : null,
    promptedShare: confirmed ? prompted.length / confirmed : null,
    medianFromReminder: median(prompted.map(b => b.sinceReminder).filter(v => v != null)),
    bySignal: sumKeys(s => s.breaks?.bySignal), afterReminder: sumKeys(s => s.breaks?.promptedAfterReminder),
    pausedBy: sumKeys(s => s.pausedSeconds), lastAt: sessions.at(-1)?.updatedAt,
  };
}
const s2Rows = () => s2.all.filter(p => s2.set === "test" ? p.test : !p.test)
  .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));

function renderStudy2() {
  const rows = s2Rows();
  const excluded = s2.all.filter(p => !p.test).reduce((n, p) => n + p.extraTests, 0);
  $("s2SetNote").innerHTML = s2.set === "test"
    ? `Test data: the research team's runs (s2-test1, s2-test2…). <b>Never part of the results.</b>`
    : `Participants s2-P01, s2-P02… only; the team's test runs are under Test data and never counted here.` +
      (excluded ? ` ${excluded} session${excluded > 1 ? "s" : ""} marked as a test in a participant's files left out.` : "");
  renderS2Tiles(rows); renderS2Groups(rows); renderS2Table(rows);
  const sel = rows.find(p => p.pid === s2.sel);
  if (sel) showS2Detail(sel, false); else { $("s2Detail").hidden = true; s2.sel = null; }
}

function renderS2Tiles(rows) {
  const tile = (label, value, note = "") => `<div class="card tile"><div class="label">${label}</div><div class="value">${value}</div><div class="note">${note}</div></div>`;
  const n = g => rows.filter(p => p.group === g).length;
  const use = rows.reduce((a, p) => a + p.use, 0), sessions = rows.reduce((a, p) => a + p.sessions.length, 0);
  const reached = rows.filter(p => p.study2.goalReachedAt || p.use >= GOAL_S).length;
  $("s2Tiles").innerHTML =
    tile(s2.set === "test" ? "Test numbers" : "Participants", rows.length, `${n("active")} active · ${n("passive")} passive` + (n("mixed") ? ` · ${n("mixed")} mixed` : "")) +
    tile("Hours of use", use / 3600 < 10 ? (use / 3600).toFixed(1) : Math.round(use / 3600), `${sessions} session${sessions === 1 ? "" : "s"}` + (rows.length ? ` · mean ${hours(use / rows.length)} each` : "")) +
    tile("Reached 2 h", reached, `of ${rows.length}`) +
    tile("Questionnaire opened", rows.filter(p => p.study2.openedAt).length, `pop-up shown to ${rows.filter(p => p.study2.shownAt).length}`);
}

// Three dot strips (one per measure): a row per group, a dot per participant, the group mean as a bar.
const S2_MEASURES = [
  { key: "meanScore", title: "Mean posture score", note: "0–100, higher is better", fmt: v => Math.round(v * 100),
    domain: vs => [Math.min(0.7, Math.floor(Math.min(...vs) * 10) / 10), 1], ticks: (lo, hi) => range(lo, hi, hi - lo > 0.3 ? 0.1 : 0.05) },
  { key: "poorShare", title: "Poor posture (< 75)", note: "share of scored time, lower is better", fmt: v => `${Math.round(v * 100)}%`,
    domain: vs => [0, Math.min(1, Math.max(0.2, Math.ceil(Math.max(...vs) * 10) / 10))], ticks: (lo, hi) => range(lo, hi, hi > 0.5 ? 0.2 : 0.1) },
  { key: "breaksPerHour", title: "Breaks per hour of use", note: `confirmed breaks; participants with ≥ ${MIN_RATE_S / 60} min of use`, fmt: v => v.toFixed(1),
    domain: vs => [0, Math.max(2, Math.ceil(Math.max(...vs)))], ticks: (lo, hi) => range(lo, hi, hi > 6 ? 2 : 1) },
];
function range(lo, hi, step) { const out = []; for (let v = lo; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6)); return out; }

function renderS2Groups(rows) {
  const box = $("s2Groups");
  box.replaceChildren();
  const mixed = rows.filter(p => p.group === "mixed").length;
  const cells = S2_MEASURES.map(m => {   // all three in the grid first, so each is measured at its final width
    const cell = Object.assign(document.createElement("div"), { className: "chart" });
    cell.innerHTML = `<div class="mtitle">${m.title}</div><div class="mnote">${m.note}</div>`;
    box.append(cell);
    return cell;
  });
  for (const [mi, m] of S2_MEASURES.entries()) {
    const cell = cells[mi];
    const vals = rows.filter(p => p[m.key] != null && p.group !== "mixed");
    if (!vals.length) { cell.insertAdjacentHTML("beforeend", `<p class="muted">No data yet.</p>`); continue; }
    const [lo, hi] = m.domain(vals.map(p => p[m.key]));
    const W = Math.max(260, Math.round(cell.clientWidth) || 480), L = 104, R = 16, T = 10, RH = 52, H = T + 2 * RH + 22;   // drawn at its real width, so text stays 11 px
    const X = v => L + (v - lo) / (hi - lo) * (W - L - R);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${m.title}, active vs passive` }, cell);
    for (const v of m.ticks(lo, hi)) {
      el("line", { x1: X(v), x2: X(v), y1: T, y2: T + 2 * RH, stroke: "var(--grid)", "stroke-width": 1 }, svg);
      el("text", { x: X(v), y: H - 4, "text-anchor": "middle" }, svg).textContent = m.fmt(v);
    }
    const tip = tooltip(cell);
    ["active", "passive"].forEach((g, gi) => {
      const y = T + gi * RH + RH / 2, ps = vals.filter(p => p.group === g), mean = meanOf(ps.map(p => p[m.key]));
      el("text", { x: 0, y: y - 3, class: "label-strong" }, svg).textContent = g === "active" ? "Active" : "Passive";
      el("text", { x: 0, y: y + 12 }, svg).textContent = ps.length ? `mean ${m.fmt(mean)} · n ${ps.length}` : "no data";
      if (mean != null) el("rect", { x: X(mean) - 1.5, y: y - 17, width: 3, height: 34, rx: 1.5, fill: "var(--text-primary)" }, svg);
      // Dots dodge up and down so equal values stay visible.
      const placed = [];
      for (const p of [...ps].sort((a, b) => a[m.key] - b[m.key])) {
        const x = X(p[m.key]);
        const dy = [0, -9, 9, -18, 18].find(d => !placed.some(q => q.dy === d && Math.abs(q.x - x) < 11)) ?? 0;
        placed.push({ x, dy });
        const dot = el("circle", { cx: x, cy: y + dy, r: 5, fill: COLOR[g], stroke: "var(--surface-1)", "stroke-width": 2 }, svg);
        const hit = el("circle", { cx: x, cy: y + dy, r: 12, fill: "transparent", style: "cursor:pointer" }, svg);
        hit.addEventListener("mousemove", e => {
          const r = cell.getBoundingClientRect();
          tip.show(`<b>${esc(p.number)}</b> · ${g}<br><span class="k">${m.title}</span> ${m.fmt(p[m.key])}<br><span class="k">use</span> ${hours(p.use)} · <span class="k">sessions</span> ${p.sessions.length}`, e.clientX - r.left, e.clientY - r.top);
          dot.setAttribute("r", 6.5);
        });
        hit.addEventListener("mouseleave", () => { tip.hide(); dot.setAttribute("r", 5); });
        hit.addEventListener("click", () => showS2Detail(p));
      }
    });
  }
  if (mixed) box.insertAdjacentHTML("beforeend", `<p class="sub" style="grid-column:1/-1; margin:0">${mixed} with sessions in both modes (a ?mode= test override) left out of the groups.</p>`);
}

function renderS2Table(rows) {
  if (!rows.length) { $("s2Table").innerHTML = `<tbody><tr><td class="muted" style="text-align:left">${s2.set === "test" ? "No test runs yet." : "No Study 2 participants yet."}</td></tr></tbody>`; return; }
  $("s2Table").innerHTML = `<thead><tr><th>Number</th><th>Group</th><th title="Camera on and someone in view, toward 2 h">Hours</th><th>Sessions</th><th>Score</th><th>Poor &lt; 75</th>
    <th>Breaks</th><th>Breaks / h</th><th title="Confirmed breaks after a reminder in their cycle">Prompted</th><th title="Median seconds from the reminder's start to the break's start">Reminder → break</th>
    <th>Reached 2 h</th><th title="When the questionnaire pop-up was shown: at 2 h, or from 7 December">Questionnaire shown</th><th>Opened</th></tr></thead><tbody>` +
    rows.map(p => {
      const s = p.study2, reached = s.goalReachedAt ? day(s.goalReachedAt) : p.use >= GOAL_S ? "yes (date not saved)" : "–";
      return `<tr data-pid="${esc(p.pid)}" class="${p.pid === s2.sel ? "sel" : ""}"><td>${esc(p.number)}</td><td>${groupDot(p.group)}</td>
        <td>${(p.use / 3600).toFixed(2)}</td><td>${p.sessions.length}</td><td>${score(p.meanScore)}</td><td>${pct(p.poorShare)}</td>
        <td>${p.confirmed}</td><td>${p.breaksPerHour == null ? "–" : p.breaksPerHour.toFixed(1)}</td><td>${pct(p.promptedShare)}</td><td>${secs(p.medianFromReminder)}</td>
        <td>${reached}</td><td>${s.shownAt ? `${day(s.shownAt)} <span class="muted">(${s.reason === "date" ? "7 Dec" : "2 h"})</span>` : "–"}</td><td>${s.openedAt ? day(s.openedAt) : "–"}</td></tr>`;
    }).join("") + `</tbody>`;
  $("s2Table").querySelectorAll("tbody tr[data-pid]").forEach(tr => tr.onclick = () => showS2Detail(rows.find(p => p.pid === tr.dataset.pid)));
}

// A session's reminders and confirmed breaks, in seconds from its start.
const remindersOf = s => s.reminderList ?? (s.breakEvents || []).filter(e => e.name === "reminder").map(e => ({ t: e.t, n: e.n, how: null }));
const breaksOf = s => s.breaks?.detected ? s.breaks.list || [] : [];
const ruleText = r => (r || "?").replaceAll("_", " ");

// One participant: score per minute over all their sessions, end to end, with reminders and breaks along the top.
function showS2Detail(p, scroll = true) {
  s2.sel = p.pid;
  $("s2Table").querySelectorAll("tbody tr").forEach(tr => tr.classList.toggle("sel", tr.dataset.pid === p.pid));
  $("s2Detail").hidden = false;
  $("s2DetailTitle").textContent = `${p.number} · ${p.group}${p.test ? " · test" : ""}`;
  $("s2DetailNote").textContent = `Score per minute (scored time only; gaps: nobody in view, or the reading paused), sessions end to end in the order run; ` +
    `thin vertical lines separate sessions. Dashed lines: 90 (good) and 75 (poor).`;
  $("s2DetailLegend").innerHTML = `<span><i style="background:${COLOR[p.group] || "var(--text-secondary)"}"></i>Score per minute</span>` +
    `<span><i class="ring"></i>Reminder</span><span><i class="tri"></i>Break, prompted</span><span><i class="tri open"></i>Break, unprompted</span>`;
  const box = $("s2Chart");
  box.replaceChildren();
  // Slots: one per session minute, end to end.
  const slots = [], segs = [];
  for (const [k, s] of p.sessions.entries()) {
    const len = Math.max(1, (s.minutes || []).length, Math.ceil((s.seconds || 0) / 60));
    segs.push({ s, k, start: slots.length, len });
    for (let i = 0; i < len; i++) slots.push({ k, s, i, v: s.minutes?.[i]?.score ?? null, m: s.minutes?.[i] });
  }
  const vals = slots.map(x => x.v).filter(v => v != null);
  if (!vals.length) { box.innerHTML = `<p class="muted">No posture recorded yet.</p>`; renderS2Kv(p); renderS2Sessions(p); return; }
  const step = Math.min(...vals) < 0.4 ? 0.2 : 0.1, lo = Math.min(0.5, Math.floor(Math.min(...vals) / step + 1e-9) * step), hi = 1;
  const total = Math.max(5, slots.length);
  const W = 1000, H = 320, L = 40, R = 70, T = 30, B = 46;
  const X = m => L + m / total * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Posture score per minute over all of ${p.number}'s sessions, with reminders and breaks` }, box);
  for (let v = lo; v <= hi + 1e-9; v += step) {
    el("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: "var(--grid)", "stroke-width": 1 }, svg);
    el("text", { x: L - 8, y: Y(v) + 4, "text-anchor": "end" }, svg).textContent = Math.round(v * 100);
  }
  for (const [v, label] of [[0.9, "good"], [0.75, "poor"]]) {
    if (v < lo) continue;
    el("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: "var(--text-muted)", "stroke-width": 1, "stroke-dasharray": "4 4" }, svg);
    el("text", { x: W - R + 8, y: Y(v) + 4 }, svg).textContent = `${Math.round(v * 100)} ${label}`;
  }
  // Time axis: session time so far, end to end.
  const tick = [5, 10, 15, 30, 60, 120, 240].find(t => total / t <= 10);
  for (let m = 0; m <= total; m += tick) el("text", { x: X(m), y: H - B + 16, "text-anchor": "middle" }, svg).textContent = m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`;
  // Sessions: a separator and, where there's room, the session's date beneath the axis.
  let lastLabel = -Infinity;
  for (const g of segs) {
    if (g.k) el("line", { x1: X(g.start), x2: X(g.start), y1: T - 26, y2: H - B, stroke: "var(--line)", "stroke-width": 1 }, svg);
    const x = X(g.start) + 3, room = X(g.start + g.len) - X(g.start);
    if (x - lastLabel < 70) continue;
    const text = room > 90 ? `${g.k + 1} · ${day(g.s.startedAt)}` : room > 18 ? `${g.k + 1}` : "";
    if (!text) continue;
    el("text", { x, y: H - 8 }, svg).textContent = text;
    lastLabel = x;
  }
  el("text", { x: L - 8, y: H - 8, "text-anchor": "end" }, svg).textContent = "Session";
  // Reminders (open circles, upper row) and confirmed breaks (triangles, lower row: filled prompted, open unprompted).
  for (const g of segs) {
    for (const r of remindersOf(g.s)) el("circle", { cx: X(g.start + r.t / 60), cy: 8, r: 4, fill: "none", stroke: "var(--text-muted)", "stroke-width": 1.5 }, svg);
    for (const b of breaksOf(g.s)) {
      const x = X(g.start + b.t / 60);
      el("path", { d: `M${x - 5},${T - 14}L${x + 5},${T - 14}L${x},${T - 6}Z`, fill: b.prompted ? "var(--text-secondary)" : "none",
        stroke: "var(--text-secondary)", "stroke-width": b.prompted ? 0 : 1.2 }, svg);
    }
  }
  // The line, broken at gaps and between sessions.
  const color = COLOR[p.group] || "var(--text-secondary)";
  let d = "", pen = false;
  slots.forEach((x, j) => { if (x.v == null || (x.i === 0 && j)) pen = false; if (x.v == null) return; d += `${pen ? "L" : "M"}${X(j + 0.5).toFixed(1)},${Y(x.v).toFixed(1)}`; pen = true; });
  el("path", { d, fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
  slots.forEach((x, j) => {   // lone minutes (no neighbour drawn) get a dot so they don't vanish
    const prev = slots[j - 1], next = slots[j + 1];
    const alone = x.v != null && !(prev?.v != null && prev.k === x.k) && !(next?.v != null && next.k === x.k);
    if (alone) el("circle", { cx: X(j + 0.5), cy: Y(x.v), r: 2.5, fill: color }, svg);
  });
  const cross = el("line", { y1: T - 26, y2: H - B, stroke: "var(--text-muted)", "stroke-width": 1, visibility: "hidden" }, svg);
  const mark = el("circle", { r: 5, fill: color, stroke: "var(--surface-1)", "stroke-width": 2, visibility: "hidden" }, svg);
  const hit = el("rect", { x: L, y: 0, width: W - L - R, height: H - B, fill: "transparent" }, svg);
  const tip = tooltip(box);
  hit.addEventListener("mousemove", e => {
    const r = svg.getBoundingClientRect(), mx = (e.clientX - r.left) / r.width * W;
    const j = Math.min(slots.length - 1, Math.max(0, Math.floor((mx - L) / (W - L - R) * total)));
    const x = slots[j];
    if (!x) return;
    cross.setAttribute("x1", X(j + 0.5)); cross.setAttribute("x2", X(j + 0.5)); cross.setAttribute("visibility", "visible");
    if (x.v != null) { mark.setAttribute("cx", X(j + 0.5)); mark.setAttribute("cy", Y(x.v)); mark.setAttribute("visibility", "visible"); } else mark.setAttribute("visibility", "hidden");
    const inMin = t => Math.floor(t / 60) === x.i;
    const ev = [...remindersOf(x.s).filter(r => inMin(r.t)).map(r => `reminder ${r.n ?? ""}${r.how ? ` (ended: ${r.how === "break" ? "break" : r.how})` : ""}`),
      ...breaksOf(x.s).filter(b => inMin(b.t)).map(b => `break: ${ruleText(b.rule)}, ${secs(b.seconds)}${b.prompted ? `, ${secs(b.sinceReminder)} after reminder ${b.reminder}` : ", unprompted"}`)];
    const br = box.getBoundingClientRect();
    tip.show(`<b>Session ${x.k + 1} · ${esc(when(x.s.startedAt))} · minute ${x.i + 1}</b><br><span class="k">Score</span> ${x.v != null ? score(x.v) : "–"}` +
      (x.m ? ` · <span class="k">in view</span> ${pct(x.m.present)}` + (x.m.paused ? ` · <span class="k">paused</span> ${pct(x.m.paused)}` : "") : "") +
      (ev.length ? `<br><span class="k">${esc(ev.join("; "))}</span>` : ""), e.clientX - br.left, e.clientY - br.top);
  });
  hit.addEventListener("mouseleave", () => { tip.hide(); cross.setAttribute("visibility", "hidden"); mark.setAttribute("visibility", "hidden"); });
  renderS2Kv(p); renderS2Sessions(p);
  if (scroll) $("s2Detail").scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderS2Kv(p) {
  const s = p.study2, list = (o, f = x => x) => Object.entries(o).filter(([, n]) => n).map(([k, n]) => `${ruleText(k)} ${f(n)}`).join(", ") || "–";
  const rem = p.sessions.flatMap(remindersOf), how = rem.reduce((a, r) => (a[r.how || "no end logged"] = (a[r.how || "no end logged"] || 0) + 1, a), {});
  const paused = Object.values(p.pausedBy).reduce((a, b) => a + b, 0);
  $("s2DetailKv").innerHTML = [
    ["Hours of use (goal 2 h)", `${hours(p.use)} of ${hours(p.seconds)} in sessions`],
    ["Mean score · good ≥ 90 · poor < 75", `${score(p.meanScore)} · ${pct(p.goodShare)} · ${pct(p.poorShare)}`],
    ["Breaks confirmed (unconfirmed)", `${p.confirmed} (${p.unconfirmed})`],
    ["Breaks by signal", list(p.bySignal)],
    ["Prompted, after reminder 1 / 2 / 3", `${[1, 2, 3].map(n => p.afterReminder[n] || 0).join(" / ")} · unprompted ${p.confirmed - [1, 2, 3].reduce((a, n) => a + (p.afterReminder[n] || 0), 0)}`],
    ["Reminders shown · how they ended", `${p.reminders}${rem.length ? ` · ${list(how)}` : ""}`],
    ["Paused (reading unreliable)", p.seconds ? `${pct(paused / p.seconds)} of session time: ${list(p.pausedBy, n => n < 60 ? `${n} s` : `${(n / 60).toFixed(1)} min`)}` : "–"],
    ["Reached 2 h", s.goalReachedAt ? when(s.goalReachedAt) : p.use >= GOAL_S ? "yes (date not saved)" : "not yet"],
    ["Questionnaire pop-up shown", s.shownAt ? `${when(s.shownAt)} (${s.reason === "date" ? "from 7 December" : "at 2 h"})` : "not yet"],
    ["Questionnaire opened · pop-up closed", `${when(s.openedAt)} · ${when(s.closedAt)}`],
  ].map(([k, v]) => `<span>${k}</span><span>${esc(v)}</span>`).join("");
}

function renderS2Sessions(p) {
  $("s2Sessions").innerHTML = `<thead><tr><th>Session</th><th>Started</th><th>Mode</th><th>Length</th><th>Use</th><th>Score</th><th>Poor &lt; 75</th>
    <th>Reminders</th><th>Breaks</th><th>Prompted / unprompted</th><th>Status</th></tr></thead><tbody>` +
    p.sessions.map((s, k) => {
      const b = s.breaks || {}, live = !s.ended && Date.now() - Date.parse(s.updatedAt) < 3 * 60e3;
      return `<tr><td>${k + 1}</td><td>${esc(when(s.startedAt))}</td><td>${groupDot(s.mode || "?")}</td><td>${dur(s.seconds)}</td><td>${dur(s.useSeconds || 0)}</td>
        <td>${score(s.meanScore)}</td><td>${pct(s.poorShare)}</td><td>${b.reminders ?? 0}</td><td>${b.confirmed ?? 0}</td><td>${b.prompted ?? 0} / ${b.unprompted ?? 0}</td>
        <td class="muted">${s.ended ? "ended" : live ? "running" : "stopped (tab closed?)"}</td></tr>`;
    }).join("") + `</tbody>`;
}

// ---- Study 2 CSV exports (the set shown: participants or test data) ----
const csvVal = v => v == null ? "" : typeof v === "number" ? (Number.isInteger(v) ? String(v) : String(+v.toFixed(4))) : /[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v);
function downloadCsv(name, cols, rows) {
  const text = [cols.join(","), ...rows.map(r => cols.map(c => csvVal(r[c])).join(","))].join("\n") + "\n";
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type: "text/csv" })), download: `study2_${s2.set}_${name}_${new Date().toISOString().slice(0, 10)}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  $("status").textContent = `Saved ${a.download} (${rows.length} rows).`;
}
const at = (iso, t) => iso ? new Date(Date.parse(iso) + t * 1000).toISOString() : "";
function eachSession(f) {
  const out = [];
  for (const p of s2Rows()) {
    let offset = 0;
    p.sessions.forEach((s, k) => {
      const base = { participant: p.number, participant_id: p.pid, group: p.group, session: k + 1, session_file: s.file, session_mode: s.mode, session_started: s.startedAt };
      out.push(...f(p, s, base, offset));
      offset += Math.max(1, (s.minutes || []).length, Math.ceil((s.seconds || 0) / 60));
    });
  }
  return out;
}
const BASE_COLS = ["participant", "participant_id", "group", "session", "session_file", "session_mode", "session_started"];
$("csvMinutes").onclick = () => downloadCsv("minutes", [...BASE_COLS, "minute", "minute_overall", "minute_start", "score", "present_share", "paused_share", "reminders_started", "breaks_started"],
  eachSession((p, s, base, offset) => (s.minutes || []).map((m, i) => ({ ...base, minute: i + 1, minute_overall: offset + i + 1, minute_start: at(s.startedAt, i * 60),
    score: m.score == null ? null : +(m.score * 100).toFixed(2), present_share: m.present, paused_share: m.paused,
    reminders_started: remindersOf(s).filter(r => Math.floor(r.t / 60) === i).map(r => r.n).join(" "), breaks_started: breaksOf(s).filter(b => Math.floor(b.t / 60) === i).length }))));
$("csvBreaks").onclick = () => downloadCsv("breaks", [...BASE_COLS, "start_s", "start_time", "minute_overall", "seconds", "signal", "prompted", "reminder", "seconds_from_reminder"],
  eachSession((p, s, base, offset) => breaksOf(s).map(b => ({ ...base, start_s: b.t, start_time: at(s.startedAt, b.t), minute_overall: offset + Math.floor(b.t / 60) + 1,
    seconds: b.seconds, signal: b.rule, prompted: b.prompted ? 1 : 0, reminder: b.reminder, seconds_from_reminder: b.sinceReminder }))));
$("csvReminders").onclick = () => downloadCsv("reminders", [...BASE_COLS, "start_s", "start_time", "reminder", "cycle", "ended_how", "shown_seconds"],
  eachSession((p, s, base) => remindersOf(s).map(r => ({ ...base, start_s: r.t, start_time: at(s.startedAt, r.t), reminder: r.n, cycle: r.cycle, ended_how: r.how, shown_seconds: r.seconds }))));
$("csvPeople").onclick = () => downloadCsv("participants", ["participant", "participant_id", "group", "hours_of_use", "sessions", "mean_score", "poor_share", "good_share",
  "confirmed_breaks", "breaks_per_hour", "prompted_share", "median_s_from_reminder", "reminders", "goal_reached_at", "questionnaire_shown_at", "questionnaire_reason", "questionnaire_opened_at"],
  s2Rows().map(p => ({ participant: p.number, participant_id: p.pid, group: p.group, hours_of_use: +(p.use / 3600).toFixed(3), sessions: p.sessions.length,
    mean_score: p.meanScore == null ? null : +(p.meanScore * 100).toFixed(2), poor_share: p.poorShare, good_share: p.goodShare, confirmed_breaks: p.confirmed,
    breaks_per_hour: p.breaksPerHour, prompted_share: p.promptedShare, median_s_from_reminder: p.medianFromReminder, reminders: p.reminders,
    goal_reached_at: p.study2.goalReachedAt, questionnaire_shown_at: p.study2.shownAt, questionnaire_reason: p.study2.reason, questionnaire_opened_at: p.study2.openedAt })));

// ---- Study 1 / Study 2 switch, and Participants / Test data ----
let STUDY_VIEW = q.get("study") === "2" ? "2" : q.get("study") === "1" ? "1" : (() => { try { return localStorage.getItem("posture-buddy.dashboard.study") || "1"; } catch { return "1"; } })();
function showStudy(v) {
  STUDY_VIEW = v;
  try { localStorage.setItem("posture-buddy.dashboard.study", v); } catch {}
  $("study1").hidden = v !== "1"; $("study1Sub").hidden = v !== "1";
  $("study2").hidden = v !== "2"; $("study2Sub").hidden = v !== "2";
  document.querySelectorAll("[data-study]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.study === v)));
  if (v === "2") renderS2Groups(s2Rows());   // drawn at the panels' width, which is 0 while hidden
}
let resizeTimer = 0;
addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (STUDY_VIEW === "2") renderS2Groups(s2Rows()); }, 150); });
document.querySelectorAll("[data-study]").forEach(b => b.onclick = () => showStudy(b.dataset.study));
document.querySelectorAll("[data-set]").forEach(b => b.onclick = () => {
  s2.set = b.dataset.set;
  document.querySelectorAll("[data-set]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
  renderStudy2();
});
showStudy(STUDY_VIEW);

// ---- load ----
async function refresh() {   // works without a key when study storage is open
  $("status").textContent = "Loading…";
  try {
    const all = await loadAll();
    const people = all.filter(p => !p.pid.startsWith("s2-"));   // Study 1 only; Study 2 has its own view
    renderTiles(people); renderDumbbell(people); renderTable(people); renderCompanion(people);
    s2.all = all.filter(p => p.pid.startsWith("s2-")).map(s2Person);
    renderStudy2();
    $("status").textContent = `Updated ${new Date().toLocaleTimeString()}` + (LOCAL_DATA ? " · local data (data/)" : "");
  } catch (e) {
    $("status").innerHTML = `<span class="error">${esc(!key && /doesn't match/.test(e.message) ? "Enter the study key." : e.message)}</span>`;
  }
}
$("key").onchange = () => { key = $("key").value.trim(); try { localStorage.setItem(KEY_STORE, key); } catch {} refresh(); };
$("refresh").onclick = refresh;
$("keyLink").onclick = async () => {
  if (!key) { $("status").innerHTML = `<span class="error">Enter the study key first.</span>`; return; }
  const copied = await copyShareLink(location.pathname, key);
  if (copied) $("status").textContent = "Link with the study key copied. Share it privately: anyone with it can see, record and change study data.";
};
$("keyShow").onclick = () => { const show = $("key").type === "password"; $("key").type = show ? "text" : "password"; $("keyShow").textContent = show ? "Hide" : "Show"; };
refresh();
