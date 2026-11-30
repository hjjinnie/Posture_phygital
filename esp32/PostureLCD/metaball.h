// PostureLCD: the liquid and the particle metaball (src/ema.js), drawn flat from the front.
// The form is the app's: the core, today's metaballs (one per 20 min in view, gathering into the form or scattering
// with ear-shoulder-hip, slowly), shoulder droplets budding off the top, and the posture deformations (lean and pour,
// crown slide, stretch, forward-head pinch). Its outline is worked out as a 2D distance field on a coarse grid. Framing,
// motion and the day model are ported as they are; the slow camera sway turns the metaballs and droplets around it.
// Liquid: clear water with ink inside: thin edges in colour 1 through 2 and the blend to the core colour where it is
// thick, drifting clouds of ink, a faint reflection, a bright rim and highlight, a glow outside; poor health ripples the
// outline and turns it murky. Particle: a blurred glowing orb with the three colours as a moving gradient; poor health
// widens the blur, thins the outer layer and sprays loose sand off the rim.
#pragma once
#include "common.h"

namespace meta {
static constexpr float BALL_SECONDS = 20 * 60;
static constexpr int MAX_PER_DAY = 24, MAX_BALLS = 2 * MAX_PER_DAY, MAXP = 1 + 3 * MAX_BALLS + 6;   // (a new day: yesterday's shrink away)
static constexpr float R_MAX = 0.72f, MAX_TILT = 50 * DEG, SHEAR = 0.7f, SAND_ROOM = 0.5f;
static constexpr float FIT = 0.94f, FIT_OUT = 0.8f, FIT_IN = 4.0f;
static float R_UNIT, SLIDE, DIST0;
static const int DSIDE[6] = {1, 1, -1, -1, 0, 0};                         // droplets: side (screen right = 1)
static const float DTH[6] = {0.15f, 0.5f, 0.15f, 0.5f, 0.12f, 0.45f};      // and the tension at which each buds
static const V3 KEY = {-0.4f / 1.0897f, 0.9f / 1.0897f, 0.5f / 1.0897f};    // the highlight's light

struct Slot { float x, y, z, dist, rate, phase; };
static Slot SLOTS[24];
struct Ball { Slot s; float g, gv, grow; bool leaving; };   // g: 1 = gathered into the form, 0 = scattered
static Ball balls[MAX_BALLS];
static int nBalls = 0, todayN = 0, seenDay = 1;   // all of them, today's, and the day they belong to
static bool grain = false;   // which surface

enum { TRUNK, RECLINE, HEAD, SHOULDER, TILT, PROT, ELEVL, ELEVR, ROLL, STILT, WILT, DEEP, AWAY, NCH };
static float times[NCH], sm[NCH];
static Glide mo[NCH];
static float stackF = 0, stackT = 0;
static V3 DIRS[26];

static float toScore(float sev) { return roundf(100 * (1 - clampf(sev, 0, 1))); }
static float sevOf(float score) { return clampf((100 - score) / 100, 0, 1); }
static float stackRaw() { return sevOf(toScore(0.5f * fabsf(P.trunk) + 0.7f * P.head)); }   // ear-shoulder-hip (toEma)
// posture -> each channel's target (as rawDev for the metaballs: the raw parameters, as the jello blob uses them)
static void raw(float *r) {
  r[TRUNK] = clampf(P.trunk, 0, 1); r[RECLINE] = clampf(-P.trunk, 0, 1); r[HEAD] = clampf(P.head, 0, 1);
  r[SHOULDER] = sevOf(toScore(fmaxf(P.protraction, (P.elevL + P.elevR) / 2)));
  r[TILT] = clampf(fabsf(P.lateral), 0, 1) * MAX_TILT * clampf(clampf(P.lateral, -1, 1) / 0.15f, -1, 1);
  r[PROT] = clampf(P.protraction, 0, 1); r[ELEVL] = clampf(P.elevL, 0, 1); r[ELEVR] = clampf(P.elevR, 0, 1);
  r[ROLL] = clampf(P.headRoll, -35, 35) * DEG; r[STILT] = clampf(P.shoulderTilt, -20, 20) * DEG;
  r[WILT] = 1 - ss(0.25f, 0.78f, P.wellbeing); r[DEEP] = 1 - ss(0, 0.3f, P.wellbeing); r[AWAY] = present ? 0 : 1;
}

static void init() {
  R_UNIT = R_MAX / cbrtf(7 * MAX_PER_DAY + 1);
  SLIDE = 0.9f * sinf(35 * DEG) + 0.6f * sinf(20 * DEG);
  DIST0 = sqrtf(5.0f * 5.0f + 0.8f * 0.8f);
  // 24 scatter slots, evenly spread on a sphere, ordered so consecutive balls land apart
  const int n = 24; const double ga = M_PI * (3 - sqrt(5.0)); uint64_t x = 11;
  auto rp = [&]() { x = (x * 16807) % 2147483647; return (double)x / 2147483647; };
  Slot pts[24];
  for (int i = 0; i < n; i++) {
    const double y = 1 - (i + 0.5) / n * 2, r = sqrt(1 - y * y), th = ga * i;
    pts[i].x = cos(th) * r; pts[i].y = y; pts[i].z = sin(th) * r;
    pts[i].dist = 0.28 + 0.32 * rp(); pts[i].rate = 0.8 + 0.4 * rp(); pts[i].phase = rp() * 6.283;
  }
  for (int i = 0; i < n; i++) SLOTS[i] = pts[(i * 7) % n];
  const float base[NCH] = {18, 18, 22, 22, 18, 22, 30, 30, 22, 22, 2, 2, 6};
  for (int k = 0; k < NCH; k++) times[k] = KT(base[k]) * (k >= WILT ? 1 : 1.2f);   // posture 1.2x slower than the blob
  int m = 0;
  for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) if (a || b || c) DIRS[m++] = norm(V3{(float)a, (float)b, (float)c});
}

static float fitFocal = -1, fitYw = 0;
static int envKey = -1, envN = -1;
// Shown (again): today's metaballs so far are already in place; the frame is fitted afresh.
static void enter(bool isGrain) {
  grain = isGrain;
  const float s = stackRaw();
  stackF = stackT = s;
  nBalls = todayN = 0; seenDay = dayNo;
  while (todayN < min(ballsToday, MAX_PER_DAY)) { balls[nBalls++] = {SLOTS[todayN % 24], 1 - s, 0, 1, false}; todayN++; }
  for (auto &g : mo) g = Glide();
  fitFocal = -1; envKey = -1;
}

// ---- the form's size and droplets (as src/ema.js) ----
static float dropSize(int i, float det, float dR) {
  return dR * (0.7f + 0.3f * det) * ss(0, 0.5f, det) * (i % 2 ? 0.8f : 1) * (DSIDE[i] ? 1 : 0.85f);
}
static V3 dropPos(int i, float det, float R, float top, float wid) {
  const float side = DSIDE[i], alt = i % 2 ? 1 : -1;
  return {(side ? side * R * 0.45f + alt * 0.12f * R : alt * 0.5f * R) * wid,
          top - R * 0.5f + det * (R * 0.85f + 0.13f + (i % 2 ? 0.05f : 0)),
          (side ? alt * 0.12f * R : R * 0.2f) * wid};
}
// Forward head: how much taller the pinched form gets to keep its volume.
static float pinchComp(float head, float R, float stU, float stD) {
  if (head < 1e-3f) return 1;
  const float band0 = 0.3f + 0.03f / fmaxf(R, 1e-3f), u00 = 0.5f * (stU - stD) / (stU > stD ? stU : stD);
  float L = 1;
  for (int it = 0; it < 4; it++) {
    const float band = band0 / L, u0 = u00 / L; float a = 0, b = 0;
    for (int i = 0; i < 64; i++) {
      const float u = -1 + (i + 0.5f) / 32, w = 1 - u * u, e = (u - u0) / band, p = 1 - 0.6f * head * expf(-e * e);
      a += w * p * p; b += w;
    }
    L = b / a;
  }
  return L;
}

// ---- framing: the envelope of the shapes this volume takes at every posture (as frameEnvelope / shapeBounds) ----
struct BPart { float x, y, z, r; bool out; };
struct Bounds { float top, bottom, halfX; };
static void shapeBounds(const BPart *parts, int n, float R, float trunk, float comp, float tilt, float slide, float cy, Bounds &out, float extra) {
  const float stU = 1 + fmaxf(trunk, 0), stD = 1 + fmaxf(-trunk, 0), nar = 1 / sqrtf(0.5f * (stU + stD));
  const float fa = tilt * 0.35f, ca = cosf(fa), sa = sinf(fa), shk = SHEAR * tanf(tilt);
  const float pad = R_UNIT * 1.8f / 3 + 0.035f * R + 0.01f + (grain ? 1.2f * (0.07f * fmaxf(R * 3, 0.15f) + 0.012f) : 0) + extra;
  for (int p = 0; p < n; p++) for (const V3 &d : DIRS) {
    const BPart &q = parts[p];
    float x = q.x + d.x * q.r, y = q.y + d.y * q.r, z = q.z + d.z * q.r;
    if (!q.out) { x *= nar; z *= nar; y *= comp; y *= y > 0 ? stU : stD; }
    const float hb = ss(-0.3f * R, 1.2f * R, y);
    x -= slide * R * hb * hb;
    x += shk * y;
    const float wx = ca * x + sa * y, wy = -sa * x + ca * y + cy;
    out.halfX = fmaxf(out.halfX, sqrtf(wx * wx + z * z) + pad);
    out.top = fmaxf(out.top, wy + pad); out.bottom = fminf(out.bottom, wy - pad);
  }
}
static const float POSES[15][5] = {{0, 0, 0, 0, 0}, {1, 0, 0, 0, 0}, {-1, 0, 0, 0, 0}, {0, 1, 0, 0, 0}, {1, 1, 0, 0, 0}, {-1, 1, 0, 0, 0},
  {0, 0, 1, 0, 0}, {0, 0, -1, 0, 0}, {0, 0, 0, 1, 0}, {1, 0, 0, 1, 0}, {-1, 0, 0, 1, 0}, {1, 1, 0, 1, 0},
  {0, 0, 0, 0, 1}, {0, 0, 0, 1, 1}, {1, 1, 0, 0, 1}};   // [trunk, head, side balance, droplet tension, poor health]
static Bounds envB;
static Bounds frameEnvelope(float total) {
  const int key = iround(total * 50);   // (recomputed when the volume has grown a little)
  static int wait = 0;
  if (key == envKey && nBalls == envN) return envB;
  if (envKey >= 0 && ++wait < 6) return envB;   // still changing (metaballs growing in or shrinking away): every 6th frame
  wait = 0;                                     // is plenty, as the framing eases after it
  const float Rt = R_UNIT * cbrtf(total), dR = fmaxf(R_UNIT * 0.3f, Rt * 0.14f);
  Bounds out = {-1e9f, 1e9f, 0};
  static BPart parts[MAXP];
  for (const auto &ps : POSES) for (int gathered = 1; gathered >= 0; gathered--) {
    const float trunk = ps[0], head = ps[1], lat = ps[2], tens = ps[3], wilt = ps[4];
    float dets[6], dropVol = 0;
    for (int i = 0; i < 6; i++) {
      dets[i] = ss(DTH[i], DTH[i] + 0.3f, clampf(tens + 0.3f * wilt, 0, 1));
      if (dets[i] >= 0.001f) { const float s = dropSize(i, dets[i], dR) / R_UNIT; dropVol += s * s * s; }
    }
    float core = 1;
    if (gathered) for (int i = 0; i < nBalls; i++) core += ss(0, 1, balls[i].grow);
    const float R = R_UNIT * cbrtf(fmaxf(core - dropVol, 0.5f * core));
    const float stU = 1 + fmaxf(trunk, 0), stD = 1 + fmaxf(-trunk, 0), comp = pinchComp(head, R, stU, stD);
    int n = 0; parts[n++] = {0, 0, 0, R, false};
    if (!gathered) for (int i = 0; i < nBalls; i++) {
      const Ball &b = balls[i]; const float r = R_UNIT * ss(0, 1, b.grow);
      if (r < 1e-4f) continue;
      const float far = R + R_UNIT + b.s.dist * Rt / R_MAX, h = sqrtf(b.s.x * b.s.x + b.s.z * b.s.z) * far;
      const float y = fmaxf(b.s.y * far * 0.8f, r - Rt * 1.4f + 0.02f);
      parts[n++] = {h, y, 0, r, true}; parts[n++] = {-h, y, 0, r, true}; parts[n++] = {0, y, h, r, true};
    }
    const float nar = 1 / sqrtf(0.5f * (stU + stD));
    for (int i = 0; i < 6; i++) if (dets[i] >= 0.001f) {
      const V3 p = dropPos(i, dets[i], R, R * comp * stU, nar);
      parts[n++] = {p.x, p.y + 0.015f, p.z, dropSize(i, dets[i], dR), true};
    }
    const float cyE = Rt * 1.4f - 0.3f * Rt * wilt, sand = grain ? SAND_ROOM * Rt * wilt : 0;
    if (lat) { shapeBounds(parts, n, R, trunk, comp, lat * MAX_TILT, SLIDE, cyE, out, sand); shapeBounds(parts, n, R, trunk, comp, lat * MAX_TILT, -SLIDE, cyE, out, sand); }
    else shapeBounds(parts, n, R, trunk, comp, 0, 0, cyE, out, sand);
  }
  envB = out; envKey = key; envN = nBalls;
  return out;
}

// ---- this frame's form ----
struct Part { float sx, y, r, k; };   // a metaball or droplet as seen: across, height (around the form's centre), size, blend
static Part parts[MAX_BALLS + 6];
static int nParts = 0;
static float Rc, Rtot, cy, stU, stD, nar, comp, shk, faC, faS, slideK, uSTilt, yMid, band, dScale;
static float scale, camA, boxHalfX, boxTop, boxBottom, gw, gwPx, wBlur;
static Col tint, body[4], gridGlow;
static float tintAmt, frost, bright;
static V3 gDir;   // the particle's colour gradient direction this frame

static void layout(float t, float dt) {
  float absorbed = 0, total = 1;
  for (int i = 0; i < nBalls; i++) { const float gr = ss(0, 1, balls[i].grow); absorbed += ss(0.8f, 1, balls[i].g) * gr; total += gr; }
  Rtot = R_UNIT * cbrtf(total);
  const float coreVol0 = 1 + absorbed, Rc0 = R_UNIT * cbrtf(coreVol0);
  // shoulder droplets (sized first: their volume is taken from the core); mirror-style: left shoulder -> screen right
  const float wiltT = 0.3f * ss(0.5f, 1, sm[WILT]);
  const float tR = clampf(sm[ELEVL] + wiltT, 0, 1), tL = clampf(sm[ELEVR] + wiltT, 0, 1), tC = clampf(sm[PROT] + wiltT, 0, 1);
  const float tens[6] = {tR, tR, tL, tL, tC, tC};
  const float dropR = fmaxf(R_UNIT * 0.3f, Rc0 * 0.14f);
  float dets[6], dropVol = 0;
  for (int i = 0; i < 6; i++) {
    dets[i] = ss(DTH[i], DTH[i] + 0.3f, tens[i]);
    if (dets[i] >= 0.001f) { const float s = dropSize(i, dets[i], dropR) / R_UNIT; dropVol += s * s * s; }
  }
  Rc = R_UNIT * cbrtf(fmaxf(coreVol0 - dropVol, 0.5f * coreVol0)) * (1 + 0.008f * sinf(t * 0.3f));
  cy = Rtot * 1.4f - 0.3f * Rtot * sm[WILT];   // poor health sinks it
  stU = 1 + sm[TRUNK]; stD = 1 + sm[RECLINE]; nar = 1 / sqrtf(0.5f * (stU + stD));
  comp = pinchComp(sm[HEAD], Rc, stU, stD);
  camA = sinf(t * 0.05f) * 0.5f;   // the slow sway
  const float ca = cosf(camA), sa = sinf(camA), kBall = R_UNIT * 1.8f;
  static BPart now[MAXP]; int nNow = 0;
  now[nNow++] = {0, 0, 0, Rc, false};
  nParts = 0;
  for (int i = 0; i < nBalls; i++) {
    const Ball &b = balls[i];
    const float ab = ss(0.8f, 1, b.g), r = R_UNIT * cbrtf(fmaxf(0, 1 - ab)) * ss(0, 1, b.grow);
    const float far = Rc + R_UNIT + b.s.dist * Rtot / R_MAX, near = Rc * 0.55f;   // scatter scales with the form
    float d = far + (near - far) * ss(0, 0.95f, b.g);
    d *= 1 + 0.015f * sinf(t * 0.3f + b.s.phase) * (1 - b.g);
    const float ang = b.s.phase + t * 0.025f * (1 - b.g);
    const float px = (b.s.x * cosf(ang) - b.s.z * sinf(ang)) * d, pz = (b.s.x * sinf(ang) + b.s.z * cosf(ang)) * d;
    const float py = fmaxf(b.s.y * d * 0.8f, r - cy + 0.02f);
    if (r < 0.0005f) continue;
    parts[nParts++] = {px * ca - pz * sa, py, r, fminf(kBall, 3 * r)};
    const float h = sqrtf(px * px + pz * pz);
    now[nNow++] = {h, py, 0, r, true}; now[nNow++] = {-h, py, 0, r, true};
  }
  for (int i = 0; i < 6; i++) {
    if (dets[i] < 0.001f) continue;
    const V3 p = dropPos(i, dets[i], Rc, Rc * comp * stU, comp * nar);
    const float py = p.y + 0.015f * dets[i] * sinf(t * (0.5f + 0.11f * i) + i * 1.7f), r = dropSize(i, dets[i], dropR);
    parts[nParts++] = {p.x * ca - p.z * sa, py, r, fminf(kBall, 3 * r)};
    const float h = sqrtf(p.x * p.x + p.z * p.z);
    now[nNow++] = {h, py, 0, r, true}; now[nNow++] = {-h, py, 0, r, true};
  }
  // the deformations (as map())
  const float tilt = sm[TILT];
  faC = cosf(tilt * 0.35f); faS = sinf(tilt * 0.35f); shk = SHEAR * tanf(tilt);
  uSTilt = -sm[STILT];
  slideK = (sinf(-sm[ROLL]) * 0.9f + sinf(uSTilt) * 0.6f) * Rc;
  yMid = 0.5f * Rc * (stU - stD); band = (0.3f * Rc + 0.03f) * 0.5f * (stU + stD);
  dScale = 0.9f / sqrtf(1 + shk * shk);
  // the shape as it is now (also the part of the screen worth working out)
  Bounds cur = {-1e9f, 1e9f, 0};
  shapeBounds(now, nNow, Rc, sm[TRUNK] - sm[RECLINE], comp, tilt, -(sinf(sm[ROLL]) * 0.9f + sinf(sm[STILT]) * 0.6f), cy, cur,
              grain ? SAND_ROOM * Rtot * sm[WILT] : 0);
  boxHalfX = cur.halfX; boxTop = cur.top; boxBottom = cur.bottom;
  // framing (the LCD's own; the app aims at the envelope's middle instead): the form at rest sits in the middle of the
  // screen, SIZE times bigger than the envelope's zoom would make it (the envelope changes only as desk time adds
  // volume, so the form keeps its size as metaballs are added; SIZE makes it about 0.8 times the jello blob's size, as
  // in the app). The frame widens quickly only while the shape as it is now would reach past the screen (metaballs
  // scattered or drifting in), and settles back slowly.
  const Bounds env = frameEnvelope(total);
  const float mid = Rtot * 1.4f;   // the form's centre at rest (poor health still sinks it a little, as in the app)
  const float SIZE = grain ? 1.4f : 1.7f;   // (the particle's soft blur already makes it look bigger)
  auto fitFor = [&](float hx, float above, float below) {   // the zoom that fits these extents around the middle
    const float persp = DIST0 / fmaxf(DIST0 - hx, 1);
    return FIT * DIST0 / fmaxf(fmaxf(hx * persp / ((float)W / H), fmaxf(above, below) * persp), 0.05f);
  };
  const float want = fminf(SIZE * fitFor(env.halfX, (env.top - env.bottom) / 2, 0), fitFor(cur.halfX, cur.top - mid, mid - cur.bottom));
  const float tau = fitFocal > 0 && want < fitFocal ? FIT_OUT : FIT_IN, k = fitFocal < 0 ? 1 : 1 - expf(-fminf(0.2f, dt) / tau);
  fitFocal = fitFocal < 0 ? want : fitFocal + (want - fitFocal) * k;
  fitYw += (mid - fitYw) * (k >= 1 ? 1 : k);
  scale = clampf(fitFocal, 0.5f, 40) * (H / 2) / DIST0;   // pixels per unit at the form
  // colours: the posture tint (the person's colours), blended by strength, at most 30%
  const float tw[5] = {sm[TRUNK], sm[RECLINE], sm[HEAD], fabsf(sm[TILT]) / MAX_TILT, fmaxf(sm[PROT], fmaxf(sm[ELEVL], sm[ELEVR]))};
  const int ti[5] = {C_SLUMP, C_RECLINE, C_HEAD, C_LEAN, C_TENSE};
  Col tc = {0, 0, 0}; float tot = 0, peak = 0;
  for (int i = 0; i < 5; i++) { tc = cadd(tc, cmul(pal[ti[i]], tw[i])); tot += tw[i]; peak = fmaxf(peak, tw[i]); }
  tint = tot > 1e-3f ? cmul(tc, 1 / tot) : Col{1, 1, 1};
  tintAmt = 0.3f * ss(0, 0.7f, peak);
  frost = sm[SHOULDER];                 // shoulder posture: milky
  bright = 1 - 0.5f * sm[AWAY];          // nobody in view: dim to half
  for (int i = 0; i < 4; i++) body[i] = pal[C_BODY0 + i];
  gw = 0.05f * Rtot + 0.01f; gwPx = gw * scale;
  gridGlow = cmul(body[0], 0.22f * bright);
  wBlur = ((0.30f + 0.10f * frost) * fmaxf(Rtot, 0.05f) + 0.01f) / (0.4f + 0.6f * (1 + fmaxf(sm[TRUNK], sm[RECLINE])) * comp) * (1 + 0.6f * sm[WILT]);
  const float a = -0.633f + 0.16f * t + 0.5f * fsin(0.13f * t);
  gDir = norm(V3{fcos(a), fsin(a), 0.1f + 0.25f * fsin(0.07f * t)});
}

// The form's distance field at (x, y) (in the plane facing the camera, z = 0), and the size of the part it belongs to.
static float sdf(float x, float y, float t, float &rloc) {
  float qx = x, qy = y - cy;
  { const float rx = faC * qx - faS * qy, ry = faS * qx + faC * qy; qx = rx; qy = ry; }   // lean
  qx -= shk * qy;                                                                       // pour toward the lean
  const float hb = ss(-0.3f * Rc, 1.2f * Rc, qy); qx += slideK * hb * hb;              // the crown slides with head tilt
  const float ox = qx, oy = qy;   // metaballs and droplets float in this space
  float waist = 1;
  if (sm[HEAD] > 1e-3f) { const float e = (qy - yMid + 0.8f * uSTilt * qx) / band; waist = 1 - 0.6f * sm[HEAD] * expf(-e * e); }
  qy /= qy > 0 ? stU : stD;
  qx = qx / nar / waist;
  qy /= comp;
  float d = (sqrtf(qx * qx + qy * qy) - Rc) * waist * nar;
  rloc = Rc;
  for (int i = 0; i < nParts; i++) {
    const Part &b = parts[i];
    const float dx = ox - b.sx, dy = oy - b.y, lim = b.r + fmaxf(d, 0) + b.k;
    const float d2 = dx * dx + dy * dy;
    if (d2 > lim * lim) continue;   // too far to change anything
    const float db = sqrtf(d2) - b.r;
    if (db < d) rloc = b.r;
    d = smin(d, db, b.k);
  }
  d *= dScale;
  if (!grain && sm[WILT] > 0.001f) {   // poor health: the liquid's skin ripples with slowly drifting turbulence
    const float w = sm[WILT], X = qx / Rc, Y = qy / Rc;
    const float n = 0.75f * (2 * vnoise3(X * 1.9f, Y * 1.9f + t * 0.18f, t * 0.12f) - 1) * 1.4f
                  + 0.25f * (2 * vnoise3(X * 3.7f + t * 0.22f, Y * 3.7f + 3.1f, -t * 0.16f) - 1) * 1.4f;
    d += Rc * (0.02f + 0.04f * w) * w * n * ss(0.35f * Rc, 0.15f * Rc, fabsf(d));
  }
  return d;
}

// ---- liquid ----
static Col inkColour(float h) {
  Col c = cmix(body[0], body[1], ss(0, 0.40f, h));
  c = cmix(c, body[2], ss(0.35f, 0.70f, h));
  return cmix(c, body[3], ss(0.65f, 1.00f, h));
}
static float inkField(float x, float y, float t, float &f2) {   // drifting clouds of ink, stirred round and sinking
  const float R = fmaxf(Rtot, 0.05f);
  float qx = x / R * 1.3f, qy = (y - cy) / R * 1.3f, qz = 0;
  const float r2 = qx * qx, ang = 0.12f * t + 0.9f * fsin(0.17f * t + 0.8f * r2) / (1 + 0.5f * r2), cs = fcos(ang), sn = fsin(ang);
  { const float nx = cs * qx + sn * qz, nz = -sn * qx + cs * qz; qx = nx; qz = nz; }
  { const float ax = qx + 0.65f * fsin(qy * 1.6f + t * 0.37f), ay = qy + 0.65f * fsin(qz * 1.6f + t * 0.29f), az = qz + 0.65f * fsin(qx * 1.6f + t * 0.33f); qx = ax; qy = ay; qz = az; }
  { const float ax = qx + 0.35f * fsin(qz * 2.7f - t * 0.23f), ay = qy + 0.35f * fsin(qx * 2.7f - t * 0.41f), az = qz + 0.35f * fsin(qy * 2.7f - t * 0.31f); qx = ax; qy = ay; qz = az; }
  qy -= t * 0.12f;
  f2 = vnoise3(qx * 1.7f + 5.3f, qy * 1.7f - 2.1f, qz * 1.7f + 0.7f);
  return 0.6f * vnoise3(qx, qy, qz) + 0.3f * vnoise3(qx * 2.1f + 3.7f, qy * 2.1f + 3.7f, qz * 2.1f + 3.7f)
       + 0.1f * vnoise3(qx * 4.3f - 1.9f, qy * 4.3f - 1.9f, qz * 4.3f - 1.9f);
}
static Col env(V3 d) {   // the studio the drop reflects (src/ema.js env)
  Col c = cmix({0.07f, 0.08f, 0.10f}, {0.42f, 0.46f, 0.52f}, ss(-0.4f, 1.0f, d.y));
  c = cadd(c, cmul({0.45f, 0.48f, 0.52f}, expf(-fabsf(d.y - 0.02f) * 9)));
  c = cadd(c, cmul({1, 1, 1}, 2.2f * ss(0.80f, 0.94f, (d.y + 0.35f * d.z) / 1.0595f)));
  c = cadd(c, cmul({0.55f, 0.78f, 1.0f}, 1.8f * ss(0.62f, 0.84f, -d.x) * ss(0.85f, 0.35f, fabsf(d.y - 0.15f))));
  c = cadd(c, cmul({1.0f, 0.80f, 0.58f}, 1.5f * ss(0.66f, 0.86f, d.x) * ss(0.80f, 0.30f, fabsf(d.y - 0.05f))));
  c = cadd(c, cmul({0.75f, 0.80f, 0.90f}, 0.9f * ss(0.75f, 0.95f, -d.z) * ss(0.7f, 0.2f, fabsf(d.y - 0.3f))));
  return c;
}
static Col shadeLiquid(float x, float y, float t, float d, float rl, float gx, float gy) {
  const float R = fmaxf(Rtot, 0.05f), dl = fmaxf(-d, 0);
  const float chord = dl < rl ? 2 * sqrtf(dl * (2 * rl - dl)) : 2 * rl, cosi = clampf(chord / (2 * rl), 0, 1);
  const float thick = clampf(chord / (1.9f * R), 0, 1);
  float f2; const float f = inkField(x, y, t, f2);
  Col c = cmix(inkColour(clampf(powf(thick, 1.8f) * 1.05f + (f - 0.5f) * 1.7f, 0, 1)),
               inkColour(clampf(powf(thick * 0.67f, 1.5f) + (f2 - 0.5f) * 1.6f, 0, 1)), 0.65f);
  c = cmix(c, cmul(tint, 1.1f), tintAmt);
  c = cmix(c, {0.8f, 0.82f, 0.9f}, 0.55f * frost);
  const float s = ss(0.34f, 0.82f, 0.5f * (f + f2)), dens = (0.05f + 0.95f * s * s) * 0.785f;
  const float alpha = 1 - expf(-dens * chord * (1.1f + 1.5f * frost) / R);   // thin or clear parts see-through
  Col col = cmul(c, alpha * 2.2f);
  // the skin: barely there. A faint reflection, a thin bright rim and a small highlight.
  const float sT = sqrtf(fmaxf(0, 1 - cosi * cosi));
  const V3 n = {gx * sT, gy * sT, cosi}, r = {2 * n.z * n.x, 2 * n.z * n.y, 2 * n.z * n.z - 1};
  const float om = 1 - cosi, om3 = om * om * om, om5 = om3 * om * om, om7 = om5 * om * om;
  col = cadd(col, cmul(env(r), (0.02f + 0.98f * om5) * 0.35f));
  col = cadd(col, cmul({0.85f, 0.9f, 1.0f}, om7 * 0.35f));
  col = cadd(col, cmul(body[0], om3 * 0.28f * (1 - 0.6f * frost)));
  const float sk = fmaxf(dot(r, KEY), 0);
  if (sk > 0.5f) col = cadd(col, cmul({1, 1, 1}, powf(sk, lerpf(160, 14, frost)) * lerpf(0.9f, 0.25f, frost)));
  col = cmix(col, cmul(pal[C_MURKY], lumOf(col) * 1.8f), 0.4f * sm[WILT]);   // poor health: murky, not dimmer
  col = {1 - expf(-col.r * 1.25f), 1 - expf(-col.g * 1.25f), 1 - expf(-col.b * 1.25f)};
  return cmul(col, bright);
}

// ---- particle ----
static Col grainColour(float x, float y, float t) {   // a soft gradient of the three colours that keeps moving
  const float R = fmaxf(Rtot, 0.05f), qx = x / R, qy = (y - cy) / R;
  const float phx = t * 0.31f, phy = t * 0.23f, phz = t * 0.27f;
  const float wx = qx + 0.45f * (fsin(qy * 1.9f + phx) - fsin(phx)), wy = qy, wz = 0.45f * (fsin(qx * 1.9f + phz) - fsin(phz));
  (void)phy;
  float g = 0.5f + 0.38f * (wx * gDir.x + wy * gDir.y + wz * gDir.z)
          + 0.35f * (vnoise3(wx * 1.1f + t * 0.09f, wy * 1.1f + t * 0.15f, wz * 1.1f + t * 0.12f) - 0.5f)
          + 0.12f * fsin(t * 0.21f + 1.7f * wx - 1.3f * wy);
  g = clampf(g, 0, 1);
  return cmix(cmix(body[0], body[1], ss(-0.15f, 0.7f, g)), body[2], ss(0.3f, 1.15f, g));
}
static Col finishGrain(Col c) {
  c = cmix(c, {0.80f, 0.82f, 0.92f}, 0.6f * frost);
  c = cmix(c, tint, tintAmt);
  return cmix(c, pal[C_MURKY], 0.55f * sm[WILT]);
}
static Col shadeGrain(float x, float y, float t, float d, float rl) {
  const float w = wBlur, R = fmaxf(Rtot, 0.05f);
  if (d > 3 * w) return {0, 0, 0};
  const float din = fmaxf(-d, 0) + 0.25f * w, rlx = rl + 0.25f * w;
  const float chord = din < rlx ? 2 * sqrtf(din * (2 * rlx - din)) : 2 * rlx;
  const float B = (1 - expf(-1.5f * chord / R)) / (1 + expf((d - 0.5f * w) * 2.8f / w))
                * (1 - (0.55f * sm[WILT] + 0.25f * sm[DEEP]) * ss(-0.6f * w, 1.2f * w, d));   // poor health thins the outer layer
  if (B < 0.002f) return {0, 0, 0};
  return cmul(finishGrain(grainColour(x, y, t)), B * 1.2f * bright);
}
// Poor health: loose sand, packed along the rim, sparse specks over the middle, spray leaving the rim and fading.
struct Dot { int16_t x, y; uint8_t c[3]; };
static Dot dots[420];
static int nDots = 0;
static float sampleD(float x, float y) {
  const float fx0 = x / CELL, fy0 = y / CELL; const int j = ifloor(fx0), i = ifloor(fy0);
  if (j < 0 || i < 0 || j >= GW - 1 || i >= GH - 1) return 1e4f;
  const float fx = fx0 - j, fy = fy0 - i; const int k = i * GW + j;
  return lerpf(lerpf(gD[k], gD[k + 1], fx), lerpf(gD[k + GW], gD[k + GW + 1], fx), fy);
}
static void sand(float t) {
  nDots = 0;
  const float wb = sm[WILT], dp = sm[DEEP], ramp = ss(0.4f, 1, wb);   // comes in over the last stretch of poor health
  if (ramp < 0.01f) return;
  const float Rpx = fmaxf(Rtot, 0.05f) * scale, cxp = W / 2.f, cyp = H / 2.f - (cy - fitYw) * scale;
  float rim[64];
  for (int a = 0; a < 64; a++) {
    const float th = a * 6.2832f / 64, c = cosf(th), s = sinf(th);
    float r = 0;
    while (r < 220 && sampleD(cxp + c * r, cyp - s * r) <= 0) r += 1.5f;
    rim[a] = r;
  }
  const float reach = (0.15f + 0.4f * wb + 0.5f * dp) * Rpx;
  const int N = 420;
  for (int i = 0; i < N; i++) {
    const float h1 = hash01(i * 7 + 1), h2 = hash01(i * 7 + 2), h3 = hash01(i * 7 + 3), h4 = hash01(i * 7 + 4), h5 = hash01(i * 7 + 5);
    const float th = (i + h1) * 6.2832f / N, fa = th / 6.2832f * 64;
    const int a0 = ((int)fa) & 63, a1 = (a0 + 1) & 63;
    const float rr = lerpf(rim[a0], rim[a1], fa - (int)fa);
    float rho, al;
    if (h2 < 0.45f) {          // packed along the rim (thins out below 30)
      if (h5 > lerpf(0.95f, 0.4f, dp) * ramp) continue;
      rho = rr - h3 * 0.07f * Rpx; al = lerpf(0.5f, 1, h4) * lerpf(1, 0.55f, dp);
    } else if (h2 < 0.6f) {    // sparse specks over the middle
      if (h5 > lerpf(0.5f, 0.3f, dp) * ramp) continue;
      rho = rr * sqrtf(h3) * 0.92f; al = lerpf(0.3f, 0.7f, h4);
    } else {                   // spray, drifting straight out at a steady pace, in uneven puffs
      const float my = reach * lerpf(0.4f, 1, h4);
      const float puff = 0.5f + 0.5f * fsin(3 * th + 0.3f * t + 1.7f * fsin(5 * th - 0.2f * t));
      if (h5 > lerpf(lerpf(0.35f, 0.7f, dp), 1, ss(0.4f, 0.75f, puff)) * ramp * lerpf(0.9f, 1, dp)) continue;
      const float s = fracf(h3 + t * 0.05f * Rpx / fmaxf(my, 1)) * my, fd = 1 - s / fmaxf(my, 1);
      rho = rr + s; al = lerpf(0.5f, 1, hash01(i * 7 + 6)) * fd * fd;
    }
    const float X = cxp + cosf(th) * rho, Y = cyp - sinf(th) * rho;
    if (X < 0 || X >= W || Y < 0 || Y >= H) continue;
    const Col c = finishGrain(grainColour((X + 0.5f - W / 2) / scale, fitYw - (Y + 0.5f - H / 2) / scale, t));
    al *= bright * 0.9f;
    dots[nDots++] = {(int16_t)X, (int16_t)Y, {(uint8_t)iround(c.r * 31 * al), (uint8_t)iround(c.g * 63 * al), (uint8_t)iround(c.b * 31 * al)}};
  }
}

// ---- the grid: distances, then colours ----
static float gT;
static void distRows(int part) {   // pass 1, rows of one core: the distance to the outline, and the part's size
  for (int i = gBox[0] + part; i <= gBox[1]; i += 2) for (int j = gBox[2]; j <= gBox[3]; j++) {
    const float x = (j * CELL + 0.5f - W / 2) / scale, y = fitYw - (i * CELL + 0.5f - H / 2) / scale;
    float rl; const int k = i * GW + j;
    gD[k] = sdf(x, y, gT, rl) * scale; gA[k] = rl;
  }
}
static void shadeRows(int part) {  // pass 2, rows of one core: the colour
  const int i0 = gBox[0], i1 = gBox[1], j0 = gBox[2], j1 = gBox[3];
  for (int i = i0 + part; i <= i1; i += 2) for (int j = j0; j <= j1; j++) {
    const int k = i * GW + j; const float dpx = gD[k];
    const float x = (j * CELL + 0.5f - W / 2) / scale, y = fitYw - (i * CELL + 0.5f - H / 2) / scale;
    Col c;
    if (grain) c = shadeGrain(x, y, gT, dpx / scale, gA[k]);
    else {
      if (dpx > 1.5f * CELL + 1) continue;   // well outside: only the glow (from the distance, per pixel)
      float gx = gD[min(k + 1, i * GW + j1)] - gD[max(k - 1, i * GW + j0)], gy = gD[max(k - GW, i0 * GW + j)] - gD[min(k + GW, i1 * GW + j)];
      const float gl = sqrtf(gx * gx + gy * gy); if (gl > 1e-6f) { gx /= gl; gy /= gl; } else { gx = 0; gy = 1; }
      c = shadeLiquid(x, y, gT, dpx / scale, gA[k], gx, gy);
    }
    gR[k] = c.r; gG[k] = c.g; gB[k] = c.b;
  }
}
static void buildGrid(float t) {
  const float m = grain ? 2.5f * wBlur : 6 * gw;
  const float hx = boxHalfX * 1.05f + m;
  const int j0 = max(0, ifloor((W / 2.f - hx * scale) / CELL)), j1 = min(GW - 1, iceil((W / 2.f + hx * scale) / CELL));
  const int i0 = max(0, ifloor((H / 2.f - (boxTop + m - fitYw) * scale) / CELL)), i1 = min(GH - 1, iceil((H / 2.f - (boxBottom - m - fitYw) * scale) / CELL));
  gridBegin(i0, i1, j0, j1);
  gT = t;
  split(distRows);
  split(shadeRows);
  gridRows(grain ? -1e9f : 6 * gwPx);
}

static void update(float t, float dt) {
  float r[NCH]; raw(r);
  for (int k = 0; k < NCH; k++) { glide(mo[k], r[k], times[k], dt); sm[k] = mo[k].x; }
  // today's metaballs (one per 20 min in view) gather into the form or scatter with ear-shoulder-hip, on their own slow,
  // steady follow: a 1.2 s filter, changes under ~2 score points only creeping in (25 s), and a 5.6 s glide
  const float a = 1 - expf(-dt / 1.2f), creep = 1 - expf(-dt / 25);
  stackF += (stackRaw() - stackF) * a;
  if (fabsf(stackF - stackT) > 0.035f) stackT = stackF; else stackT += (stackF - stackT) * creep;
  if (dayNo != seenDay) { seenDay = dayNo; todayN = 0; for (int i = 0; i < nBalls; i++) balls[i].leaving = true; }   // a new day
  while (todayN < min(ballsToday, MAX_PER_DAY) && nBalls < MAX_BALLS) { balls[nBalls++] = {SLOTS[todayN % 24], 0, 0, 0, false}; todayN++; }
  int kept = 0;
  for (int i = 0; i < nBalls; i++) {
    Ball b = balls[i];
    if (b.leaving) { b.grow -= dt / 3; if (b.grow <= 0) continue; }   // yesterday's shrink away (never joining the core)
    else {
      Glide g{b.g, b.gv};
      glide(g, 1 - stackT, 5.6f / b.s.rate, dt);
      b.g = clampf(g.x, 0, 1); b.gv = g.v; b.grow = fminf(1, b.grow + dt / 3);
    }
    balls[kept++] = b;
  }
  nBalls = kept;
  layout(t, dt);
  buildGrid(t);
  if (grain) sand(t);
}

static void drawStrip() {
  if (grain) {
    fillFromGrid(0);
    for (int i = 0; i < nDots; i++) { const Dot &d = dots[i]; if (d.y >= by0 && d.y < by1) addPx(px(d.x, d.y), d.c[0], d.c[1], d.c[2]); }
  } else fillFromGrid(2, gridGlow, gwPx);
}
}   // namespace meta
