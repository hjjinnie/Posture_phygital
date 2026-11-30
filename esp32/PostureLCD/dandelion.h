// PostureLCD: the single dandelion (src/ema.js Plant): the same plant geometry, motion, colours and day model, drawn
// with plain 1-pixel lines added together (crossing seeds glow), filled shapes for the stem, leaves and bud, and a
// dithered glow. Slightly lighter than the laptop's: 24 stem segments (36), 10 leaves (14), 5 parachute hairs (7).
// Day: the seeds start in the air and time in view brings one home about every 2.7 min (all by 8 h).
#pragma once
#include "common.h"

namespace dand {
static const V3 UP = {0, 1, 0}, DOWN = {0, -1, 0}, RIGHT0 = {1, 0, 0}, TOWARD0 = {0, 0, 1};
static constexpr float MAX_TILT = 50 * DEG;
static constexpr int SEEDS = 180, STEM_N = 24, LEAVES = 10, LEAF_K = 6, HAIRS = 5;
static constexpr float L = 1.2f, R = 0.36f, RB = 0.24f * R, FLIGHT = 22, SEED_EVERY = 8 * 3600.f / SEEDS;
static constexpr float SWAY = 24 * DEG, SWAY_S = 28;
static constexpr float AIR_EASE = 0.5f, AIR_DRIFT = 0.004f, AIR_GUST = 0.018f, AIR_LEAN = 0.4f;

// Two directions square to `a` that turn smoothly with it (never flipping).
static void perp(V3 a, V3 &u, V3 &v) {
  float w = ss(0.55f, 0.9f, fabsf(a.x));
  V3 ref = norm(RIGHT0 * (1 - w) + UP * w);
  u = norm(ref - a * dot(ref, a)); v = cross(a, u);
}

// ---- camera ----
static float fitZ = 1, fitX = 0, fitY = 0;
struct Cam { V3 C, f, r, u; float k; };
struct P2 { float x, y, z; };
static Cam makeCamera(float az) {
  Cam c; const V3 target = {0, 0.72f, 0}; const float D = 4.3f, el = 16 * DEG, foc = 2.85f;
  c.C = target + V3{sinf(az) * cosf(el) * D, sinf(el) * D, cosf(az) * cosf(el) * D};
  c.f = norm(target - c.C); c.r = norm(cross(c.f, UP)); c.u = cross(c.r, c.f); c.k = fitZ * foc * 240 / 2;
  return c;
}
static inline P2 project(const Cam &c, V3 p) {
  V3 q = p - c.C; float z = dot(q, c.f);
  return {W / 2 + fitX + c.k * dot(q, c.r) / z, H / 2 + fitY - c.k * dot(q, c.u) / z, z};
}

// ---- the plant's geometry (as plant() in src/ema.js) ----
struct Pose { float trunk, recline, head, tilt, prot, elev, wilt, away; };
struct Seed { bool home, air; P2 B, T, F[HAIRS]; float lifted, aB[2], aT[2], aF[HAIRS][2], alpha, kk; };
struct Geo {
  P2 stem[STEM_N + 1]; float stemW[STEM_N + 1];
  P2 leaf[LEAVES][LEAF_K + 1]; float leafW[LEAVES][LEAF_K + 1]; float leafFront[LEAVES], leafShade[LEAVES];
  P2 c; float Rpx, rb;
  Seed seed[SEEDS];
};
static Geo geo;
static float prog[SEEDS];   // each seed's way home: 0 = in the air, 1 = home

// what never changes for a seed or a leaf, worked out once at power-on
struct SeedK { float a, b, c, h1, h2, r3, r4, ringC[HAIRS], ringS[HAIRS], x0, y0, h3, h4, h5, h6, kk, bow; int order; };
static SeedK sk[SEEDS];
static float fanS[HAIRS], fanC[HAIRS];   // a far seed's hairs: their spread around its lean
static float leafC[LEAVES], leafS[LEAVES], leafTilt[LEAVES], leafLen[LEAVES], leafWidth[LEAF_K + 1];

static void prepareSeeds() {
  const float cosMax = cosf(150 * DEG);
  for (int i = 0; i < SEEDS; i++) {
    SeedK &k = sk[i];
    float u1 = fracf(0.5f + i * 0.7548776662f), u2 = fracf(0.5f + i * 0.5698402910f);
    float cphi = 1 - (1 - cosMax) * u1, sphi = sqrtf(fmaxf(0, 1 - cphi * cphi)), th = 6.2832f * u2;
    k.a = sphi * cosf(th); k.b = sphi * sinf(th); k.c = cphi;
    k.h1 = rnd(i, 1); k.h2 = rnd(i, 2) * 6.2832f; k.r3 = rnd(i, 3); k.r4 = rnd(i, 4) * 6.2832f;
    for (int q = 0; q < HAIRS; q++) { float ang = (float)q / HAIRS * 6.2832f + i; k.ringC[q] = cosf(ang); k.ringS[q] = sinf(ang); }
    k.x0 = rnd(i, 7); k.y0 = 0.04f + 0.86f * rnd(i, 8);
    k.h3 = rnd(i, 3) * 6; k.h4 = rnd(i, 4) * 6; k.h5 = rnd(i, 5) * 6; k.h6 = rnd(i, 6) * 6.2832f;
    k.kk = 0.3f + 0.7f * powf(rnd(i, 9), 1.7f); k.bow = rnd(i, 10) < 0.5f ? 1 : -1; k.order = (i * 29) % SEEDS;
  }
  for (int f = 0; f < HAIRS; f++) { float an = ((float)f / (HAIRS - 1) - 0.5f) * 2.2f; fanS[f] = sinf(an); fanC[f] = cosf(an); }
  for (int j = 0; j < LEAVES; j++) {
    float th = (float)j / LEAVES * 6.2832f + 0.2f * rnd(j, 40);
    leafC[j] = cosf(th); leafS[j] = sinf(th); leafTilt[j] = 8 * DEG * (rnd(j, 41) - 0.5f); leafLen[j] = 0.95f + 0.15f * rnd(j, 42);
  }
  for (int k = 0; k <= LEAF_K; k++) leafWidth[k] = 0.42f * RB * sinf((float)M_PI * (0.12f + 0.88f * k / LEAF_K));
}

static void geometry(const Pose &p, float t, const Cam &cam, bool withAir, float airPhase, float airLean) {
  const float rec = p.recline, wl = p.wilt, away = p.away;
  const float breezeS = (3.0f * sinf(0.45f * t) + 1.2f * sinf(1.1f * t + 1.3f)) * DEG * (1 - 0.7f * away);
  const float breezeF = 0.8f * DEG * sinf(0.37f * t + 0.5f) * (1 - 0.7f * away);
  const float bendF = (55 * p.trunk - 30 * rec + 8 * wl) * DEG + breezeF, bendS = 0.85f * p.tilt + breezeS, neckF = 38 * DEG * p.head;
  V3 pos = {0, 0, 0}, T = UP; V3 stem3[STEM_N + 1]; stem3[0] = pos;
  for (int i = 1; i <= STEM_N; i++) {
    float s = (float)i / STEM_N, q = 1 - s, aF = bendF * (1 - q * q * q) + neckF * ss(0.6f, 1, s), aS = bendS * powf(s, 1.3f);
    T = norm(UP + RIGHT0 * tanf(aS) + TOWARD0 * tanf(aF));
    pos = pos + T * (L / STEM_N); stem3[i] = pos;
  }
  const float nod = (55 * p.head + 14 * wl) * DEG - 22 * DEG * rec;
  V3 fwd = norm(TOWARD0 - T * dot(TOWARD0, T));
  V3 axis = norm(T * cosf(nod) + fwd * sinf(nod));
  V3 c = pos + axis * (RB * 0.85f);
  V3 hu, hv; perp(axis, hu, hv);
  geo.c = project(cam, c);
  const float scaleC = cam.k / geo.c.z;
  geo.Rpx = R * scaleC; geo.rb = RB * scaleC;
  for (int i = 0; i <= STEM_N; i++) { geo.stem[i] = project(cam, stem3[i]); geo.stemW[i] = fmaxf(1.6f, (0.03f - 0.013f * i / STEM_N) * cam.k / geo.stem[i].z); }
  // the flower bed: leaves cupping the bud; with nobody in view they fold up around it
  const float openA = (100 - 62 * away) * DEG, s150 = sinf(150 * DEG), c150 = cosf(150 * DEG);
  for (int j = 0; j < LEAVES; j++) {
    V3 rad = hu * leafC[j] + hv * leafS[j];
    V3 P0 = c - axis * (RB * 1.05f) + rad * (RB * 0.25f), P1 = c + (rad * s150 + axis * c150) * (RB * 1.35f);
    float aq = openA + leafTilt[j], rq = RB * (1.25f + 0.3f * away) * leafLen[j];
    V3 Pq = c + (rad * sinf(aq) + axis * cosf(aq)) * rq;
    for (int k = 0; k <= LEAF_K; k++) {
      float s = (float)k / LEAF_K, a = (1 - s) * (1 - s), b = 2 * (1 - s) * s, e = s * s;
      P2 q = project(cam, P0 * a + P1 * b + Pq * e);
      geo.leaf[j][k] = q; geo.leafW[j][k] = leafWidth[k] * cam.k / q.z;
    }
    geo.leafFront[j] = ss(-0.25f * RB, 0.25f * RB, geo.c.z - geo.leaf[j][LEAF_K / 2].z);
    geo.leafShade[j] = 0.75f + 0.25f * (j % 2);
  }
  // the seeds
  const float fold = clampf(0.8f * p.prot + 0.45f * away, 0, 0.9f), sag = p.trunk, plen = R * 0.3f;
  const float lift = p.elev * (1 - away), open0 = 0.95f * (1 - 0.6f * fold), windX = p.tilt / MAX_TILT;
  for (int i = 0; i < SEEDS; i++) {
    Seed &sd = geo.seed[i];
    const SeedK &k = sk[i];
    const float e = withAir ? ss(0, 1, prog[i]) : 1;
    sd.home = e > 0;
    if (sd.home) {
      V3 d = hu * k.a + hv * k.b + axis * k.c;
      d = norm(mix(d, axis, fold)); d = norm(mix(d, DOWN, 0.25f * sag));
      const float len = R * (0.92f + 0.12f * k.h1) * (1 - 0.3f * fold);
      V3 base = c + d * RB, tip = c + d * len, pd = d; float open = open0, kl = 0;
      if (lift > 0) {   // raised shoulders: about half the seeds lift off and hover, as if about to fly away
        kl = lift * ss(0.4f, 0.6f, k.r3 + 0.3f * d.y);
        if (kl > 0.001f) {
          float tug = 0.72f + 0.28f * fsin(t * 0.45f + k.h2);
          V3 awayD = norm(d * 0.8f + UP * 0.75f + RIGHT0 * (0.5f * windX));
          tip = tip + awayD * (R * (0.4f + 0.6f * k.h1) * tug * kl);
          float sway = 0.18f * fsin(t * 0.55f + k.r4);
          pd = norm(mix(d, norm(UP + RIGHT0 * (0.35f * windX + sway)), fminf(1, 1.2f * kl)));
          base = mix(base, tip - pd * (R * 0.42f), ss(0.1f, 0.5f, kl)); open = open + (1 - open) * kl;
        }
      }
      V3 pu, pv; perp(pd, pu, pv);
      const V3 axial = pd * 0.6f; const float hl = plen / sqrtf(0.36f + open * open);   // each hair: unit length x plen
      for (int q = 0; q < HAIRS; q++) sd.F[q] = project(cam, tip + (axial + (pu * k.ringC[q] + pv * k.ringS[q]) * open) * hl);
      sd.B = project(cam, base); sd.T = project(cam, tip); sd.lifted = kl;
    }
    sd.air = withAir && e < 1;
    if (sd.air) {   // in the air: far off across the view, small and faint, drifting with the air's own wind
      float x = fracf(k.x0 + airPhase * (0.5f + 0.5f * k.kk) + 0.015f * fsin(t * 0.13f + k.h3));
      float y = k.y0 + 0.02f * fsin(t * 0.11f + k.h4);
      float X = geo.c.x + (x * W - geo.c.x) * (1 + 0.35f * away), Y = geo.c.y + (y * H - geo.c.y) * (1 + 0.35f * away);
      float s = geo.Rpx * 0.42f * k.kk, lean = 0.22f * fsin(t * 0.27f + k.h5) + 0.35f * airLean, sl = fsin(lean), cl = fcos(lean);
      sd.aT[0] = X; sd.aT[1] = Y; sd.aB[0] = X - sl * s * 0.9f; sd.aB[1] = Y + cl * s * 0.9f;
      for (int f = 0; f < HAIRS; f++) {
        float sa = fanS[f] * cl + fanC[f] * sl, ca = fanC[f] * cl - fanS[f] * sl;   // the hair's angle: its spread + lean
        sd.aF[f][0] = X + sa * s * 0.55f; sd.aF[f][1] = Y - ca * s * 0.55f;
      }
      sd.alpha = (0.14f + 0.38f * k.kk) * (0.72f + 0.28f * fsin(t * 0.45f + k.h6)) * ss(0, 0.05f, x) * ss(1, 0.95f, x);
      sd.kk = k.kk;
    }
  }
}

// a ribbon along projected points with a width at each (stem, leaves)
static void ribbonP2(const P2 *P, const float *wd, int n, float (*out)[2]) {
  float pts[LEAF_K > STEM_N ? LEAF_K + 1 : STEM_N + 1][2];
  for (int i = 0; i < n; i++) { pts[i][0] = P[i].x; pts[i][1] = P[i].y; }
  ribbonPoly(pts, wd, n, out);
}
// the bud: a filled circle shaded from a highlight (top left) to a darker rim; dim = the whole picture's dimming
static void drawBud(float cx, float cy, float rb, Col c, float dim) {
  const Col hl = cmix(c, {1, 1, 1}, 0.35f), rim = cmul(c, 0.6f); const float hx = cx - 0.35f * rb, hy = cy - 0.4f * rb;
  for (int y = max(by0, ifloor(cy - rb)); y <= min(by1 - 1, iceil(cy + rb)); y++)
    for (int x = max(0, ifloor(cx - rb)); x <= min(W - 1, iceil(cx + rb)); x++) {
      float dx = x + 0.5f - cx, dy = y + 0.5f - cy; if (dx * dx + dy * dy > rb * rb) continue;
      float t = clampf(sqrtf((x + 0.5f - hx) * (x + 0.5f - hx) + (y + 0.5f - hy) * (y + 0.5f - hy)) / (rb * 1.35f), 0, 1);
      Col k = cmul(t < 0.7f ? cmix(hl, c, t / 0.7f) : cmix(c, rim, (t - 0.7f) / 0.3f), dim);
      *px(x, y) = (uint16_t)((iround(k.r * 31) << 11) | (iround(k.g * 63) << 5) | iround(k.b * 31));
    }
}

// ---- motion: each channel glides like the app's (the blob's springs; posture 1.2x slower) ----
static Glide mTrunk, mRecline, mTilt, mHead, mProt, mElev, mWilt, mAway;

// posture -> what the dandelion follows (as the app: toEma, then the single dandelion's mapping)
static Pose targets() {
  auto dev = [](float sc) { return clampf((90 - sc) / 60, 0, 1); };
  auto toScore = [](float sev) { return roundf(100 * (1 - clampf(sev, 0, 1))); };
  float tr = dev(toScore(fabsf(P.trunk))); bool back = P.trunk < 0;
  Pose p;
  p.trunk = back ? 0 : tr; p.recline = back ? tr : 0; p.head = dev(toScore(P.head));
  p.tilt = dev(toScore(fabsf(P.lateral))) * MAX_TILT * clampf(P.lateral / 0.15f, -1, 1);
  p.prot = clampf(P.protraction, 0, 1); p.elev = fmaxf(clampf(P.elevL, 0, 1), clampf(P.elevR, 0, 1));
  p.wilt = 1 - ss(0.25f, 0.78f, P.wellbeing); p.away = present ? 0 : 1;
  return p;
}

// ---- framing: once, over every posture and every angle of the swing ----
static void frame() {
  const Pose base = {0, 0, 0, 0, 0, 0, 0, 0};
  Pose poses[13];
  for (int i = 0; i < 13; i++) poses[i] = base;
  poses[1].trunk = 1; poses[2].recline = 1; poses[3].head = 1; poses[4].trunk = 1; poses[4].head = 1; poses[5].prot = 1; poses[6].elev = 1;
  poses[7].elev = 1; poses[7].tilt = MAX_TILT; poses[8].tilt = MAX_TILT; poses[9].tilt = -MAX_TILT; poses[10].tilt = MAX_TILT; poses[10].head = 1;
  poses[11].tilt = -MAX_TILT; poses[11].trunk = 1; poses[12].wilt = 1; poses[12].trunk = 1; poses[12].head = 1;
  float b0 = 1e9, b1 = -1e9, b2 = 1e9, b3 = -1e9;
  auto grow = [&](const P2 &q) { b0 = fminf(b0, q.x); b1 = fmaxf(b1, q.x); b2 = fminf(b2, q.y); b3 = fmaxf(b3, q.y); };
  fitZ = 1; fitX = fitY = 0;
  const float azs[5] = {-SWAY, -SWAY / 2, 0, SWAY / 2, SWAY}, ts[3] = {0, 3.5f, 7};
  for (float az : azs) {
    Cam cam = makeCamera(az);
    for (float tt : ts) for (const Pose &q : poses) {
      geometry(q, tt, cam, false, 0, 0);
      for (int i = 0; i <= STEM_N; i++) grow(geo.stem[i]);
      for (int j = 0; j < LEAVES; j++) for (int k = 0; k <= LEAF_K; k++) grow(geo.leaf[j][k]);
      for (int i = 0; i < SEEDS; i++) { grow(geo.seed[i].T); for (int f = 0; f < HAIRS; f++) grow(geo.seed[i].F[f]); }
    }
  }
  const float pad = 0.04f;
  fitZ = 0.92f * fminf(W / ((b1 - b0) * (1 + 2 * pad)), H / ((b3 - b2) * (1 + 2 * pad)));
  fitX = -((b0 + b1) / 2 - W / 2) * fitZ; fitY = -((b2 + b3) / 2 - H / 2) * fitZ;
}

// ---- one frame: work out the scene once, then draw it strip by strip ----
static float airWind = 0, airPhase = 0;
static bool progReady = false;
static const Col STEM = {0x1f / 255.f, 0xa3 / 255.f, 0x6a / 255.f}, SEEDC = {0xe9 / 255.f, 1, 0xb8 / 255.f};
// each seed, ready to draw: its lines (in whole pixels), what they add behind [0] and in front of [1] the bud, its glow
struct SeedDraw { int16_t B[2], T[2], F[HAIRS][2], y0, y1; uint8_t beak[2][3], hair[2][3], gpass; float tx, ty, gr, ga; };
static SeedDraw sdw[SEEDS];
static float stemPoly[2 * (STEM_N + 1)][2], leafPoly[LEAVES][2 * (LEAF_K + 1)][2];
static Ink stemInk, leafInk[LEAVES], leafInkFront[LEAVES];
static Col seedCol, budCol;
static float dimK = 1;   // nobody in view: the whole picture at half brightness (applied to every colour)
static inline int16_t pix(float v) { return (int16_t)iround(clampf(v, -2000, 2000)); }
static void lineInk(uint8_t *o, Col c, float k, float al) {   // what a seed's line adds; nothing if too faint
  if (al <= 0.004f) al = 0;
  o[0] = (uint8_t)iround(c.r * 31 * k * al); o[1] = (uint8_t)iround(c.g * 63 * k * al); o[2] = (uint8_t)iround(c.b * 31 * k * al);
}

static void init() { prepareSeeds(); frame(); }
static void enter() { progReady = false; }   // shown again: the seeds already home are home (no flights)

static void update(float t, float dt) {
  const Pose tg = targets();
  glide(mTrunk, tg.trunk, KT(18) * 1.2f, dt); glide(mRecline, tg.recline, KT(18) * 1.2f, dt); glide(mTilt, tg.tilt, KT(18) * 1.2f, dt);
  glide(mHead, tg.head, KT(22) * 1.2f, dt); glide(mProt, tg.prot, KT(22) * 1.2f, dt); glide(mElev, tg.elev, KT(30) * 1.2f, dt);
  glide(mWilt, tg.wilt, KT(2), dt); glide(mAway, tg.away, KT(6), dt);
  const Pose p = {mTrunk.x, mRecline.x, mHead.x, mTilt.x, mProt.x, mElev.x, mWilt.x, mAway.x};

  // the day: time in view brings the seeds home; each flies for FLIGHT seconds
  const float home = fminf(SEEDS, deskSec / SEED_EVERY);
  for (int i = 0; i < SEEDS; i++) {
    float want = home > sk[i].order ? 1 : 0;
    prog[i] = progReady ? prog[i] + clampf(want - prog[i], -dt / FLIGHT, dt / FLIGHT) : want;
  }
  progReady = true;
  airWind += (p.tilt / MAX_TILT - airWind) * (1 - expf(-dt / AIR_EASE));
  airPhase += (AIR_DRIFT + AIR_GUST * airWind) * dt;

  // colours (poor health: green to murky olive, white seeds to dull beige), dimmed to half with nobody in view
  const float m = 0.75f * p.wilt;
  dimK = p.away > 0.001f ? 1 - 0.5f * p.away : 1;
  seedCol = cmul(cmix(SEEDC, {0.72f, 0.66f, 0.54f}, m), dimK);
  const Col beakCol = cmul(seedCol, 0.85f);
  const Col stem = cmul(cmix(STEM, {0.44f, 0.42f, 0.25f}, m), dimK), bract = cmul(cmix({0.15f, 0.50f, 0.28f}, {0.40f, 0.37f, 0.22f}, m), dimK);
  budCol = cmix({0.86f, 0.80f, 0.58f}, {0.60f, 0.52f, 0.36f}, m);   // (dimmed as it is drawn, highlight and all)

  const Cam cam = makeCamera(SWAY * sinf(6.2832f * t / SWAY_S));
  geometry(p, t, cam, true, airPhase, AIR_LEAN * airWind);

  // the seeds, ready to draw
  const float zc = geo.c.z;
  for (int i = 0; i < SEEDS; i++) {
    const Seed &sd = geo.seed[i];
    SeedDraw &w = sdw[i];
    float B[2] = {0, 0}, T[2] = {0, 0}, F[HAIRS][2] = {}, back = 0, front = 0;
    w.ga = w.gr = 0; w.gpass = 0;
    if (sd.air) {
      const float e = ss(0, 1, prog[i]);
      if (e <= 0) {   // far off in the air
        B[0] = sd.aB[0]; B[1] = sd.aB[1]; T[0] = sd.aT[0]; T[1] = sd.aT[1];
        for (int f = 0; f < HAIRS; f++) { F[f][0] = sd.aF[f][0]; F[f][1] = sd.aF[f][1]; }
        back = sd.alpha; w.gr = 1.3f * (0.5f + sd.kk); w.ga = 0.22f * sd.alpha;
      } else {        // flying home along a gentle bow
        float dx = sd.T.x - sd.aT[0], dy = sd.T.y - sd.aT[1], dl = sqrtf(dx * dx + dy * dy); if (dl < 1e-6f) dl = 1;
        float bow = 0.18f * dl * sinf((float)M_PI * e) * sk[i].bow, ox = -dy / dl * bow, oy = dx / dl * bow;
        T[0] = sd.aT[0] + (sd.T.x - sd.aT[0]) * e + ox; T[1] = sd.aT[1] + (sd.T.y - sd.aT[1]) * e + oy;
        B[0] = sd.aB[0] + (sd.B.x - sd.aB[0]) * e + ox; B[1] = sd.aB[1] + (sd.B.y - sd.aB[1]) * e + oy;
        for (int f = 0; f < HAIRS; f++) { F[f][0] = sd.aF[f][0] + (sd.F[f].x - sd.aF[f][0]) * e + ox; F[f][1] = sd.aF[f][1] + (sd.F[f].y - sd.aF[f][1]) * e + oy; }
        const float al = sd.alpha + (1 - sd.alpha) * e;
        back = al; w.gr = 1.8f; w.ga = 0.35f * al * ss(0, 0.2f, e);
      }
    } else if (sd.home) {   // on the head: split between behind the bud and in front of it
      B[0] = sd.B.x; B[1] = sd.B.y; T[0] = sd.T.x; T[1] = sd.T.y;
      for (int f = 0; f < HAIRS; f++) { F[f][0] = sd.F[f].x; F[f][1] = sd.F[f].y; }
      const float wf = fmaxf(ss(-0.3f * RB, 0.3f * RB, zc - sd.T.z), ss(0.02f, 0.3f, sd.lifted));
      back = wf < 0.999f ? 1 - wf : 0; front = wf > 0.001f ? wf : 0;
      w.gr = 1.8f + 1.3f * sd.lifted; w.ga = fminf(1, (0.3f + 0.35f * sd.lifted) * wf); w.gpass = 1;
    }
    w.tx = T[0]; w.ty = T[1];
    w.B[0] = pix(B[0]); w.B[1] = pix(B[1]); w.T[0] = pix(T[0]); w.T[1] = pix(T[1]);
    float ya = fminf(B[1], T[1]), yb = fmaxf(B[1], T[1]);
    for (int f = 0; f < HAIRS; f++) { w.F[f][0] = pix(F[f][0]); w.F[f][1] = pix(F[f][1]); ya = fminf(ya, F[f][1]); yb = fmaxf(yb, F[f][1]); }
    w.y0 = pix(ya - w.gr - 2); w.y1 = pix(yb + w.gr + 2);
    lineInk(w.beak[0], beakCol, 0.34f * 0.55f, back); lineInk(w.hair[0], seedCol, 0.26f * 0.55f, back);
    lineInk(w.beak[1], beakCol, 0.34f * 0.55f, front); lineInk(w.hair[1], seedCol, 0.26f * 0.55f, front);
  }
  // the stem and leaves, as outlines
  ribbonP2(geo.stem, geo.stemW, STEM_N + 1, stemPoly); stemInk = ink(stem, 0.96f);
  for (int j = 0; j < LEAVES; j++) {
    ribbonP2(geo.leaf[j], geo.leafW[j], LEAF_K + 1, leafPoly[j]);
    const Col lc = cmul(bract, geo.leafShade[j]);
    leafInk[j] = ink(lc, 1); leafInkFront[j] = ink(lc, geo.leafFront[j]);
  }
}

static void put(const SeedDraw &w, int side) {   // side: 0 behind the bud, 1 in front
  addLine(w.B[0], w.B[1], w.T[0], w.T[1], w.beak[side]);
  for (int f = 0; f < HAIRS; f++) addLine(w.T[0], w.T[1], w.F[f][0], w.F[f][1], w.hair[side]);
}

static void drawStrip() {
  for (int i = 0; i < SEEDS; i++) {   // far seeds, seeds flying home, and seeds behind the bud
    const SeedDraw &w = sdw[i];
    if (w.y1 < by0 || w.y0 >= by1) continue;
    put(w, 0);
    if (w.gpass == 0) addGlow(w.tx, w.ty, w.gr, seedCol, w.ga, 2);
  }
  for (int i = 0; i < STEM_N; i++) {   // the stem, a small four-sided piece per segment
    const float q[4][2] = {{stemPoly[i][0], stemPoly[i][1]}, {stemPoly[i + 1][0], stemPoly[i + 1][1]},
                           {stemPoly[2 * STEM_N - i][0], stemPoly[2 * STEM_N - i][1]}, {stemPoly[2 * STEM_N + 1 - i][0], stemPoly[2 * STEM_N + 1 - i][1]}};
    fillPoly(q, 4, stemInk);
  }
  for (int j = 0; j < LEAVES; j++) if (geo.leafFront[j] < 0.999f) fillPoly(leafPoly[j], 2 * (LEAF_K + 1), leafInk[j]);   // leaves behind
  drawBud(geo.c.x, geo.c.y, geo.rb, budCol, dimK);
  addGlow(geo.c.x, geo.c.y, geo.Rpx * 1.25f, seedCol, 0.16f, 1);
  for (int j = 0; j < LEAVES; j++) if (geo.leafFront[j] > 0.001f) fillPoly(leafPoly[j], 2 * (LEAF_K + 1), leafInkFront[j]);   // in front
  for (int i = 0; i < SEEDS; i++) {   // seeds in front, and the glowing seed tips
    const SeedDraw &w = sdw[i];
    if (w.y1 < by0 || w.y0 >= by1) continue;
    put(w, 1);
    if (w.gpass == 1) addGlow(w.tx, w.ty, w.gr, seedCol, w.ga, 2);
  }
}
}   // namespace dand
