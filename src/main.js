import { PoseEngine, drawSkeleton } from "./pose.js";
import { extractFeatures, median } from "./posture.js";
import { PosturePipeline, SETTINGS } from "./pipeline.js";
import { STUDY, Recorder, conditionFor, suggestedOrder, rescoreParticipant, saveCalibration,
  loadParticipant, saveParticipant, setStorage, checkStorage, downloadParticipant, takeKeyFromLink, copyShareLink } from "./study.js";
import { VISUALS, DEFAULT_VISUAL, RETIRED_VISUALS } from "./visuals.js";
import { DisplayLink, TARGETS, FLIPS } from "./display.js";
import { derive, readPicks, hexStr, calmColour, nearestClear, NEAR_HUE, DEFAULT_PICKS, deriveMeta, readMetaPicks, META_KINDS,
  META_DEFAULTS, colourBytes } from "./palette.js";

const q = new URLSearchParams(location.search);
// The visual and test-photo options (?visual=, ?src=, ?autocal) apply to the link once: they're taken out of the address
// bar, so a reload starts as usual (the jello blob, the Webcam source, camera off).
{
  const u = new URL(location.href), once = ["visual", "src", "autocal"].filter(k => u.searchParams.has(k));
  if (once.length) { once.forEach(k => u.searchParams.delete(k)); history.replaceState(history.state, "", u); }
}
// Running from serve.py on this machine, or hosted (e.g. Cloudflare Pages)? Saving study data to this computer needs
// serve.py; the Pi screen works from both (the hosted site asks for Chrome's local network permission, see display.js).
const LOCAL = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(location.hostname);
// Study data in the cloud: the hosted site's own API, or the same API from the local app (?api= overrides, for testing).
const CLOUD_API = q.has("api") ? q.get("api") : LOCAL ? "https://posture-buddy.pages.dev" : "";
const INFER_HZ = +(q.get("hz") || 15);
if (q.get("studymin")) STUDY.sessionMinutes = +q.get("studymin");   // shorter sessions, for testing the study flow          // posture changes over seconds; 15 Hz leaves room for 60 fps rendering
const CAL_SECONDS = 1.5;
// The tracker's crop takes ~1–2 s to settle after (re)acquiring a person; geometry drifts a few % meanwhile.
const WARMUP_MS = 2000;

const $ = id => document.getElementById(id);
const video = $("video"), overlay = $("overlay"), octx = overlay.getContext("2d");
const engine = new PoseEngine();

const app = window.app = { visual: null, engine, display: null, source: null, srcName: null, baseline: null, pipeline: null, seen: false, calib: null, inferMs: 0 };
const NEUTRAL = { trunk: 0, lateral: 0, head: 0, headRoll: 0, shoulderTilt: 0, protraction: 0, elevL: 0, elevR: 0 };
// Passive artifact: neutral and healthy whatever the posture; the visuals' own breathing, blinking and sway keep it alive.
const PASSIVE = { ...NEUTRAL, wellbeing: 0.9, confidence: 1 };

// Saved settings: store(key) reads, store(key, value) writes. Settings saved before the rename to Posture Buddy
// (under "posture-flower.") are still read, so calibration and choices carry over.
function store(k, v) {
  try {
    if (v !== undefined) return localStorage.setItem(`posture-buddy.${k}`, v), v;
    return localStorage.getItem(`posture-buddy.${k}`) ?? localStorage.getItem(`posture-flower.${k}`);
  } catch { return v ?? null; }
}

// The person's colours (the Colours row, below): the jello blob's three picks (plus good posture when chosen on the
// strip), and each metaball's own three.
let picks = readPicks(store("colours")), palette = derive(picks);
const metaPicks = Object.fromEntries(Object.keys(META_KINDS).map(k => [k, readMetaPicks(k, store("colours." + k))]));
// What the visual `name` draws with, for its class's setPalette (null: it keeps its own colours, as the dandelion).
const coloursOf = name => VISUALS[name]?.colours === "blob" ? palette.colours
  : VISUALS[name]?.colours === "meta" ? deriveMeta(name, metaPicks[name]).colours : null;
// The colours the Pi gets with the visual `name` (Bluetooth settings message).
const bytesOf = name => colourBytes(name, VISUALS[name]?.colours === "meta" ? metaPicks[name] : picks);

// ---- visuals (only the selected one exists; switching frees the other's GPU context) ----
let visual = null, target = { ...NEUTRAL, wellbeing: SETTINGS.startHealth, confidence: 0 };
function setTarget(s) { target = s; visual?.setTarget(s); grayEma(s.gray || 0); if (display) display.state = s; }
// Gray (a long paused reading): the jello blob fades itself (setTarget's gray); the EMA visuals' canvases fade by CSS.
function grayEma(g) {
  const f = g > 0.01 ? `grayscale(${+g.toFixed(2)})` : "";
  for (const c of [visual?.glCanvas, visual?.pcCanvas]) if (c && c.style.filter !== f) { c.style.transition = "filter 0.8s"; c.style.filter = f; }
}
$("visual").innerHTML = Object.entries(VISUALS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
async function setVisual(name) {
  name = RETIRED_VISUALS[name] ?? name;   // e.g. the removed branching dandelion: the single dandelion
  if (!VISUALS[name]) name = DEFAULT_VISUAL;
  const Visual = await VISUALS[name].load();
  const colours = coloursOf(name);
  if (colours) Visual.setPalette?.(colours);   // before it's built, so its first frame has them
  visual?.dispose();
  visual = app.visual = new Visual($("stage"));
  if (name === "blob") {   // the blob on the brand's Mist (the EMA device still gets black frames: renderOnBlack)
    visual.scene.background.setHex(0xD3E3F0); visual.scene.fog?.color.setHex(0xD3E3F0);
    visual.ground?.material.color.setHex(0xC4D7E6);
  }
  if (display) { display.visual = visual; display.visualName = name; }
  visual.setTarget(target);
  $("visual").value = name;
  applyColours();   // the Colours row for this visual (none for the dandelion, which keeps its own colours)
}

const storeKey = () => `baseline.${engine.model}`;
const saveBaseline = () => { if (app.srcName === "webcam") store(storeKey(), JSON.stringify(app.baseline)); };
const loadBaseline = () => { try { return JSON.parse(store(storeKey())); } catch { return null; } };
// Outside a study session the pipeline follows the app's own calibration; in a session it uses the participant's.
const resetPipeline = () => { app.pipeline = app.baseline ? new PosturePipeline(app.baseline) : null; };

// ---- score panel: the five scores (live from the camera, or sliders while the Simulator is on) ----
// Each row shows the score (100 = as calibrated). Trunk slump and Side balance are two-way: their bars fill out from the
// middle, in a colour per direction. Shoulders is a cluster of its two parts; its score is the larger of the two.
// The Simulator switch turns the bars into sliders (Ear–shoulder–hip stays "auto": it follows trunk and head) and adds
// two unscored extras, head tilt and shoulder tilt, which only move the jello blob and the metaballs.
const ROWS = [
  { k: "trunk", label: "Trunk slump", two: ["var(--back)", "var(--slump)"], notes: ["back", "fwd"] },
  { k: "head", label: "Forward head" },
  { k: "stack", label: "Ear–shoulder–hip", auto: true },
  { k: "lateral", label: "Side balance", two: ["var(--left)", "var(--right)"], notes: ["L", "R"] },
  { k: "shoulders", label: "Shoulders", cluster: [{ k: "protraction", label: "rolled forward" }, { k: "elev", label: "raised" }] },
];
// Not scored. (Shoulder tilt has no slider: it already counts in Side balance and barely shows on the visuals.)
const EXTRAS = [
  { k: "headRoll", label: "Head tilt", max: 35, two: ["var(--left)", "var(--right)"], notes: ["L", "R"] },
];
const ALL_ROWS = [...ROWS.flatMap(r => r.cluster || [r]), ...EXTRAS];
function rowHtml(r) {
  const lo = r.two ? -(r.max || 1) : 0, hi = r.max || 1, step = r.max ? 0.5 : 0.01;
  const input = r.auto ? "" : `<input type="range" min="${lo}" max="${hi}" step="${step}" value="0" data-k="${r.k}">`;
  return `<div class="metric"><span class="name">${r.label}</span>`
    + `<div class="trk${r.two ? " two" : ""}${r.auto ? " auto" : ""}"><i class="fill" id="fill-${r.k}"></i>${input}</div>`
    + `<span class="val">${r.auto ? `<small id="auto-${r.k}"></small>` : ""}<span id="val-${r.k}"></span></span></div>`;
}
$("metrics").innerHTML = ROWS.map(r => r.cluster
  ? `<div class="cluster"><div class="metric"><span class="name">${r.label}</span><span></span><span class="val" id="val-${r.k}"></span></div>`
    + `<div class="subs">${r.cluster.map(rowHtml).join("")}</div></div>`
  : rowHtml(r)).join("");
$("extrasRows").innerHTML = EXTRAS.map(rowHtml).join("");

// One row's bar and number. v: severity 0..1 (two-way rows: -1..1), or degrees for the extras.
function showRow(r, v) {
  const fill = $(`fill-${r.k}`), val = $(`val-${r.k}`);
  if (v == null) { if (fill) fill.style.width = "0"; val.textContent = ""; return; }
  if (r.cluster) { val.textContent = Math.round(100 * (1 - v)); return; }
  const f = Math.max(-1, Math.min(1, v / (r.max || 1)));
  if (r.two) Object.assign(fill.style, { left: `${50 + Math.min(0, f) * 50}%`, width: `${Math.abs(f) * 50}%`, background: r.two[f < 0 ? 0 : 1] });
  else Object.assign(fill.style, { left: "0", width: `${f * 100}%` });
  const note = r.two && Math.abs(f) > 0.05 ? r.notes[f < 0 ? 0 : 1] + " " : "";
  val.textContent = r.max ? `${note}${Math.round(Math.abs(v))}°` : `${note}${Math.round(100 * (1 - Math.abs(v)))}`;
  if (r.auto) $(`auto-${r.k}`).textContent = simOn() ? "auto" : "";
}
// The values the panel shows, from the live pipeline or the sliders (same fields either way).
function liveRows(s) {
  return { trunk: s.trunk, head: s.head, stack: s.sevStack, lateral: s.lateral, shoulders: s.sevShoulders,
    protraction: s.protraction, elev: (s.elevL + s.elevR) / 2, headRoll: s.headRoll };
}
function simRows() {
  return { trunk: sim.trunk, head: sim.head, stack: Math.min(1, 0.5 * Math.abs(sim.trunk) + 0.7 * sim.head), lateral: sim.lateral,
    shoulders: Math.max(sim.protraction, sim.elevL), protraction: sim.protraction, elev: sim.elevL,
    headRoll: sim.headRoll };
}
// The score sits on a soft brand pastel: Aura mint when good, Mist in between, Peach when poor (the brand has no red).
const sevColor = x => x < 0.33 ? "var(--mint)" : x < 0.66 ? "var(--mist)" : "var(--peach)";
let lastPanel = 0;
function renderPanel() {
  const p = app.pipeline, on = simOn();
  const s = on ? null : p?.liveSeen ? p.live : null;
  const v = on ? simRows() : s ? liveRows(s) : null;
  for (const r of [...ROWS, ...ALL_ROWS.filter(r => !ROWS.includes(r))]) showRow(r, v ? v[r.k] : null);
  const score = on ? simScore(sim) : s ? s.score : null;
  $("score").textContent = score == null ? "–" : Math.round(score * 100);
  $("score").style.background = score == null ? "" : sevColor(1 - score);
  // health: the slow average; dimmed and "paused" while nobody is in view (it holds its value meanwhile)
  const health = on ? sim.health : p ? p.liveHealth : null;
  const paused = on ? !$("simPresent").checked : !!p && !p.liveSeen;
  $("health").textContent = health == null ? "–" : Math.round(health * 100);
  $("health").classList.toggle("paused", paused);
  const why = p?.reading === "absent" && app.someone ? "head and shoulders not visible" : PAUSE_WHY[p?.reading] || "settling back";
  $("healthNote").textContent = paused ? "paused" + (on ? "" : ` · ${why}`) : "";
  $("holdStatus").textContent = on ? "simulator · drag the sliders" : p ? `study model: ${p.statusText}` : "";
}

// What the artifact shows: the sliders, the passive artifact, or the live posture.
function updateTarget() {
  if (simOn()) return setTarget(simTarget());
  if (studyMode() === "passive") return setTarget(PASSIVE);
  const now = performance.now() / 1000;
  setTarget(app.pipeline ? liveTarget(now) : { ...NEUTRAL, wellbeing: SETTINGS.startHealth, confidence: awake(now) });
}

// Paused readings (pipeline.js reading checks: nothing is scored) keep the visual continuous. Whatever paused it
// (stretching or reaching, turning or looking away, leaning in, standing up, a hand in the way, head and shoulders out
// of frame, or the settle after it) the visual holds the last posture with its eyes open; a pause longer than
// PAUSE.cueS fades it part way to gray, so it still shows. Its "nobody in view" look (asleep, dimmed) comes only when
// nobody is in the camera at all (app.someone: no person found, or every landmark faint) for PAUSE.awayS, gradually
// over PAUSE.sleepS (the blob's eyes half shut first). Scoring and health stay paused throughout (pipeline.js).
const PAUSE = { cueS: 5, cueGray: 0.6, awayS: 5, sleepS: 4 };
// Why the reading is paused (pipeline.js reading states), next to "paused" in the score panel.
const PAUSE_WHY = { absent: "out of view", stood_up: "stood up", low_confidence: "view blocked", out_of_frame: "out of frame",
  distance: "too close or too far", turned_away: "turned away" };
const pause = { since: null, nobodySince: null };
// 1 while anyone is in the camera; with nobody there for PAUSE.awayS, down to 0 (asleep) over PAUSE.sleepS
function awake(now) {
  if (app.someone) { pause.nobodySince = null; return 1; }
  pause.nobodySince ??= now;
  return 1 - Math.min(Math.max((now - pause.nobodySince - PAUSE.awayS) / PAUSE.sleepS, 0), 1);
}
function liveTarget(now) {
  const p = app.pipeline, t = { ...p.liveTarget(), confidence: awake(now) };
  if (p.liveSeen) { pause.since = null; return t; }
  pause.since ??= now;
  return { ...t, gray: p.live && now - pause.since >= PAUSE.cueS ? PAUSE.cueGray : 0 };
}

// ---- Simulator (for the team): drive the visual with the sliders, and run desk time and health faster ----
// Health isn't a slider: it follows the sliders' score the way the live app's does (a 45 s average), in simulated time.
// The sliders keep their positions when the Simulator is switched off and on again.
const SIM_SPEEDS = [[1, "1× (real time)"], [10, "10×"], [60, "60× (1 min / s)"], [300, "300× (5 min / s)"],
  [1200, "1200× (20 min / s)"], [3600, "3600× (1 h / s)"]];
const sim = { ...NEUTRAL, health: 0.9, lastStatus: 0 };
$("simSpeed").innerHTML = SIM_SPEEDS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
$("simSpeed").value = 1;
const simOn = () => $("simOn").checked;
function syncSliders() {
  for (const el of document.querySelectorAll(".trk input[type=range]")) {
    const k = el.dataset.k;
    el.value = k === "elev" ? sim.elevL : sim[k];
  }
}
document.querySelector("#panel").addEventListener("input", e => {
  const k = e.target.dataset?.k;
  if (!k || e.target.type !== "range") return;
  if (k === "elev") sim.elevL = sim.elevR = +e.target.value;
  else sim[k] = +e.target.value;
  renderPanel();
});
$("simOn").onchange = () => {
  document.body.classList.toggle("sim-on", simOn());
  syncSliders();
  updateTarget();
  renderPanel();   // only the right column changes; the 3D view keeps its size (no resize: that would blank a frame)
};
$("simCalib").onclick = () => { Object.assign(sim, NEUTRAL); syncSliders(); renderPanel(); };
// The live posture score from these severities (posture.js scorePosture's weights).
function simScore(s) {
  const t = Math.abs(s.trunk), stack = Math.min(1, 0.5 * t + 0.7 * s.head);
  const shoulders = Math.max(s.protraction, (s.elevL + s.elevR) / 2);
  return 1 - (0.25 * t + 0.15 * stack + 0.2 * Math.abs(s.lateral) + 0.25 * s.head + 0.15 * shoulders);
}
const simTarget = () => ({ trunk: sim.trunk, lateral: sim.lateral, head: sim.head, headRoll: sim.headRoll,
  shoulderTilt: sim.shoulderTilt, protraction: sim.protraction, elevL: sim.elevL, elevR: sim.elevR,
  wellbeing: sim.health, confidence: $("simPresent").checked ? 1 : 0 });
const fmtHM = sec => `${Math.floor(sec / 3600)}h ${String(Math.floor(sec % 3600 / 60)).padStart(2, "0")}m`;
const esc = t => String(t).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
function simTick(dt, now) {
  const speed = +$("simSpeed").value;
  // health: 45 s average of the posture score (SETTINGS.liveHealthSeconds), in simulated time; frozen while away
  if ($("simPresent").checked) sim.health += (1 - Math.exp(-dt * speed / SETTINGS.liveHealthSeconds)) * (simScore(sim) - sim.health);
  setTarget(simTarget());
  visual?.advanceDesk?.(dt * (speed - 1));   // the visual already runs real time itself
  if (now - sim.lastStatus > 250) {
    sim.lastStatus = now;
    const d = visual?.deskInfo?.();
    // tracker: day and time · desk time today · what this visual has grown (numbers in bold)
    $("simStatus").innerHTML = d
      ? `${esc(d.when)} · desk time today <b>${fmtHM(d.todaySec)}</b> · ${esc(d.detail).replace(/(\d+(?:\.\d+)?)/g, "<b>$1</b>")}`
      : "this visual has no desk time";
  }
}
$("simAdd").onclick = () => visual?.advanceDesk?.(20 * 60);
$("simDay").onclick = () => visual?.nextDay?.();
$("simReset").onclick = () => { sim.health = 0.9; setVisual($("visual").value); };

// ---- sources ----
async function setSource(name) {
  app.srcName = name;
  app.baseline = null;
  app.pipeline = null;
  app.warmUntil = performance.now() + WARMUP_MS;
  if (video.srcObject) { video.srcObject.getTracks().forEach(t => t.stop()); video.srcObject = null; }
  if (name === "webcam") {
    $("camMsg").textContent = "Requesting camera…";
    try {
      video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720, facingMode: "user" }, audio: false });
      await video.play();
    } catch (e) {
      $("camMsg").textContent = `Camera unavailable: ${e.message}`;
      app.source = null;
      $("viewfinder").classList.remove("on");
      setCamButton(false);
      return;
    }
    app.source = video;
    app.baseline = loadBaseline();
    if (!inStudy()) resetPipeline();
    $("camMsg").textContent = "";
  } else {
    const img = new Image();
    img.src = `test-images/${name}.jpg`;
    await img.decode();
    app.source = img;
    $("camMsg").textContent = "";
  }
  overlay.width = app.source.videoWidth || app.source.naturalWidth;
  overlay.height = app.source.videoHeight || app.source.naturalHeight;
  // Small viewfinder in the corner card, shaped like the source, shown once a source is running.
  $("viewfinder").style.aspectRatio = `${overlay.width} / ${overlay.height}`;
  $("viewfinder").classList.add("on");
  $("calBtn").disabled = false;
  setCamButton(true);
  banner(app.baseline ? "" : "Sit tall and comfortable, then press Calibrate", 0);
}

// One button turns the camera on and off: green "Start camera" when off, red "Stop camera" while on.
function setCamButton(on) {
  const b = $("startBtn");
  b.textContent = on ? "Stop camera" : "Start camera";
  b.classList.toggle("primary", !on);
  b.classList.toggle("live", on);
}

// Camera off: stop the stream, hide the viewfinder and let the visual ease back to its resting default.
function stopSource() {
  if (inStudy()) return banner("End the study session before turning the camera off.", 4000);
  if (video.srcObject) { video.srcObject.getTracks().forEach(t => t.stop()); video.srcObject = null; }
  app.source = null; app.srcName = null; app.pipeline = null; app.seen = app.someone = false; app.calib = null;
  octx.clearRect(0, 0, overlay.width, overlay.height);
  $("viewfinder").classList.remove("on");
  calBusy = false; clearTimeout(calTimer);
  calButton("idle"); $("calBtn").disabled = true;
  $("camMsg").textContent = "Camera off";
  banner("");
  setCamButton(false);
  if (!simOn()) setTarget({ ...NEUTRAL, wellbeing: SETTINGS.startHealth, confidence: 0 });
  renderPanel();
}
app.stopSource = stopSource;

let bannerTimer;
function banner(text, ms = 2500) {
  const b = $("banner");
  b.textContent = text; b.style.display = text ? "block" : "none";
  clearTimeout(bannerTimer);
  if (text && ms) bannerTimer = setTimeout(() => (b.style.display = "none"), ms);
}

// The Calibrate button shows what calibration is doing: the countdown, then "Hold still" filling up as frames are
// collected, then a green "Calibrated ✓" for a moment (or back to "Calibrate" with the reason in the banner).
let calBusy = false, calOkTimer;
function calButton(state, text) {
  const b = $("calBtn");
  clearTimeout(calOkTimer);
  b.classList.toggle("calibrating", state === "busy");
  b.classList.toggle("calok", state === "ok");
  b.textContent = text || "Calibrate";
  if (state === "busy") b.disabled = true;
  else b.disabled = !app.source;
  if (state === "ok") calOkTimer = setTimeout(() => calButton("idle"), 2500);
}
function calProgress() {
  const c = app.calib, b = $("calBtn");
  if (!c) return;
  const p = Math.min(1, Math.max(0, (performance.now() - c.from) / (c.until - c.from)));
  b.style.setProperty("--p", `${Math.round(p * 100)}%`);
  requestAnimationFrame(calProgress);
}

async function calibrate() {
  if (calBusy || app.calib || !app.source) return;
  calBusy = true;
  if (app.srcName === "webcam") {
    for (const n of [3, 2, 1]) {
      banner(`Sit tall… ${n}`, 0); calButton("busy", `Sit tall… ${n}`);
      await new Promise(r => setTimeout(r, 700));
      if (!app.source) { calBusy = false; calButton("idle"); banner(""); return; }   // camera turned off meanwhile
    }
  }
  calBusy = false;
  banner("Hold still…", 0);
  calButton("busy", "Hold still…");
  $("calBtn").style.setProperty("--p", "0%");
  const start = Math.max(performance.now(), app.warmUntil ?? 0);
  app.calib = { frames: [], results: 0, people: 0, from: start, until: start + CAL_SECONDS * 1000 };
  requestAnimationFrame(calProgress);
  // Finish even if the pose model goes quiet, so "Hold still…" can never stay up.
  clearTimeout(calTimer);
  calTimer = setTimeout(finishCalibration, app.calib.until - performance.now() + 3000);
}
let calTimer;

// Ends calibration: a baseline from the frames collected, or a message saying what was missing.
function finishCalibration() {
  const c = app.calib;
  if (!c) return;
  app.calib = null;
  clearTimeout(calTimer);
  if (c.frames.length >= 5) {
    app.baseline = median(c.frames); saveBaseline(); banner("Calibrated ✓"); calButton("ok", "Calibrated ✓");
    if (study.calWaiter) { const done = study.calWaiter; study.calWaiter = null; done(app.baseline); }
    else if (!inStudy()) resetPipeline();
  }
  else calButton("idle", "Try again");
  if (c.frames.length >= 5) return;
  if (!c.results) banner("The pose model isn't running. Reload the page (Cmd+Shift+R) and try again.", 8000);
  else if (!c.people) banner("No one in view. Get your head and shoulders in the camera, then press Calibrate.", 6000);
  else banner("Couldn't see your ears and shoulders clearly. Try again.", 5000);
}
app.calibrate = calibrate;
app.infer = () => infer();   // lets tests step the pipeline when timers are throttled
app.setSource = setSource;

// ---- main loop ----
let lastInfer = performance.now(), lastVideoTime = -1, lastFrame = performance.now(), fps = 0, inferring = false;
async function infer() {
  if (inferring) return;   // the worker is still on the previous frame
  const now = performance.now();
  const dt = (now - lastInfer) / 1000; lastInfer = now;
  const src = app.source;
  if (src === video) {
    if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
  }
  let r;
  inferring = true;
  try { r = await engine.detect(src); }
  catch (e) { app.inferError = e.message; return; }   // e.g. the model is being switched
  finally { inferring = false; }
  if (src !== app.source) return;
  app.inferMs = engine.ms;
  app.inferError = null;
  if (app.calib) { app.calib.results++; if (r) app.calib.people++; }
  if (study.rec && study.recording) study.rec.frame(studyTime(now), r);

  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (src !== video) octx.drawImage(src, 0, 0);
  let raw = null;
  if (r) {
    drawSkeleton(octx, r.lm);
    raw = extractFeatures(r.lm, r.world, overlay.width, overlay.height);
    if (app.calib && raw.conf > 0.6 && now >= app.calib.from) app.calib.frames.push(raw);
  } else app.warmUntil = now + WARMUP_MS;
  app.seen = !!raw && raw.conf >= SETTINGS.minConfidence;
  app.someone = !!r && r.lm.some(l => (l.visibility ?? 1) >= SETTINGS.reading.goneVis);   // anyone in the camera at all
  if (app.calib && now > app.calib.until) finishCalibration();
  app.pipeline?.push(now / 1000, raw);
  updateTarget();
}

// While an external screen is streaming, this window's own view drops to 30 fps: on an integrated GPU the two 3D views
// and the pose model compete, and the external screen is the one being watched (measured with the blob: Pi stream
// 17 → 25 fps, pose model 150 → 60 ms).
const SHARED_FPS = +(q.get("mainfps") || 30);
function loop(now) {
  if (display?.connected && now - lastFrame < 1000 / SHARED_FPS - 4) return requestAnimationFrame(loop);
  const dt = (now - lastFrame) / 1000; lastFrame = now;
  fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;
  if (simOn()) simTick(Math.min(dt, 0.25), now);
  if (now - lastPanel > 66) { lastPanel = now; renderPanel(); }
  if (visual) { visual.step(dt, now / 1000); visual.render(); }
  renderStudyStatus(now);
  const pose = !engine.ready ? "pose model loading…" : app.inferError ? `pose model error: ${app.inferError}`
    : `${engine.model} · inference ${app.inferMs.toFixed(0)} ms @ ${INFER_HZ} Hz`;
  $("foot").textContent = `${pose} · render ${fps.toFixed(0)} fps` + (app.baseline ? "" : " · not calibrated");
  renderDisplayStatus();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Inference and the LCD run off a worker's timer rather than rAF or page timers, which the browser
// pauses or slows to ~1 Hz when the window is hidden or covered (measured: rAF 1.5/s, worker 30/s).
// Whenever rAF has stalled, the tick also advances the visual so the LCD keeps animating.
const ticker = new Worker(URL.createObjectURL(new Blob(["setInterval(() => postMessage(0), 33)"], { type: "text/javascript" })));
let lastTick = performance.now();
ticker.onmessage = () => {
  const now = performance.now();
  if (app.source && engine.ready && now - lastInfer >= 1000 / INFER_HZ - 5) infer();
  if (study.phase === "running" && now >= study.endAt) endSession(false);
  if (now - lastFrame > 100) {
    if (simOn()) simTick(Math.min((now - lastTick) / 1000, 0.25), now);
    visual?.step((now - lastTick) / 1000, now / 1000);
  }
  lastTick = now;
  display?.tick(now);
};

// ---- external screen: Raspberry Pi over HDMI, or the ESP32 LCD ----
let display = null;
$("dispTarget").innerHTML = Object.entries(TARGETS).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join("");
$("piHost").value = q.get("pi") || store("piHost") || "10.12.194.1";
// Stream orientation: projected from above, the screen's picture is seen mirrored, so the stream is flipped to match.
$("dispFlip").innerHTML = Object.entries(FLIPS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
$("dispFlip").value = FLIPS[q.get("flip")] ? q.get("flip") : store("dispFlip") || "v";
// Stream brightness for a faint screen: lifts dim tones, keeps black black (display.js).
$("dispBright").value = +(q.get("bright") || store("dispBright") || 2);
function applyFlip() {
  const f = $("dispFlip").value, b = +$("dispBright").value;
  display.flip = f;
  display.bright = b;
  $("dispBrightOut").textContent = `${b.toFixed(1)}×`;
  // The preview approximates what's sent.
  display.canvas.style.transform = { none: "", v: "scaleY(-1)", h: "scaleX(-1)", both: "scale(-1,-1)" }[f];
  display.canvas.style.filter = b === 1 ? "" : `brightness(${(1 + (b - 1) * 0.6).toFixed(2)})`;
}

const target_ = () => target;   // the posture the visual is showing (setDisplay's own parameter shadows `target`)
function setDisplay(target) {
  if (!TARGETS[target]) target = "pi";
  display?.dispose();
  display = app.display = new DisplayLink(target, { host: $("piHost").value.trim(), ...(q.get("dispfps") && { fps: +q.get("dispfps") }), ...(q.get("zoom") && { zoom: q.get("zoom") === "auto" ? "auto" : +q.get("zoom") }) });
  display.visual = visual;
  display.visualName = $("visual").value;
  display.state = target_();
  display.colours = bytesOf($("visual").value);   // the Pi draws with the same colours (Bluetooth settings message)
  if (target === "pi") display.transport.onwait = msg => banner(msg, 60000);
  $("lcdPreview").replaceChildren(display.canvas);
  $("dispTarget").value = target;
  $("piHost").hidden = target !== "pi";
  $("lcdBtn").disabled = !display.supported;
  applyFlip();
  store("display", target);
}
setDisplay(q.get("display") || store("display"));
if (q.get("connect") === "1" && display.target === "pi") display.connect().then(() => banner(""), e => banner(e.message, 10000));  // no picker needed

// ---- Colours (src/palette.js): the jello blob's three picks become its seven colours; each metaball has three of its own ----
// Each pick is a free colour picker; too dark, too light or too grey picks are gently adjusted (white dot on the swatch;
// no notes or warnings are shown). The blob's good posture is automatic unless chosen on a strip that only offers hues clear of
// its picks. The row shows the colours of the visual on screen, and ↺ resets only those.
const PICKS = ["trunk", "headSide", "shoulders"];
// The metaballs' swatch tips: where each colour shows, and the posture that pulls the form toward it.
const META_TIPS = {
  "ema-grain": ["Colour 1: one side of the form. Slumping pulls the form toward it; leaning back toward a lighter shade",
    "Colour 2: the middle. Rolled forward or raised shoulders pull the form toward it",
    "Colour 3: the other side. Forward head pulls the form toward it; side balance toward a lighter shade"],
  "ema-liquid": ["Colour 1: the thin edge (and the faint rim). Slumping pulls the form toward it; leaning back toward a lighter shade",
    "Colour 2: the middle. Rolled forward or raised shoulders pull the form toward it",
    "Colour 3: the thick core. Forward head pulls the form toward it; side balance toward a lighter shade"],
};
function applyColours() {
  const name = $("visual").value, kind = VISUALS[name]?.colours;
  palette = derive(picks);
  const meta = kind === "meta" ? deriveMeta(name, metaPicks[name]) : null;
  const colours = meta ? meta.colours : kind ? palette.colours : null;
  if (colours) visual?.constructor.setPalette?.(colours);
  display.colours = bytesOf(name);
  $("colours").hidden = !kind;
  $("sw-blob").hidden = kind !== "blob";
  $("sw-meta").hidden = $("blendBar").hidden = kind !== "meta";
  if (kind !== "blob") { $("calmBox").classList.remove("open"); $("sw-calm").classList.remove("open"); }
  for (const k of PICKS) {
    $("p-" + k).value = hexStr(picks[k]);
    $("c-" + k).style.background = hexStr(palette.shown[k]);
    $("c-" + k).classList.toggle("fixed", palette.shown[k] !== picks[k]);
  }
  $("c-calm").style.background = hexStr(palette.colours.calm);
  $("c-calm").textContent = palette.calmAuto ? "AUTO" : "";
  $("calmAuto").classList.toggle("on", palette.calmAuto);
  if (meta) {
    metaPicks[name].forEach((hex, i) => {
      $("m-p" + i).value = hexStr(hex); $("m-p" + i).title = META_TIPS[name][i];
      $("m-c" + i).style.background = hexStr(meta.shown[i]);
      $("m-c" + i).classList.toggle("fixed", meta.shown[i] !== hex);
    });
    drawBar(META_KINDS[name], meta.colours.body[META_KINDS[name]]);
  }
  drawStrip();
}
const saveBlob = () => { store("colours", JSON.stringify(picks)); applyColours(); };
const saveMeta = () => { const name = $("visual").value; store("colours." + name, JSON.stringify(metaPicks[name])); applyColours(); };
for (const k of PICKS) $("p-" + k).addEventListener("input", e => { picks[k] = parseInt(e.target.value.slice(1), 16); saveBlob(); });
for (let i = 0; i < 3; i++) $("m-p" + i).addEventListener("input", e => {
  const name = $("visual").value;
  if (metaPicks[name]) { metaPicks[name][i] = parseInt(e.target.value.slice(1), 16); saveMeta(); }
});
$("colReset").onclick = () => {   // only the visual on screen (the blob: also back to automatic good posture)
  const name = $("visual").value;
  if (metaPicks[name]) { metaPicks[name] = [...META_DEFAULTS[name]]; saveMeta(); }
  else { picks = { ...DEFAULT_PICKS }; saveBlob(); }
};

// The blend bar under a metaball's swatches: the same blend its shader makes across the form (src/ema.js grainColour,
// inkColour), from colour 1 on the left to colour 3 on the right.
function drawBar(kind, body) {
  const cv = $("blendBar"), dpr = devicePixelRatio || 1, W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
  if (!W) return;
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d"), rgb = h => [h >> 16 & 255, h >> 8 & 255, h & 255].map(x => x / 255);
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t), [A, B, C, D] = body.map(rgb);
  for (let x = 0; x < W; x++) {
    const t = (x + 0.5) / W;
    const c = kind === "grain" ? mix(mix(A, B, ss(-0.15, 0.7, t)), C, ss(0.3, 1.15, t))
      : mix(mix(mix(A, B, ss(0, 0.4, t)), C, ss(0.35, 0.7, t)), D, ss(0.65, 1, t));
    ctx.fillStyle = `rgb(${c.map(z => Math.round(z * 255)).join(",")})`;
    ctx.fillRect(x, 0, 1, H);
  }
}

// The jello blob's good-posture strip: every hue at today's soft mint lightness; hues within NEAR_HUE of a pick are shaded and
// can't be chosen; marks above it show the picks.
const strip = $("calmStrip"), sctx = strip.getContext("2d");
let ramp = null;   // the strip's colours, drawn once per size
function drawStrip() {
  if (!$("calmBox").classList.contains("open")) return;
  const dpr = devicePixelRatio || 1, W = Math.round(strip.clientWidth * dpr), H = Math.round(strip.clientHeight * dpr);
  if (strip.width !== W || strip.height !== H || !ramp) {
    strip.width = W; strip.height = H; ramp = document.createElement("canvas"); ramp.width = W; ramp.height = 1;
    const rc = ramp.getContext("2d");
    for (let x = 0; x < W; x++) { rc.fillStyle = hexStr(calmColour((x + 0.5) / W * 360)); rc.fillRect(x, 0, 1, 1); }
  }
  const y0 = Math.round(9 * dpr), y1 = Math.round(27 * dpr), X = h => h / 360 * W;
  sctx.clearRect(0, 0, W, H);
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(ramp, 0, y0, W, y1 - y0);
  sctx.save(); sctx.beginPath();   // blocked: shaded and hatched
  for (const p of Object.values(palette.hues)) for (const off of [-360, 0, 360]) sctx.rect(X(p - NEAR_HUE + off), y0, X(2 * NEAR_HUE), y1 - y0);
  sctx.clip(); sctx.fillStyle = "rgba(18,23,28,.74)"; sctx.fillRect(0, y0, W, y1 - y0);
  sctx.strokeStyle = "rgba(255,255,255,.14)"; sctx.lineWidth = dpr;
  for (let x = -H; x < W + H; x += 5 * dpr) { sctx.beginPath(); sctx.moveTo(x, y1); sctx.lineTo(x + (y1 - y0), y0); sctx.stroke(); }
  sctx.restore();
  for (const k of PICKS) {   // the three picks: small marks above the strip in their own colours
    const x = X(palette.hues[k]);
    sctx.beginPath(); sctx.moveTo(x - 5 * dpr, dpr); sctx.lineTo(x + 5 * dpr, dpr); sctx.lineTo(x, y0 - dpr); sctx.closePath();
    sctx.fillStyle = hexStr(palette.shown[k]); sctx.fill(); sctx.strokeStyle = "rgba(0,0,0,.6)"; sctx.lineWidth = dpr; sctx.stroke();
  }
  const x = X(palette.calmH), w = 4 * dpr;   // good posture now
  sctx.fillStyle = hexStr(palette.colours.calm); sctx.strokeStyle = "#fff"; sctx.lineWidth = 2 * dpr;
  sctx.beginPath(); sctx.roundRect(x - w, y0 - 2 * dpr, 2 * w, y1 - y0 + 4 * dpr, 2 * dpr); sctx.fill(); sctx.stroke();
}
const openCalm = open => { $("calmBox").classList.toggle("open", open); $("sw-calm").classList.toggle("open", open); drawStrip(); };
$("c-calm").onclick = () => openCalm(!$("calmBox").classList.contains("open"));
$("calmAuto").onclick = () => { delete picks.calm; saveBlob(); };
let dragging = false;
const pickAt = e => {   // the hue under the pointer, or the nearest one that isn't blocked
  const b = strip.getBoundingClientRect(), h = Math.max(0, Math.min(359.9, (e.clientX - b.left) / b.width * 360));
  picks.calm = Math.round(nearestClear(h, Object.values(palette.hues)) * 2) / 2;
  saveBlob();
};
strip.addEventListener("pointerdown", e => { dragging = true; strip.setPointerCapture(e.pointerId); pickAt(e); });
strip.addEventListener("pointermove", e => { if (dragging) pickAt(e); });
strip.addEventListener("pointerup", () => { dragging = false; });
addEventListener("resize", () => { ramp = null; applyColours(); });   // the strip and the blend bar redrawn at the new size
applyColours();

function renderDisplayStatus() {
  const s = display.stats;
  $("lcdBtn").textContent = display.connected ? "Disconnect" : "Connect";
  const ble = display.target === "ble" || display.target === "esp32ble";
  $("lcdStatus").textContent = !display.supported ? `Needs Chrome or Edge (${ble ? "Web Bluetooth" : "Web Serial"})`
    : display.connected ? (ble ? `${s.fps.toFixed(0)} updates/s` : `${s.fps.toFixed(0)} fps · ${s.kb.toFixed(0)} KB/frame`) + (s.note ? ` · ${s.note}` : "")
    : ble && s.note === "reconnecting…" ? "Bluetooth link lost · reconnecting…"
    : "Not connected";
}
$("dispTarget").onchange = e => setDisplay(e.target.value);
$("dispFlip").onchange = e => { store("dispFlip", e.target.value); applyFlip(); };
$("dispBright").oninput = e => { store("dispBright", e.target.value); applyFlip(); };
$("piHost").onchange = e => { store("piHost", e.target.value.trim()); setDisplay("pi"); };
$("lcdBtn").onclick = async () => {
  try {
    if (display.target === "pi") display.transport.host = $("piHost").value.trim();
    display.connected ? await display.disconnect() : await display.connect();
    banner("");
  } catch (e) {
    // NotFoundError: the serial picker was cancelled, or this browser (e.g. an embedded preview) can't show one.
    banner(display.target === "ble" ? (e.name === "NotFoundError"
        ? "No Pi chosen. Pick “Posture Buddy” in Chrome's Bluetooth list; if it isn't there, check the Pi is on and nearby and Bluetooth is on here"
        : `Pi (Bluetooth): ${e.message}`)
      : display.target === "esp32ble" ? (e.name === "NotFoundError"
        ? "No board chosen. Pick “ESP32 Posture LCD” in Chrome's Bluetooth list; if it isn't there, check the board is powered and nearby and Bluetooth is on here"
        : `ESP32 LCD (Bluetooth): ${e.message}`)
      : e.name === "NotFoundError" ? "No port chosen. In Chrome or Edge, pick “USB JTAG/serial debug unit”."
      : display.target === "pi" ? `Pi screen: ${e.message}`
      : `LCD: ${e.message}`, 12000);
  }
};

// ---- study sessions (study.js) ----
// Each session: a 5 s neutral camera check, calibration if the session is active, then the 22-minute timer.
// Landmarks are recorded from the camera check to the end; scoring happens afterwards from the recording.
const study = app.study = { phase: "idle", calWaiter: null, rec: null, recording: false, note: "" };
const inStudy = () => !["idle", "done"].includes(study.phase);
const studyTime = now => (now - study.logStart) / 1000;
// Passive while the session is setting up, saving or done; the session's condition while its timer runs.
function studyMode() {
  if (!inStudy() && study.phase !== "done") return "active";
  return study.phase === "running" ? study.condition : "passive";
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function startSession() {
  if (inStudy()) return;
  const pid = $("pid").value.trim(), session = +$("session").value, order = $("order").value;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(pid)) return studyError("Enter a participant ID (letters, digits, - or _).");
  if (!app.source) return studyError("Start the camera first.");
  if (!engine.ready) return studyError("Wait for the pose model to load.");
  studyNote("Checking study storage…");
  try { await checkStorage(); }
  catch (e) { return studyError(`Can't start: ${e.message}.`); }
  const condition = conditionFor(order, session);
  try {
    const existing = await loadParticipant(pid);
    if (existing && existing.order !== order && !confirm(`${pid} was set up with order ${existing.order}. Change it to ${order}?`)) return;
    await saveParticipant(pid, { participant: pid, order, created: existing?.created ?? new Date().toISOString() });
    Object.assign(study, { pid, session, order, condition, phase: "check", logStart: performance.now(), note: "" });
    study.rec = new Recorder(pid, `session${session}.jsonl`);
    await study.rec.open({ participant: pid, session, order, condition, startedAt: new Date().toISOString(),
      W: overlay.width, H: overlay.height, source: app.srcName, model: engine.model, settings: SETTINGS, study: STUDY,
      readingChecks: SETTINGS.readingChecks });   // re-scoring applies the reading checks only to recordings made with them
  } catch (e) {
    study.phase = "idle";
    return studyError(`Can't save study data (${e.message}).`);
  }
  study.recording = true;
  app.pipeline = null;   // nothing is shown or scored until the timer starts
  studyControls();

  study.rec.event(studyTime(performance.now()), "camera_check_start");
  banner("Please look at the screen and sit as you normally would", 0);
  await sleep(STUDY.cameraCheckSeconds * 1000);
  if (study.phase !== "check") return;
  study.rec.event(studyTime(performance.now()), "camera_check_end");
  banner("");

  // Calibrate at the start of every session (passive and active); each session is scored against its own calibration.
  study.phase = "calibrating";
  studyNote("Calibrating. If it fails, press Calibrate (sit tall) again.");
  const baseline = await new Promise(res => { study.calWaiter = res; calibrate(); });
  if (study.phase !== "calibrating") return;
  await saveCalibration(study.pid, session, { participant: study.pid, session, condition, at: new Date().toISOString(), model: engine.model, baseline });
  study.rec.event(studyTime(performance.now()), "calibrated", { baseline });

  study.phase = "running";
  study.timerStart = performance.now();
  study.endAt = study.timerStart + STUDY.sessionMinutes * 60e3;
  study.rec.event(studyTime(study.timerStart), "timer_start");
  app.pipeline = baseline ? new PosturePipeline(baseline) : null;
  banner("");
  studyControls();
}

async function endSession(early) {
  if (!inStudy() || study.phase === "saving") return;
  study.calWaiter = null;
  const ran = study.phase === "running";
  study.rec.event(studyTime(performance.now()), ran ? "timer_end" : "cancelled", early ? { early: true } : {});
  study.recording = false;
  study.phase = "saving";
  studyControls();
  banner(ran && !early ? "Session complete – thank you!" : "", 0);
  try {
    await study.rec.close();
    studyNote(await rescoreParticipant(study.pid));
  } catch (e) { studyNote(`Saving failed: ${e.message}`); }
  study.phase = "done";
  resetPipeline();
  studyControls();
}

function studyNote(text) { study.note = text; study.noteError = false; renderStudyStatus(performance.now()); }
// A problem the researcher must fix before going on: also shown large on the stage, and in red in the panel.
function studyError(text) { studyNote(text); study.noteError = true; banner(text, 6000); renderStudyStatus(performance.now()); }
function studyControls() {
  const busy = inStudy();
  for (const id of ["pid", "order", "session", "studyStart", "studyRescore", "studyDownload", "saveTo", "studyKey", "studyKeyShow", "studyKeyLink"]) $(id).disabled = busy;
  $("studyStop").disabled = !busy || study.phase === "saving";
  $("studyCond").textContent = `Session ${$("session").value}: ${conditionFor($("order").value, +$("session").value)}`;
}
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
function renderStudyStatus(now) {
  const phase = { idle: "", check: "camera check", calibrating: "calibrating", running: `${study.condition} · ${mmss(study.endAt - now)} left`,
    saving: "saving…", done: "done" }[study.phase];
  const rec = study.rec && inStudy() ? ` · ${study.rec.written} records saved` + (study.rec.error ? ` · SAVE ERROR: ${study.rec.error}` : "") : "";
  $("studyStatus").textContent = (phase ? `${study.pid} · ${phase}${rec}` : "") + (study.note ? (phase ? " — " : "") + study.note : "");
  $("studyStatus").style.color = study.noteError ? "var(--bad)" : "";
  // the collapsed Study header: one line, so a running session shows without opening it
  $("studySummary").textContent = phase ? `${study.pid} · session ${$("session").value} · ${phase}` : "not running";
  $("studySummary").style.color = phase ? (study.noteError ? "var(--bad)" : "var(--warn)") : "";
}

$("pid").value = store("study.pid") || "";
$("pid").onchange = async () => {
  const pid = $("pid").value.trim();
  store("study.pid", pid);
  const p = pid && await loadParticipant(pid).catch(() => null);
  $("order").value = p?.order ?? suggestedOrder(pid);
  studyNote(p ? `${pid}: order ${p.order} (saved)` : pid ? `${pid}: new participant, suggested order ${$("order").value}` : "");
  studyControls();
};
$("order").onchange = $("session").onchange = studyControls;
$("studyStart").onclick = startSession;
$("studyStop").onclick = () => { if (confirm("End this session early? What's recorded so far is kept and scored.")) endSession(true); };
$("studyRescore").onclick = async () => {
  const pid = $("pid").value.trim();
  if (!pid) return studyNote("Enter a participant ID.");
  studyNote("Re-scoring…");
  try { studyNote(await rescoreParticipant(pid)); } catch (e) { studyNote(`Re-scoring failed: ${e.message}`); }
};
// Participant view: only the artifact, full window. Esc brings the researcher panel back.
const participantView = on => { document.body.classList.toggle("participant", on); dispatchEvent(new Event("resize")); };
$("participantView").onclick = () => participantView(true);
addEventListener("keydown", e => { if (e.key === "Escape") participantView(false); });
addEventListener("beforeunload", e => { if (inStudy()) { e.preventDefault(); e.returnValue = ""; } });
studyControls();
$("studyDownload").onclick = async () => {
  const pid = $("pid").value.trim();
  if (!pid) return studyNote("Enter a participant ID.");
  try { const n = await downloadParticipant(pid); studyNote(n ? `Downloaded ${n} files for ${pid}.` : `No files for ${pid}.`); }
  catch (e) { studyNote(`Download failed: ${e.message}`); }
};
// Where study data is saved: Cloudflare (default; needs the study key) or this Mac (only when running from serve.py).
$("saveTo").querySelector('[value="local"]').disabled = !LOCAL;
$("saveTo").value = LOCAL && store("study.saveTo") === "local" ? "local" : "cloud";
const linkKey = takeKeyFromLink();   // opened from a shared link: the key is saved, and Cloudflare is chosen
if (linkKey) { $("saveTo").value = "cloud"; store("study.saveTo", "cloud"); }
$("studyKey").value = store("study.key") || "";
async function applyStorage() {
  const mode = $("saveTo").value;
  $("studyKey").hidden = $("studyKeyShow").hidden = $("studyKeyLink").hidden = mode !== "cloud";
  setStorage(mode, $("studyKey").value.trim(), CLOUD_API);
  try { studyNote(await checkStorage()); if ($("pid").value) $("pid").onchange(); }   // works without a key when storage is open
  catch (e) {
    studyNote(mode === "cloud" && !$("studyKey").value.trim() ? "Enter the study key to save to Cloudflare." : `Study storage: ${e.message}.`);
    study.noteError = true;
  }
}
$("saveTo").onchange = () => { store("study.saveTo", $("saveTo").value); applyStorage(); };
$("studyKey").onchange = () => { store("study.key", $("studyKey").value.trim()); applyStorage(); };
$("studyKeyLink").onclick = async () => {
  const key = $("studyKey").value.trim();
  if (!key) return studyError("Enter the study key first.");
  const copied = await copyShareLink(location.pathname, key);
  studyNote(copied ? "Link with the study key copied. Share it privately: anyone with it can record and change study data." : "");
};
$("studyKeyShow").onclick = () => {
  const show = $("studyKey").type === "password";
  $("studyKey").type = show ? "text" : "password";
  $("studyKeyShow").textContent = show ? "Hide" : "Show";
};
applyStorage();

// ---- wiring ----
$("startBtn").onclick = async () => {
  const b = $("startBtn");
  b.disabled = true;   // no double starts while the camera permission is pending
  try { app.source ? stopSource() : await setSource($("src").value); } finally { b.disabled = false; }
};
$("visual").onchange = e => setVisual(e.target.value);
$("calBtn").onclick = calibrate;
$("src").onchange = () => { if (app.source) setSource($("src").value); };
$("model").onchange = async e => {
  $("camMsg").textContent = "Loading model…";
  await engine.load(e.target.value);
  // Models disagree on absolute geometry (measured: up to 0.1 in ear/shoulder ratio), so baselines are per model.
  app.baseline = app.srcName === "webcam" ? loadBaseline() : null;
  if (!inStudy()) resetPipeline();
  $("camMsg").textContent = "";
  if (!app.baseline && app.source) banner("New model — please recalibrate", 3000);
};

await setVisual(q.get("visual") || DEFAULT_VISUAL);   // every reload starts on the jello blob

const model = q.get("model") || "lite";   // lite keeps up best alongside the 3D views; ?model=heavy for accuracy
$("model").value = model;
await engine.load(model);
$("camMsg").textContent = "Press Start camera";
$("startBtn").disabled = false;
$("src").value = "webcam";   // the default source on every load (Chrome would otherwise restore the last choice)
if (q.get("src")) { $("src").value = q.get("src"); await setSource(q.get("src")); if (q.has("autocal")) calibrate(); }
