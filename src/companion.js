// Companion page (chrome.html, posture-buddy.pages.dev/chrome): EMA, the jello blob, in a small always-on-top window
// while you work. The floating window is Chrome's Document Picture-in-Picture (Chrome/Edge 116+): it stays above every
// app and can be dragged anywhere by its title bar; this tab must stay open (it runs the camera and the pose model).
//
//   Active   EMA mirrors posture in real time. Its face, state colour and wilt show only once poor posture (score below
//            75) has lasted 15 s, easing in over 10 s; good posture brings them back within ~3 s; under 10 s of good
//            posture pauses the poor timer, 10 s resets it; stretching, reaching, moving and paused readings freeze it.
//            Rewards: a 10 s average score above 90 for 5 min -> joy (bigger smile, hops; more up to 15 min); below 75
//            for 5 min -> distress (frown, shiver, sweat). A dip of up to 20 s, or up to 60 s paused, doesn't break a run.
//   Passive  EMA never reacts to posture (no score, rewards, sustained-posture face or colour, reminders, circling or
//            bobbing). Everything is still measured and recorded.
//   Paused   (both modes) when the camera's reading is unreliable (pipeline.js reading checks), nothing is scored. After
//            2.5 s EMA fades to gray in a neutral pose and says why ("Paused. Face Screen"...); when nobody is in view it
//            also dims after 5 s; after 5 min it asks to recalibrate. 1 s of reliable readings brings the colour back.
//   Breaks   (breaks.js) the camera notices movement breaks: out of view, standing, moving, stretching. In active
//            sessions reminders come at the interval (from the session start, or the end of the last break), each shown
//            for 1 min while EMA circles the window; reminder 2 comes interval / 4 after reminder 1 ends, reminder 3
//            interval / 8 after reminder 2; then the cycle starts again. During a break EMA bobs; after it, "Nice break!".
//
// Study 2 (?study=2): the server assigns each tester a number (P01, P02... saved as s2-P01; ?test=1: test1, test2...,
// saved as s2-test1) that stays with this browser. New participants are active; P01-P13, who signed up while the groups
// alternated, keep theirs (odd active, even passive). Breaks every 25 min.
// The floating window has no score and three buttons: session, recalibrate, camera. After 2 h of use (camera on and
// someone in view), or from 7 December 2026, a pop-up asks them to fill in the questionnaire.
//
// A session saves to the participant's study files (Cloudflare, or data/ from serve.py):
//   companion_<YYYYMMDD-HHMMSS>_<mode>.jsonl  header, events (reading pauses, breaks, reminders, rewards, calibration,
//                                            camera), and one row a second: the pipeline's study fields (with the reading
//                                            state), the live score (blank while paused), rewards, sustain and breaks.
//   companion_<...>.summary.json              totals and a score per minute for the dashboard, rewritten every minute.
//   study2.json                               Study 2: when the goal was reached and the questionnaire shown and opened.
// URL options for testing: ?src=front-man&autocal=1 (a test photo instead of the webcam), ?save=local (data/ via
// serve.py), ?rewardmin=5, ?sustainsec=15, ?intervalmin=25 (also below 15), ?remindersec=60, ?breakscale=0.2 (shorter
// break detection);
// with ?study=2&test=1, ?mode=active|passive.
import { PoseEngine, drawSkeleton } from "./pose.js";
import { extractFeatures, median } from "./posture.js";
import { PosturePipeline, SETTINGS, READING_LABELS } from "./pipeline.js";
import { Recorder, setStorage, checkStorage, summarizeCompanion, saveCompanionSummary, companionSummaryFile,
  listFiles, loadJson, saveJson, assignNumber } from "./study.js";
import { BreakDetector } from "./breaks.js";
import { JelloBlob } from "./blob.js";

const q = new URLSearchParams(location.search);
const LOCAL = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(location.hostname);
const STUDY2 = q.get("study") === "2", TEST = STUDY2 && q.get("test") === "1";
const INFER_HZ = 15, CAL_SECONDS = 1.5, WARMUP_MS = 2000;
const GOOD = 90, BAD = 75;                              // score thresholds (rewards, and Change 2's "poor")
const REWARD_S = 60 * +(q.get("rewardmin") || 5);       // a posture run must last this long to show
const FULL_S = 3 * REWARD_S;                            // ...and is at its strongest at this
const GRACE_S = 20, ABSENT_S = 60;                      // what doesn't break a run
// Change 1: reacting to unreliable readings (seconds). Starting values.
const PAUSE = { reactS: 2.5, dimS: 5, recalibrateS: 300, returnS: 1 };
// Change 2: EMA's face and colour show only sustained poor posture. Starting values.
const SUSTAIN_S = +(q.get("sustainsec") || 15), SUSTAIN_EASE_S = 10, RESET_GOOD_S = 10, RECOVER_S = 3;
// Change 3: reminders. Each shows this long; "Nice break!" this long.
const REMINDER_S = +(q.get("remindersec") || 60), PRAISE_S = 3;
const INTERVAL_OVERRIDE = q.get("intervalmin") ? +q.get("intervalmin") : null;
const BREAK_SCALE = +(q.get("breakscale") || 1);
// Study 2
const GOAL_S = 2 * 3600, FALLBACK_DATE = new Date(2026, 11, 7);   // Monday 7 December 2026, the tester's local time
const FORM = "https://docs.google.com/forms/d/e/1FAIpQLScdgnR3IrXpeXbnaI3T_Qm6_nlQI6xpDEV5EjsjaHEMJupCGQ/viewform?usp=pp_url&entry.965438266=";
const NUMBER_KEY = TEST ? "s2.testNumber" : "s2.number";

const NEUTRAL = { trunk: 0, lateral: 0, head: 0, headRoll: 0, shoulderTilt: 0, protraction: 0, elevL: 0, elevR: 0 };
const REST = { ...NEUTRAL, wellbeing: 1, confidence: 1, sustain: 0 };       // EMA's resting form: paused, on a break
const PASSIVE = { ...NEUTRAL, wellbeing: 0.9, confidence: 1, sustain: 0 };  // alive, never reacting to posture
const BG = 0xFBFAF7;   // the brand's Paper (brand/brand.css)

const $ = id => document.getElementById(id);
const video = $("video"), overlay = $("overlay"), octx = overlay.getContext("2d");
const engine = new PoseEngine();
const app = window.companion = { blob: null, source: null, srcName: null, baseline: null, pipeline: null, calib: null,
  warmUntil: 0, seen: false, poseWarm: false, cameraOn: false };
const session = { on: false, pid: "", displayId: "", mode: "active", rec: null, t0: 0, file: "", log: null, lastSummary: 0 };
// Reminders: intervalS; cycle; n (the last reminder number in this cycle); next (when the next one is due, ms);
// last (the latest reminder in this cycle: {n, at}, for prompted breaks); reminder (showing now: {n, at}); praiseUntil.
const sched = { intervalS: 25 * 60, cycle: 1, n: 0, next: Infinity, last: null, reminder: null, praiseUntil: 0 };
const pause = { since: null, state: null, visual: false, validSince: null };   // Change 1
const run = { good: 0, bad: 0, offGood: 0, offBad: 0, absent: 0, joy: 0, distress: 0, slow: null, shown: null,
  poor: 0, goodFor: 0, poorNow: false, sustain: 0, sustainOn: false };      // rewards and Change 2
const s2 = { number: null, serverUse: 0, popup: {} };
const flash = { text: "", until: 0 };   // a short message under EMA (calibration, "Calibrate first")
let detector = null;
Object.assign(app, { session, sched, pause, run, s2 });

function store(k, v) {
  try {
    if (v !== undefined) return localStorage.setItem(`posture-buddy.${k}`, v), v;
    return localStorage.getItem(`posture-buddy.${k}`);
  } catch { return v ?? null; }
}
const chosenMode = () => document.querySelector("input[name=mode]:checked").value;
function status(text, error = false) { $("status").textContent = text; $("status").classList.toggle("error", error); }
function say(text, ms = 2500) { flash.text = text; flash.until = performance.now() + ms; }
const active = () => !session.on || session.mode === "active";

// ---- EMA: `card` (the blob's `stage`, the label line, Study 2's buttons and goal pop-up) moves between this tab and the
// floating window, and is laid out the same in both ----
const card = document.createElement("div");
card.className = "blob-card";
const stage = document.createElement("div");
stage.className = "stage";
const blob = new JelloBlob(stage, { maxPixels: 140_000 });
blob.scene.background.setHex(BG);
blob.scene.fog.color.setHex(BG);
blob.ground.visible = false;
blob.bodyShadow.visible = false;
blob.dropShadows.forEach(m => (m.visible = false));
blob.controls.enabled = false;   // dragging in the little window shouldn't spin it
app.blob = blob;
const view = { y: 1.5, dist: 4.0, circle: 0 };   // close framing: the window is small

const under = document.createElement("div");
under.className = "under";
under.innerHTML = `<div class="label"></div>
  <div class="ctl" ${STUDY2 ? "" : "hidden"}><button class="sess">Start session</button><button class="recal">Recalibrate</button><button class="cam">Camera off</button></div>
  <div class="goal" hidden><button class="x" aria-label="Close">×</button><b class="gt">2 hours reached. Thank you!</b>
    <span class="gn"></span><button class="go">Open questionnaire</button></div>`;
const labelEl = under.querySelector(".label"), goalEl = under.querySelector(".goal");
under.querySelector(".sess").onclick = () => toggleSession();
under.querySelector(".recal").onclick = () => calibrate();
under.querySelector(".cam").onclick = () => (app.cameraOn ? stopCamera() : setSource("webcam"));
under.querySelector(".goal .go").onclick = () => openQuestionnaire();
under.querySelector(".goal .x").onclick = () => closeGoal();
card.append(stage, under);
const CARD_CSS = `
  .blob-card { width: 100%; height: 100%; display: flex; flex-direction: column; background: #FBFAF7; overflow: hidden; position: relative;
    font: 13px/1.25 "Avenir Next", "Nunito Sans", "Segoe UI", system-ui, sans-serif; color: #1F2528; }
  .stage { flex: 1; min-height: 0; position: relative; }
  .stage canvas { position: absolute; inset: 0; width: 100% !important; height: 100% !important; display: block; }
  .under { flex: none; padding: 4px 8px 8px; display: grid; gap: 6px; justify-items: center; }
  .label { min-height: 22px; display: grid; place-items: center; text-align: center; font-weight: 600; font-size: 13px; }
  .label.score { font-size: 22px; font-weight: 600; font-variant-numeric: tabular-nums; padding: 0 14px; border-radius: 999px; }
  .ctl { display: flex; flex-wrap: wrap; justify-content: center; gap: 5px; width: 100%; }
  .ctl[hidden], .goal[hidden] { display: none; }
  .ctl button, .goal button.go { flex: 1; min-width: 0; font: 600 11.5px "Avenir Next", "Nunito Sans", "Segoe UI", system-ui, sans-serif; padding: 6px 4px;
    border-radius: 999px; border: 1px solid #8A9396; background: #FFFFFF; color: #1F2528; cursor: pointer; white-space: nowrap; }
  .ctl button:hover:not(:disabled) { border-color: #3D6B8C; color: #3D6B8C; }
  .ctl button:disabled { opacity: .45; cursor: default; }
  .goal { position: absolute; left: 8px; right: 8px; bottom: 8px; background: #CFEEE8; border: 0; border-radius: 14px;
    padding: 10px 10px 8px; display: grid; gap: 5px; justify-items: center; text-align: center; font-size: 12px; }
  .goal .gt { font-size: 13px; }
  .goal button.go { width: 100%; background: #3D6B8C; border-color: #3D6B8C; color: #FFFFFF; font-size: 12px; }
  .goal .x { position: absolute; top: 2px; right: 4px; border: 0; background: none; font-size: 16px; color: #596266; cursor: pointer; padding: 2px 6px; }`;
const SIZE = STUDY2 ? { width: 240, height: 300 } : { width: 170, height: 210 };
document.head.insertAdjacentHTML("beforeend", `<style>${CARD_CSS}
  .home-box { width: ${SIZE.width}px; height: ${SIZE.height}px; border-radius: 14px; overflow: hidden; border: 1px solid var(--hairline); }</style>`);

// ---- the floating window (Document Picture-in-Picture) ----
let pip = null;
function showHome() {   // EMA in this tab (no floating window open)
  const box = document.createElement("div");
  box.className = "home-box";
  box.append(card);
  const reopen = document.createElement("button");
  reopen.id = "reopen";
  reopen.textContent = "Float EMA";
  reopen.onclick = openFloat;
  $("home").replaceChildren(box, reopen);
  controls();
  startLoop(window);
}
async function openFloat() {
  if (!("documentPictureInPicture" in window)) {
    status("This browser can't float EMA above other windows (needs Chrome or Edge). It's shown here instead.", true);
    return showHome();
  }
  if (pip) return pip.focus();
  try {
    pip = await documentPictureInPicture.requestWindow({ ...SIZE, disallowReturnToOpener: true, preferInitialWindowPlacement: false });
  } catch (e) { status(`Couldn't open the floating window: ${e.message}`, true); return showHome(); }
  const d = pip.document;
  d.title = "EMA";
  d.head.insertAdjacentHTML("beforeend", `<link rel="stylesheet" href="${new URL("brand/brand.css", location.href)}">
    <style>html, body { margin: 0; height: 100%; background: #FBFAF7; overflow: hidden; } ${CARD_CSS}</style>`);
  d.body.append(card);
  $("home").replaceChildren();
  pip.addEventListener("pagehide", () => { pip = null; showHome(); });
  startLoop(pip);
}
function closeFloat() { if (pip) { const w = pip; pip = null; w.close(); } showHome(); }

// Draws in whichever window shows EMA: the floating window keeps animating while this tab is in the background.
// Time comes from this page's clock, never the frame's timestamp (the floating window's clock starts at 0 when it opens).
let loopToken = null, lastFrame = performance.now(), drawnSize = "";
function startLoop(win) {
  const token = loopToken = {};
  const frame = () => {
    if (token !== loopToken) return;
    win.requestAnimationFrame(frame);
    const now = performance.now(), dt = Math.min(Math.max((now - lastFrame) / 1000, 0), 0.1); lastFrame = now;
    const size = `${stage.clientWidth}x${stage.clientHeight}`;
    if (size !== drawnSize && stage.clientWidth && stage.clientHeight) { drawnSize = size; blob.resize(); }
    const L = look();
    blob.setTarget(target(L));
    const mood = ["normal", "reminder", "praise"].includes(L) && session.on && active();
    blob.setMood(mood ? run.joy : 0, mood ? run.distress : 0);
    blob.step(dt, now / 1000);
    // A reminder: EMA travels in a circle around the window (the camera moves the other way), pulled back a little to fit.
    view.circle += ((L === "reminder" ? 1 : 0) - view.circle) * (1 - Math.exp(-dt * 3));
    const a = now / 1000 * Math.PI * 2 / 2.2, r = 0.42 * view.circle;
    const cam = blob.camera, t = blob.controls.target;
    t.set(-r * Math.cos(a), view.y - r * Math.sin(a), 0);
    cam.position.set(t.x, t.y + 0.35, view.dist + 1.4 * view.circle);
    blob.render();
    renderUnder(L);
  };
  win.requestAnimationFrame(frame);
}

// What EMA is showing now, highest priority first.
function look() {
  if (session.on && !app.cameraOn) return "camera";
  if (session.on && detector?.active) return "break";
  if (sched.reminder && active()) return "reminder";
  if (performance.now() < sched.praiseUntil && active()) return "praise";
  if (pause.visual) return "paused";
  return "normal";
}
const pausedFor = () => pause.since == null ? 0 : (performance.now() - pause.since) / 1000;
// Nobody in view for 5 s: dimmed as well as gray.
const dimmed = () => pause.visual && pause.state === "absent" && pausedFor() >= PAUSE.dimS;

function target(L) {
  if (L === "camera") return { ...REST, gray: 1 };
  if (L === "break") return active() ? { ...REST, bob: 1 } : { ...PASSIVE, gray: pause.visual ? 1 : 0, confidence: dimmed() ? 0 : 1 };
  if (L === "paused") return { ...(active() ? REST : PASSIVE), gray: 1, confidence: dimmed() ? 0 : 1 };
  if (!active()) return PASSIVE;
  if (!app.pipeline) return { ...NEUTRAL, wellbeing: SETTINGS.startHealth, confidence: app.seen ? 1 : 0 };
  // The live posture; until a pause shows (2.5 s), a moment without a reading keeps the last shape, undimmed.
  return { ...app.pipeline.liveTarget(), confidence: 1, sustain: run.sustain };
}

// The line under EMA: a message, or (outside Study 2, active) the score.
function labelFor(L) {
  if (performance.now() < flash.until) return { text: flash.text };
  if (L === "camera") return { text: "Camera off" };
  if (L === "reminder") return { text: "Movement break" };
  if (L === "praise") return { text: "Nice break!" };
  if (L === "paused") return { text: pausedFor() >= PAUSE.recalibrateS ? "Please Recalibrate" : READING_LABELS[pause.state] || "Paused" };
  if (L !== "break" && !STUDY2 && active() && app.pipeline) return { text: run.shown == null ? "–" : String(Math.round(run.shown)), score: true };
  return { text: "" };
}
function renderUnder(L) {
  const { text, score = false } = labelFor(L);
  if (labelEl.textContent !== text) labelEl.textContent = text;
  labelEl.className = score ? "label score" : "label";
  // The score sits on a soft brand pastel: Aura mint when good, Mist in between, Peach when poor (the brand has no red).
  labelEl.style.background = !score || run.shown == null ? "" : run.shown >= GOOD ? "#CFEEE8" : run.shown >= BAD ? "#D3E3F0" : "#F9DCC8";
  if (STUDY2) {
    const sess = under.querySelector(".sess"), cam = under.querySelector(".cam");
    sess.textContent = session.on ? "End session" : "Start session";
    sess.disabled = !session.on && !app.baseline;
    cam.textContent = app.cameraOn ? "Camera off" : "Camera on";
    under.querySelector(".recal").disabled = !app.cameraOn || !!app.calib;
    goalEl.hidden = !goalShowing();
  }
}

// ---- camera and pose ----
async function setSource(name) {
  // Turning the webcam back on keeps the calibration (same person, same seat); a new source starts afresh.
  const keep = name === "webcam" && app.srcName === "webcam" && app.baseline;
  app.srcName = name; app.warmUntil = performance.now() + WARMUP_MS;
  if (!keep) { app.baseline = null; app.pipeline = null; }
  if (video.srcObject) { video.srcObject.getTracks().forEach(t => t.stop()); video.srcObject = null; }
  if (name === "webcam") {
    status("Requesting camera…");
    try {
      video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720, facingMode: "user" }, audio: false });
      await video.play();
    } catch (e) { app.source = null; return status(`Camera unavailable: ${e.message}`, true); }
    app.source = video;
  } else {
    const img = new Image();
    img.src = `test-images/${name}.jpg`;
    await img.decode();
    app.source = img;
  }
  overlay.width = app.source.videoWidth || app.source.naturalWidth;
  overlay.height = app.source.videoHeight || app.source.naturalHeight;
  app.cameraOn = true;
  $("cam").classList.add("on");
  if (session.on) logEvent("camera_on");
  status(app.baseline ? "Camera on." : "Sit tall and comfortable, then press Calibrate.");
  controls();
}
// Camera off: no frames, so nothing is scored or recorded and the time counts neither toward the goal nor as a break.
function stopCamera() {
  if (video.srcObject) { video.srcObject.getTracks().forEach(t => t.stop()); video.srcObject = null; }
  app.source = null; app.cameraOn = false;
  $("cam").classList.remove("on");
  if (session.on) logEvent("camera_off");
  status("Camera off.");
  controls();
}

let calTimer;
async function calibrate() {
  if (!app.cameraOn || app.calib) return;
  $("calBtn").disabled = true;
  app.calib = { pending: true };
  // The pose model's first frame can take 10+ s (it compiles on the GPU): wait for it before the countdown.
  for (let i = 0; !app.poseWarm && i < 150; i++) { status("Starting the pose model…"); say("Starting…", 400); await new Promise(r => setTimeout(r, 200)); }
  if (app.srcName === "webcam") for (const n of [3, 2, 1]) { status(`Sit tall… ${n}`); say(`Sit tall… ${n}`, 800); await new Promise(r => setTimeout(r, 700)); }
  status("Hold still…"); say("Hold still…", 4000);
  const start = Math.max(performance.now(), app.warmUntil);
  app.calib = { frames: [], results: 0, people: 0, from: start, until: start + CAL_SECONDS * 1000 };
  clearTimeout(calTimer);
  calTimer = setTimeout(finishCalibration, app.calib.until - performance.now() + 3000);
}
function finishCalibration() {
  const c = app.calib;
  if (!c || c.pending) return;
  app.calib = null;
  clearTimeout(calTimer);
  if (c.frames.length >= 5) {
    app.baseline = median(c.frames);
    newPipeline();
    // A new calibration clears a pause (e.g. after "Please Recalibrate").
    if (pause.visual && session.on) logEvent("reading_resumed", { state: pause.state, seconds: +pausedFor().toFixed(1), recalibrated: true });
    Object.assign(pause, { since: null, state: null, visual: false, validSince: null });
    $("calBtn").textContent = "Recalibrate";
    if (session.on) logEvent("calibrated", { baseline: app.baseline });
    say("Calibrated ✓");
    status(session.on ? "Recalibrated ✓" : STUDY2 ? "Calibrated ✓ Press Start session." : "Calibrated ✓ Enter the participant ID and start the session.");
  } else {
    const why = !c.results ? "The pose model isn't running. Reload the page and try again."
      : !c.people ? "No one in view. Get your head and shoulders in the camera, then press Calibrate."
      : "Couldn't see your ears and shoulders clearly. Try again.";
    status(why, true); say("Calibration failed. Try again.", 4000);
  }
  controls();
}
// A fresh pipeline for the current calibration; during a session its once-a-second rows are recorded.
function newPipeline() {
  app.pipeline = new PosturePipeline(app.baseline, {
    onSecond: row => {
      if (!session.on) return;
      const p = app.pipeline, r = { ...row, t: +sessionTime().toFixed(3), mode: session.mode,
        live_score: p?.liveSeen && run.slow != null ? +(run.slow / 100).toFixed(4) : "",   // blank while paused
        joy: +run.joy.toFixed(3), distress: +run.distress.toFixed(3), sustain: +run.sustain.toFixed(3),
        break: detector?.active ? 2 : sched.reminder ? 1 : 0 };   // 1 a reminder showing, 2 a break in progress
      session.log.frames.push(r);
      session.rec.record(r);
    },
  });
}

let lastInfer = performance.now(), lastVideoTime = -1, inferring = false;
async function infer() {
  if (inferring) return;
  const now = performance.now(), dt = Math.min((now - lastInfer) / 1000, 1);
  lastInfer = now;
  const src = app.source;
  if (src === video) {
    if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
  }
  let r;
  inferring = true;
  try { r = await engine.detect(src); } catch { return; } finally { inferring = false; }
  if (src !== app.source) return;
  handlePose(r, now, dt);
}
// One pose result (or null: nobody found) at time `now` (ms): calibration, the pipeline, the pause, rewards and breaks.
// Separate from the pose model so tests can feed recorded or synthetic poses (companion.test.handlePose).
function handlePose(r, now, dt) {
  const src = app.source;
  app.poseWarm = true;
  if (app.calib && !app.calib.pending) { app.calib.results++; if (r) app.calib.people++; }
  if (document.visibilityState === "visible") {
    octx.clearRect(0, 0, overlay.width, overlay.height);
    if (src !== video) octx.drawImage(src, 0, 0);
    if (r) drawSkeleton(octx, r.lm);
  }
  let raw = null;
  if (r) {
    raw = extractFeatures(r.lm, r.world, overlay.width, overlay.height);
    if (app.calib && !app.calib.pending && raw.conf > 0.6 && now >= app.calib.from) app.calib.frames.push(raw);
  } else app.warmUntil = now + WARMUP_MS;
  app.seen = !!raw && raw.conf >= SETTINGS.minConfidence;
  if (app.calib && !app.calib.pending && now > app.calib.until) finishCalibration();
  const p = app.pipeline;
  if (!p) return;
  p.push(now / 1000, raw);
  updatePause(now);
  updateRun(dt);
  if (session.on && detector) breakEvents(detector.push(now / 1000, { why: p.why, reading: p.reading, motion: p.motion, dims: p.liveDims }));
}

// For tests without a camera or the pose model (e.g. headless): feed poses straight in.
app.test = { engine, handlePose, setSource, calibrate, startSession, endSession, stopCamera,
  now: () => { const L = look(); return { look: L, label: labelFor(L).text, target: target(L) }; } };

// ---- Change 1: the visible pause. Recording stops at the first unreliable frame (pipeline.js); EMA waits 2.5 s, so a
// quick glance never makes it flicker, and comes back after 1 s of reliable readings ----
function updatePause(now) {
  const r = app.pipeline.reading;
  if (r) {
    pause.validSince = null; pause.state = r;
    pause.since ??= now;
    if (!pause.visual && now - pause.since >= PAUSE.reactS * 1000) {
      pause.visual = true;
      if (session.on) logEvent("reading_paused", { state: r });
    }
  } else if (pause.since != null) {
    pause.validSince ??= now;
    if (now - pause.validSince >= PAUSE.returnS * 1000) {
      if (pause.visual && session.on) logEvent("reading_resumed", { state: pause.state, seconds: +((now - pause.since) / 1000).toFixed(1) });
      Object.assign(pause, { since: null, state: null, visual: false, validSince: null });
    }
  }
}

// ---- rewards (how long the score has stayed above GOOD or below BAD) and Change 2 (how long poor posture has lasted) ----
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const level = s => s < REWARD_S ? 0 : 0.35 + 0.65 * smoothstep(REWARD_S, FULL_S, s);
function updateRun(dt) {
  const p = app.pipeline, live = p?.liveSeen && p.live ? p.live.score * 100 : null;
  if (live == null) {   // out of view or paused: the reward timers freeze, and reset after a minute
    run.absent += dt;
    if (run.absent > 3) run.shown = null;
    if (run.absent > ABSENT_S) run.good = run.bad = 0;
  } else {
    run.absent = 0;
    run.slow = run.slow == null ? live : run.slow + (1 - Math.exp(-dt / 10)) * (live - run.slow);
    run.shown = run.shown == null ? live : run.shown + (1 - Math.exp(-dt / 1.5)) * (live - run.shown);
    if (run.slow >= GOOD) { run.good += dt; run.offGood = 0; } else if ((run.offGood += dt) > GRACE_S) run.good = 0;
    if (run.slow < BAD) { run.bad += dt; run.offBad = 0; } else if ((run.offBad += dt) > GRACE_S) run.bad = 0;
  }
  const rewards = session.on && session.mode === "active";
  const joy = rewards ? level(run.good) : 0, distress = rewards ? level(run.bad) : 0;
  if (session.on) {
    if ((joy > 0) !== (run.joy > 0)) logEvent(joy > 0 ? "good_run_reward_on" : "good_run_reward_off", { seconds: Math.round(run.good) });
    if ((distress > 0) !== (run.distress > 0)) logEvent(distress > 0 ? "poor_run_distress_on" : "poor_run_distress_off", { seconds: Math.round(run.bad) });
  }
  run.joy = joy; run.distress = distress;

  // Change 2: poor = the score (1.5 s average) below BAD. The timer freezes while paused, stretching or reaching, moving,
  // or settling back; under RESET_GOOD_S of good posture pauses it, RESET_GOOD_S resets it.
  // Moving (e.g. sitting up) freezes only the timer: the face and colour still recover as soon as the score is good.
  if (live != null && run.shown != null) {
    run.poorNow = run.shown < BAD;
    if (!["arms", "moving", "settling"].includes(p?.why)) {
      if (run.poorNow) { run.poor += dt; run.goodFor = 0; }
      else if ((run.goodFor += dt) >= RESET_GOOD_S) run.poor = 0;
    }
  }
  // Face, colour and wilt ease in from SUSTAIN_S to SUSTAIN_S + SUSTAIN_EASE_S; good posture brings them back in RECOVER_S.
  const want = run.poorNow ? smoothstep(SUSTAIN_S, SUSTAIN_S + SUSTAIN_EASE_S, run.poor) : 0;
  run.sustain = want >= run.sustain ? want : Math.max(want, run.sustain - dt / RECOVER_S);
  if (session.on && (run.sustain > 0) !== run.sustainOn) {
    run.sustainOn = run.sustain > 0;
    logEvent(run.sustainOn ? "sustained_poor_on" : "sustained_poor_off", { poorSeconds: Math.round(run.poor) });
  }
}

// ---- Change 3: movement breaks (detected in breaks.js) and reminders ----
function breakEvents(events) {
  for (const e of events) {
    if (e.type === "gap") logEvent("camera_gap", { seconds: +e.seconds.toFixed(1) });   // no frames: unknown, not a break
    else if (e.type === "start") {
      const last = sched.last;   // the latest reminder in this cycle: a prompted break
      const reminder = last ? { n: last.n, seconds: Math.round((performance.now() - last.at) / 1000) } : null, cycle = sched.cycle;
      if (sched.reminder) endReminder("break");
      logEvent("break_start", { signal: e.signal, reminder, cycle });
    } else if (e.type === "confirm") logEvent("break_confirmed", { rule: e.rule });
    else if (e.type === "end") {
      if (!e.rule) { logEvent("break_unconfirmed", { seconds: Math.round(e.seconds) }); continue; }
      logEvent("break_end", { seconds: Math.round(e.seconds), rule: e.rule });
      sched.praiseUntil = performance.now() + PRAISE_S * 1000;
      // A confirmed break restarts the reminder cycle (next reminder a full interval later) and the poor-posture timer.
      if (sched.n) sched.cycle++;
      Object.assign(sched, { n: 0, last: null, next: performance.now() + sched.intervalS * 1000 });
      Object.assign(run, { poor: 0, goodFor: 0, sustain: 0, poorNow: false });
    }
  }
}
function checkReminders() {
  if (!session.on || session.mode !== "active") return;   // passive sessions get no reminders
  const now = performance.now();
  if (sched.reminder && now - sched.reminder.at >= REMINDER_S * 1000) endReminder("timeout");
  if (!sched.reminder && !detector?.active && now >= sched.next) {
    const n = sched.n + 1;
    Object.assign(sched, { reminder: { n, at: now }, n, last: { n, at: now } });
    const w = pip ?? window;
    logEvent("break_reminder_start", { reminder: n, cycle: sched.cycle, intervalMin: sched.intervalS / 60, window: `${w.innerWidth}x${w.innerHeight}`, floating: !!pip });
    pip?.focus?.();
  }
}
// how: "timeout" (shown its minute) or "break" (a break started). Reminder 2 comes interval / 4 after reminder 1 ends,
// reminder 3 interval / 8 after reminder 2; after reminder 3 the cycle starts again, a full interval later.
function endReminder(how) {
  const r = sched.reminder, now = performance.now(), I = sched.intervalS * 1000;
  if (!r) return;
  logEvent("break_reminder_end", { reminder: r.n, cycle: sched.cycle, how, seconds: Math.round((now - r.at) / 1000) });
  sched.reminder = null;
  if (r.n === 1) sched.next = now + I / 4;
  else if (r.n === 2) sched.next = now + I / 8;
  else Object.assign(sched, { cycle: sched.cycle + 1, n: 0, last: null, next: now + I });
}

// ---- session ----
const sessionTime = () => (performance.now() - session.t0) / 1000;
// Everything recorded is also kept here (a few MB for a working day), for the dashboard summary.
function logEvent(name, extra = {}) {
  if (!session.on || !session.log) return;
  const t = sessionTime();
  session.log.events.push({ t, name, ...extra });
  session.rec.event(t, name, extra);
}
function saveSummary() {
  session.lastSummary = performance.now();
  return saveCompanionSummary(session.pid, session.file, summarizeCompanion(session.log, session.file)).catch(e => console.warn("summary not saved:", e.message));
}
const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
const intervalMin = () => INTERVAL_OVERRIDE ?? (STUDY2 ? 25 : Math.min(60, Math.max(15, Math.round(+$("breakMin").value || 25))));
// Study 2 groups: every new participant is active (from 5 December 2026). The participants who signed up while the
// groups alternated, P01 to P13, keep theirs (odd active, even passive), so a returning tester never changes group.
// Test numbers are active; ?mode=active|passive picks one for testing.
const ALTERNATED_UP_TO = 13;
const groupFor = number => {
  if (TEST) return ["active", "passive"].includes(q.get("mode")) ? q.get("mode") : "active";
  const n = parseInt(number.replace(/\D/g, ""), 10) || 0;
  return n <= ALTERNATED_UP_TO && n % 2 === 0 ? "passive" : "active";
};

async function startSession() {
  if (session.on) return;
  if (!app.baseline) { say("Calibrate first."); return status("Calibrate first.", true); }
  let pid, displayId = "", mode;
  if (!STUDY2) {
    pid = $("pid").value.trim();
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(pid)) return status("Enter a participant ID (letters, digits, - or _).", true);
    mode = chosenMode();
  }
  const floating = openFloat();   // first: Chrome only allows it straight after a click
  status("Checking study storage…");
  try {
    await checkStorage();
    if (STUDY2 && !s2.number) setNumber(await assignNumber(TEST));   // sign-up: the first session
  } catch (e) {
    if (/study key/.test(e.message)) $("studyKey").hidden = false;
    await floating;
    return status(`Can't start: ${e.message}.`, true);
  }
  if (STUDY2) { displayId = s2.number; pid = `s2-${displayId}`; mode = groupFor(displayId); }
  const every = intervalMin();
  Object.assign(session, { on: true, pid, displayId, mode, t0: performance.now(), file: `companion_${stamp()}_${mode}.jsonl` });
  session.rec = new Recorder(pid, session.file);
  const header = { participant: pid, displayId: displayId || undefined, study: STUDY2 ? 2 : undefined, test: TEST || undefined,
    page: "companion", mode, startedAt: new Date().toISOString(), readingChecks: true,
    breakEveryMin: every, reminderSeconds: REMINDER_S, breakScale: BREAK_SCALE, sustainSeconds: SUSTAIN_S,
    goodAbove: GOOD, poorBelow: BAD, rewardAfterS: REWARD_S,
    W: overlay.width, H: overlay.height, source: app.srcName, model: engine.model, baseline: app.baseline, settings: SETTINGS };
  session.log = { header, events: [], frames: [] };
  try {
    await session.rec.open(header);
  } catch (e) {
    session.on = false; await floating;
    return status(`Can't save study data (${e.message}).`, true);
  }
  detector = new BreakDetector(BREAK_SCALE);
  Object.assign(sched, { intervalS: every * 60, cycle: 1, n: 0, last: null, reminder: null, praiseUntil: 0, next: performance.now() + every * 60e3 });
  Object.assign(run, { good: 0, bad: 0, offGood: 0, offBad: 0, joy: 0, distress: 0, poor: 0, goodFor: 0, poorNow: false, sustain: 0, sustainOn: false });
  newPipeline();
  if (!STUDY2) { store("study.pid", pid); store("companion.breakMin", every); }
  logEvent("session_start", { mode });
  saveSummary();
  await floating;
  status(STUDY2 ? "Session running. EMA floats above your other windows." : `Session running · ${mode} · saving to ${pid}/${session.file}`);
  controls();
}
async function endSession() {
  if (!session.on) return;
  if (sched.reminder) endReminder("session_end");
  logEvent("session_end");
  session.on = false;
  sched.reminder = null; sched.next = Infinity;
  run.joy = run.distress = 0;
  controls();
  status("Saving…");
  try {
    await session.rec.close();
    await saveSummary();
    status(STUDY2 ? "Session saved. Thank you!" : `Session saved: ${session.pid}/${session.file}`);
  } catch (e) { status(`Saving failed: ${e.message}`, true); }
  detector = null;
  if (STUDY2) { session.file = ""; await loadProgress(); }
  else closeFloat();
}
const toggleSession = () => session.on ? (STUDY2 || confirm("End this session?")) && endSession() : startSession();

function controls() {
  for (const el of [$("pid"), $("breakMin"), $("modeActive"), $("modePassive")]) el.disabled = session.on;
  $("breakField").hidden = chosenMode() === "passive";
  $("startBtn").textContent = app.cameraOn ? "Camera off" : "Start camera";
  $("startBtn").disabled = !engine.ready;
  $("calBtn").disabled = !app.cameraOn || !!app.calib;
  $("sessionBtn").disabled = !session.on && (!app.baseline || !engine.ready);
  $("sessionBtn").textContent = session.on ? "End session" : "Start session";
  // The next step stands out.
  const next = !app.cameraOn ? "startBtn" : !app.baseline ? "calBtn" : !session.on ? "sessionBtn" : null;
  for (const id of ["startBtn", "calBtn", "sessionBtn"]) $(id).classList.toggle("next", id === next);
  const reopen = $("reopen");
  if (reopen) reopen.hidden = !session.on || !("documentPictureInPicture" in window);
}

// ---- Study 2: participant number, progress toward 2 h, the questionnaire ----
function setNumber(n) {
  s2.number = n;
  store(NUMBER_KEY, n);
  try { s2.popup = JSON.parse(store(`s2.popup.${n}`) || "{}"); } catch { s2.popup = {}; }
  showIdentity();
}
function showIdentity() {
  $("chip").hidden = !s2.number;
  $("chip").textContent = s2.number ? `PARTICIPANT ${s2.number}` : "";
  $("haveNumber").hidden = !!s2.number;
  $("goalNumber").textContent = s2.number ? `Your participant number is ${s2.number}.` : "";
  under.querySelector(".gn").textContent = s2.number ? `Your participant number is ${s2.number}.` : "";
  renderProgress();
}
async function haveNumber(e) {
  e.preventDefault();
  const typed = (prompt(TEST ? "Your test number (e.g. test3):" : "Your participant number (e.g. P07):") || "").trim();
  if (!typed) return;
  const n = TEST ? typed.toLowerCase() : typed.toUpperCase();
  if (!(TEST ? /^test\d+$/ : /^P\d{2,}$/).test(n)) return status(TEST ? "Test numbers look like test3." : "Participant numbers look like P07.", true);
  const files = await listFiles(`s2-${n}`);
  if (!files.length && !confirm(`We couldn't find any sessions for ${n}. Use ${n} anyway?`)) return;
  setNumber(n);
  status(`Welcome back, ${n}.`);
  loadProgress();
}
// Use so far: every saved session's time with the camera on and someone in view, plus this session's.
async function loadProgress() {
  if (!STUDY2 || !s2.number) return renderProgress();
  const pid = `s2-${s2.number}`, current = session.on ? companionSummaryFile(session.file) : null;
  const files = (await listFiles(pid)).filter(f => /^companion_.*\.summary\.json$/.test(f.name) && f.name !== current);
  const sums = await Promise.all(files.map(f => loadJson(pid, f.name).catch(() => null)));
  s2.serverUse = sums.reduce((a, s) => a + (s?.useSeconds || 0), 0);
  renderProgress();
}
const useSeconds = () => s2.serverUse + (session.on && session.log ? session.log.frames.filter(r => r.present === 1).length : 0);
function renderProgress() {
  if (!STUDY2) return;
  const use = useSeconds(), h = Math.min(use, GOAL_S) / 3600;
  $("progressText").textContent = `${h < 1 ? `${Math.floor(use / 60)} min` : `${(Math.floor(h * 10) / 10).toString()} h`} of 2 h`;
  $("progressBar").querySelector("i").style.width = `${Math.min(100, use / GOAL_S * 100)}%`;
  $("progressBar").setAttribute("aria-valuenow", Math.round(Math.min(use, GOAL_S) / 60));
  const url = FORM + encodeURIComponent(s2.number || "");
  $("questionnaireLink").href = url;
  $("questionnaireLink").hidden = !(s2.popup.shownAt && s2.popup.closedAt);
}
const goalShowing = () => STUDY2 && !!s2.popup.shownAt && !s2.popup.closedAt;
// Shown once 2 h is reached, or from 7 December 2026 for everyone; it stays until closed.
function checkGoal() {
  if (!STUDY2 || !s2.number) return;
  const reached = useSeconds() >= GOAL_S;
  let changed = false;
  if (reached && !s2.popup.goalReachedAt) { s2.popup.goalReachedAt = new Date().toISOString(); logEvent("goal_reached"); changed = true; }
  if (!s2.popup.shownAt && (reached || new Date() >= FALLBACK_DATE)) {
    Object.assign(s2.popup, { shownAt: new Date().toISOString(), reason: reached ? "goal" : "date" });
    logEvent("questionnaire_popup_shown", { reason: s2.popup.reason });
    changed = true;
  }
  if (changed) savePopup();
  const title = s2.popup.reason === "date" ? "Thank you for taking part!" : "You've reached 2 hours. Thank you!";
  $("goalTitle").textContent = title;
  under.querySelector(".gt").textContent = s2.popup.reason === "date" ? "Thank you for taking part!" : "2 hours reached. Thank you!";
  $("goalModal").hidden = !goalShowing();
}
function savePopup() {
  store(`s2.popup.${s2.number}`, JSON.stringify(s2.popup));
  saveJson(`s2-${s2.number}`, "study2.json", { participant: `s2-${s2.number}`, number: s2.number, test: TEST, ...s2.popup, updatedAt: new Date().toISOString() })
    .catch(e => console.warn("study2.json not saved:", e.message));
  renderProgress();
}
function openQuestionnaire() {
  window.open(FORM + encodeURIComponent(s2.number || ""), "_blank", "noopener");
  if (!s2.popup.openedAt) s2.popup.openedAt = new Date().toISOString();
  logEvent("questionnaire_opened");
  savePopup();
}
function closeGoal() {
  s2.popup.closedAt = new Date().toISOString();
  logEvent("questionnaire_popup_closed");
  savePopup();
  $("goalModal").hidden = true;
}

// Inference, rewards, breaks and reminders run off a worker's timer: a background tab's own timers slow to once a minute.
const ticker = new Worker(URL.createObjectURL(new Blob(["setInterval(() => postMessage(0), 33)"], { type: "text/javascript" })));
let lastSlow = 0;
ticker.onmessage = () => {
  const now = performance.now();
  if (app.source && engine.ready && now - lastInfer >= 1000 / INFER_HZ - 5) infer();
  checkReminders();
  if (session.on && now - session.lastSummary >= 60e3) saveSummary();
  if (now - lastSlow >= 1000) { lastSlow = now; checkGoal(); renderProgress(); }
};

// ---- storage: Cloudflare by default (the hosted site's own API; from this Mac, the hosted one), or data/ via serve.py ----
const local = LOCAL && q.get("save") === "local";
$("studyKey").value = store("study.key") || "";   // the same key the full app saved in this browser
const applyStorage = () => setStorage(local ? "local" : "cloud", $("studyKey").value.trim(), LOCAL && !local ? "https://posture-buddy.pages.dev" : "");
$("studyKey").onchange = () => { store("study.key", $("studyKey").value.trim()); applyStorage(); };
applyStorage();

// ---- wiring ----
for (const id of ["settings", "fullApp"]) $(id).hidden = STUDY2;
for (const id of ["breaksCard", "about", "privacy"]) $(id).hidden = !STUDY2;
$("pid").value = store("study.pid") || "";
$("breakMin").value = Math.min(60, Math.max(15, +(store("companion.breakMin") ?? 25) || 25));
for (const el of [$("modeActive"), $("modePassive")]) el.onchange = controls;
$("startBtn").onclick = () => (app.cameraOn ? stopCamera() : setSource("webcam"));
$("calBtn").onclick = calibrate;
$("sessionBtn").onclick = () => toggleSession();
$("haveNumber").onclick = haveNumber;
$("goalOpen").onclick = openQuestionnaire;
$("goalClose").onclick = closeGoal;
addEventListener("beforeunload", e => { if (session.on) { e.preventDefault(); e.returnValue = ""; } });
addEventListener("pagehide", () => pip?.close());
if (STUDY2) { const n = store(NUMBER_KEY); if (n) setNumber(n); else showIdentity(); loadProgress(); }
showHome();

status("Loading pose model…");
await engine.load("lite");
status("Press Start camera.");
controls();
if (q.get("src")) { await setSource(q.get("src")); if (q.has("autocal")) calibrate(); }
