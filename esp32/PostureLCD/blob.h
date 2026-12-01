// PostureLCD: the jello blob (src/blob.js), drawn flat from the front.
// Its body is the app's: the same springs and jiggle, a spine of 5 spheres (slump curls it, leaning rolls it over,
// forward head swells and droops the top), volume kept constant, 8 shoulder droplets budding off the top or bunching
// above it, colour by posture muddied by poor health, squash and dullness when unwell, dim and sleepy with nobody in
// view, and a face that blinks, smiles or frowns and blushes. Desk time grows a sprout every 20 min (up to 6 at 2 h),
// withering at poor health. Drawn as a 2D distance field (the spheres and droplets merged with the same gooey blends)
// lit like the jelly: soft light from the upper right, light through thin parts, a rim light and a satin sheen.
#pragma once
#include "common.h"

namespace blob {
static constexpr int NS = 5, SEGS = 4, ND = 8, NSPROUT = 6;
static constexpr float R_REST = 0.62f, HOVER = 1.35f, PIF = (float)M_PI;
static float V_REST;
// shoulder droplets: side (+1 = right), tension threshold, radius, scatter spot (x, height, forward), place in the bunch
static const float DROPS[ND][9] = {
  { 1, 0.15f, 0.085f,  0.22f, 0.44f,  0.10f,  0.55f,  0.30f,  0.35f},
  { 1, 0.40f, 0.062f,  0.62f, 0.36f, -0.15f,  0.95f, -0.35f, -0.10f},
  { 1, 0.60f, 0.055f,  0.08f, 0.66f, -0.20f,  0.15f,  1.00f, -0.30f},
  { 1, 0.78f, 0.050f,  0.45f, 0.58f,  0.25f,  0.45f, -0.80f,  0.60f},
  {-1, 0.20f, 0.080f, -0.30f, 0.40f,  0.15f, -0.60f,  0.20f,  0.40f},
  {-1, 0.45f, 0.058f, -0.66f, 0.34f, -0.05f, -0.90f, -0.45f, -0.20f},
  {-1, 0.65f, 0.052f, -0.12f, 0.60f,  0.22f, -0.10f,  0.95f,  0.25f},
  {-1, 0.80f, 0.048f, -0.50f, 0.64f, -0.22f, -0.45f, -0.80f, -0.55f},
};
static const float SPROUTS[NSPROUT][2] = {{0, 0}, {-0.45f, 0}, {0.48f, 0}, {-0.85f, 0.05f}, {0.88f, 0.05f}, {0.02f, -0.5f}};   // spread, lean back
static constexpr float SPROUT_MIN = 20, SPROUT_GROW_SEC = 3600, SPROUT_REACH = 0.5f, SPROUT_SCALE = 1.7f * R_REST / 0.55f;

struct Spring { float x, v, target, k; void step(float h) { v += (k * (target - x) - 2 * sqrtf(k) * v) * h; x += v * h; } };
struct Jiggle { float x, v, target, k, c; void step(float h) { v += (k * (target - x) - c * v) * h; x += v * h; } };
struct Jiggle3 { V3 x, v, target; float k, c; void step(float h) { const V3 a = (target - x) * k - v * c; v = v + a * h; x = x + v * h; } };
enum { S_TRUNK, S_LAT, S_HEAD, S_ROLL, S_STILT, S_PROT, S_ELEVL, S_ELEVR, S_HEALTH, S_PRES, NSP };
static Spring sp[NSP];
static Jiggle3 nodes[NS];
static Jiggle radii[NS];
struct Drop { Jiggle det; Spring bunch; V3 pos, prev, vel; bool init; };
static Drop drops[ND];
struct Sprout { float fin, sv, yaw, bend, big, small, rise[2], ly[2], rx[2], Hfull, growth; };   // today's look, and growth
static Sprout sprouts[NSPROUT];

// what the solve gives (world space, before the squash)
static V3 spine[NS], dropP[ND], tailP[ND], center, topDir;
static float rad[NS], dropR[ND], tailR[ND];
static float pitchV = 0, sq = 1, gloss = 1, clearV = 1, lump = 0, dimB = 1, wiltV = 0, tensionV = 0, awakeV = 1, AV = 0;
static Col spineCol[NS], dropCol;   // linear

static void volumeCoeffs(const float *prof, float seg, float &a, float &b) {
  a = 0;
  for (int k = 0; k < SEGS; k++) a += (PIF / 3) * seg * (prof[k] * prof[k] + prof[k] * prof[k + 1] + prof[k + 1] * prof[k + 1]);
  b = (2.f / 3) * PIF * (prof[0] * prof[0] * prof[0] + prof[SEGS] * prof[SEGS] * prof[SEGS]);
}
static float solveR(float a, float b, float V) {
  float R = 0.6f;
  for (int i = 0; i < 10; i++) R -= (a * R * R + b * R * R * R - V) / (2 * a * R + 3 * b * R * R);
  return R;
}

static void solve(float time, float h) {
  const float curl = sp[S_TRUNK].x, lean = sp[S_LAT].x, head = sp[S_HEAD].x, stilt = sp[S_STILT].x;
  const float prot = sp[S_PROT].x, elevL = sp[S_ELEVL].x, elevR = sp[S_ELEVR].x, health = sp[S_HEALTH].x;
  const float wilt = 1 - ss(0.25f, 0.78f, health), A = fabsf(lean);
  const float presence = clampf(sp[S_PRES].x, 0, 1), awake = ss(0.2f, 0.8f, presence);
  auto tensionSide = [&](float side) { return clampf(fmaxf(prot, side > 0 ? elevR : elevL) + 0.3f * ss(0.5f, 1, wilt), 0, 1); };
  // shoulders -> droplets (first: they take volume from the body)
  float dropVol = 0;
  for (int i = 0; i < ND; i++) {
    const float side = DROPS[i][0], th = DROPS[i][1], r = DROPS[i][2]; Drop &d = drops[i];
    d.bunch.target = prot / (prot + (side > 0 ? elevR : elevL) + 1e-3f);   // rolled forward vs raised
    if (h) d.bunch.step(h);
    d.det.target = ss(th, th + 0.06f, tensionSide(side));
    d.det.k = lerpf(45, 10, clampf(d.bunch.x, 0, 1)); d.det.c = 2 * 0.42f * sqrtf(d.det.k);
    if (h) d.det.step(h);
    dropVol += clampf(d.det.x, 0, 1) * (4.f / 3) * PIF * r * r * r;
  }
  // body: radius profile + length; the radius keeps the volume
  const float stretch = clampf(fabsf(curl) * 0.95f + A * 0.6f + head * 0.35f, 0, 1.2f);
  const float L = 1.0f * stretch - 0.12f * wilt;
  float prof[NS];
  for (int i = 0; i < NS; i++) prof[i] = fmaxf(0.3f, 1 + 0.5f * A * (1 - 2.f * i / SEGS));
  prof[SEGS] *= 1 + 0.25f * head; prof[SEGS - 1] *= 1 + 0.08f * head;
  float ca, cb; volumeCoeffs(prof, L / SEGS, ca, cb);
  const float breath = 1 + lerpf(0.035f, 0.016f, awake) * sinf(time * lerpf(0.9f, 1.8f, awake));
  const float R = solveR(ca, cb, fmaxf(0.35f, V_REST - dropVol));
  for (int i = 0; i < NS; i++) { radii[i].target = R * prof[i] * breath; if (h) radii[i].step(h); rad[i] = radii[i].x; }
  // spine: forward C-curve (slump), neck droop (forward head), sideways roll that curls over (lean)
  const float curlTot = curl * 2.2f + wilt * 0.3f, neck = head + wilt * 0.35f, rollTot = lean * 1.3f, seg = L / SEGS;
  float pitch = 0, rl = 0; V3 dir = {0, 1, 0};
  nodes[0].target = {0, 0, 0};
  for (int k = 0; k < SEGS; k++) {
    const float w = (k + 1) / 10.f;
    pitch += curlTot * w + (k == SEGS - 1 ? neck : k == SEGS - 2 ? neck * 0.3f : 0);
    rl += rollTot * w + (k == SEGS - 1 ? stilt * DEG * 0.4f : 0);
    dir = {sinf(rl), cosf(rl) * cosf(pitch), cosf(rl) * sinf(pitch)};
    nodes[k + 1].target = nodes[k].target + dir * seg;
    const float wob = 0.012f * k * awake * ss(0, 0.3f, stretch);   // idle wobble once it's out of sphere shape
    nodes[k + 1].target.x += wob * sinf(time * 2.1f + k);
    nodes[k + 1].target.z += wob * cosf(time * 1.7f + k);
  }
  topDir = dir; pitchV = pitch;
  // float: the centre of mass at the hover point, which bobs and sinks as it wilts or sleeps
  const float hover = HOVER - 0.4f * wilt - 0.15f * (1 - presence) + 0.07f * sinf(time * 1.3f) * lerpf(0.4f, 1, awake);
  float wsum = 0; V3 cm = {0, 0, 0};
  for (int k = 0; k < NS; k++) { const float w = rad[k] * rad[k] * rad[k]; cm = cm + nodes[k].target * w; wsum += w; }
  const V3 shift = cm * (-1 / wsum) + V3{0, hover, 0};
  for (int k = 0; k < NS; k++) nodes[k].target = nodes[k].target + shift;
  center = {0, hover, 0};
  nodes[0].x = nodes[0].target;
  for (int k = 1; k < NS; k++) if (h) nodes[k].step(h);
  for (int k = 0; k < NS; k++) spine[k] = nodes[k].x;
  // droplets: scattered over the head (raised) or bunched above it (rolled forward)
  const float tension = fmaxf(tensionSide(1), tensionSide(-1));
  const V3 crown = nodes[SEGS].x; const float ra = rad[SEGS];
  const V3 up = norm(mix(V3{0, 1, 0}, topDir, 0.5f));
  V3 bunchC = crown + up * (ra * 0.95f + 0.44f); bunchC.z += 0.16f;
  const float spin = time * 0.12f, cs = cosf(spin), sn = sinf(spin), rb = 0.095f;
  for (int i = 0; i < ND; i++) {
    const float *D = DROPS[i]; const float r = D[2]; Drop &d = drops[i];
    const float det = fmaxf(0, d.det.x), b = clampf(d.bunch.x, 0, 1), x = D[3], cap = sqrtf(fmaxf(0.12f, 1 - x * x));
    V3 sOut = crown + up * (ra * cap * 0.95f + D[4]); sOut.x += x * ra; sOut.z += D[5] * ra;
    sOut.y += 0.02f * sinf(time * (0.9f + 0.23f * i) + i * 1.7f);
    V3 sIn = crown + up * (ra * cap * 0.6f); sIn.x += x * ra * 0.75f; sIn.z += D[5] * ra * 0.6f;
    const V3 scatter = mix(sIn, sOut, det);
    const float bx = (D[6] * cs + D[8] * sn) * rb, bz = (-D[6] * sn + D[8] * cs) * rb, by = D[7] * rb;
    const V3 bOut = {bunchC.x + bx, bunchC.y + by, bunchC.z + bz};
    V3 bIn = crown + up * (ra * 0.62f); bIn.z += 0.08f; bIn.x += bx * 0.4f;
    bIn = mix(bIn, bOut, det);
    d.prev = d.pos; d.pos = mix(scatter, bIn, b);
    d.pos.y = fmaxf(d.pos.y, r * 0.9f);
    d.pos = {clampf(d.pos.x, -2.3f, 2.3f), clampf(d.pos.y, -0.02f, 3.3f), clampf(d.pos.z, -2.3f, 2.3f)};
    if (h && d.init) d.vel = mix(d.vel, (d.pos - d.prev) * (1 / h), 1 - expf(-h * 10));
    d.init = true;
    const float rr = r * (0.7f + 0.3f * clampf(det, 0, 1)), maxTail = 0.08f * clampf(det, 0, 1);
    V3 tl = d.vel * -0.04f; const float tlen = len3(tl);
    if (tlen > maxTail) tl = tl * (maxTail / tlen);
    dropP[i] = d.pos; dropR[i] = rr; tailP[i] = d.pos + tl; tailR[i] = rr * 0.35f;
  }
  // colour by posture, muddied by poor health
  const float wts[5] = {fmaxf(0, curl), fmaxf(0, -curl), head, A, fmaxf(prot, fmaxf(elevL, elevR))};
  const int cols[5] = {C_SLUMP, C_RECLINE, C_HEAD, C_LEAN, C_TENSE};
  Col mixc = {0, 0, 0}; float total = 0, peak = 0;
  for (int i = 0; i < 5; i++) { mixc = cadd(mixc, cmul(linOf(pal[cols[i]]), wts[i])); total += wts[i]; peak = fmaxf(peak, wts[i]); }
  Col base = linOf(pal[C_CALM]);
  if (total > 1e-3f) base = cmix(base, cmul(mixc, 1 / total), ss(0, 0.7f, peak));
  base = cmix(base, linOf(pal[C_MURKY]), wilt * 0.6f);
  for (int i = 0; i < NS; i++) spineCol[i] = cmul(base, lerpf(0.8f - 0.25f * A, 1.12f + 0.12f * A, (float)i / SEGS));
  dropCol = cmul(base, 1.08f);
  // wellbeing: squash, gloss, clarity, lumps; presence: dim
  sq = 1 - 0.26f * wilt; gloss = lerpf(1, 0.2f, wilt); clearV = lerpf(1, 0.25f, wilt);
  lump = 0.004f + 0.012f * tension + 0.006f * wilt; dimB = lerpf(0.5f, 1, presence);
  wiltV = wilt; tensionV = tension; awakeV = awake; AV = A;
}

// ---- the 3D distance field (as bodySDF), to seat the face on the surface ----
static float sdRoundCone(V3 p, V3 a, V3 b, float r1, float r2) {
  const V3 ba = b - a, pa = p - a; const float l2 = dot(ba, ba), rr = r1 - r2;
  if (l2 < rr * rr + 1e-5f) return fminf(len3(pa) - r1, len3(p - b) - r2);
  const float a2 = l2 - rr * rr, il2 = 1 / l2, y = dot(pa, ba), z = y - l2;
  const V3 xv = pa * l2 - ba * y; const float x2 = dot(xv, xv), y2 = y * y * l2, z2 = z * z * l2;
  const float k = (rr > 0 ? 1 : rr < 0 ? -1 : 0) * rr * rr * x2;
  if ((z > 0 ? 1 : z < 0 ? -1 : 0) * a2 * z2 > k) return sqrtf(x2 + z2) * il2 - r2;
  if ((y > 0 ? 1 : y < 0 ? -1 : 0) * a2 * y2 < k) return sqrtf(x2 + y2) * il2 - r1;
  return (sqrtf(x2 * a2 * il2) + y * rr) * il2 - r1;
}
// Droplets still tucked under the surface (not budding yet) don't change the outline: they're left out.
static bool dOn[ND];
static float bodySDF(V3 p) {
  float d = sdRoundCone(p, spine[0], spine[1], rad[0], rad[1]);
  for (int i = 1; i < NS - 1; i++) d = smin(d, sdRoundCone(p, spine[i], spine[i + 1], rad[i], rad[i + 1]), 0.06f);
  float dd = 1e5f;
  for (int i = 0; i < ND; i++) if (dOn[i]) { const float c = sdRoundCone(p, dropP[i], tailP[i], dropR[i], tailR[i]); dd = dd > 1e4f ? c : smin(dd, c, 0.022f); }
  return dd > 1e4f ? d : smin(d, dd, 0.24f);
}

// ---- the camera: the app's 320x240 view of the blob (lcdCamera), straight on ----
static const V3 CAM = {0, 1.9f, 5.0f};
static V3 camF, camR, camU;
static float focalPx, ppw;   // pixels per unit of distance (focal length), and per unit at the blob
static inline void proj(V3 p, float &x, float &y, float &z) {
  const V3 q = p - CAM; z = dot(q, camF);
  x = W / 2 + focalPx * dot(q, camR) / z; y = H / 2 - focalPx * dot(q, camU) / z;
}
static inline V3 toWorld(V3 p) { const float sx = 1 / sqrtf(sq); return {p.x * sx, center.y + (p.y - center.y) * sq, p.z * sx}; }

// ---- the face (screen) ----
static float fcX, fcY, fRx, fRy, fUx, fUy, fInv[4], faceS, faceRadW, blushAmt, eyeOpen, smileV;
static V3 faceF;
struct Ell { float x, y, ax, ay, bx, by; };   // an ellipse: centre and its two half-axes (pixels)
static Ell eyes[2];
static float hiX[2], hiY[2], hiR, mouth[5][2], mouthR;

static V3 onSurface(V3 o0, V3 Rt, V3 U, V3 F, float x, float y, float S, float frad) {
  const V3 o = o0 + Rt * (x * S) + U * (y * S);
  float lo = -0.3f, hi = frad * 2.5f;
  for (int i = 0; i < 12; i++) { const float m = (lo + hi) / 2; if (bodySDF(o + F * m) < 0) lo = m; else hi = m; }
  return toWorld(o + F * lo);
}
static void screenVec(V3 at, V3 v, float &x, float &y) {   // a small 3D offset at `at`, as a screen offset (pixels)
  float ax, ay, az, bx, by, bz; proj(at, ax, ay, az); proj(at + v, bx, by, bz); x = bx - ax; y = by - ay;
}
static void face(float time) {
  const V3 top = spine[SEGS];
  const float fp = clampf(pitchV * 0.3f, -0.4f, 0.35f);   // the face follows half the droop, so it stays visible
  const V3 F = {0, -sinf(fp), cosf(fp)};
  V3 U = mix(V3{0, 1, 0}, topDir, 0.3f); U = norm(U - F * dot(U, F));
  V3 Rt = norm(cross(U, F));
  const float roll = -sp[S_ROLL].x * DEG * 0.9f;
  Rt = rotAxis(Rt, F, roll); U = rotAxis(U, F, roll);
  const float A = AV;
  V3 tmp = mix(center, top, lerpf(0.55f, 0.3f, ss(0, 0.8f, A)));
  tmp.x = lerpf(center.x, tmp.x, 1 - 0.7f * ss(0, 0.8f, A));
  const float frad = (rad[2] + rad[3] + rad[4]) / 3, S = frad / 0.55f;
  faceS = S; faceRadW = frad; faceF = F;
  const float ph = fmodf(time, 3.7f), blink = ph < 0.14f ? fabsf(ph - 0.07f) / 0.07f : 1;
  eyeOpen = awakeV * lerpf(1, 0.45f, wiltV) * blink;
  const float strain = fmaxf(fmaxf(fabsf(sp[S_TRUNK].x), sp[S_HEAD].x), fmaxf(A * 0.8f, tensionV));
  smileV = clampf(clampf(1 - 1.7f * strain - 1.6f * wiltV, -1, 1), -1.5f, 1.9f);
  blushAmt = (1 - wiltV) * (1 - 0.5f * tensionV) * awakeV;
  const V3 fc = onSurface(tmp, Rt, U, F, 0, 0, S, frad) + U * (-0.04f * frad);
  float z; proj(fc, fcX, fcY, z);
  screenVec(fc, Rt, fRx, fRy); screenVec(fc, U, fUx, fUy);   // the face's axes on screen (pixels per unit)
  const float det = fRx * fUy - fUx * fRy, id = fabsf(det) > 1e-6f ? 1 / det : 0;
  fInv[0] = fUy * id; fInv[1] = -fUx * id; fInv[2] = -fRy * id; fInv[3] = fRx * id;
  const float ex = 0.052f * S, ey = fmaxf(0.075f * eyeOpen, 0.007f) * S;
  for (int s = 0; s < 2; s++) {
    const V3 e = onSurface(tmp, Rt, U, F, s ? 0.18f : -0.18f, 0.05f, S, frad) + F * (-0.012f * S);
    Ell &E = eyes[s]; proj(e, E.x, E.y, z);
    screenVec(e, Rt * ex, E.ax, E.ay); screenVec(e, U * ey, E.bx, E.by);
    const V3 hi = e + Rt * (0.016f * S) + U * (0.028f * S * eyeOpen) + F * (0.024f * S);   // the sparkle
    proj(hi, hiX[s], hiY[s], z);
  }
  hiR = 0.017f * S * ss(0.45f, 0.75f, eyeOpen) * focalPx / z;
  for (int i = 0; i < 5; i++) {
    const float xn = i / 2.f - 1;
    const V3 m = onSurface(tmp, Rt, U, F, 0.065f * xn, -0.12f - smileV * 0.035f * (1 - xn * xn), S, frad);
    proj(m, mouth[i][0], mouth[i][1], z);
  }
  mouthR = fmaxf(0.7f, 0.009f * S * focalPx / z);
}

// ---- sprouts (desk time) ----
static const Col SPC_LEAF0 = hexCol(0x3a8a2a), SPC_LEAF1 = hexCol(0xa8da4e), SPC_STEM0 = hexCol(0x479232), SPC_STEM1 = hexCol(0x7cc044);
static const Col SPC_YEL = hexCol(0xf2d04e), SPC_OCH = hexCol(0xdc9c3c), SPC_BRN = hexCol(0x9a6230), SPC_DRY = hexCol(0xc2b04e);
struct Poly { float p[16][2]; int n; Ink ink; };
static Poly spPoly[NSPROUT * 7];
static int nSpPoly = 0;
static Col leafColour(float t, float k) {
  Col g = cmix(SPC_LEAF0, SPC_LEAF1, fminf(1, t * 1.05f));
  Col d = cmix(cmix(SPC_YEL, SPC_OCH, 0.8f * ss(0.45f, 1, t) * ss(0.45f, 1, k)), SPC_BRN, 0.7f * ss(0.82f, 1, t) * ss(0.75f, 1, k));
  return cmix(g, d, clampf((k - (1 - t) * 0.45f) / 0.55f, 0, 1));   // the tips go first
}
static inline V3 rotX(V3 v, float a) { const float c = cosf(a), s = sinf(a); return {v.x, v.y * c - v.z * s, v.y * s + v.z * c}; }
static inline V3 rotY(V3 v, float a) { const float c = cosf(a), s = sinf(a); return {v.x * c + v.z * s, v.y, -v.x * s + v.z * c}; }
static inline V3 rotZ(V3 v, float a) { const float c = cosf(a), s = sinf(a); return {v.x * c - v.y * s, v.x * s + v.y * c, v.z}; }
static void addPoly(const float (*pts)[2], const float *w, int n, Col c) {
  if (nSpPoly >= NSPROUT * 7) return;
  Poly &P = spPoly[nSpPoly++]; P.n = 2 * n; ribbonPoly(pts, w, n, P.p); P.ink = ink(c, 1);
}
struct M3 { V3 a, b, c; };   // a 3x3 matrix: where it takes x, y and z
static inline V3 mul(const M3 &m, V3 v) { return m.a * v.x + m.b * v.y + m.c * v.z; }
static inline M3 mmul(const M3 &A, const M3 &B) { return {mul(A, B.a), mul(A, B.b), mul(A, B.c)}; }
static M3 upMat(V3 d) { return {fromUp({1, 0, 0}, d), fromUp({0, 1, 0}, d), fromUp({0, 0, 1}, d)}; }
static M3 rotMat(int axis, float a) {
  const float c = cosf(a), s = sinf(a);
  if (axis == 0) return {{1, 0, 0}, {0, c, s}, {0, -s, c}};
  if (axis == 1) return {{c, 0, -s}, {0, 1, 0}, {s, 0, c}};
  return {{c, s, 0}, {-s, c, 0}, {0, 0, 1}};
}
static void sproutGeom(float time) {
  nSpPoly = 0;
  const float deskMin = deskSec / 60;
  const V3 crown = spine[SEGS], side = norm(cross(topDir, faceF));
  for (int i = 0; i < NSPROUT; i++) {
    const Sprout &s = sprouts[i];
    const float born = SPROUT_MIN * (i + 1), pop = ss(born, born + 3, deskMin);
    if (pop < 0.01f) continue;
    const float a = SPROUTS[i][0] + 0.06f * sinf(time * 1.1f + i * 2);
    const V3 d = norm(rotAxis(rotAxis(topDir, faceF, a), side, SPROUTS[i][1]));
    const V3 base = toWorld(crown + d * (rad[SEGS] * 0.965f));
    const float sc = SPROUT_SCALE * s.sv * lerpf(0.72f, 1, s.growth) * pop;
    const float droop = ss(0, 1, wiltV) * (0.85f + 0.15f * sinf(i * 2.3f)), k = ss(0, 0.8f, wiltV);
    const float Hs = s.Hfull * lerpf(0.35f, 1, s.growth), out = SPROUTS[i][0] == 0 ? 1 : (SPROUTS[i][0] > 0 ? 1 : -1);
    const M3 Sd = upMat(d);
    auto W3 = [&](V3 p) { return base + mul(Sd, p * sc); };
    // the stem: a gentle S-curve; withering bends it over
    V3 loc[7]; float x = 0, y = -0.014f, z = 0; const float seg = Hs / 6;
    for (int j = 0; j < 7; j++) {
      const float t = j / 6.f, ang = droop * 1.25f * powf(t, 1.3f);
      if (j) { x -= out * sinf(ang) * seg; y += cosf(ang) * seg; z += 0.3f * sinf(ang) * seg; }
      loc[j] = {x + s.bend * sinf(PIF * t) * (1 - droop), y, z};
    }
    float pts[7][2], wd[7], zz;
    for (int j = 0; j < 7; j++) { proj(W3(loc[j]), pts[j][0], pts[j][1], zz); wd[j] = 2 * lerpf(0.0105f, 0.0072f, j / 6.f) * sc * focalPx / zz + 0.6f; }
    const Col stemC = cmul(cmix(cmix(SPC_STEM0, SPC_STEM1, 0.5f), SPC_DRY, clampf((k - 0.3f) / 0.4f, 0, 1)), 0.85f * dimB);
    addPoly(pts, wd, 7, stemC);
    // the leaf pair at the tip, turned with the stem's end and the sprout's own yaw
    const V3 end = loc[6];
    const M3 top = mmul(upMat(norm(loc[6] - loc[5])), rotMat(1, s.yaw));
    for (int l = 0; l < 2; l++) {
      const float len = l ? s.small : s.big, wid = len * 0.33f, sl = 1 - 0.15f * droop;
      const M3 piv = mmul(rotMat(1, s.ly[l]), mmul(rotMat(2, s.rise[l] - 0.95f * droop), rotMat(0, s.rx[l])));
      const M3 L = mmul(top, piv);
      float lp[7][2], lw[7];
      for (int j = 0; j < 7; j++) {
        const float t = j / 6.f, sn = sinf(PIF * powf(t, 0.8f)), wv = wid * powf(fmaxf(sn, 0), 0.7f);
        const V3 cl = {t * len, len * (0.22f * t - 0.27f * t * t), 0};
        const V3 c = W3(end + mul(L, cl) * sl), e = W3(end + mul(L, cl + V3{0, 0, wv}) * sl);
        float ex, ey; proj(c, lp[j][0], lp[j][1], zz); proj(e, ex, ey, zz);
        lw[j] = 2 * sqrtf((ex - lp[j][0]) * (ex - lp[j][0]) + (ey - lp[j][1]) * (ey - lp[j][1])) + 0.5f;
      }
      for (int b = 0; b < 3; b++) {   // three bands, base to tip
        float bp[3][2], bw[3];
        for (int q = 0; q < 3; q++) { const int j = b * 2 + q; bp[q][0] = lp[j][0]; bp[q][1] = lp[j][1]; bw[q] = lw[j]; }
        addPoly(bp, bw, 3, cmul(leafColour((b + 0.5f) / 3, k), 0.85f * dimB));
      }
    }
  }
}

// ---- 2D drawing: the body as a distance field on the grid ----
// IQ's uneven capsule (a circle swept to a smaller one), with what doesn't change over the frame worked out once
struct Cap { float ax, ay, bx, by, ra, rb, h, invh, b, cx; bool simple; };
static void makeCap(Cap &c, float ax, float ay, float bx, float by, float ra, float rb) {
  c.ax = ax; c.ay = ay; c.bx = bx - ax; c.by = by - ay; c.ra = ra; c.rb = rb;
  c.h = c.bx * c.bx + c.by * c.by; c.b = ra - rb;
  c.simple = c.h < c.b * c.b + 1e-3f;   // one circle inside the other
  c.invh = c.simple ? 0 : 1 / c.h; c.cx = c.simple ? 0 : sqrtf(c.h - c.b * c.b);
}
static inline float sdCap(const Cap &c, float px, float py, float &t) {
  px -= c.ax; py -= c.ay;
  if (c.simple) {
    const float d0 = sqrtf(px * px + py * py) - c.ra, ex = px - c.bx, ey = py - c.by, d1 = sqrtf(ex * ex + ey * ey) - c.rb;
    t = d0 < d1 ? 0 : 1; return fminf(d0, d1);
  }
  float qx = (px * c.by - py * c.bx) * c.invh; const float qy = (px * c.bx + py * c.by) * c.invh;
  t = clampf(qy, 0, 1); qx = fabsf(qx);
  const float k = c.cx * qy - c.b * qx, n = qx * qx + qy * qy;
  if (k < 0) return sqrtf(c.h * n) - c.ra;
  if (k > c.cx) return sqrtf(fmaxf(0, c.h * (n + 1 - 2 * qy))) - c.rb;
  return c.cx * qx + c.b * qy - c.ra;
}
static Cap caps[SEGS], dcaps[ND];
static float sX[NS], sY[NS], sR[NS], dX[ND], dY[ND], dR2[ND], tX[ND], tY[ND], tR2[ND], cxs, cys;
static float wLut[257], specLut[257];   // exp(-x) for x in -8..24 (colour weights); the sheen for this frame's gloss
static Col aces(Col c) {
  c = cmul(c, 1 / 0.6f);
  const float a = 0.59719f * c.r + 0.35458f * c.g + 0.04823f * c.b, b = 0.07600f * c.r + 0.90834f * c.g + 0.01566f * c.b, d = 0.02840f * c.r + 0.13383f * c.g + 0.83777f * c.b;
  auto f = [](float v) { return (v * (v + 0.0245786f) - 0.000090537f) / (v * (0.983729f * v + 0.4329510f) + 0.238081f); };
  const float x = f(a), y = f(b), z = f(d);
  return {clampf(1.60475f * x - 0.53108f * y - 0.07367f * z, 0, 1), clampf(-0.10208f * x + 1.10813f * y - 0.00605f * z, 0, 1),
          clampf(-0.00327f * x - 0.07276f * y + 1.07602f * z, 0, 1)};
}
static const V3 SUN = {3 / 8.6023f, 7 / 8.6023f, 4 / 8.6023f}, RIML = {-4 / 5.831f, 3 / 5.831f, -3 / 5.831f};

static float gS, gK06, gK022, gKK, gLump, gWk, gTime, gBack;
static V3 gV, gHv;
// pass 1, rows of one core: the distance to the outline, the colour there and the size of the part
static void distRows(int part) {
  const int i0 = gBox[0], i1 = gBox[1], j0 = gBox[2], j1 = gBox[3];
  for (int i = i0 + part; i <= i1; i += 2) for (int j = j0; j <= j1; j++) {
    const float ux = cxs + (j * CELL + 0.5f - cxs) * gS, uy = cys + (i * CELL + 0.5f - cys) / sq;   // unsquashed
    float t, dsi[SEGS], tsi[SEGS];
    float d = sdCap(caps[0], ux, uy, t); dsi[0] = d; tsi[0] = t;
    for (int q = 1; q < SEGS; q++) { const float c = sdCap(caps[q], ux, uy, t); dsi[q] = c; tsi[q] = t; d = smin(d, c, gK06); }
    float dd = 1e5f;
    for (int q = 0; q < ND; q++) {
      if (!dOn[q]) continue;
      const float ex = ux - dX[q], ey = uy - dY[q], lim = dR2[q] + 2 * (tR2[q] + 2) + fmaxf(d, 0) + gKK;
      if (ex * ex + ey * ey > lim * lim) continue;
      const float c = sdCap(dcaps[q], ux, uy, t);
      dd = dd > 1e4f ? c : smin(dd, c, gK022);
    }
    float dist = dd > 1e4f ? d : smin(d, dd, gKK);
    const float wx = (ux - W / 2) / ppw, wy = 1.3f + (H / 2 - uy) / ppw;
    dist += gLump * fsin(wx * 9 + gTime * 1.7f) * fsin(wy * 8 - gTime * 1.3f) * fsin(3 + gTime * 1.1f);
    const int k = i * GW + j;
    gD[k] = dist * sq;
    if (dist * sq > 1.5f * CELL + 1) continue;
    // its colour: the spine colours blended by closeness; droplets their own through the gooey neck
    Col acc = {0, 0, 0}; float ws = 0, rl = 0;
    for (int q = 0; q < SEGS; q++) {
      const float w = wLut[(int)(clampf(dsi[q] * gWk + 8, 0, 32) * 8)];
      acc = cadd(acc, cmul(cmix(spineCol[q], spineCol[q + 1], tsi[q]), w)); ws += w;
      rl += w * lerpf(sR[q], sR[q + 1], tsi[q]);
    }
    const float dm = dd > 1e4f ? 0 : ss(-gKK, gKK, d - dd);
    const Col alb = cmix(cmul(acc, 1 / fmaxf(ws, 1e-6f)), dropCol, dm);
    gR[k] = alb.r; gG[k] = alb.g; gB[k] = alb.b;
    gA[k] = lerpf(rl / fmaxf(ws, 1e-6f), 0.08f * ppw, dm);   // the size of the part here (pixels)
  }
}
// pass 2, rows of one core: light it
static void lightRows(int part) {
  const int i0 = gBox[0], i1 = gBox[1], j0 = gBox[2], j1 = gBox[3];
  const V3 v = gV, hv = gHv;
  for (int i = i0 + part; i <= i1; i += 2) for (int j = j0; j <= j1; j++) {
    const int k = i * GW + j; const float dpx = gD[k];
    if (dpx > 1.5f * CELL + 1) { gR[k] = gG[k] = gB[k] = 0; continue; }
    const Col col = {gR[k], gG[k], gB[k]};
    float gx = gD[min(k + 1, i * GW + j1)] - gD[max(k - 1, i * GW + j0)], gy = gD[max(k - GW, i0 * GW + j)] - gD[min(k + GW, i1 * GW + j)];
    const float gl = sqrtf(gx * gx + gy * gy); if (gl > 1e-6f) { gx /= gl; gy /= gl; } else { gx = 0; gy = 1; }
    const float rl = fmaxf(gA[k], 1), dl = fmaxf(-dpx / sq, 0);
    const float cosi = dl < rl ? sqrtf(dl * (2 * rl - dl)) / rl : 1, sT = sqrtf(fmaxf(0, 1 - cosi * cosi));
    const V3 n = norm(camR * (gx * sT) + camU * (gy * sT) + v * cosi);
    const float diff = clampf((dot(n, SUN) + 0.15f) / 1.15f, 0, 1), hemi = 0.5f + 0.5f * n.y;
    const float thin = clampf((0.25f - rl / ppw) / 0.2f, 0, 1) * 0.8f;   // thin parts let light through
    Col lit = cmul(col, 0.13f + 0.25f * hemi + 0.85f * diff);
    const Col glw = cmul({pow08(col.r), pow08(col.g), pow08(col.b)}, (0.3f + 1.1f * thin) * (0.7f + 0.6f * gBack));
    lit = cmix(lit, cadd(cmul(lit, 0.5f), glw), 0.6f * clearV);
    lit = cadd(lit, cmul(col, 0.3f * fmaxf(dot(n, RIML), 0)));
    // blush: a soft flush under the jelly, on the front
    const float ox = j * CELL + 0.5f - fcX, oy = i * CELL + 0.5f - fcY;
    const float fx = (fInv[0] * ox + fInv[1] * oy) / faceS, fy = (fInv[2] * ox + fInv[3] * oy) / faceS;
    if (blushAmt > 0.01f && fx * fx + fy * fy < 1.6f * 1.6f * (faceRadW / faceS) * (faceRadW / faceS)) {
      float bl = 0;
      for (int sgn = -1; sgn <= 1; sgn += 2) { const float a = fx - sgn * 0.31f, b = (fy + 0.06f) * 1.7f; bl = fmaxf(bl, 1 - ss(0.02f, 0.075f, sqrtf(a * a + b * b))); }
      lit = cmix(lit, {0.75f, 0.315f, 0.4125f}, bl * blushAmt * 0.55f * ss(0.1f, 0.4f, dot(n, faceF)));
    }
    // satin skin
    const float om = 1 - fmaxf(dot(n, v), 0), fres = om * om * om, spc = specLut[(int)(fmaxf(dot(n, hv), 0) * 256)];
    const V3 r = n * (2 * dot(v, n)) - v;
    const Col sky = cmix({0.05f, 0.06f, 0.07f}, {0.75f, 0.85f, 1.0f}, ss(-0.2f, 0.8f, r.y));
    lit = cadd(lit, cadd(Col{spc, spc, spc}, cmul(cadd(cmul(sky, 0.06f * gloss), cmul(col, 0.18f)), fres)));
    const Col o = aces(cmul(lit, dimB));
    gR[k] = srgbFast(o.r); gG[k] = srgbFast(o.g); gB[k] = srgbFast(o.b);
  }
}
static void buildGrid(float time) {
  float z;
  proj(center, cxs, cys, z); ppw = focalPx / z;
  float x0 = 1e9f, x1 = -1e9f, y0 = 1e9f, y1 = -1e9f;
  auto grow = [&](float x, float y, float r) { x0 = fminf(x0, x - r); x1 = fmaxf(x1, x + r); y0 = fminf(y0, y - r); y1 = fmaxf(y1, y + r); };
  for (int i = 0; i < NS; i++) { proj(spine[i], sX[i], sY[i], z); sR[i] = rad[i] * focalPx / z; grow(sX[i], sY[i], sR[i]); }
  for (int i = 0; i < SEGS; i++) makeCap(caps[i], sX[i], sY[i], sX[i + 1], sY[i + 1], sR[i], sR[i + 1]);
  for (int i = 0; i < ND; i++) {
    if (!dOn[i]) continue;
    proj(dropP[i], dX[i], dY[i], z); dR2[i] = dropR[i] * focalPx / z; grow(dX[i], dY[i], dR2[i]);
    proj(tailP[i], tX[i], tY[i], z); tR2[i] = tailR[i] * focalPx / z;
    makeCap(dcaps[i], dX[i], dY[i], tX[i], tY[i], dR2[i], tR2[i]);
  }
  gS = sqrtf(sq); gK06 = 0.06f * ppw; gK022 = 0.022f * ppw; gKK = 0.24f * ppw; gLump = lump * ppw; gWk = 8 / ppw; gTime = time;
  const float m = gKK / 4 + gLump + 4;
  // the box worth computing, squashed (wider and shorter about the centre)
  const int j0 = max(0, ifloor((cxs + (x0 - m - cxs) / gS) / CELL)), j1 = min(GW - 1, iceil((cxs + (x1 + m - cxs) / gS) / CELL));
  const int i0 = max(0, ifloor((cys + (y0 - m - cys) * sq) / CELL)), i1 = min(GH - 1, iceil((cys + (y1 + m - cys) * sq) / CELL));
  gridBegin(i0, i1, j0, j1);
  split(distRows);
  gV = norm(CAM - V3{0, 1.3f, 0}); gHv = norm(SUN + gV);
  gBack = powf(clampf(dot(gV, SUN * -1) * 0.5f + 0.5f, 0, 1), 2);
  const float gexp = lerpf(6, 18, gloss);
  for (int i = 0; i <= 256; i++) specLut[i] = powf(i / 256.f, gexp) * 0.09f * gloss;
  split(lightRows);
  gridRows(1);
}

// ---- the face, drawn over the body (anti-aliased) ----
static void blendCov(uint16_t *q, Col c, float a) { if (a > 0.01f) blendPx(q, ink(c, fminf(1, a))); }
static void drawFace() {
  const Col dark = cmul({0.13f, 0.09f, 0.13f}, dimB), white = cmul({0.92f, 0.92f, 0.94f}, dimB);
  const int y0 = max(by0, ifloor(fminf(fcY, eyes[0].y) - 40)), y1 = min(by1 - 1, iceil(fcY + 40));
  if (y0 > y1) return;
  for (int s = 0; s < 2; s++) {   // eyes: dark beads with a white sparkle
    const Ell &E = eyes[s];
    const float det = E.ax * E.by - E.bx * E.ay; if (fabsf(det) < 1e-4f) continue;
    const float mn = fminf(sqrtf(E.ax * E.ax + E.ay * E.ay), sqrtf(E.bx * E.bx + E.by * E.by));
    const float ext = fmaxf(fabsf(E.ax) + fabsf(E.bx), fabsf(E.ay) + fabsf(E.by)) + 1.5f;
    for (int y = max(y0, ifloor(E.y - ext)); y <= min(y1, iceil(E.y + ext)); y++)
      for (int x = max(0, ifloor(E.x - ext)); x <= min(W - 1, iceil(E.x + ext)); x++) {
        const float ox = x + 0.5f - E.x, oy = y + 0.5f - E.y;
        const float a = (ox * E.by - oy * E.bx) / det, b = (oy * E.ax - ox * E.ay) / det, r = sqrtf(a * a + b * b);
        blendCov(px(x, y), dark, clampf((1 - r) * fmaxf(mn, 0.8f) + 0.5f, 0, 1));
        const float dh = sqrtf((x + 0.5f - hiX[s]) * (x + 0.5f - hiX[s]) + (y + 0.5f - hiY[s]) * (y + 0.5f - hiY[s]));
        if (hiR > 0.05f) blendCov(px(x, y), white, clampf(hiR - dh + 0.5f, 0, 1));
      }
  }
  // the mouth: a dark groove
  float mx0 = 1e9f, mx1 = -1e9f, my0 = 1e9f, my1 = -1e9f;
  for (auto &m : mouth) { mx0 = fminf(mx0, m[0]); mx1 = fmaxf(mx1, m[0]); my0 = fminf(my0, m[1]); my1 = fmaxf(my1, m[1]); }
  for (int y = max(y0, ifloor(my0 - mouthR - 1)); y <= min(y1, iceil(my1 + mouthR + 1)); y++)
    for (int x = max(0, ifloor(mx0 - mouthR - 1)); x <= min(W - 1, iceil(mx1 + mouthR + 1)); x++) {
      float best = 1e9f;
      for (int i = 0; i < 4; i++) {
        const float ax = mouth[i][0], ay = mouth[i][1], bx = mouth[i + 1][0] - ax, by = mouth[i + 1][1] - ay;
        const float pxx = x + 0.5f - ax, pyy = y + 0.5f - ay, l2 = bx * bx + by * by;
        const float h = l2 > 1e-6f ? clampf((pxx * bx + pyy * by) / l2, 0, 1) : 0;
        const float ex = pxx - bx * h, ey = pyy - by * h;
        best = fminf(best, sqrtf(ex * ex + ey * ey));
      }
      blendCov(px(x, y), dark, 0.92f * clampf(mouthR - best + 0.5f, 0, 1));
    }
}

// ---- the day, and the visual ----
static float rnd01() { return (esp_random() & 0xffffff) / 16777216.f; }
// A sprout's look for the day: how tall it ends up (share of the limit), leaf size, turn and bend (as the app's
// seedSprout); the rest is fixed per sprout.
static void lookSprout(int i, float fin, float sv, float yaw, float bend) {
  Sprout &s = sprouts[i];
  auto q = [&](int k) { return 0.5f + 0.5f * sinf(i * 12.9898f + k * 78.233f); };
  s.fin = fin; s.sv = sv; s.yaw = yaw; s.bend = bend;
  s.big = 0.084f + 0.012f * q(3); s.small = s.big * (0.72f + 0.16f * q(4));
  s.rise[0] = 0.32f + 0.16f * q(5); s.rise[1] = 0.26f + 0.18f * q(7);
  s.ly[0] = 0; s.ly[1] = PIF + (q(6) - 0.5f) * 0.5f;
  for (int l = 0; l < 2; l++) s.rx[l] = (cosf(s.ly[l]) >= 0 ? 1 : -1) * (0.85f + 0.25f * q(8));
  // full-grown stem: its top (with the leaves) reaches its share of the limit above the head
  const float sc = SPROUT_SCALE * s.sv, rb = 0.965f * R_REST, limit = 0.985f * R_REST * (1 + SPROUT_REACH * s.fin);
  s.Hfull = clampf((limit - rb) / sc - s.big * sinf(s.rise[0]) - 0.007f, 0.02f, 0.4f);
}
static void seedSprouts() {   // a new day, counted here: a new random look, back to seedlings
  for (int i = 0; i < NSPROUT; i++) {
    const float fin = 0.6f + 0.4f * rnd01(), sv = 0.9f + 0.2f * rnd01(), yaw = (rnd01() - 0.5f) * 0.9f, bend = (rnd01() - 0.5f) * 0.018f;
    lookSprout(i, fin, sv, yaw, bend);
    sprouts[i].growth = 0;
  }
}
// The app's sprouts (its day message, 6 bytes each): growth (uint16 LE, /65535), and today's look: how tall
// ((x - 0.6) / 0.4 * 255), leaf size ((x - 0.9) / 0.2 * 255), turn (int8, rad x 250), bend (int8, x 12000).
static void setSprouts(const uint8_t *m) {
  for (int i = 0; i < NSPROUT; i++, m += 6) {
    const float fin = 0.6f + 0.4f * m[2] / 255, sv = 0.9f + 0.2f * m[3] / 255, yaw = (int8_t)m[4] / 250.f, bend = (int8_t)m[5] / 12000.f;
    Sprout &s = sprouts[i];
    if (fin != s.fin || sv != s.sv || yaw != s.yaw || bend != s.bend) lookSprout(i, fin, sv, yaw, bend);
    s.growth = (m[0] | m[1] << 8) / 65535.f;
  }
}
// USB test: desk time jumped to deskSec, the sprouts grown as if all of it was spent at today's health (as setDeskTime)
static void setDesk() {
  const float rate = ss(0.5f, 0.9f, P.wellbeing) / SPROUT_GROW_SEC;
  for (int i = 0; i < NSPROUT; i++) sprouts[i].growth = clampf(rate * (deskSec - SPROUT_MIN * 60 * (i + 1)), 0, 1);
}
static void reset() {
  const float ks[NSP] = {18, 18, 22, 22, 22, 22, 30, 30, 2, 6};
  for (int i = 0; i < NSP; i++) sp[i] = {0, 0, 0, ks[i]};
  sp[S_HEALTH].x = sp[S_HEALTH].target = 0.85f; sp[S_PRES].x = sp[S_PRES].target = 1;
  for (int i = 0; i < NS; i++) {
    const float k = lerpf(220, 70, (float)i / SEGS);
    nodes[i] = {{0, 0, 0}, {0, 0, 0}, {0, 0, 0}, k, 2 * 0.32f * sqrtf(k)};
    radii[i] = {R_REST, 0, R_REST, 90, 2 * 0.3f * sqrtf(90.f)};
  }
  for (auto &d : drops) { d.det = {0, 0, 0, 40, 2 * 0.42f * sqrtf(40.f)}; d.bunch = {0, 0, 0, 1.2f}; d.pos = d.prev = d.vel = {0, 0, 0}; d.init = false; }
  solve(0, 0);
  for (auto &n : nodes) n.x = n.target;
}
static void init() {
  V_REST = 4.f / 3 * PIF * R_REST * R_REST * R_REST;
  camF = norm(V3{0, 1.3f, 0} - CAM); camR = norm(cross(camF, V3{0, 1, 0})); camU = cross(camR, camF);
  focalPx = (H / 2) / tanf(17.5f * DEG);
  for (int i = 0; i <= 256; i++) wLut[i] = expf(-(i / 8.f - 8));
  seedSprouts();
  reset();
}
static void enter() { reset(); }
// desk time passes (whatever is on screen): the sprouts already up grow by the current health (slow)
static void tickDesk(float sec) {
  if (sec <= 0) return;
  const float rate = ss(0.5f, 0.9f, P.wellbeing) / SPROUT_GROW_SEC;
  for (int i = 0; i < NSPROUT; i++) if (deskSec > SPROUT_MIN * 60 * (i + 1)) sprouts[i].growth = fminf(1, sprouts[i].growth + rate * sec);
}

static float timeB = 0;
static void update(float t, float dt) {
  sp[S_TRUNK].target = P.trunk; sp[S_LAT].target = P.lateral; sp[S_HEAD].target = P.head;
  sp[S_ROLL].target = clampf(P.headRoll, -35, 35); sp[S_STILT].target = clampf(P.shoulderTilt, -20, 20);
  sp[S_PROT].target = P.protraction; sp[S_ELEVL].target = P.elevL; sp[S_ELEVR].target = P.elevR;
  sp[S_HEALTH].target = P.wellbeing; sp[S_PRES].target = present ? 1 : 0;
  // physics in fixed sub-steps (the under-damped springs stay stable)
  dt = fminf(dt, 1 / 20.f);
  const int n = max(1, (int)ceilf(dt / (1 / 120.f))); const float h = dt / n;
  for (int i = 0; i < n; i++) { for (auto &s : sp) s.step(h); timeB = t - dt + (i + 1) * h; solve(timeB, h); }
  for (int i = 0; i < ND; i++) dOn[i] = drops[i].det.x > 0.05f;
  face(t);
  sproutGeom(t);
  buildGrid(t);
}

static void drawStrip() {
  fillFromGrid(1);
  for (int i = 0; i < nSpPoly; i++) fillPoly(spPoly[i].p, spPoly[i].n, spPoly[i].ink);
  drawFace();
}
}   // namespace blob
