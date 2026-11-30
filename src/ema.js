// EMA (Embodied Mindful Aesthetics) visuals: the liquid metaball (Liquid, Contour lines) and the posture dandelion
// (single; the branching version was removed), by Jihoon Park, ported from jihoonpark-mde/ema-visualization (ema_live.html @ 4300b0e).
//
// Their rendering and motion are used as written, inside createEma(), except where Posture Buddy has since reworked them:
// every visual tracks only the current day, like the jello blob (daily scores live on the dashboard), and the dandelion
// is redrawn (see Plant). Posture Buddy's other changes, all
// marked "Posture Buddy:": canvases and sizes come from the visual; framing fits the shorter side, so a tall (portrait)
// screen like the Pi's doesn't crop the sides; state can be shared, so a second renderer (the external screen) draws
// the same model. The visual takes Posture Buddy's target (severities 0..1) and turns it into EMA's 0..100 scores the
// same way their bridge (ema_live.js) does.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const VS = `attribute vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS = `precision highp float;
#define MAXN 31
uniform vec2  uRes;
uniform vec3  uRo;
uniform vec3  uTa;
uniform vec3  uC;          // form centre (world)
uniform vec4  uBalls[MAXN];// [0] = banked core, rest = today's metaballs (xyz local pos, w radius)
uniform int   uN;
uniform vec4  uBound;      // bounding sphere for the form
uniform float uRunit;
uniform float uRc;         // core radius
uniform float uExt;        // current form extent (for gradient)
uniform float uTrunk;      // smoothed deviations 0 (ideal) .. 1 (worst)
uniform float uHead;
uniform float uSag;
uniform float uTilt;       // signed radians, + = toward user's right
uniform float uBright;
uniform float uLineHW;
uniform float uTime;
uniform float uMode;       // 0 mono, 1 solid, 2 gradient
uniform vec3  uColA;
uniform vec3  uColB;
uniform float uSurface;    // 0 = contour lines, 1 = liquid
uniform float uShear;      // how strongly the form leans/pours with side balance
uniform float uFocal;      // camera focal length (1.9 = full-week framing; higher = closer)
uniform float uFrost;      // liquid mode: shoulder posture deviation → frosted, milky liquid
uniform float uGrain;      // 1 = particle (grain) surface instead of clear liquid; same geometry
uniform float uRecline;    // leaning back 0..1: taller and narrower
uniform float uRoll;       // head tilt (radians): the top bends toward it
uniform float uSTilt;      // shoulder-line tilt (radians): tilts the waist band and the spread base
uniform float uDeep;       // health below 30, down to 0 (0..1): the particle's sand keeps breaking up
uniform float uWilt;       // poor health over time 0..1: liquid ripples and shimmers, particle sheds loose sand (rim + spray); both murky
uniform float uRtot;      // radius of the whole form's volume (core + today's metaballs): the ink's scale
uniform float uComp;      // lengthening that gives back the volume the forward-head pinch takes (1 = none)
uniform vec3  uTint;       // posture tint (the person's colours)
uniform float uTintAmt;
uniform vec3  uMurky;      // poor health colour (the person's palette)
uniform vec3  uBody0;      // the metaball's own colours: particle 1, 2, 3 across the form; liquid edge, middle,
uniform vec3  uBody1;      // the blend between middle and core, core (the person's picks, or the built-in ones)
uniform vec3  uBody2;
uniform vec3  uBody3;

uniform float SP;          // contour spacing (world units)

float smin(float a, float b, float k){
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h*h*k*0.25;
}
float sdEllipsoid(vec3 p, vec3 r){
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / k1;
}

// 3D simplex noise (Ashima Arts / Stefan Gustavson, "webgl-noise", MIT licence)
vec3 mod289(vec3 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x){ return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g  = step(x0.yzx, x0.xyz);
  vec3 l  = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j  = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x  = x_ * ns.x + ns.yyyy;
  vec4 y  = y_ * ns.x + ns.yyyy;
  vec4 h  = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
// Poor health over time (liquid) ripples the skin with slowly drifting simplex-noise turbulence, in two layers:
//  - the skin itself (wiltRipple, in map): a smooth, low-frequency ripple, so the outline wobbles;
//  - its shading (wiltNormal, in shadeLiquid): finer noise that only bends the reflections and highlights, so the
//    surface shimmers. (Fine noise in the shape itself breaks up into speckles: too small to hit cleanly.)
// The lower health has sunk (uWilt 0..1), the stronger both get and the more fine layers join in. x is in core radii.
float wiltRipple(vec3 x){
  float w = uWilt, t = uTime;
  float n = 0.75 * snoise(x * 1.9 + vec3(0.0, t * 0.18, t * 0.12)) + 0.25 * snoise(x * 3.7 + vec3(t * 0.22, 3.1, -t * 0.16));
  return uRc * (0.02 + 0.04 * w) * w * n;
}
vec3 wiltNormal(vec3 p, vec3 n){
  float w = uWilt, t = uTime;
  vec3 x = (p - uC) / uRc;
  const float e = 0.03;
  vec3 g = vec3(0.0);
  for (int k = 0; k < 2; k++){
    float f = (k == 0) ? 6.0 : 13.0;
    float a = (k == 0) ? 1.0 : 0.6 * smoothstep(0.45, 1.0, w);
    vec3 o = (k == 0) ? vec3(t * 0.30, -t * 0.22, 1.7) : vec3(-t * 0.40, t * 0.35, 5.3);
    vec3 y = x * f + o;
    g += a / f * vec3(snoise(y + vec3(e, 0.0, 0.0)) - snoise(y - vec3(e, 0.0, 0.0)),
                      snoise(y + vec3(0.0, e, 0.0)) - snoise(y - vec3(0.0, e, 0.0)),
                      snoise(y + vec3(0.0, 0.0, e)) - snoise(y - vec3(0.0, 0.0, e))) / (2.0 * e);
  }
  g -= n * dot(g, n);                                   // tilt the normal along the surface only
  return normalize(n - (0.9 * w) * g);
}

float map(vec3 p){
  vec3 q = p - uC;
  // side balance: lean the form itself a little (contours carry the full tilt)
  float fa = uTilt*0.35;
  float c = cos(fa), s = sin(fa);
  q.xy = mat2(c, s, -s, c) * q.xy;
  // liquid mode: the mass pours toward the leaning side (a shear, so even a sphere visibly leans)
  float shk = uShear * tan(uTilt);
  q.x -= shk * q.y;
  // head tilt (and a little of the shoulder tilt): the top of the form bends toward it, the base stays put
  float hb = smoothstep(-0.3*uRc, 1.2*uRc, q.y);
  q.x += (sin(uRoll)*0.9 + sin(uSTilt)*0.6)*uRc*hb*hb;   // the crown slides sideways, so even a round form shows it
  // trunk: both directions stretch the form taller and narrower around its centre, which stays put;
  // slumping (+) stretches it upward, leaning back (-) stretches it downward
  // today's metaballs and the shoulder droplets float around the body in this space: they lean and slide with it,
  // but the stretch and pinch below shape the body only, so they never get smeared or flung out of frame
  vec3 qo = q;
  float stU = 1.0 + 1.0*uTrunk, stD = 1.0 + 1.0*uRecline;
  // forward head: a pinch around the middle of the form (an hourglass); the top and bottom stay round and the form
  // keeps blending. It sits at the middle of the stretched form, so with trunk (ear-shoulder-hip) the two merge into
  // one long hourglass.
  float yMid  = 0.5*uRc*(stU - stD);
  float band  = (0.3*uRc + 0.03) * 0.5*(stU + stD);
  float qyP   = q.y - yMid + 0.8*uSTilt*q.x;   // shoulder-line tilt: tilts the pinch
  float waist = 1.0 - 0.6*uHead*exp(-(qyP*qyP)/(band*band));
  q.y /= (q.y > 0.0) ? stU : stD;
  float nar = inversesqrt(0.5*(stU + stD));   // narrower by just enough to keep the volume the same
  q.xz /= nar;
  q.xz /= waist;
  q.y /= uComp;   // the pinched form grows a little taller (not wider), by just enough to keep its volume

  float k = uRunit * 1.8;
  float d = (length(q) - uBalls[0].w) * waist * nar;   // the body (banked core); its narrowest scale keeps the march safe
  for (int i = 1; i < MAXN; i++){
    if (i >= uN) break;
    vec4 b = uBalls[i];
    if (b.w < 0.0005) continue;
    d = smin(d, length(qo - b.xyz) - b.w, min(k, 3.0*b.w));   // blend width follows the part's size: no sudden swelling
  }
  d *= 0.9 / sqrt(1.0 + shk*shk);
  // looser skin when surface tension drops
  // (contour mode only: on a reflective liquid surface this ripple reads as crumpled foil)
  d += (1.0 - uSurface)*0.2*uRunit*uHead*sin(26.0*q.x + uTime*0.12)*sin(26.0*q.y + 1.3)*sin(26.0*q.z);
  // health (wellbeing) once poor posture has lasted: the liquid's skin ripples with simplex-noise turbulence (only near
  // the skin, where it shows); the particle sheds loose sand on the picture instead (sandGrains)
  if (uWilt > 0.001 && uGrain < 0.5) d += wiltRipple(q / uRc) * smoothstep(0.35*uRc, 0.15*uRc, abs(d));

  return d;
}

vec3 calcNormal(vec3 p){
  const vec2 e = vec2(1.0, -1.0)*0.0012;
  return normalize(e.xyy*map(p + e.xyy) + e.yyx*map(p + e.yyx) +
                   e.yxy*map(p + e.yxy) + e.xxx*map(p + e.xxx));
}

vec3 ink(float t){
  if (uMode < 0.5) return vec3(0.92, 0.95, 1.0);
  if (uMode < 1.5) return uColA;
  return mix(uColA, uColB, t);
}

// ---------- liquid surface ----------
// Ambient studio around the form: a dim graded room, an overhead softbox, a cool strip light on the left,
// a warm strip on the right and a soft horizon band. The background itself stays black (Pepper's ghost);
// this light only shows up through reflection and refraction.
vec3 env(vec3 d){
  vec3 c = mix(vec3(0.07, 0.08, 0.10), vec3(0.42, 0.46, 0.52), smoothstep(-0.4, 1.0, d.y));     // graded room
  c += vec3(0.45, 0.48, 0.52) * exp(-abs(d.y - 0.02) * 9.0);                                    // horizon glow
  vec3 top = normalize(vec3(0.0, 1.0, 0.35));
  c += vec3(1.0) * 2.2 * smoothstep(0.80, 0.94, dot(d, top));                                    // softbox
  c += vec3(0.55, 0.78, 1.0) * 1.8 * smoothstep(0.62, 0.84, -d.x) * smoothstep(0.85, 0.35, abs(d.y - 0.15)); // cool strip L
  c += vec3(1.0, 0.80, 0.58) * 1.5 * smoothstep(0.66, 0.86, d.x)  * smoothstep(0.80, 0.30, abs(d.y - 0.05)); // warm strip R
  c += vec3(0.75, 0.80, 0.90) * 0.9 * smoothstep(0.75, 0.95, -d.z) * smoothstep(0.7, 0.2, abs(d.y - 0.3));   // back fill
  return c;
}

// Thin-film interference (soap bubble / oil slick): colour depends on film thickness and viewing angle.
vec3 thinFilm(float cosi, float film){
  float d = film * (1.0 + 0.6 * (1.0 - cosi));
  return 0.5 + 0.5 * cos(6.28318 * (d + vec3(0.0, 0.33, 0.67)));
}

// value noise (used by both metaball surfaces)
float hash13(vec3 p){
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p);
  f = f*f*(3.0 - 2.0*f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// ---------- particle surface: an airy, blurred gradient orb ----------
// No hard outline and no grain: the ray gathers a soft density that is full inside the form and fades smoothly across
// its boundary (a soft step of the distance to the surface), so the form looks out of focus and parts that are close
// together melt into one glow. The colour is a soft gradient of the metaball's three colours across the form that
// keeps moving: its direction turns round the form (and sways), and its colour patches are stirred and drift.
vec3 grainColour(vec3 p){
  float R = max(uRtot, 0.05);
  vec3 q = (p - uC) / R;
  float t = uTime;
  float a = -0.633 + 0.16 * t + 0.5 * sin(0.13 * t);                      // one turn about every 40 s, swaying
  vec3 dir = normalize(vec3(cos(a), sin(a), 0.1 + 0.25 * sin(0.07 * t)));
  vec3 ph = t * vec3(0.31, 0.23, 0.27);
  vec3 w = q + 0.45 * (sin(q.yzx * 1.9 + ph) - sin(ph));                 // stirred (not at the centre: never all one colour)
  float g = 0.5 + 0.38 * dot(w, dir)
          + 0.35 * (vnoise(w * 1.1 + t * vec3(0.09, 0.15, 0.12)) - 0.5)
          + 0.12 * sin(t * 0.21 + 1.7 * w.x - 1.3 * w.y);
  g = clamp(g, 0.0, 1.0);
  vec3 A = uBody0, B = uBody1, C = uBody2;   // colours 1, 2, 3
  return mix(mix(A, B, smoothstep(-0.15, 0.7, g)), C, smoothstep(0.3, 1.15, g));   // wide, overlapping blends: no colour edges
}
float gEdge;   // particle grains: 1 inside the view, fading to 0 near its edge (set per pixel in main)
float gMinD;   // particle: closest the ray comes to the surface (world units), and where (set by shadeGrainVolume)
vec3 gMinP;
float gRim;    // particle: how much surface layer the ray crossed (about 1 face-on, 3+ grazing the rim or a fold)
const float SHELL_W = 0.1;   // particle at poor health: half-thickness of the surface layer that carries the rim (form radii)
vec3 shadeGrainVolume(vec3 ro, vec3 rd, float t, float tEnd){
  float R = max(uRtot, 0.05);
  float w = (0.30 + 0.10 * uFrost) * R + 0.01;                          // blur width; milkier when shoulders are tense
  // the field under-reads distance where the form is stretched or lengthened, which would smear the blur along it
  w /= 0.4 + 0.6 * (1.0 + max(uTrunk, uRecline)) * uComp;
  // Poor health over time turns the particles from wet sand (good health: a soft glow that holds together) into dry
  // sand: the blur widens, so the borders between parts and the outer edge go softer, and the outer layer thins out.
  // The loose sand itself (a packed rim, sparse specks, spray leaving the rim) is drawn on the picture afterwards
  // (sandGrains); here the ray only measures how much surface layer it crosses and how close it comes to the surface.
  float wb = uWilt;
  w *= 1.0 + 0.6 * wb;
  float sw = SHELL_W * R;
  float acc = 0.0, accS = 0.0;
  vec3 cacc = vec3(0.0);
  gMinD = 1e9; gMinP = uC;
  for (int i = 0; i < 300; i++){
    if (t > tEnd) break;
    vec3 p = ro + rd * t;
    float d = map(p);
    if (d < gMinD){ gMinD = d; gMinP = p; }
    float rho = 1.0 / (1.0 + exp(d / w * 2.4));                        // 1 inside, soft step across the surface
    rho *= 1.0 - (0.55 * wb + 0.25 * uDeep) * smoothstep(-0.6 * w, 1.2 * w, d);   // the clump's outer layer thins out (more below 30)
    float ds = clamp(abs(d) * 0.5, 0.1 * w, 0.6 * R);
    if (wb > 0.001 && abs(d) < 3.0 * sw) ds = min(ds, 0.5 * sw);        // fine steps through the surface layer
    accS += exp(-d * d / (sw * sw)) * ds;
    acc += rho * ds;
    cacc += grainColour(p) * rho * ds;
    t += ds;
  }
  gRim = accS / (3.5 * sw);
  vec3 c = cacc / max(acc, 1e-5);
  c = mix(c, vec3(0.80, 0.82, 0.92), 0.6*uFrost);                       // shoulder posture: paler, milkier
  c = mix(c, uTint, uTintAmt);                                          // posture tint (the person's colours)
  c = mix(c, uMurky, 0.55*uWilt);                       // poor health: murky olive
  float B = 1.0 - exp(-acc * 1.5 / R);
  return c * B * 1.2;   // poor health doesn't dim it: dimming means nobody in view
}

// ---------- liquid surface: clear water with a drop of ink diffusing inside ----------
// The skin is almost invisible (a faint reflection and a thin bright rim, like the edge of a water drop); the colour
// lives inside: soft clouds of ink, cyan at the thin edges through violet and magenta to a warm red core where the
// form is thickest, never still, like ink dropped in water: stirred round, billowing, sinking and spreading.
float inkField(vec3 x){
  vec3 q = (x - uC) / max(uRtot, 0.05) * 1.3;                       // pattern scales with the form
  float t = uTime, r2 = dot(q.xz, q.xz);
  // the water is stirred back and forth round the vertical axis (more near the middle) as the whole drop slowly turns
  float ang = 0.12 * t + 0.9 * sin(0.17 * t + 0.8 * r2) / (1.0 + 0.5 * r2);
  float cs = cos(ang), sn = sin(ang);
  q.xz = mat2(cs, -sn, sn, cs) * q.xz;
  q += 0.65 * sin(q.yzx * 1.6 + t * vec3(0.37, 0.29, 0.33));       // two layers of swirls billow at different speeds
  q += 0.35 * sin(q.zxy * 2.7 - t * vec3(0.23, 0.41, 0.31));
  q.y -= t * 0.12;                                                  // and the clouds keep sinking and spreading
  return 0.6 * vnoise(q) + 0.3 * vnoise(q * 2.1 + 3.7) + 0.1 * vnoise(q * 4.3 - 1.9);
}
vec3 inkColour(float h){
  // the metaball's own colours: built in, cyan edge -> blue-violet -> magenta -> red core (the reference's palette)
  vec3 c = mix(uBody0, uBody1, smoothstep(0.0, 0.40, h));   // edge -> middle
  c = mix(c, uBody2, smoothstep(0.35, 0.70, h));               // -> the blend between middle and core
  c = mix(c, uBody3, smoothstep(0.65, 1.00, h));               // -> core
  return c;
}
vec3 shadeLiquid(vec3 p, vec3 rd, vec3 n0, float tg){
  const float IOR = 1.33;                       // water
  vec3 n = n0;
  if (uWilt > 0.001) n = wiltNormal(p, n0);     // poor health: shimmering ripples in the reflections and highlights
  float cosi = max(dot(-rd, n), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - cosi, 5.0);

  // find where the ray leaves the liquid. Straight through (no bending), so the amount of liquid crossed falls off
  // smoothly toward the outline, like looking through a drop of tinted water
  vec3 ri = rd;
  vec3 q = p - n0 * 0.006;
  float t = 0.0;
  for (int i = 0; i < 48; i++){
    float d = -map(q + ri * t);
    if (d < 0.0012) break;
    t += max(d * 0.7, 0.004);
    if (t > 4.0) break;
  }

  // ink: how much liquid the ray crosses sets the colour (thin edges cyan, through violet and magenta, to a warm red
  // core where the form is thickest) and how strongly it shows (thin edges stay see-through); slowly drifting clouds
  // of ink inside break the gradient up, like a drop still spreading through water.
  float R = max(uRtot, 0.05);
  float thick = clamp(t / (1.9 * R), 0.0, 1.0);
  const int NS = 12;
  float ds = t / float(NS), acc = 0.0, fsum = 0.0, wsum = 0.0;
  vec3 swirl = vec3(0.0);
  for (int i = 0; i < NS; i++){
    float s = (float(i) + 0.5) * ds;
    float mid = 4.0 * s * (t - s) / max(t * t, 1e-6);                 // 0 at the skin, 1 half way through
    float f = inkField(q + ri * s);
    float dens = (0.05 + 0.95 * pow(smoothstep(0.34, 0.82, f), 2.0)) * (0.35 + 0.65 * mid);   // clouds with clear water between
    acc += dens * ds;
    fsum += f * dens; wsum += dens;
    swirl += inkColour(clamp(pow(thick * mid, 1.5) + (f - 0.5) * 1.6, 0.0, 1.0)) * dens;
  }
  float fm = inkField(q + ri * (0.5 * t));                            // the cloud at the middle of the drop
  // the colours travel with the ink clouds more than they follow the drop's thickness
  vec3 c = mix(inkColour(clamp(pow(thick, 1.8) * 1.05 + (fm - 0.5) * 1.7, 0.0, 1.0)), swirl / max(wsum, 1e-4), 0.65);
  c = mix(c, uTint * 1.1, uTintAmt);                                  // posture tint (the person's colours)
  c = mix(c, vec3(0.8, 0.82, 0.9), 0.55 * uFrost);                    // shoulder posture: milky
  float alpha = 1.0 - exp(-acc * (1.1 + 1.5 * uFrost) / R);           // thin or clear parts see-through; ink clouds glow
  vec3 ink = c * alpha * 2.2;

  // the skin: barely there. A faint reflection, a thin bright rim and a small highlight.
  vec3 col = ink;
  col += env(reflect(rd, n)) * fres * 0.35;
  col += vec3(0.85, 0.9, 1.0) * pow(1.0 - cosi, 7.0) * 0.35;
  col += uBody0 * pow(1.0 - cosi, 3.0) * 0.28 * (1.0 - 0.6*uFrost);   // the edge colour where the drop thins out
  vec3 key = normalize(vec3(-0.4, 0.9, 0.5));
  col += vec3(1.0) * pow(max(dot(reflect(rd, n), key), 0.0), mix(160.0, 14.0, uFrost)) * mix(0.9, 0.25, uFrost);

  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, uMurky * lum * 1.8, 0.4*uWilt);   // poor health: murky (not dimmer: dimming means nobody in view)
  return 1.0 - exp(-col * 1.25);                                               // soft tone map: highlights glow, don't clip
}

// ---------- particle at poor health: loose sand, packed along the rim and spraying off it ----------
// Fine particles, all the same size, come in over the last stretch of poor health (full from about 30): packed along
// the rim and the folds between parts, sparse specks over the middle, and uneven puffs of spray leaving the rim. The
// spray drifts straight outward at a steady pace, fades the further it goes and is gone close to the form; nothing
// moves back in and nothing loops, so the cloud never swells and shrinks. Below 30 (uDeep) it keeps breaking up: the rim
// thins, more spray leaves and it reaches further. Drawn on the picture (one round dot per particle, not inside the
// volume), so particles never stretch, flicker or change size however long the app runs.
const float SAND_N = 200.0;     // particles around the form, per layer
const float SAND_DS = 0.032;    // radial spacing (form radii)
const float SAND_V = 0.05;      // drift speed (form radii per second)
const float SAND_G = 0.008;     // particle radius (form radii; never under a pixel)
const int SAND_L = 5;           // layers
// slow, uneven puffs of spray: a smooth random value over 6 sectors around the form and the particle's birth slot
// (periodic in both, so it never jumps)
float puff(float a, float n){
  float u = a / 6.2831853 * 6.0, v = n / 8.0;
  vec2 i = floor(vec2(u, v)), f = fract(vec2(u, v)); f = f * f * (3.0 - 2.0 * f);
  float h00 = hash13(vec3(mod(i.x, 6.0), mod(i.y, 128.0), 5.0)), h10 = hash13(vec3(mod(i.x + 1.0, 6.0), mod(i.y, 128.0), 5.0));
  float h01 = hash13(vec3(mod(i.x, 6.0), mod(i.y + 1.0, 128.0), 5.0)), h11 = hash13(vec3(mod(i.x + 1.0, 6.0), mod(i.y + 1.0, 128.0), 5.0));
  return mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
}
vec4 sandGrains(vec2 uv, vec3 ww, vec3 uu, vec3 vv){
  float R = max(uRtot, 0.05);
  float wb = uWilt, dp = uDeep;
  float reach = 0.15 + 0.4 * wb + 0.5 * dp;                          // how far the spray can get (form radii past the surface)
  float dOut = gMinD / R;                                           // this pixel: how far outside the surface
  if (wb < 0.001 || dOut > reach) return vec4(0.0);
  vec3 cv = uC - uRo;
  float zc = max(dot(cv, ww), 0.1);
  float k = zc / uFocal / R;                                        // form radii per screen unit at the form's depth
  vec2 xy = (uv - vec2(dot(cv, uu), dot(cv, vv)) * uFocal / zc) * k;   // from the form's centre, on screen
  float x = length(xy), th = atan(xy.y, xy.x);
  float px = 2.0 / min(uRes.x, uRes.y) * k;                         // one pixel
  float g = max(SAND_G, 0.9 * px);
  float vt = mod(uTime * SAND_V, SAND_DS * 1024.0);                 // wraps with the slot index: seamless
  float rim = smoothstep(1.1, 2.6, gRim);                            // 0 face-on (the middle), 1 along the rim and folds
  float outside = smoothstep(-0.01, 0.08, dOut);                     // past the rim: the spray
  float ramp = smoothstep(0.4, 1.0, wb);                             // comes in over the last stretch (full from about 30)
  float pIn = mix(mix(0.14, 0.08, dp), mix(0.95, 0.4, dp), rim);     // sparse specks over the middle, packed rim (thins below 30)
  float a = 0.0;
  for (int l = 0; l < SAND_L; l++){
    float fl = float(l), off = fl * 0.37, roff = fl * SAND_DS / 4.0;
    float ci = floor(th / 6.2831853 * SAND_N + off);
    float ni = floor((x - vt - roff) / SAND_DS);
    float nid = mod(ni, 1024.0);
    vec3 key = vec3(mod(ci, SAND_N), nid, fl * 17.0 + 3.0);
    float xg = (ni + mix(0.2, 0.8, hash13(key + 11.1))) * SAND_DS + vt + roff;   // its distance from the centre
    float m = clamp(g / max(xg * 6.2831853 / SAND_N, 1e-4), 0.0, 0.45);          // keep the dot inside its slot
    float ag = (ci + mix(m, 1.0 - m, hash13(key + 23.7)) - off) * 6.2831853 / SAND_N;
    float dist = length(xy - xg * vec2(cos(ag), sin(ag)));
    if (dist > g + px) continue;
    float cov = 1.0 - smoothstep(g - 0.5 * px, g + 0.5 * px, dist);
    float pOut = mix(0.9, 1.0, dp) * mix(mix(0.35, 0.7, dp), 1.0, smoothstep(0.4, 0.75, puff(ag, nid)));   // puffs of spray
    float pr = mix(pIn, pOut, outside) * ramp * min(1.0, x);          // as many per area near the centre as further out
    float h = hash13(key);
    float here = smoothstep(h - 0.04, h + 0.04, pr);
    float myReach = reach * mix(0.4, 1.0, hash13(key + 37.3));       // where this particle is gone
    float fade = pow(1.0 - clamp(dOut / myReach, 0.0, 1.0), 2.0);     // fainter the further out
    float b = mix(0.5, 1.0, hash13(key + 51.9)) * mix(mix(0.55, 1.0, rim), fade, outside);
    a = max(a, cov * here * b);
  }
  a *= gEdge;                                                        // never at the view's edge
  vec3 c = grainColour(gMinP);                                       // the body's colour there, as murky as the body
  c = mix(c, vec3(0.80, 0.82, 0.92), 0.6*uFrost);
  c = mix(c, uTint, uTintAmt);
  c = mix(c, uMurky, 0.55*wb);
  return vec4(c, a);
}

void main(){
  vec2 uv = (2.0*gl_FragCoord.xy - uRes) / min(uRes.x, uRes.y);   // Posture Buddy: fit the shorter side (portrait screens)
  vec2 half_ = uRes / min(uRes.x, uRes.y);
  gEdge = 1.0 - smoothstep(0.84, 0.97, max(abs(uv.x) / half_.x, abs(uv.y) / half_.y));
  vec3 ww = normalize(uTa - uRo);
  vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(uv.x*uu + uv.y*vv + uFocal*ww);
  vec3 ro = uRo;

  vec3 cn = vec3(sin(uTilt), cos(uTilt), 0.0);
  vec3 col = vec3(0.0);
  float tFirst = 1e9;
  float minD = 1e9; vec3 minP = vec3(0.0);   // closest approach, for the particle halo

  // bounding sphere
  vec3 oc = ro - uBound.xyz;
  float bb = dot(oc, rd);
  float cc = dot(oc, oc) - uBound.w*uBound.w;
  float disc = bb*bb - cc;
  if (disc > 0.0 && uGrain > 0.5){
    float sq = sqrt(disc);
    col = shadeGrainVolume(ro, rd, max(-bb - sq, 0.0), -bb + sq);
    vec4 sg = sandGrains(uv, ww, uu, vv);                         // poor health: the loose sand
    col += sg.rgb * sg.a * (1.0 - 0.6 * clamp(dot(col, vec3(0.3, 0.59, 0.11)), 0.0, 1.0));
  } else if (disc > 0.0){
    float sq = sqrt(disc);
    float t = max(-bb - sq, 0.0), tEnd = -bb + sq;
    int hits = 0;
    bool armed = true;
    for (int i = 0; i < 240; i++){
      if (t > tEnd) break;
      vec3 p = ro + rd*t;
      float d = map(p);
      float ad = abs(d);
      if (d < minD){ minD = d; minP = p; }
      if (ad > 0.005) armed = true;
      if (ad < 0.0012 && armed){
        vec3 n = calcNormal(p);
        if (uSurface > 0.5){
          float tgl = clamp(0.5 + (p.y - uC.y) / (2.0 * uExt), 0.0, 1.0);
          col += shadeLiquid(p, rd, n, tgl);
          tFirst = t;
          break;
        }
        float h  = dot(p - uC, cn) / SP;
        float li = floor(h + 0.5);
        float g  = abs(h - li);
        float line = 1.0 - smoothstep(uLineHW, uLineHW*2.2, g);
        line *= mix(0.3, 1.0, 1.0 - pow(abs(dot(n, cn)), 6.0));
        float rim = pow(1.0 - abs(dot(n, -rd)), 3.0);
        float tg = clamp(0.5 + li*SP/(2.0*uExt), 0.0, 1.0);
        float w = (hits == 0) ? 1.0 : 0.38;
        col += w * (line + 0.10*rim) * ink(tg);
        if (hits == 0) tFirst = t;
        hits++;
        armed = false;
        if (hits >= 3) break;
        t += 0.02;
        continue;
      }
      t += max(ad*0.7, 0.0015);
    }
  }


  // liquid: a soft cyan glow just outside the outline, so the drop's edge diffuses into the dark like ink in water
  if (uGrain < 0.5 && uSurface > 0.5 && uSurface < 1.5 && tFirst > 1e8 && minD < 1e8) col += uBody0 * 0.22 * exp(-max(minD, 0.0) / (0.05 * max(uRtot, 0.05) + 0.01));   // (doesn't fade with poor health)
  col *= uBright;
  gl_FragColor = vec4(min(col, 1.0), 1.0);
}`;

// One EMA instance: the desk-time model, motion smoothing and both renderers (metaball on glCanvas, dandelion on
// pcCanvas). With `shared`, it draws another instance's model instead of keeping its own. orbit: the person's turn,
// tilt, zoom and pan of the main view (EmaVisual's mouse control); none for the external screen, which keeps the front.
function createEma({ glCanvas, pcCanvas, view, shared = null, orbit = null }) {
  const BALL_SECONDS  = 20 * 60;      // one metaball per 20 min at the desk
  const MAX_PER_DAY   = 24;           // 8 h cap
  // The dandelion, "turning back time": each day starts with all its seeds scattered in the air, and time at the desk
  // brings them home one by one (as if the wind ran backwards), about every 2.7 min, all of them by 8 h. Posture shows in
  // the plant's shape, not in how many are home.
  const SEEDS = 180, SEED_EVERY = 8 * 3600 / SEEDS;
  const R_MAX         = 0.72;         // size unit: a full week (7 × 24 + 1 units) would fill this radius (kept from the
                                     // week model, so the metaballs' one-day form looks as it always has)
  const R_UNIT        = R_MAX / Math.cbrt(7 * MAX_PER_DAY + 1);
  // Motion (real seconds, independent of the time-simulator speed): each channel follows its score like the jello
  // blob's critically damped springs (src/blob.js Spring, stiffness k; as a glide time, 2 / sqrt(k)), with posture a
  // little slower (pace): moving at once, about half way in 0.5 s, settled in about 1.1 s (the blob: 0.4 s, 0.9 s).
  // The One Euro filter in the pipeline hides the camera's jitter, as it does for the blob. Health stays slow: its
  // input is a 45 s average.
  const KT = k => 2 / Math.sqrt(k);
  const MOTION = {
    times: { trunk: KT(18), recline: KT(18), tilt: KT(18), stack: KT(20), head: KT(22), roll: KT(22), stilt: KT(22),
             prot: KT(22), shoulder: KT(22), elevL: KT(30), elevR: KT(30), wilt: KT(2), deep: KT(2), away: KT(6) },
    pace: 1.2,         // posture 1.2x slower than the blob (after user testing: at the blob's speed the forms looked jumpy)
    calm: 1,           // Motion slider: 0.5 (more responsive) … 2 (calmer)
  };
  // Today's metaballs (one per 20 min) keep the earlier slow, steady follow of ear–shoulder–hip as they gather into the
  // form or scatter from it: a 1.2 s filter on the score, changes under ~2 score points only creeping in (over 25 s),
  // and a 5.6 s glide (each ball a little faster or slower). Camera noise never jostles them, and a new metaball drifts
  // in gently instead of snapping to the core.
  const BALL_MOTION = { inputTau: 1.2, deadband: 0.035, creep: 25, glide: 5.6 };
  const ballStack = { f: 0, t: 0 };   // ear–shoulder–hip as the balls follow it: filtered, then deadbanded
  const IDEAL = 90, WORST = 30;
  const MAX_TILT      = 50 * Math.PI / 180;
  const ORBIT0 = { az: 0, el: orbitStart(view), el0: orbitStart(view), zoom: 1, pan: [0, 0, 0] };   // the view as it starts (no mouse)
  const O = () => orbit ?? ORBIT0;

  const dev   = s => Math.min(1, Math.max(0, (IDEAL - s) / (IDEAL - WORST)));
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const ss    = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // =====================================================================
  //  State
  // =====================================================================
  const input = shared ? shared.input : { trunk:95, stack:95, side:95, lean:0, head:95, shoulder:95, present:true,
      rTrunk:0, rLat:0, rHead:0, rProt:0, rElevL:0, rElevR:0, roll:0, stilt:0, wellbeing:0.9 };
  const sm = shared ? shared.sm : { trunk:0, head:0, shoulder:0, tilt:0, stack:0, recline:0, prot:0, elevL:0, elevR:0, roll:0, stilt:0, wilt:0, deep:0, away:0 };  // smoothed deviations (stack: dandelion only)
  const S = shared ? shared.S : {
    speed: 60,
    bank: 1, bankShown: 1,           // the metaballs' core, in ball units: one at the start of every day
    day: 1,                          // Day 1, 2, … (one more per Simulator "Next day", as on the jello blob)
    balls: [], todayCount: 0, presentToday: 0, nextBallIn: BALL_SECONDS,
    home: 0, homeShown: 0,           // the dandelion: seeds back on the head (0 … SEEDS); desk time brings them home
  };
  let demo = false;

  // 24 scatter slots, evenly spread on a sphere, ordered so consecutive balls land apart
  const SLOTS = (() => {
    const n = 24, ga = Math.PI * (3 - Math.sqrt(5)), pts = [];
    let x = 11; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++){
      const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y*y), th = ga * i;
      pts.push({ dir:[Math.cos(th)*r, y, Math.sin(th)*r], dist:0.28 + 0.32*rnd(), rate:0.8 + 0.4*rnd(), phase:rnd()*6.283 });
    }
    return pts.map((_, i) => pts[(i * 7) % n]);
  })();

  function spawnBall(){
    if (S.todayCount >= MAX_PER_DAY) return;
    const slot = SLOTS[S.todayCount % SLOTS.length];
    S.balls.push({ ...slot, g:0, grow:0 });
    S.todayCount++;
  }

  function tickSim(dt, away){
    // the dandelion: time at the desk brings the seeds home
    if (input.present && !away) S.home = Math.min(SEEDS, S.home + dt / SEED_EVERY);
    // presence → metaballs
    if (input.present && !away){
      let t = dt;
      while (t > 0){
        if (S.todayCount >= MAX_PER_DAY){ S.presentToday += t; break; }
        const s = Math.min(t, S.nextBallIn);
        S.nextBallIn -= s; S.presentToday += s; t -= s;
        if (S.nextBallIn <= 1e-6){ spawnBall(); S.nextBallIn = BALL_SECONDS; }
      }
    }
  }

  // ---- Motion: score → eased glide (critically damped, no overshoot), at the jello blob's speed ----
  const MO_KEYS = ['trunk','stack','head','shoulder','tilt','recline','prot','elevL','elevR','roll','stilt','wilt','deep','away'];
  const mo = shared ? shared.mo : {};
  if (!shared) for (const k of MO_KEYS) mo[k] = { t:0, x:0, v:0 };       // target, shown value, velocity
  // lean direction blends smoothly through the centre, so a noisy lean near 0 cannot flip the tilt side
  // Metaballs (surface < 2) take the raw parameters across their full range, as the jello blob does; the dandelion
  // keeps EMA's scores with its IDEAL..WORST band.
  const META = view.surface < 2, D2R = Math.PI / 180;
  const sev = s => clamp((100 - s) / 100, 0, 1);
  const rawDev = k => {
    if (k === 'tilt') return (META ? clamp(Math.abs(input.rLat), 0, 1) : dev(input.side)) * MAX_TILT * clamp(input.lean / 0.15, -1, 1);
    // single dandelion: the trunk score splits by direction, so leaning back bends the stem back instead of hooking it over
    const BACK = view.surface === 2 && input.rTrunk < 0;
    if (!META && k === 'trunk') return BACK ? 0 : dev(input.trunk);
    if (!META && k === 'recline') return BACK ? dev(input.trunk) : 0;
    if (!META && ['stack','head','shoulder'].includes(k)) return dev(input[k]);
    switch (k) {
      case 'trunk':    return clamp(input.rTrunk, 0, 1);          // slumping only; leaning back is its own channel
      case 'recline':  return clamp(-input.rTrunk, 0, 1);
      case 'head':     return clamp(input.rHead, 0, 1);
      case 'stack':    return sev(input.stack);
      case 'shoulder': return sev(input.shoulder);
      case 'prot':     return clamp(input.rProt, 0, 1);
      case 'elevL':    return clamp(input.rElevL, 0, 1);
      case 'elevR':    return clamp(input.rElevR, 0, 1);
      case 'roll':     return clamp(input.roll, -35, 35) * D2R;
      case 'stilt':    return clamp(input.stilt, -20, 20) * D2R;
      case 'wilt':     return 1 - ss(0.25, 0.78, input.wellbeing);   // as the jello blob's wilt
      case 'deep':     return 1 - ss(0, 0.3, input.wellbeing);       // below 30: the particle keeps breaking up
      case 'away':     return input.present ? 0 : 1;
    }
    return 0;
  };
  function glide(x, v, target, time, dt){
    const w = 2 / time, a = w * dt, e = 1 / (1 + a + 0.48*a*a + 0.235*a*a*a);
    const c = x - target, tmp = (v + w * c) * dt;
    return [target + (c + tmp) * e, (v - w * tmp) * e];
  }
  const glideTime = k => MOTION.times[k] * (k === 'wilt' || k === 'deep' || k === 'away' ? 1 : MOTION.pace) * MOTION.calm;
  function motionTick(dt){
    if (dt <= 0) return;
    for (const k of MO_KEYS){
      const m = mo[k];
      m.t = rawDev(k);
      [m.x, m.v] = glide(m.x, m.v, m.t, glideTime(k), dt);
      sm[k] = m.x;
    }
    // today's metaballs gather/scatter with ear-shoulder-hip on their own slow, steady follow (BALL_MOTION)
    const a = 1 - Math.exp(-dt / (BALL_MOTION.inputTau * MOTION.calm)), creep = 1 - Math.exp(-dt / BALL_MOTION.creep);
    ballStack.f += (rawDev('stack') - ballStack.f) * a;
    if (Math.abs(ballStack.f - ballStack.t) > BALL_MOTION.deadband) ballStack.t = ballStack.f;
    else ballStack.t += (ballStack.f - ballStack.t) * creep;
    const target = 1 - ballStack.t;
    for (const b of S.balls){
      if (b.leaving) continue;
      [b.g, b.gv] = glide(b.g, b.gv || 0, target, BALL_MOTION.glide * MOTION.calm / b.rate, dt);
      b.g = clamp(b.g, 0, 1);
    }
  }
  function settleMotion(){                                     // jump straight to the current scores (stills, presets)
    for (const k of MO_KEYS){ const m = mo[k]; m.t = m.x = rawDev(k); m.v = 0; sm[k] = m.x; }
    ballStack.f = ballStack.t = rawDev('stack');
    for (const b of S.balls){ if (!b.leaving){ b.g = 1 - ballStack.t; b.gv = 0; } }
    S.homeShown = S.home;
  }

  // Only today counts, as on the jello blob (daily scores live on the dashboard). Time never ends the day, however fast
  // the Simulator runs: only newDay() does. So there are no weekdays, weekends, overnight growth or weekly reset.
  function advance(dt, away = false){ if (dt > 0) tickSim(dt, away); }

  // A new day (Simulator "Next day"): as the jello blob starts its sprouts over, today's metaballs shrink away (they
  // don't join the core) and the day starts again from one core metaball; the dandelion's seeds blow back out.
  function newDay(){
    S.day += 1;
    for (const b of S.balls) b.leaving = true;
    S.todayCount = 0; S.presentToday = 0; S.nextBallIn = BALL_SECONDS;
    S.bank = S.bankShown = 1;
    S.home = 0;                                  // the dandelion: a gust blows its seeds back out into the air
  }

  function realTick(dt){
    motionTick(dt);
    for (const b of S.balls) b.grow = b.leaving ? Math.max(0, b.grow - dt / 3) : Math.min(1, b.grow + dt / 3);
    for (let i = S.balls.length - 1; i >= 0; i--){
      const b = S.balls[i];
      if (b.leaving && b.grow <= 0) S.balls.splice(i, 1);                   // a new day: gone, never joins the core
    }
    S.bankShown += (S.bank - S.bankShown) * (1 - Math.exp(-dt / 2.5));
    // the count shown follows within a few seconds (a jump, such as a new day, takes ~10 s); each seed then flies home
    // over FLIGHT seconds (Plant)
    S.homeShown += (S.home - S.homeShown) * (1 - Math.exp(-dt / 3.5));
  }

  const canvas = glCanvas;
  const gl = canvas.getContext('webgl', { antialias:false, preserveDrawingBuffer:true });
  function compile(type, src){
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  for (const n of ['uRes','uRo','uTa','uC','uBalls','uN','uBound','uRunit','uRc','uExt','uTrunk','uHead','uSag',
                   'uTilt','uBright','uLineHW','uTime','uMode','uColA','uColB','SP','uSurface','uShear','uFocal','uFrost','uGrain','uRecline','uRoll','uSTilt','uWilt','uDeep','uTint','uTintAmt','uMurky','uBody0','uBody1','uBody2','uBody3','uComp','uRtot']) U[n] = gl.getUniformLocation(prog, n);

  const ballBuf = new Float32Array(31 * 4);

  function resize(){}   // Posture Buddy: the visual sets the canvas size

  const FIT = 0.94, FIT_OUT = 0.8, FIT_IN = 4.0;     // Posture Buddy: share of the screen the frame fills; easing out / back in (s)
  // Posture Buddy: how much bigger the form is drawn than the frame below would make it (the framing keeps its size the
  // same as metaballs are added): about 0.8 times the jello blob's size on screen. The particle's soft blur already
  // makes it look bigger, so it grows less. The form stays where it was on the screen.
  const SIZE = () => view.grain ? 1.4 : 1.7;
  const fit = { focal: null, y: null, t: null };     // per renderer, so each screen fits its own shape
  // ---- Framing. The camera holds still: the frame is the envelope of the shapes this desk-time volume takes at
  // every posture's full strength (trunk +/-1, forward head, ear-shoulder-hip, side balance with head and shoulder
  // tilt, raised shoulders, poor health), with today's metaballs gathered or fully scattered. It only changes as desk
  // time adds volume. If an unusual mix of postures would still reach past it, the frame widens just enough (quickly)
  // and settles back (slowly) once the shape is inside again, so the form is never cut off.
  const SHEAR = 0.7, D2R_ = Math.PI / 180;
  const SAND_ROOM = 0.5;   // particle at poor health: room for the spray of loose sand (it fades out before the view's edge)
  const SLIDE = 0.9 * Math.sin(35 * D2R_) + 0.6 * Math.sin(20 * D2R_);   // crown slide at full head + shoulder tilt
  // shoulder droplets: [side (1 = screen right, 0 = middle), tension at which it starts to bud]
  const DROP_SLOTS = [[1, 0.15], [1, 0.5], [-1, 0.15], [-1, 0.5], [0, 0.12], [0, 0.45]];
  // a droplet grows from nothing as tension rises and shrinks back to nothing, so its volume leaves and rejoins the
  // body gradually
  const dropSize = (i, det, dR) => dR * (0.7 + 0.3 * det) * ss(0, 0.5, det) * (i % 2 ? 0.8 : 1) * (DROP_SLOTS[i][0] ? 1 : 0.85);
  // droplet centre around the core centre; they bud off the top of the (stretched, pinched) body
  const dropPos = (i, det, R, top, wid) => {
    const side = DROP_SLOTS[i][0], alt = i % 2 ? 1 : -1;
    return [(side ? side * R * 0.45 + alt * 0.12 * R : alt * 0.5 * R) * wid,
            top - R * 0.5 + det * (R * 0.85 + 0.13 + (i % 2 ? 0.05 : 0)),
            (side ? alt * 0.12 * R : R * 0.2) * wid];
  };
  const DIRS = (() => { const d = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1])
    if (x || y || z) { const l = Math.hypot(x, y, z); d.push([x / l, y / l, z / l]); } return d; })();
  // World bounds of a shape: parts [x, y, z, r, outside] around the core centre (outside = a metaball or droplet,
  // which skips the stretch and pinch), pushed through map()'s deformations in reverse. The pinch only narrows, so
  // it is left out (safe).
  // extra: more room around the form (the particle's sand grains at poor health: see SAND_ROOM)
  function shapeBounds(parts, R, trunk, comp, tilt, slide, cy, out, extra = 0){
    const stU = 1 + Math.max(trunk, 0), stD = 1 + Math.max(-trunk, 0), nar = 1 / Math.sqrt(0.5 * (stU + stD));
    const fa = tilt * 0.35, ca = Math.cos(fa), sa = Math.sin(fa), shk = SHEAR * Math.tan(tilt);
    // blend bulge (several blends can stack), wilt ripple; the particle surface also scatters grain just outside
    const pad = R_UNIT * 1.8 / 3 + 0.035 * R + 0.01 + (view.grain ? 1.2 * (0.07 * Math.max(R * 3, 0.15) + 0.012) : 0) + extra;
    for (const [px, py, pz, r, outside] of parts) for (const [dx, dy, dz] of DIRS){
      let x = px + dx * r, y = py + dy * r, z = pz + dz * r;
      if (!outside){ x *= nar; z *= nar; y *= comp; y *= y > 0 ? stU : stD; }
      const hb = ss(-0.3 * R, 1.2 * R, y);
      x -= slide * R * hb * hb;
      x += shk * y;
      const wx = ca * x + sa * y, wy = -sa * x + ca * y + cy;
      out.halfX = Math.max(out.halfX, Math.hypot(wx, z) + pad);
      out.top = Math.max(out.top, wy + pad); out.bottom = Math.min(out.bottom, wy - pad);
    }
    return out;
  }
  // [trunk, head, side balance, droplet tension, poor health]; head and shoulder tilt follow the lean
  const POSES = [[0, 0, 0, 0, 0], [1, 0, 0, 0, 0], [-1, 0, 0, 0, 0], [0, 1, 0, 0, 0], [1, 1, 0, 0, 0], [-1, 1, 0, 0, 0],
                 [0, 0, 1, 0, 0], [0, 0, -1, 0, 0], [0, 0, 0, 1, 0], [1, 0, 0, 1, 0], [-1, 0, 0, 1, 0], [1, 1, 0, 1, 0],
                 [0, 0, 0, 0, 1], [0, 0, 0, 1, 1], [1, 1, 0, 0, 1]];
  const env = { key: '', top: 0, bottom: 0, halfX: 0 };
  function frameEnvelope(total){
    const key = total.toFixed(3) + '|' + S.balls.length;
    if (env.key === key) return env;
    const Rtot = R_UNIT * Math.cbrt(total), dR = Math.max(R_UNIT * 0.3, Rtot * 0.14);
    const out = { top: -1e9, bottom: 1e9, halfX: 0 };
    for (const [trunk, head, lat, tens, wilt] of POSES) for (const gathered of [true, false]){
      const dets = DROP_SLOTS.map(([, th]) => ss(th, th + 0.3, clamp(tens + 0.3 * wilt, 0, 1)));
      let dropVol = 0;
      dets.forEach((det, i) => { if (det >= 0.001) dropVol += (dropSize(i, det, dR) / R_UNIT) ** 3; });
      let core = S.bankShown;
      if (gathered) for (const b of S.balls) core += ss(0, 1, b.grow);
      const R = R_UNIT * Math.cbrt(Math.max(core - dropVol, 0.5 * core));
      const stU = 1 + Math.max(trunk, 0), stD = 1 + Math.max(-trunk, 0), comp = pinchComp(head, R, stU, stD);
      const parts = [[0, 0, 0, R, false]];
      if (!gathered) for (const b of S.balls){
        const r = R_UNIT * ss(0, 1, b.grow);
        if (r < 1e-4) continue;
        const far = R + R_UNIT + b.dist * Rtot / R_MAX, h = Math.hypot(b.dir[0], b.dir[2]) * far;
        const y = Math.max(b.dir[1] * far * 0.8, r - Rtot * 1.4 + 0.02);
        parts.push([h, y, 0, r, true], [-h, y, 0, r, true], [0, y, h, r, true]);   // it orbits: try both sides
      }
      const nar = 1 / Math.sqrt(0.5 * (stU + stD));
      dets.forEach((det, i) => { if (det < 0.001) return;
        const [x, y, z] = dropPos(i, det, R, R * comp * stU, nar); parts.push([x, y + 0.015, z, dropSize(i, det, dR), true]); });
      const cy = Rtot * 1.4 - 0.3 * Rtot * wilt;
      const sand = view.grain ? SAND_ROOM * Rtot * wilt : 0;
      for (const sl of lat ? [1, -1] : [0]) shapeBounds(parts, R, trunk, comp, lat * MAX_TILT, sl * SLIDE, cy, out, sand);
    }
    Object.assign(env, out, { key });
    return env;
  }
  // Forward head: the pinch takes volume out of the middle; making the form this much taller gives it back. For a
  // sphere of radius R (local units), with the pinch depth 0.6*head and the band and centre the shader uses. The pinch
  // is placed in world height, so it gets relatively narrower as the form lengthens: a few rounds settle the value.
  function pinchComp(head, R, stU, stD){
    if (head < 1e-3) return 1;
    const band0 = 0.3 + 0.03 / Math.max(R, 1e-3);              // band / R before lengthening
    const u00 = 0.5 * (stU - stD) / (stU > stD ? stU : stD);   // pinch centre, local
    let L = 1;
    for (let it = 0; it < 4; it++){
      const band = band0 / L, u0 = u00 / L;
      let a = 0, b = 0;
      for (let i = 0; i < 64; i++){
        const u = -1 + (i + 0.5) / 32, w = 1 - u * u, p = 1 - 0.6 * head * Math.exp(-(((u - u0) / band) ** 2));
        a += w * p * p; b += w;
      }
      L = b / a;
    }
    return L;
  }
  function draw(tReal){
    resize();
    // ---- layout the form ----
    // Volume is kept: the whole form (banked core + today's metaballs + shoulder droplets) always holds the desk-time
    // volume. Posture only moves volume around (balls absorbed or scattered, droplets budding off the core, the
    // stretch and pinch in the shader are volume-preserving), so it never makes the form bigger or smaller.
    let absorbed = 0, total = S.bankShown;
    for (const b of S.balls) { absorbed += ss(0.8, 1, b.g) * ss(0, 1, b.grow); total += ss(0, 1, b.grow); }
    const Rtot = R_UNIT * Math.cbrt(total);           // size of the whole form; sets the position and the framing
    const coreVol0 = S.bankShown + absorbed;
    const Rc0 = R_UNIT * Math.cbrt(coreVol0);
    // shoulder droplets (sized first: their volume is taken from the core)
    const wiltT = 0.3 * ss(0.5, 1, sm.wilt);
    const tensR = clamp(sm.elevL + wiltT, 0, 1);
    const tensL = clamp(sm.elevR + wiltT, 0, 1);
    const tensC = clamp(sm.prot + wiltT, 0, 1);
    const tens = [tensR, tensR, tensL, tensL, tensC, tensC];
    const dropR = Math.max(R_UNIT * 0.3, Rc0 * 0.14);
    let dropVol = 0;
    const dets = DROP_SLOTS.map(([, th], i) => {
      const det = ss(th, th + 0.3, tens[i]);
      if (det >= 0.001) dropVol += (dropSize(i, det, dropR) / R_UNIT) ** 3;
      return det;
    });
    const Rc = R_UNIT * Math.cbrt(Math.max(coreVol0 - dropVol, 0.5 * coreVol0)) * (1 + 0.008*Math.sin(tReal*0.3));
    const dT = sm.trunk;
    const sag = 1;   // no sag: trunk stretches the form instead (shader)
    // with no floor, the travel scales with the form, so a fixed camera keeps a small (early-day) form readable
    const cy = Rtot * 1.4 - 0.3 * Rtot * sm.wilt;   // the centre stays put (trunk stretches the form around it); poor health sinks it

    const stUNow = 1 + sm.trunk, stDNow = 1 + sm.recline, narNow = 1 / Math.sqrt(0.5 * (stUNow + stDNow));
    const compNow = pinchComp(sm.head, Rc, stUNow, stDNow);
    ballBuf.fill(0);
    ballBuf[3] = Rc;
    let ext = Rc, n = 1;
    for (const b of S.balls){
      if (n >= 25) break;
      const ab = ss(0.8, 1, b.g);
      const r = R_UNIT * Math.cbrt(Math.max(0, 1 - ab)) * ss(0, 1, b.grow);
      const far = Rc + R_UNIT + b.dist * Rtot / R_MAX, near = Rc * 0.55;   // scatter scales with the form, so it stays in frame
      let d = far + (near - far) * ss(0, 0.95, b.g);
      d *= 1 + 0.015 * Math.sin(tReal * 0.3 + b.phase) * (1 - b.g);
      const ang = b.phase + tReal * 0.025 * (1 - b.g);
      const [x, y, z] = b.dir;
      const px = (x*Math.cos(ang) - z*Math.sin(ang)) * d;
      const pz = (x*Math.sin(ang) + z*Math.cos(ang)) * d;
      let py = y * d * 0.8;
      py = Math.max(py, r - cy / sag + 0.02);
      ballBuf.set([px, py, pz, r], n * 4);
      ext = Math.max(ext, Math.hypot(px, py, pz) + r);
      n++;
    }
    // ---- shoulders -> droplets (as on the jello blob): small metaballs bud off the top on the tense side, mirror-style
    // (left shoulder raised -> screen right); rolled-forward shoulders bud them in the middle; poor health adds a little.
    // Their volume comes out of the core (above), so the total stays the same.
    for (let i = 0; i < DROP_SLOTS.length && n < 31; i++) {
      const det = dets[i];
      if (det < 0.001) continue;
      const [px, py0, pz] = dropPos(i, det, Rc, Rc * compNow * stUNow, compNow * narNow);
      const py = py0 + 0.015 * det * Math.sin(tReal * (0.5 + 0.11 * i) + i * 1.7);
      const r = dropSize(i, det, dropR);
      ballBuf.set([px, py, pz, r], n * 4);
      ext = Math.max(ext, Math.hypot(px, py, pz) + r);
      n++;
    }
    const puddleR = Math.max(Rc, 0.12) * 2.7;
    const boundR = Math.max(ext * 1.9 + 0.1, Math.hypot(cy, puddleR) + 0.15) + (view.grain ? 2.5 * Rtot : 0);   // particle: room for the blur

    // ---- Posture Buddy: auto-fit. Frame the form as it is now (not a full week's growth): aim at its middle and
    // zoom so it fills FIT of the screen, easing as it changes. Extents follow map() in the shader, generously.
    // Fixed framing, like the jello blob: posture never moves or zooms the camera. The frame is sized for the form's
    // current size (desk-time growth only) with room for every posture: upright to fully melted, leaning, pinched.
    // The frame holds the shapes this volume takes at every posture (frameEnvelope), so posture doesn't zoom the camera
    // and the form never leaves the screen; it changes as desk time adds volume.
    const env = frameEnvelope(total);
    // the shape right now (safety net: an unusual mix of postures can reach past the envelope)
    const parts = [[0, 0, 0, Rc, false]];
    for (let i = 1; i < n; i++) parts.push([Math.hypot(ballBuf[i*4], ballBuf[i*4+2]), ballBuf[i*4+1], 0, ballBuf[i*4+3], true],
                                           [-Math.hypot(ballBuf[i*4], ballBuf[i*4+2]), ballBuf[i*4+1], 0, ballBuf[i*4+3], true]);
    const now = shapeBounds(parts, Rc, sm.trunk - sm.recline, compNow, sm.tilt, -(Math.sin(sm.roll) * 0.9 + Math.sin(sm.stilt) * 0.6), cy,
                            { top: env.top, bottom: env.bottom, halfX: env.halfX }, view.grain ? SAND_ROOM * Rtot * sm.wilt : 0);
    const top = now.top, bottom = now.bottom;
    const dist0 = Math.hypot(5.0, 0.8), persp = dist0 / Math.max(dist0 - now.halfX, 1);       // near side looks bigger
    const halfX = now.halfX * persp;
    const short = Math.min(canvas.width, canvas.height), roomX = canvas.width / short, roomY = canvas.height / short;
    const midY = (top + bottom) / 2;
    const baseFocal = FIT * dist0 / Math.max(halfX / roomX, (top - bottom) / 2 * persp / roomY, 0.05);
    // SIZE times closer, aimed so the form's centre (at rest) stays where it was on the screen; as much of SIZE as
    // keeps the shape as it is now inside the frame (metaballs scattered or drifting in widen it, then it settles back)
    const c0 = Rtot * 1.4, aimAt = r => c0 + (midY - c0) / r;
    const cur = shapeBounds(parts, Rc, sm.trunk - sm.recline, compNow, sm.tilt, -(Math.sin(sm.roll) * 0.9 + Math.sin(sm.stilt) * 0.6), cy,
                            { top: -Infinity, bottom: Infinity, halfX: 0 }, view.grain ? SAND_ROOM * Rtot * sm.wilt : 0);
    const curP = dist0 / Math.max(dist0 - cur.halfX, 1);
    const fits = r => baseFocal * r <= FIT * dist0 / Math.max(cur.halfX * curP / roomX, Math.max(cur.top - aimAt(r), aimAt(r) - cur.bottom) * curP / roomY, 0.05);
    let rIn = 1, rOut = SIZE();
    if (fits(rOut)) rIn = rOut;
    else for (let i = 0; i < 12; i++) { const m = (rIn + rOut) / 2; if (fits(m)) rIn = m; else rOut = m; }
    const wantFocal = baseFocal * rIn, wantY = aimAt(rIn);
    // widen quickly (never cut the form off), settle back slowly
    const tau = fit.focal !== null && wantFocal < fit.focal ? FIT_OUT : FIT_IN;
    const k = fit.t === null ? 1 : 1 - Math.exp(-Math.min(0.2, Math.max(0, tReal - fit.t)) / tau);
    fit.focal = fit.focal === null ? wantFocal : fit.focal + (wantFocal - fit.focal) * k;
    fit.y = fit.y === null ? wantY : fit.y + (wantY - fit.y) * k;
    fit.t = tReal;
    const o = O(), focal = Math.min(40, Math.max(0.5, fit.focal * view.focal / 1.9)) * o.zoom;

    // ---- camera: the slow sway, plus the person's turn, tilt, zoom (focal, above) and pan (main view only) ----
    const camA = (view.spin ? Math.sin(tReal * 0.05) * 0.5 : 0) + o.az;
    const dist = 5.0, R = Math.hypot(dist, 0.8);
    const ta = [o.pan[0], fit.y + o.pan[1], o.pan[2]];
    const ro = [ta[0] + Math.sin(camA) * Math.cos(o.el) * R, ta[1] + Math.sin(o.el) * R, ta[2] + Math.cos(camA) * Math.cos(o.el) * R];
    const H = Math.min(canvas.width, canvas.height);   // Posture Buddy: line width from the shorter side
    if (orbit) orbit.tanHalf = canvas.height / H / focal;   // what the view shows, for panning at the mouse's pace
    const pxWorld = dist * 2 / (focal * H);
    gl.uniform1f(U.uFocal, focal);
    const lineHW = Math.min(0.32, 0.75 * pxWorld / view.sp);
    gl.uniform1f(U.SP, view.sp);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform3f(U.uRo, ro[0], ro[1], ro[2]);
    gl.uniform3f(U.uTa, ta[0], ta[1], ta[2]);
    gl.uniform3f(U.uC, 0, cy, 0);
    gl.uniform4fv(U.uBalls, ballBuf);
    gl.uniform1i(U.uN, n);
    gl.uniform4f(U.uBound, 0, cy, 0, boundR);
    gl.uniform1f(U.uRunit, R_UNIT);
    gl.uniform1f(U.uRc, Rc);
    gl.uniform1f(U.uRtot, Rtot);
    gl.uniform1f(U.uExt, Math.max(ext, 0.15));
    gl.uniform1f(U.uTrunk, sm.trunk);
    gl.uniform1f(U.uHead, sm.head);
    gl.uniform1f(U.uSag, sag);
    gl.uniform1f(U.uTilt, sm.tilt);
    // shoulder posture: frosting in liquid mode, dimming in contour mode
    gl.uniform1f(U.uBright, (view.surface ? 1 : 1 - 0.78 * sm.shoulder) * (1 - 0.5 * sm.away));   // nobody in view: dim to half, like the jello blob
    gl.uniform1f(U.uFrost, view.surface ? sm.shoulder : 0);
    gl.uniform1f(U.uLineHW, lineHW);
    gl.uniform1f(U.uTime, tReal);
    gl.uniform1f(U.uMode, view.mode);
    gl.uniform3fv(U.uColA, view.colA);
    gl.uniform3fv(U.uColB, view.colB);
    gl.uniform1f(U.uSurface, view.surface);
    gl.uniform1f(U.uGrain, view.grain || 0);
    gl.uniform1f(U.uRecline, sm.recline);
    gl.uniform1f(U.uRoll, -sm.roll);
    gl.uniform1f(U.uSTilt, -sm.stilt);
    gl.uniform1f(U.uWilt, sm.wilt);
    gl.uniform1f(U.uDeep, sm.deep);
    gl.uniform1f(U.uComp, pinchComp(sm.head, Rc, 1 + sm.trunk, 1 + sm.recline));
    // posture tint from the person's colours (slump, lean back, head, side, shoulders), blended by strength, at most 30%
    const TW = [[TINT.slump, sm.trunk], [TINT.recline, sm.recline], [TINT.head, sm.head],
                [TINT.lean, Math.abs(sm.tilt) / MAX_TILT], [TINT.tense, Math.max(sm.prot, sm.elevL, sm.elevR)]];
    let tw = 0, tpeak = 0; const tc = [0, 0, 0];
    for (const [c, w] of TW) { tc[0] += c[0] * w; tc[1] += c[1] * w; tc[2] += c[2] * w; tw += w; tpeak = Math.max(tpeak, w); }
    if (tw > 1e-3) gl.uniform3f(U.uTint, tc[0] / tw, tc[1] / tw, tc[2] / tw); else gl.uniform3f(U.uTint, 1, 1, 1);
    gl.uniform1f(U.uTintAmt, 0.3 * ss(0, 0.7, tpeak));
    gl.uniform3fv(U.uMurky, TINT.murky);
    const body = BODY[view.grain ? "grain" : "liquid"];
    gl.uniform3fv(U.uBody0, body[0]); gl.uniform3fv(U.uBody1, body[1]); gl.uniform3fv(U.uBody2, body[2]); gl.uniform3fv(U.uBody3, body[3]);
    gl.uniform1f(U.uShear, view.surface ? 0.7 : 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const Plant = (() => {
    // The dandelion: one smooth stem, a bud cupped by a green flower bed, and SEEDS seeds that start the day scattered
    // across the whole view (small, faint, shimmering slowly) and fly home one by one with desk time. Front view from a
    // little above, like the jello blob, swinging slowly from side to side: slump, leaning back and forward head bend
    // toward and away from you; only side balance moves it left and right, like wind across a field. Shoulders: rolled
    // forward bundles the seeds, raised lets them lift off and hover as if about to fly away. Poor health: the stem bends
    // a little and the colours go murky (never dimmer). Nobody in view: dims to half, the flower bed folds up around the
    // bud and the seeds in the air drift further out. Every change is gradual, with no pops.
    const pc = pcCanvas, ctx = pc.getContext('2d');
    const DEG = Math.PI / 180;
    const V = {
      add:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]], sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],
      mul:(a,s)=>[a[0]*s,a[1]*s,a[2]*s], dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
      cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
      norm:a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l];},
      mix:(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t],
    };
    function hash(n){ n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; }
    const rnd = (i, j) => hash(i * 977 + j * 7919 + 13);
    const frac = x => x - Math.floor(x);
    const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const UP = [0,1,0], DOWN = [0,-1,0], RIGHT0 = [1,0,0], TOWARD0 = [0,0,1];
    const L = 1.2, R = 0.36, RB = 0.24 * R;            // stem length, seed head radius, bud radius (bigger than before)
    const FLIGHT = 22;                                  // real seconds a seed takes to fly home (or back out), at any Simulator speed
    const prog = new Float32Array(SEEDS); let lastT = null;   // each seed's way home: 0 = in the air, 1 = home
    // Two directions square to `a` that turn smoothly with it: the reference leans gradually from x toward up as `a`
    // nears x, so it never flips (a flip would spin every seed around the head in one frame).
    const perp = a => { const w = ss(0.55, 0.9, Math.abs(a[0])), ref = V.norm(V.add(V.mul(RIGHT0, 1 - w), V.mul(UP, w)));
      const u = V.norm(V.sub(ref, V.mul(a, V.dot(ref, a)))); return [u, V.cross(a, u)]; };
    let cam, px = 1, snap = true;
    // framing: as before, an envelope of every posture at full strength keeps the camera still and the foot in place
    const PFIT = 0.92, PFIT_EASE = 3.0, PLANT_SCALE = 1.25;
    let fitZ = 1, fitX = 0, fitY = 0, fitT = null, box = null, measuring = false, env = null;
    // The seeds in the air feel a wind of their own (the plant itself answers side balance at once): it builds up and
    // dies down over AIR_EASE seconds and moves them on from where they are (an accumulated phase), so a lean speeds
    // their drift up without ever making them jump or race across the view. Values chosen by Jihoon in the prototype
    // (wind strength 1.5 = AIR_GUST 1.5x the old 0.012, picks up over 0.5 s, seeds lean 0.4).
    const AIR_EASE = 0.5, AIR_DRIFT = 0.004, AIR_GUST = 0.018, AIR_LEAN = 0.4;   // drift: view widths a second
    let airWind = 0, airPhase = 0, airT = null;
    const grow = p => { if (box) { box[0] = Math.min(box[0], p[0]); box[1] = Math.max(box[1], p[0]); box[2] = Math.min(box[2], p[1]); box[3] = Math.max(box[3], p[1]); } };
    // The view swings slowly from side to side (SWAY either way, once every SWAY_S seconds), so a bend toward or away
    // from you (slump, leaning back, forward head) shows its curve from a little to the side.
    const SWAY = 24 * DEG, SWAY_S = 28;
    const swayAt = t => SWAY * Math.sin(6.2832 * t / SWAY_S);
    // o: the person's turn, tilt, zoom and pan (main view only; the framing is measured without it).
    function makeCamera(az = 0, o = null){
      const W = pc.width, H = pc.height, M = Math.min(W, H);
      const target = V.add([0, 0.72, 0], o ? o.pan : [0, 0, 0]), D = 4.3, el = o ? o.el : 16 * DEG, foc = 2.85 * view.focal / 1.9;
      const C = V.add(target, [Math.sin(az)*Math.cos(el)*D, Math.sin(el)*D, Math.cos(az)*Math.cos(el)*D]);
      const f = V.norm(V.sub(target, C)), r = V.norm(V.cross(f, UP)), u = V.cross(r, f), k = fitZ * foc * M / 2 * (o ? o.zoom : 1);
      if (o) o.tanHalf = H / 2 / k;   // what the view shows, for panning at the mouse's pace
      return { project(p){ const q = V.sub(p, C); const z = V.dot(q, f); return [W/2 + fitX + k*V.dot(q, r)/z, H/2 + fitY - k*V.dot(q, u)/z, z]; },
               scale: z => k / z };
    }
    const rgba = (c, a) => `rgba(${Math.round(c[0]*255)},${Math.round(c[1]*255)},${Math.round(c[2]*255)},${a})`;
    // colours, set per frame (poor health: green to murky olive, white seeds to dull beige; never darker overall)
    let col = {};
    function colours(wl){
      const m = 0.75 * wl;
      col = { seed: V.mix(view.colB, [0.72, 0.66, 0.54], m), stem: V.mix(view.colA, [0.44, 0.42, 0.25], m),
              bract: V.mix([0.15, 0.50, 0.28], [0.40, 0.37, 0.22], m), bud: V.mix([0.86, 0.80, 0.58], [0.60, 0.52, 0.36], m) };
    }
    // seeds are thin lines, batched by layer, style and strength (additive, so they glow where they cross)
    const STYLE = { beak: { w: 0.5, a: 0.34, c: 0.85 }, pappus: { w: 0.42, a: 0.26, c: 1 } };
    let layers = { air: new Map(), back: new Map(), front: new Map() }, tips = [];
    function line2(layer, style, a, b, alpha){
      if (measuring || alpha <= 0.004) return;
      const lvl = Math.round(clamp(alpha, 0, 1) * 64); if (!lvl) return;
      const m = layers[layer], key = style + lvl; let bk = m.get(key);
      if (!bk){ bk = { style, lvl, pts: [] }; m.set(key, bk); }
      bk.pts.push(a[0], a[1], b[0], b[1]);
    }
    function flushLayer(name){
      ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (const b of layers[name].values()){
        const st = STYLE[b.style];
        ctx.strokeStyle = rgba(V.mul(col.seed, st.c), st.a * b.lvl / 64); ctx.lineWidth = Math.max(0.5, st.w * px);
        ctx.beginPath();
        for (let i = 0; i < b.pts.length; i += 4){ ctx.moveTo(b.pts[i], b.pts[i+1]); ctx.lineTo(b.pts[i+2], b.pts[i+3]); }
        ctx.stroke();
      }
      layers[name] = new Map();
    }
    let tipSprite = null, tipKey = '';
    function flushTips(){
      if (!tips.length) return;
      const key = col.seed.join();
      if (!tipSprite || tipKey !== key){
        tipSprite = document.createElement('canvas'); tipSprite.width = tipSprite.height = 32; tipKey = key;
        const g2 = tipSprite.getContext('2d'), gr = g2.createRadialGradient(16, 16, 0, 16, 16, 16);
        gr.addColorStop(0, rgba(col.seed, 1)); gr.addColorStop(0.3, rgba(col.seed, 0.3)); gr.addColorStop(1, rgba(col.seed, 0));
        g2.fillStyle = gr; g2.fillRect(0, 0, 32, 32);
      }
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < tips.length; i += 4){
        const r = tips[i+3]; ctx.globalAlpha = Math.min(1, tips[i+2]);
        ctx.drawImage(tipSprite, tips[i] - r, tips[i+1] - r, 2 * r, 2 * r);
      }
      ctx.globalAlpha = 1; tips = [];
    }
    // a filled ribbon along screen points with a width (px) at each point: the stem and the flower bed's leaves
    function ribbon(P, widths, fill, edge){
      const left = [], right = [];
      for (let i = 0; i < P.length; i++){
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
        let tx = b[0] - a[0], ty = b[1] - a[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        const w = widths[i] / 2;
        left.push([P[i][0] - ty * w, P[i][1] + tx * w]); right.push([P[i][0] + ty * w, P[i][1] - tx * w]);
      }
      ctx.beginPath(); ctx.moveTo(left[0][0], left[0][1]);
      for (const q of left) ctx.lineTo(q[0], q[1]);
      for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
      if (edge){ ctx.strokeStyle = edge; ctx.lineWidth = Math.max(0.5, 0.5 * px); ctx.beginPath(); ctx.moveTo(left[0][0], left[0][1]);
        for (const q of left) ctx.lineTo(q[0], q[1]); ctx.stroke(); }
    }

    // One seed on the head (world): its stalk from the bud out to the tip, and its parachute.
    function homeSeed(i, c, axis, hu, hv, o, t){
      const u1 = frac(0.5 + i * 0.7548776662), u2 = frac(0.5 + i * 0.5698402910);
      const cphi = 1 - (1 - o.cosMax) * u1, sphi = Math.sqrt(Math.max(0, 1 - cphi*cphi)), th = 6.2832 * u2;
      let d = V.norm(V.add(V.add(V.mul(hu, sphi*Math.cos(th)), V.mul(hv, sphi*Math.sin(th))), V.mul(axis, cphi)));
      d = V.norm(V.mix(d, axis, o.fold));                        // rolled-forward shoulders: the seeds bundle up
      d = V.norm(V.mix(d, DOWN, 0.25 * o.sag));                  // slump: they hang a little
      const h1 = rnd(i, 1), h2 = rnd(i, 2);
      const len = R * (0.92 + 0.12 * h1) * (1 - 0.3 * o.fold);
      let base = V.add(c, V.mul(d, RB)), tip = V.add(c, V.mul(d, len)), pd = d, open = o.open, k = 0;
      if (o.lift > 0){
        // raised shoulders: about half the seeds (mostly the upper, outer ones) let go of the bud and hover a little way
        // out, parachutes up, tugging in the wind as if about to fly away. They stay near the head, bright and full size
        // (not like the faint seeds far off in the air), none is lost, and they settle back when the shoulders drop.
        const pick = ss(0.4, 0.6, rnd(i, 3) + 0.3 * V.dot(d, UP));
        k = o.lift * pick;
        if (k > 0.001){
          const tug = 0.72 + 0.28 * Math.sin(t * 0.45 + h2 * 6.2832);           // slow, never jittery
          const away = V.norm(V.add(V.add(V.mul(d, 0.8), V.mul(UP, 0.75)), V.mul(RIGHT0, 0.5 * o.windX)));
          tip = V.add(tip, V.mul(away, R * (0.4 + 0.6 * h1) * tug * k));
          const sway = 0.18 * Math.sin(t * 0.55 + rnd(i, 4) * 6.2832);
          pd = V.norm(V.mix(d, V.norm(V.add(UP, V.mul(RIGHT0, 0.35 * o.windX + sway))), Math.min(1, 1.2 * k)));
          base = V.mix(base, V.sub(tip, V.mul(pd, R * 0.42)), ss(0.1, 0.5, k));  // its stalk lets go: a short seed body
          open = open + (1 - open) * k;                                           // the parachute opens right out
        }
      }
      const [pu, pv] = perp(pd), plen = R * 0.3, fil = [];
      for (let q = 0; q < 7; q++){
        const ang = q / 7 * 6.2832 + i;
        const fd = V.norm(V.add(V.mul(pd, 0.6), V.mul(V.add(V.mul(pu, Math.cos(ang)), V.mul(pv, Math.sin(ang))), open)));
        fil.push(V.add(tip, V.mul(fd, plen)));
      }
      return { base, tip, fil, lifted: k };
    }
    // One seed in the air (screen): far off across the whole view, small and faint the further it is, drifting with
    // the air's gentle wind and shimmering slowly.
    function airSeed(i, t, W, H, o){
      const h3 = rnd(i, 3), h4 = rnd(i, 4), h5 = rnd(i, 5), h6 = rnd(i, 6);
      const k = 0.3 + 0.7 * Math.pow(rnd(i, 9), 1.7);           // nearness: most are far, small and faint
      const x = frac(rnd(i, 7) + o.airPhase * (0.5 + 0.5 * k) + 0.015 * Math.sin(t * 0.13 + h3 * 6));
      const y = 0.04 + 0.86 * rnd(i, 8) + 0.02 * Math.sin(t * 0.11 + h4 * 6);
      let X = x * W, Y = y * H;
      X = o.head2[0] + (X - o.head2[0]) * (1 + 0.35 * o.away);     // nobody in view: they drift further out
      Y = o.head2[1] + (Y - o.head2[1]) * (1 + 0.35 * o.away);
      const edge = ss(0, 0.05, x) * ss(1, 0.95, x);
      const s = o.Rpx * 0.42 * k;
      const lean = 0.22 * Math.sin(t * 0.27 + h5 * 6) + 0.35 * o.airLean;
      const up = [Math.sin(lean), -Math.cos(lean)];
      const tip = [X, Y], base = [X - up[0] * s * 0.9, Y - up[1] * s * 0.9], fil = [];
      for (let f = 0; f < 7; f++){ const a = (f / 6 - 0.5) * 2.2 + lean; fil.push([X + Math.sin(a) * s * 0.55, Y - Math.cos(a) * s * 0.55]); }
      const shimmer = 0.72 + 0.28 * Math.sin(t * 0.45 + h6 * 6.2832);
      return { base, tip, fil, alpha: (0.14 + 0.38 * k) * shimmer * edge, k, s };
    }

    // The whole plant. p: posture (trunk, recline, head, tilt, prot, elev, wilt, away); home: seeds home (fractional).
    function plant(p, t, home, solids, flying = null){
      const rec = p.recline || 0, wl = p.wilt || 0, away = p.away || 0;
      // stem: slump bows it toward you from low down, leaning back away; side balance is the wind pushing it over
      const breezeS = (3.0 * Math.sin(0.45 * t) + 1.2 * Math.sin(1.1 * t + 1.3)) * DEG * (1 - 0.7 * away);
      const breezeF = 0.8 * DEG * Math.sin(0.37 * t + 0.5) * (1 - 0.7 * away);
      const bendF = (55 * p.trunk - 30 * rec + 8 * wl) * DEG + breezeF;
      const bendS = 0.85 * p.tilt + breezeS;
      const neckF = 38 * DEG * p.head;                     // forward head: the top of the stem bends the head toward you
      const N = 36; let pos = [0,0,0], T = UP; const stem = [pos];
      for (let i = 1; i <= N; i++){
        const s = i / N, aF = bendF * (1 - Math.pow(1 - s, 3)) + neckF * ss(0.6, 1, s), aS = bendS * Math.pow(s, 1.3);
        T = V.norm(V.add(V.add(UP, V.mul(RIGHT0, Math.tan(aS))), V.mul(TOWARD0, Math.tan(aF))));
        pos = V.add(pos, V.mul(T, L / N)); stem.push(pos);
      }
      // head: forward head tips it toward you, so you see more of the bud's face; leaning back tips it up
      const nod = (55 * p.head + 14 * wl) * DEG - 22 * DEG * rec;
      const fwd = V.norm(V.sub(TOWARD0, V.mul(T, V.dot(TOWARD0, T))));
      const axis = V.norm(V.add(V.mul(T, Math.cos(nod)), V.mul(fwd, Math.sin(nod))));
      const c = V.add(pos, V.mul(axis, RB * 0.85));
      const [hu, hv] = perp(axis);
      const cP = cam.project(c), zc = cP[2], Rpx = R * cam.scale(zc);
      // the stem, one smooth tapering stalk
      const SP = stem.map(q => cam.project(q)); SP.forEach(grow);
      if (!measuring) solids.push(() => ribbon(SP, SP.map((q, i) => (0.03 - 0.013 * i / N) * cam.scale(q[2])), rgba(col.stem, 0.96), rgba(V.mix(col.stem, [1,1,1], 0.35), 0.35)));
      // the flower bed: green leaves cupping the bud from below; with nobody in view they fold up around it
      const openA = (100 - 62 * away) * DEG, NB = 14;
      for (let j = 0; j < NB; j++){
        const th = j / NB * 6.2832 + 0.2 * rnd(j, 40), rad = V.add(V.mul(hu, Math.cos(th)), V.mul(hv, Math.sin(th)));
        const at = (a, r) => V.add(c, V.mul(V.add(V.mul(rad, Math.sin(a)), V.mul(axis, Math.cos(a))), r));
        const P0 = V.add(V.sub(c, V.mul(axis, RB * 1.05)), V.mul(rad, RB * 0.25)), P1 = at(150 * DEG, RB * 1.35);
        const tipA = openA + 8 * DEG * (rnd(j, 41) - 0.5), P2 = at(tipA, RB * (1.25 + 0.3 * away) * (0.95 + 0.15 * rnd(j, 42)));
        const pts = [], ws = [];
        for (let k = 0; k <= 10; k++){
          const s = k / 10, a = (1 - s) * (1 - s), b = 2 * (1 - s) * s, e = s * s;
          const q = cam.project([P0[0]*a + P1[0]*b + P2[0]*e, P0[1]*a + P1[1]*b + P2[1]*e, P0[2]*a + P1[2]*b + P2[2]*e]);
          pts.push(q); grow(q); ws.push(0.42 * RB * Math.sin(Math.PI * (0.12 + 0.88 * s)) * cam.scale(q[2]));
        }
        if (!measuring){
          const wf = ss(-0.25 * RB, 0.25 * RB, zc - pts[5][2]), shade = 0.75 + 0.25 * (j % 2);   // 1 = in front of the bud
          const leaf = a => () => ribbon(pts, ws, rgba(V.mul(col.bract, shade), a), rgba(V.mix(col.bract, [1,1,1], 0.3), 0.4 * a));
          if (wf < 0.999) solids.push({ z: -1, f: leaf(1) });               // behind: drawn whole, the bud covers it
          if (wf > 0.001) solids.push({ z: 1, f: leaf(wf) });                // in front: fades in as it comes round
        }
      }
      // the bud: a round dome the seeds sit on
      const rb = RB * cam.scale(zc);
      grow([cP[0] - rb, cP[1] - rb]); grow([cP[0] + rb, cP[1] + rb]);
      if (!measuring) solids.push({ z: 0, f: () => {
        const g = ctx.createRadialGradient(cP[0] - 0.35 * rb, cP[1] - 0.4 * rb, 0.1 * rb, cP[0], cP[1], rb);
        g.addColorStop(0, rgba(V.mix(col.bud, [1,1,1], 0.35), 1)); g.addColorStop(0.7, rgba(col.bud, 1)); g.addColorStop(1, rgba(V.mul(col.bud, 0.6), 1));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cP[0], cP[1], rb, 0, 6.2832); ctx.fill();
        // a soft seed-coloured glow around the head
        const gl = ctx.createRadialGradient(cP[0], cP[1], 0, cP[0], cP[1], Rpx * 1.25);
        gl.addColorStop(0, rgba(col.seed, 0.16)); gl.addColorStop(1, rgba(col.seed, 0));
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(cP[0], cP[1], Rpx * 1.25, 0, 6.2832); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      } });
      // the seeds
      const fold = clamp(0.8 * (p.prot || 0) + 0.45 * away, 0, 0.9);
      const o = { cosMax: Math.cos(150 * DEG), fold, sag: p.trunk, lift: (p.elev || 0) * (1 - away), open: 0.95 * (1 - 0.6 * fold),
                  windX: p.tilt / MAX_TILT, head2: cP, Rpx, away };
      if (!measuring) {   // the air's wind (a still jumps straight to it)
        const dtw = airT === null ? 0 : clamp(t - airT, 0, 0.2); airT = t;
        airWind = snap ? p.tilt / MAX_TILT : airWind + (p.tilt / MAX_TILT - airWind) * (1 - Math.exp(-dtw / AIR_EASE));
        airPhase += (AIR_DRIFT + AIR_GUST * airWind) * dtw;
      }
      o.airPhase = airPhase; o.airLean = AIR_LEAN * airWind;
      const W = pc.width, H = pc.height;
      for (let i = 0; i < SEEDS; i++){
        const rank = (i * 29) % SEEDS;
        const e = flying ? ss(0, 1, flying[i]) : (home > rank ? 1 : 0);          // 0 = in the air, 1 = home
        // how much of a seed on the head is in front of the bud (cross-faded near the bud's edge, so a seed coming round
        // as the view swings, or settling back from a lift, never pops in front of or behind it)
        const frontness = (z, lifted) => Math.max(ss(-0.3 * RB, 0.3 * RB, zc - z), ss(0.02, 0.3, lifted));
        const put = (lay, B, Tt, F, al) => {
          if (al <= 0.004) return;
          line2(lay, 'beak', B, Tt, al);
          for (const q of F) line2(lay, 'pappus', Tt, q, al);
        };
        if (e >= 1){
          const h = homeSeed(i, c, axis, hu, hv, o, t);
          const B = cam.project(h.base), Tt = cam.project(h.tip), F = h.fil.map(q => cam.project(q));
          grow(Tt); F.forEach(grow);
          if (measuring) continue;
          const wf = frontness(Tt[2], h.lifted);
          put('front', B, Tt, F, wf); put('back', B, Tt, F, 1 - wf);
          tips.push(Tt[0], Tt[1], (0.3 + 0.35 * h.lifted) * wf, (2.2 + 1.6 * h.lifted) * px);   // lifted seeds glow a little more
          continue;
        }
        if (measuring) continue;
        const a = airSeed(i, t, W, H, o);
        if (e <= 0){
          put('air', a.base, a.tip, a.fil, a.alpha);
          tips.push(a.tip[0], a.tip[1], 0.22 * a.alpha, 1.6 * px * (0.5 + a.k));
          continue;
        }
        // flying home: from where it floated to its place on the head, along a gentle upwind bow. It leaves the far
        // layer gradually as it sets off and takes its place in front of or behind the bud gradually as it lands.
        const h = homeSeed(i, c, axis, hu, hv, o, t);
        const B = cam.project(h.base), Tt = cam.project(h.tip), F = h.fil.map(q => cam.project(q));
        const dx = Tt[0] - a.tip[0], dy = Tt[1] - a.tip[1], dl = Math.hypot(dx, dy) || 1;
        const bow = 0.18 * dl * Math.sin(Math.PI * e) * (rnd(i, 10) < 0.5 ? 1 : -1), off = [-dy / dl * bow, dx / dl * bow];
        const m = q => [q[0] + off[0], q[1] + off[1]];
        const tipM = m(lerp2(a.tip, Tt, e)), baseM = m(lerp2(a.base, B, e)), FM = F.map((q, f) => m(lerp2(a.fil[f], q, e)));
        const al = a.alpha + (1 - a.alpha) * e;
        const wAir = 1 - ss(0, 0.2, e), wf = (1 - wAir) * (1 + (frontness(Tt[2], h.lifted) - 1) * ss(0.8, 1, e));
        put('air', baseM, tipM, FM, al * wAir); put('front', baseM, tipM, FM, al * wf); put('back', baseM, tipM, FM, al * (1 - wAir - wf));
        tips.push(tipM[0], tipM[1], 0.35 * al * (1 - wAir), 2.2 * px);
      }
    }

    // The box (in unfitted screen space) that holds the plant in every posture at full strength (seeds at home).
    const ENV_POSES = [{}, { trunk:1 }, { recline:1 }, { head:1 }, { trunk:1, head:1 }, { prot:1 }, { elev:1 }, { elev:1, tilt:MAX_TILT },
      { tilt:MAX_TILT }, { tilt:-MAX_TILT }, { tilt:MAX_TILT, head:1 }, { tilt:-MAX_TILT, trunk:1 }, { tilt:MAX_TILT, recline:1 }, { wilt:1, trunk:1, head:1 }];
    function envelope(){
      const W = pc.width, H = pc.height;
      if (env && env.W === W && env.H === H) return env.b;
      const keep = [fitZ, fitX, fitY]; fitZ = 1; fitX = fitY = 0;
      box = [Infinity, -Infinity, Infinity, -Infinity]; measuring = true;
      for (const az of [-SWAY, -SWAY / 2, 0, SWAY / 2, SWAY]){   // every angle of the swing, so it never zooms
        cam = makeCamera(az);
        for (const tt of [0, 3.5, 7, 10.5]) for (const q of ENV_POSES) plant({ trunk:0, recline:0, head:0, tilt:0, prot:0, elev:0, wilt:0, away:0, ...q }, tt, SEEDS, []);
      }
      cam = makeCamera(0);
      const foot = cam.project([0, 0, 0])[1];
      const b = box; box = null; measuring = false; [fitZ, fitX, fitY] = keep;
      const padX = 0.08 * (b[1] - b[0]), padY = 0.08 * (b[3] - b[2]);
      b[0] -= padX; b[1] += padX; b[2] -= padY; b[3] += padY;
      env = { W, H, b, foot };
      return b;
    }

    function draw(tReal){
      px = Math.min(pc.width, pc.height) / 300;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, pc.width, pc.height);
      const e = envelope();
      cam = makeCamera((view.swing === false ? 0 : swayAt(tReal)) + O().az, O());
      const p = { trunk:sm.trunk, recline:sm.recline, head:sm.head, tilt:sm.tilt, prot:sm.prot, elev:Math.max(sm.elevL, sm.elevR), wilt:sm.wilt, away:sm.away };
      colours(p.wilt);
      const solids = [];
      box = [Infinity, -Infinity, Infinity, -Infinity];
      // each seed sets off once the count passes it and flies for FLIGHT real seconds (a still jumps straight there)
      const dtR = snap || lastT === null ? null : clamp(tReal - lastT, 0, 0.25); lastT = tReal;
      for (let i = 0; i < SEEDS; i++){
        const want = S.homeShown > (i * 29) % SEEDS ? 1 : 0;
        prog[i] = dtR === null ? want : prog[i] + clamp(want - prog[i], -dtR / FLIGHT, dtR / FLIGHT);
      }
      plant(p, tReal, S.homeShown, solids, prog);
      const b = box; box = null;
      // far seeds, then the seeds behind the bud, then the plant (stem, back leaves, bud, front leaves), then the rest
      flushLayer('air'); flushLayer('back');
      ctx.globalCompositeOperation = 'source-over';
      const stemF = solids.filter(s => typeof s === 'function'), rest = solids.filter(s => typeof s !== 'function');
      for (const f of stemF) f();
      for (const s of rest.filter(s => s.z < 0)) s.f();
      for (const s of rest.filter(s => s.z === 0)) s.f();
      for (const s of rest.filter(s => s.z > 0)) s.f();
      flushLayer('front'); flushTips();
      if (p.away > 0.001){ ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = `rgba(0,0,0,${0.5 * p.away})`; ctx.fillRect(0, 0, pc.width, pc.height); }
      ctx.globalCompositeOperation = 'source-over';
      if (e[1] > e[0] && e[3] > e[2]) {       // ease the framing toward the envelope (as before)
        const W = pc.width, H = pc.height;
        const u = [...e];
        if (b[1] > b[0] && !orbitMoved(O())) {   // (not while the person has turned or zoomed the view: it would fight them)
          const un = (v, c, o) => c + (v - c - o) / fitZ;
          u[0] = Math.min(u[0], un(b[0], W/2, fitX)); u[1] = Math.max(u[1], un(b[1], W/2, fitX));
          u[2] = Math.min(u[2], un(b[2], H/2, fitY)); u[3] = Math.max(u[3], un(b[3], H/2, fitY));
        }
        const z0 = PFIT * Math.min(W / (u[1] - u[0]), H / (u[3] - u[2]));
        const wantX = -((u[0] + u[1]) / 2 - W / 2) * z0, wantY0 = -((u[2] + u[3]) / 2 - H / 2) * z0;
        const fx = W / 2 + wantX, fys = H / 2 + wantY0 + z0 * (env.foot - H / 2), m = 0.02 * Math.min(W, H);
        const lim = [(fys - m) / Math.max(1e-6, env.foot - u[2]), (H - m - fys) / Math.max(1e-6, u[3] - env.foot),
                     (fx - m) / Math.max(1e-6, W / 2 - u[0]), (W - m - fx) / Math.max(1e-6, u[1] - W / 2)];
        const z = Math.max(z0, Math.min(z0 * PLANT_SCALE, ...lim)), fy = env.foot - H / 2, wantY = wantY0 + (z0 - z) * fy;
        const k = snap || fitT === null ? 1 : 1 - Math.exp(-Math.min(0.2, Math.max(0, tReal - fitT)) / PFIT_EASE);
        fitZ = clamp(fitZ + (z - fitZ) * k, 0.2, 12); fitX += (wantX - fitX) * k; fitY += (wantY - fitY) * k;
        fitT = tReal;
      }
      snap = false;
    }
    return {
      draw,
      resnap(){ snap = true; fitT = null; env = null; },
    };
  })();

  // Posture Buddy: forget the eased framing, so the next frame frames the form at once (stills, presets).
  const refit = () => { fit.focal = fit.y = fit.t = null; Plant.resnap(); };
  return { input, sm, S, mo, view, advance, newDay, realTick, settleMotion, spawnBall, drawMetaball: draw, Plant, gl, refit };
}

// ---- Posture Buddy visual ----
const clamp01 = x => Math.min(1, Math.max(0, x));
const toScore = sev => Math.round(100 * (1 - clamp01(sev)));
// Posture Buddy target -> EMA scores (as in their bridge, ema_live.js).
export function toEma(s) {
  const trunk = Math.abs(s.trunk), side = Math.abs(s.lateral);
  return {
    trunk: toScore(trunk),
    stack: toScore(0.5 * trunk + 0.7 * s.head),        // posture.js: ear-shoulder-hip stack from trunk + head
    side: toScore(side),
    lean: Math.max(-1, Math.min(1, s.lateral)),
    head: toScore(s.head),
    shoulder: toScore(Math.max(s.protraction, (s.elevL + s.elevR) / 2)),
    present: s.confidence > 0.5,
    // the raw parameters, for the metaballs (used as the jello blob uses them)
    rTrunk: s.trunk, rLat: s.lateral, rHead: s.head, rProt: s.protraction, rElevL: s.elevL, rElevR: s.elevR,
    roll: s.headRoll || 0, stilt: s.shoulderTilt || 0, wellbeing: s.wellbeing ?? 0.9,
  };
}

// The mouse orbit's starting elevation: the metaballs' camera sits 0.8 above its target at 5 away; the dandelion's is
// 16° above. orbitMoved: whether the person has turned, tilted, zoomed or panned the view.
const orbitStart = view => view.surface >= 2 ? 16 * Math.PI / 180 : Math.atan2(0.8, 5.0);
const orbitMoved = o => Math.abs(o.az) > 1e-3 || Math.abs(o.el - o.el0) > 1e-3 || Math.abs(o.zoom - 1) > 1e-3 || o.pan.some(x => Math.abs(x) > 1e-3);

const SURFACE = { liquid: 1, grain: 1, contour: 0, dandelion: 2 };

// The metaballs' posture tints and poor-health colour, as 0..1 sRGB: today's defaults until EmaVisual.setPalette gives
// the person's (src/palette.js deriveMeta). The dandelion doesn't use them; it keeps its own colours.
const rgb01 = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const TINT = { slump: rgb01(0x4a52d8), recline: rgb01(0x58b7f0), head: rgb01(0xf5a540), lean: rgb01(0xf2d45c), tense: rgb01(0xff6f91), murky: rgb01(0x7d735e) };
// The metaballs' own colours (0..1 sRGB): the built-in ones until the person picks (src/palette.js deriveMeta). The
// particle uses the first three; the liquid all four (edge, middle, the blend between middle and core, core).
const BODY = {
  grain: [[0.16, 0.30, 1.00], [1.00, 0.36, 0.62], [1.00, 0.62, 0.18], [1.00, 0.62, 0.18]],
  liquid: [[0.05, 0.85, 1.00], [0.35, 0.22, 1.00], [1.00, 0.18, 0.80], [1.00, 0.12, 0.06]],
};

export class EmaVisual {
  // The person's colours (src/palette.js deriveMeta): the posture tints, poor health, and body: { grain | liquid:
  // [four 0xRRGGBB] }, the metaball's own colours.
  static setPalette(hexes) {
    for (const k in TINT) if (hexes[k] != null) TINT[k] = rgb01(hexes[k]);
    for (const s in BODY) if (hexes.body?.[s]) BODY[s] = hexes.body[s].map(rgb01);
  }

  // surface: "liquid" | "grain" | "contour" | "dandelion"
  // maxPixels caps the drawing buffer. The metaballs draw sharp (up to 2.4 MP, the screen's pixel ratio up to 2) and
  // step their resolution down and back up to hold a smooth frame rate (adapt below). The dandelion is fine line art, so
  // it draws at up to 4 MP (a Retina screen's full sharpness at the app's usual size; about 8-13 ms a frame on an
  // M-series Mac) and keeps that size: changing it mid-run would shift its framing.
  constructor(container, { surface = "liquid", maxPixels } = {}) {
    this.container = container;
    this.maxPixels = maxPixels ?? (SURFACE[surface] >= 2 ? 4_000_000 : 2_400_000);
    this.adapt = { scale: 1, acc: 0, n: 0 };
    this.view = { mode: 0, colA: [1, 1, 1], colB: [0.31, 0.70, 1], led: false, spin: true, sp: 0.055, surface: SURFACE[surface], grain: surface === "grain" ? 1 : 0, focal: 1.9 };
    // single dandelion: green stem grading to glowing whitish-yellow seeds (the Moss colours from the ema-visualization repo)
    if (surface === "dandelion") Object.assign(this.view, { mode: 2, colA: [0x1f / 255, 0xa3 / 255, 0x6a / 255], colB: [0xe9 / 255, 1, 0xb8 / 255] });
    this.plant = this.view.surface >= 2;
    const canvas = () => Object.assign(document.createElement("canvas"), { style: "position:absolute; inset:0; width:100%; height:100%; display:block; background:#000" });
    this.glCanvas = canvas(); this.pcCanvas = canvas();
    (this.plant ? this.glCanvas : this.pcCanvas).style.display = "none";
    container.append(this.glCanvas, this.pcCanvas);
    // Mouse: drag to turn the view, scroll to zoom, right-drag (or two fingers) to pan, as on the jello blob: the same
    // OrbitControls, on a stand-in camera whose angles, distance and target the main view copies each frame. The
    // external screen keeps the front view.
    const el0 = orbitStart(this.view), R0 = this.orbitR = this.plant ? 4.3 : Math.hypot(5.0, 0.8);
    this.orbit = { az: 0, el: el0, el0, zoom: 1, pan: [0, 0, 0], tanHalf: 0 };
    this.orbitCam = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    this.orbitCam.position.set(0, R0 * Math.sin(el0), R0 * Math.cos(el0));
    const oc = this.controls = new OrbitControls(this.orbitCam, this.plant ? this.pcCanvas : this.glCanvas);
    oc.enableDamping = true;
    oc.minDistance = R0 / 2; oc.maxDistance = R0 * 2;   // about half to double, as the blob (2.5-12 around 5.5)
    oc.minPolarAngle = Math.PI / 2 - 80 * Math.PI / 180;            // up to 80° above the ground (never over the top)
    oc.maxPolarAngle = Math.PI / 2 - (el0 - 20 * Math.PI / 180);    // down to 20° below where it starts
    oc.update();
    this.ema = createEma({ glCanvas: this.glCanvas, pcCanvas: this.pcCanvas, view: this.view, orbit: this.orbit });
    this.ema.S.speed = 1;          // the desk-time model runs in real time
    this.time = 0;
    // The external screen (display.js) adjusts this camera's aspect and field of view; EMA frames itself instead.
    this.lcdCamera = new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 10);
    this._onResize = () => this.resize();
    addEventListener("resize", this._onResize);
    this.resize();
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    const q = Math.min(devicePixelRatio || 1, 2, Math.sqrt(this.maxPixels / (w * h))) * (this.plant ? 1 : this.adapt.scale);
    for (const c of [this.glCanvas, this.pcCanvas]) { c.width = Math.round(w * q); c.height = Math.round(h * q); }
  }

  // Metaballs: every 2 s, if frames are slower than ~45 fps, draw at 85% of the resolution; if faster than ~57 fps,
  // go back up (never above the cap). Slow steps, so the picture doesn't visibly pump.
  #adaptRes(dt) {
    if (this.plant || !(dt > 0) || dt > 0.5) return;   // skip pauses (hidden window)
    const a = this.adapt;
    a.acc += dt; a.n++;
    if (a.acc < 2) return;
    const frame = a.acc / a.n;
    a.acc = 0; a.n = 0;
    const next = frame > 1 / 45 ? Math.max(0.35, a.scale * 0.85) : frame < 1 / 57 ? Math.min(1, a.scale / 0.9) : a.scale;
    if (Math.abs(next - a.scale) > 1e-3) { a.scale = next; this.resize(); }
  }

  setTarget(s) { Object.assign(this.ema.input, toEma(s)); }

  // Simulator (main.js): extra desk time on top of real time, the next day, and where the day stands. Each new day
  // starts over (Day N, as on the jello blob).
  advanceDesk(sec) { if (sec > 0) this.ema.advance(sec); }
  nextDay() { this.ema.newDay(); }
  deskInfo() {
    const S = this.ema.S;
    return { todaySec: S.presentToday, when: `Day ${S.day}`, detail: this.view.surface < 2
      ? `${S.todayCount} metaball${S.todayCount === 1 ? "" : "s"} today` : `${Math.floor(S.home)} / 180 seeds home` };
  }

  step(dt, time) {
    dt = Math.min(dt, 0.1);
    this.ema.advance(dt * this.ema.S.speed);
    this.ema.realTick(dt);
    this.time = time;
  }

  #draw(e) { this.plant ? e.Plant.draw(this.time) : e.drawMetaball(this.time); }
  render() {
    const now = performance.now();
    if (this._lastRender) this.#adaptRes((now - this._lastRender) / 1000);   // only frames actually drawn count
    this._lastRender = now;
    this.#readOrbit();
    this.#draw(this.ema);
  }

  // The mouse control's stand-in camera -> the main view's turn, tilt, zoom and pan. Its field of view follows what the
  // view shows, so a pan moves the form with the mouse, as on the blob.
  #readOrbit() {
    const o = this.orbit, cam = this.orbitCam, c = cam.position, t = this.controls.target;
    if (o.tanHalf > 0) { const fov = 2 * Math.atan(o.tanHalf * o.zoom) * 180 / Math.PI; if (Math.abs(fov - cam.fov) > 1e-3) { cam.fov = fov; cam.updateProjectionMatrix(); } }
    this.controls.update();
    const dx = c.x - t.x, dy = c.y - t.y, dz = c.z - t.z, r = Math.hypot(dx, dy, dz);
    o.az = Math.atan2(dx, dz); o.el = Math.asin(dy / r); o.zoom = this.orbitR / r;
    o.pan[0] = t.x; o.pan[1] = t.y; o.pan[2] = t.z;
  }

  // For stills (docs/shots.html): jump straight to the current scores.
  settle() {
    this.ema.settleMotion();
    for (const e of [this.ema, this.lcd?.e]) e?.refit();
    for (let i = 0; i < 3; i++) this.render();   // the dandelion frames from what it drew last frame
  }
  get renderer() { return { domElement: this.plant ? this.pcCanvas : this.glCanvas }; }

  // External screen: draw the same model at the screen's size, then hand the picture to display.js's renderer.
  renderLcd(renderer) {
    const w = renderer.domElement.width, h = renderer.domElement.height;
    if (!this.lcd) {
      const gl = document.createElement("canvas"), pc = document.createElement("canvas");
      const e = createEma({ glCanvas: gl, pcCanvas: pc, view: this.view, shared: this.ema });
      const src = this.plant ? pc : gl;
      const tex = new THREE.CanvasTexture(src);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
      const scene = new THREE.Scene();
      scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
      this.lcd = { e, gl, pc, src, tex, mat, scene, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
    }
    const L = this.lcd;
    for (const c of [L.gl, L.pc]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; L.tex.dispose(); }
    this.#draw(L.e);
    L.tex.needsUpdate = true;
    renderer.render(L.scene, L.cam);
  }

  dispose() {
    removeEventListener("resize", this._onResize);
    this.controls.dispose();
    for (const e of [this.ema, this.lcd?.e]) e?.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.lcd?.tex.dispose(); this.lcd?.mat.dispose();
    this.glCanvas.remove(); this.pcCanvas.remove();
  }
}
