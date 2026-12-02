// Movement-break detection (the companion page): when someone actually takes a movement break, from the posture
// pipeline's per-frame flags (pipeline.js why / reading / motion) and the live posture's raw dimensions (liveDims).
//
// A break STARTS when a break signal (out of view, stood up, moving, stretching) has lasted startS. It is CONFIRMED,
// and counted, when one of the rules below is met while it lasts. It ENDS after endS of a reliable seated reading; a
// break that ends without a rule met is unconfirmed and not counted. Only time with camera frames counts: a gap with
// none (lid closed, laptop asleep, camera off) is unknown, neither a break nor sitting.
//
//   out_of_view     nobody in view for outS, continuously
//   stood_up        head and shoulders gone or above the top edge while the hips show, for stoodS, continuously
//   moving          flagged as moving quickly in at least movingShare of the last windowS (a share, so a pause doesn't
//                   break it)
//   stretch_arms    arms overhead or out to the side for armsS in total within windowS
//   stretch_seated  seatedCount neck tilts, side bends or shoulder shrugs within windowS, each beyond seatedFactor x the
//                   "fully poor" value in TOLERANCE (posture.js); a head roll beyond neckRollDeg is a neck tilt too
//   mixed           at least mixedShare of the last windowS out of view, standing, moving or stretching, in any mix.
//                   The fallback: a break that meets it is counted as mixed only if no rule above is met by its end.
//
// Every rule is set so a 30-second break counts. All values are starting values, to tune in a pilot.
import { TOLERANCE } from "./posture.js";

export const BREAK_SETTINGS = {
  startS: 5, startShare: 0.8,   // a break signal for this share of the last startS starts a break
  endS: 10,                     // a reliable seated reading this long ends it
  windowS: 30,                  // the window the share and count rules look at
  outS: 30, stoodS: 30, movingShare: 0.6, armsS: 10,
  seatedCount: 3, seatedFactor: 1.5, neckRollDeg: 25,
  mixedShare: 0.7,
  gapS: 2,                      // frames further apart than this: the time between is unknown
  maxStepS: 0.5,                // one frame counts for at most this long
};
// For testing, ?breakscale=0.2 shortens every duration (shares and counts stay).
const DURATIONS = ["startS", "endS", "windowS", "outS", "stoodS", "armsS"];
export const BREAK_SIGNALS = ["out_of_view", "stood_up", "moving", "stretch_arms", "stretch_seated", "mixed"];

export class BreakDetector {
  constructor(scale = 1, settings = {}) {
    this.cfg = { ...BREAK_SETTINGS, ...settings };
    for (const k of DURATIONS) this.cfg[k] *= scale;
    this.samples = [];          // {t, dt, sig, seated} over the last windowS
    this.lastT = null;
    this.break = null;          // {start, signal, rule, seatedSince}
    this.outRun = 0; this.stoodRun = 0; this.seatedRun = 0;
    this.over = {};             // which seated-stretch movements are past their threshold now
  }
  get active() { return !!this.break; }
  get confirmed() { return !!this.break?.rule; }

  // One camera frame at time t (s). f: {why, reading, motion, dims} from the pipeline (why, reading, motion, liveDims).
  // Returns what happened, in order: {type: "gap", seconds} (no frames: unknown), {type: "start", signal},
  // {type: "confirm", rule}, {type: "end", seconds, rule} (rule null: unconfirmed).
  push(t, f) {
    const c = this.cfg, out = [];
    let dt = 0;
    if (this.lastT != null) {
      const gap = t - this.lastT;
      if (gap > c.gapS) out.push({ type: "gap", seconds: gap });
      else dt = Math.min(Math.max(gap, 0), c.maxStepS);
    }
    this.lastT = t;
    const sig = f.why === "absent" ? "out" : f.reading === "stood_up" ? "stood" : f.motion === "moving" ? "moving" : f.motion === "arms" ? "arms" : null;
    const seated = this.#seatedEvent(f.dims);
    this.samples.push({ t, dt, sig, seated });
    while (this.samples.length && this.samples[0].t <= t - c.windowS) this.samples.shift();
    this.outRun = sig === "out" ? this.outRun + dt : 0;
    this.stoodRun = sig === "stood" ? this.stoodRun + dt : 0;

    const seatedCount = this.samples.filter(s => s.seated).length;
    if (!this.break) {
      const recent = this.samples.filter(s => s.t > t - c.startS), covered = recent.reduce((a, s) => a + s.dt, 0);
      const on = recent.filter(s => s.sig).reduce((a, s) => a + s.dt, 0);
      if (covered >= 0.9 * c.startS && on >= c.startShare * covered) {
        this.break = { start: t - c.startS, signal: majority(recent), rule: null };
        out.push({ type: "start", signal: this.break.signal });
      } else if (seatedCount >= c.seatedCount) {
        this.break = { start: this.samples.find(s => s.seated).t, signal: "stretch_seated", rule: null };
        out.push({ type: "start", signal: "stretch_seated" });
      }
      if (this.break) this.seatedRun = 0;
    }
    if (this.break && !this.break.rule) {
      const rule = this.#rule(seatedCount);
      if (rule) { this.break.rule = rule; out.push({ type: "confirm", rule }); }
      else if (this.#mixed()) this.break.mixed = true;
    }
    if (this.break) {
      // Back: a reliable seated reading (in view, scorable, not moving or stretching) for endS.
      const back = !f.reading && f.why !== "absent" && !f.motion;
      this.seatedRun = back ? this.seatedRun + dt : 0;
      if (this.seatedRun >= c.endS) {
        if (!this.break.rule && this.break.mixed) { this.break.rule = "mixed"; out.push({ type: "confirm", rule: "mixed" }); }
        out.push({ type: "end", seconds: Math.max(0, t - this.seatedRun - this.break.start), rule: this.break.rule });
        this.break = null; this.seatedRun = 0;
        this.samples = [];   // a new break needs new signals
      }
    }
    return out;
  }

  // The first specific rule met over the window, or null.
  #rule(seatedCount) {
    const c = this.cfg, s = this.samples, covered = s.reduce((a, x) => a + x.dt, 0);
    const time = sig => s.filter(x => sig(x.sig)).reduce((a, x) => a + x.dt, 0);
    const full = covered >= 0.9 * c.windowS;
    if (this.outRun >= c.outS) return "out_of_view";
    if (this.stoodRun >= c.stoodS) return "stood_up";
    if (full && time(g => g === "moving") >= c.movingShare * covered) return "moving";
    if (time(g => g === "arms") >= c.armsS) return "stretch_arms";
    if (seatedCount >= c.seatedCount) return "stretch_seated";
    return null;
  }
  #mixed() {
    const c = this.cfg, s = this.samples, covered = s.reduce((a, x) => a + x.dt, 0);
    return covered >= 0.9 * c.windowS && s.filter(x => x.sig).reduce((a, x) => a + x.dt, 0) >= c.mixedShare * covered;
  }

  // A neck tilt, side bend or shoulder shrug just went past its threshold (counted once until it comes back).
  #seatedEvent(d) {
    if (!d) return false;
    const k = this.cfg.seatedFactor;
    const now = {
      neck: Math.abs(d.headRoll) > this.cfg.neckRollDeg || d.head > k * TOLERANCE.head[1],
      side: Math.abs(d.lateral) > k * TOLERANCE.lateral[1],
      shrug: Math.max(d.elevL, d.elevR) > k * TOLERANCE.elevation[1],
    };
    let event = false;
    for (const [key, over] of Object.entries(now)) { if (over && !this.over[key]) event = true; this.over[key] = over; }
    return event;
  }
}

const NAMES = { out: "out_of_view", stood: "stood_up", moving: "moving", arms: "stretch_arms" };
function majority(samples) {
  const time = {};
  for (const s of samples) if (s.sig) time[s.sig] = (time[s.sig] || 0) + s.dt;
  const best = Object.entries(time).sort((a, b) => b[1] - a[1])[0]?.[0];
  return NAMES[best] || "mixed";
}
