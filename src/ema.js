// EMA (Embodied Mindful Aesthetics) visuals: the liquid metaball (Liquid, Contour lines) and the posture dandelion
// (Single, Branching), by Jihoon Park, ported from jihoonpark-mde/ema-visualization (ema_live.html @ 4300b0e).
//
// Their rendering, motion and desk-time model are used as written, inside createEma(). Posture Buddy's changes, all
// marked "Posture Buddy:": canvases and sizes come from the visual; framing fits the shorter side, so a tall (portrait)
// screen like the Pi's doesn't crop the sides; state can be shared, so a second renderer (the external screen) draws
// the same model. The visual takes Posture Buddy's target (severities 0..1) and turns it into EMA's 0..100 scores the
// same way their bridge (ema_live.js) does.
import * as THREE from "three";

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
uniform vec3  uTint;       // posture tint (jello blob palette)
uniform float uTintAmt;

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
// together melt into one glow. The colour is a soft blue-pink-orange gradient across the form, drifting slowly.
vec3 grainColour(vec3 p){
  float R = max(uRtot, 0.05);
  vec3 q = (p - uC) / R;
  float g = 0.5 + 0.38*dot(q, normalize(vec3(0.75, -0.55, 0.1)))
          + 0.35 * (vnoise(q * 1.1 + vec3(0.0, uTime * 0.05, uTime * 0.03)) - 0.5)
          + 0.12 * sin(uTime*0.06 + 1.7*q.x - 1.3*q.y);
  g = clamp(g, 0.0, 1.0);
  vec3 A = vec3(0.16, 0.30, 1.00), B = vec3(1.00, 0.36, 0.62), C = vec3(1.00, 0.62, 0.18);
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
  c = mix(c, uTint, uTintAmt);                                          // posture tint (jello blob palette)
  c = mix(c, vec3(0.49, 0.45, 0.37), 0.55*uWilt);                       // poor health: murky olive
  float B = 1.0 - exp(-acc * 1.5 / R);
  return c * B * 1.2;   // poor health doesn't dim it: dimming means nobody in view
}

// ---------- liquid surface: clear water with a drop of ink diffusing inside ----------
// The skin is almost invisible (a faint reflection and a thin bright rim, like the edge of a water drop); the colour
// lives inside: soft clouds of ink, cyan at the thin edges through violet and magenta to a warm red core where the
// form is thickest, drifting slowly as if the drop were still spreading through the water.
float inkField(vec3 x){
  vec3 q = (x - uC) / max(uRtot, 0.05) * 1.3;                       // pattern scales with the form
  q += 0.55 * sin(q.yzx * 1.7 + uTime * vec3(0.11, 0.07, 0.09));   // slow swirling (domain warp)
  q.y -= uTime * 0.04;                                              // and a gentle drift, like ink still spreading
  return 0.6 * vnoise(q) + 0.3 * vnoise(q * 2.1 + 3.7) + 0.1 * vnoise(q * 4.3 - 1.9);
}
vec3 inkColour(float h){
  // cyan edge -> blue-violet -> magenta -> red core (the reference's palette)
  vec3 c = mix(vec3(0.05, 0.85, 1.00), vec3(0.35, 0.22, 1.00), smoothstep(0.0, 0.40, h));
  c = mix(c, vec3(1.00, 0.18, 0.80), smoothstep(0.35, 0.70, h));
  c = mix(c, vec3(1.00, 0.12, 0.06), smoothstep(0.65, 1.00, h));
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
    swirl += inkColour(clamp(pow(thick * mid, 1.5) + (f - 0.5) * 1.0, 0.0, 1.0)) * dens;
  }
  float fm = inkField(q + ri * (0.5 * t));                            // the cloud at the middle of the drop
  vec3 c = mix(inkColour(clamp(pow(thick, 1.8) * 1.05 + (fm - 0.5) * 0.9, 0.0, 1.0)), swirl / max(wsum, 1e-4), 0.3);
  c = mix(c, uTint * 1.1, uTintAmt);                                  // posture tint (jello blob palette)
  c = mix(c, vec3(0.8, 0.82, 0.9), 0.55 * uFrost);                    // shoulder posture: milky
  float alpha = 1.0 - exp(-acc * (1.1 + 1.5 * uFrost) / R);           // thin or clear parts see-through; ink clouds glow
  vec3 ink = c * alpha * 2.2;

  // the skin: barely there. A faint reflection, a thin bright rim and a small highlight.
  vec3 col = ink;
  col += env(reflect(rd, n)) * fres * 0.35;
  col += vec3(0.85, 0.9, 1.0) * pow(1.0 - cosi, 7.0) * 0.35;
  col += vec3(0.1, 0.8, 1.0) * pow(1.0 - cosi, 3.0) * 0.28 * (1.0 - 0.6*uFrost);   // soft cyan where the drop thins out
  vec3 key = normalize(vec3(-0.4, 0.9, 0.5));
  col += vec3(1.0) * pow(max(dot(reflect(rd, n), key), 0.0), mix(160.0, 14.0, uFrost)) * mix(0.9, 0.25, uFrost);

  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(0.49, 0.45, 0.37) * lum * 1.8, 0.4*uWilt);   // poor health: murky (not dimmer: dimming means nobody in view)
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
  c = mix(c, vec3(0.49, 0.45, 0.37), 0.55*wb);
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
  if (uGrain < 0.5 && uSurface > 0.5 && uSurface < 1.5 && tFirst > 1e8 && minD < 1e8) col += vec3(0.1, 0.75, 1.0) * 0.22 * exp(-max(minD, 0.0) / (0.05 * max(uRtot, 0.05) + 0.01));   // (doesn't fade with poor health)
  col *= uBright;
  gl_FragColor = vec4(min(col, 1.0), 1.0);
}`;

// One EMA instance: the desk-time model, motion smoothing and both renderers (metaball on glCanvas, dandelion on
// pcCanvas). With `shared`, it draws another instance's model instead of keeping its own.
function createEma({ glCanvas, pcCanvas, view, shared = null }) {
  const BALL_SECONDS  = 20 * 60;      // one metaball per 20 min at the desk
  const MAX_PER_DAY   = 24;           // 8 h cap
  // Single dandelion, "turning back time": each day starts with every seed floating in the air around a bare head.
  // Good posture held over time brings the seeds back one by one (as if the wind ran backwards); poor posture slowly
  // lets them go again. Seconds of good posture per seed returning, and of poor posture per seed leaving:
  const SEEDS = 48, SEED_RETURN_S = 30, SEED_LEAVE_S = 90;
  const GOOD_DEV = 0.15, POOR_DEV = 0.4;   // worst of the five scores: ≥ 81 is good, ≤ 66 is poor (IDEAL 90, WORST 30)
  const DAY           = 86400;
  const WEEK          = 7 * DAY;
  const WORK_START    = 5 * 3600;     // clock 0 = Monday 04:00 → 09:00
  const R_MAX         = 0.72;         // size unit: a full week (7 × 24 + 1 units) would fill this radius (kept from the
                                     // week model, so the metaballs' one-day form looks as it always has)
  const R_UNIT        = R_MAX / Math.cbrt(7 * MAX_PER_DAY + 1);
  const MISSED_KEEP   = 0.75;         // missed workday → keep 75% of banked volume
  // Motion (real seconds, independent of the time-simulator speed). The shape starts moving as soon as
  // a score changes, but glides there slowly with an eased start and stop, so ML noise never shows as shiver.
  const MOTION = {
    inputTau:  1.2,    // low-pass on incoming scores: removes frame-to-frame ML noise
    deadband:  0.035,  // changes smaller than ~2 score points do not retarget the shape…
    creep:     25,     // …they only drift in very slowly
    metaball:  5.6,    // glide time for metaball geometry: starts in ≈1.3 s, half way ≈6.5 s, settled ≈18 s
    dandelion: 5.0,    // glide time for the dandelion: slow and continuous, settled ≈18 s
    calm:      1,      // Motion slider: 0.5 (more responsive) … 2 (calmer)
  };
  const IDEAL = 90, WORST = 30;
  const MAX_TILT      = 50 * Math.PI / 180;
  const DAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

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
    clock: WORK_START, speed: 60,
    bank: 1, bankShown: 1,           // banked volume in ball units (day 1 starts with one; the metaballs keep it at one)
    day: 1,                          // metaballs: Day 1, 2, … (one more per Simulator "Next day", as on the jello blob)
    balls: [], todayCount: 0, presentToday: 0, nextBallIn: BALL_SECONDS,
    home: 0, homeShown: 0,           // single dandelion: seeds back on the head (0 … SEEDS); good posture brings them home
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
    S.balls.push({ ...slot, g:0, grow:0, banking:false });
    S.todayCount++;
  }

  function closeDay(weekday){
    if (S.todayCount > 0){
      for (const b of S.balls) b.banking = true;          // today's volume fuses into tomorrow's core
    } else if (weekday < 5 && S.presentToday <= 0){
      S.bank = Math.max(1, S.bank * MISSED_KEEP);          // missed workday: shrink gradually
    }
    S.todayCount = 0; S.presentToday = 0; S.nextBallIn = BALL_SECONDS;
    S.home = 0;                                            // a new day: the seeds are back out in the air
  }

  function resetWeek(){
    Plant.startBlow();                                     // dandelion: last week's seeds blow away
    S.bank = S.bankShown = 1;
    S.balls = []; S.todayCount = 0; S.presentToday = 0; S.nextBallIn = BALL_SECONDS;
  }

  function tickSim(dt, away){
    // single dandelion: posture over time moves seeds home or away (in simulated time, so the Simulator speeds it up)
    if (input.present && !away){
      const worst = Math.max(dev(input.trunk), dev(input.stack), dev(input.head), dev(input.shoulder), dev(input.side));
      if (worst <= GOOD_DEV) S.home = Math.min(SEEDS, S.home + dt / SEED_RETURN_S);
      else if (worst >= POOR_DEV) S.home = Math.max(0, S.home - dt / SEED_LEAVE_S);
    }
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

  // ---- Motion: score → filtered → deadbanded target → eased glide (critically damped, no overshoot) ----
  const MO_KEYS = ['trunk','stack','head','shoulder','tilt','recline','prot','elevL','elevR','roll','stilt','wilt','deep','away'];
  const mo = shared ? shared.mo : {};
  if (!shared) for (const k of MO_KEYS) mo[k] = { f:0, t:0, x:0, v:0 };       // filtered, target, shown value, velocity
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
  const glideTime = () => (view.surface >= 2 ? MOTION.dandelion : MOTION.metaball) * MOTION.calm;
  function motionTick(dt){
    if (dt <= 0) return;
    const time = glideTime();
    const a = 1 - Math.exp(-dt / (MOTION.inputTau * MOTION.calm));
    const creep = 1 - Math.exp(-dt / MOTION.creep);
    for (const k of MO_KEYS){
      const m = mo[k];
      m.f += (rawDev(k) - m.f) * a;
      const db = MOTION.deadband * ((k === 'tilt' || k === 'roll' || k === 'stilt') ? MAX_TILT : 1);
      if (Math.abs(m.f - m.t) > db) m.t = m.f; else m.t += (m.f - m.t) * creep;
      [m.x, m.v] = glide(m.x, m.v, m.t, time, dt);
      sm[k] = m.x;
    }
    // metaballs gather/scatter on the same eased glide (each ball a little faster or slower)
    const target = 1 - mo.stack.t;
    for (const b of S.balls){
      if (b.banking || b.leaving) continue;
      [b.g, b.gv] = glide(b.g, b.gv || 0, target, time / b.rate, dt);
      b.g = clamp(b.g, 0, 1);
    }
  }
  function settleMotion(){                                     // jump straight to the current scores (stills, presets)
    for (const k of MO_KEYS){ const m = mo[k]; m.f = m.t = m.x = rawDev(k); m.v = 0; sm[k] = m.x; }
    for (const b of S.balls){ if (!b.banking && !b.leaving){ b.g = 1 - mo.stack.t; b.gv = 0; } }
    S.homeShown = S.home;
  }

  function advance(dt, away = false){
    // Metaballs: only today counts, as on the jello blob (daily scores live on the dashboard). Time never ends the day,
    // however fast the Simulator runs: only newDay() does. So no weekdays, weekends, overnight growth, missed-day shrink
    // or weekly reset; the dandelion keeps its week below.
    if (META){ if (dt > 0){ tickSim(dt, away); S.clock += dt; } return; }
    while (dt > 1e-9){
      const dayIdx = Math.floor(S.clock / DAY);
      const toNext = (dayIdx + 1) * DAY - S.clock;
      const step = Math.min(dt, toNext);
      tickSim(step, away);
      dt -= step;
      if (step >= toNext - 1e-9){
        S.clock = (dayIdx + 1) * DAY;
        closeDay(dayIdx % 7);
        if (Math.floor(S.clock / WEEK) !== Math.floor(dayIdx / 7)) resetWeek();
      } else {
        S.clock += step;
      }
    }
  }

  function nextWorkMorning(from){
    let d = Math.floor(from / DAY) + 1;
    while (d % 7 >= 5) d++;
    return d * DAY + WORK_START;
  }

  // Metaballs, a new day (Simulator "Next day"): as the jello blob starts its sprouts over, today's metaballs shrink
  // away (they don't join the core) and the day starts again from one core metaball.
  function newDay(){
    S.day += 1;
    for (const b of S.balls) b.leaving = true;
    S.todayCount = 0; S.presentToday = 0; S.nextBallIn = BALL_SECONDS;
    S.bank = S.bankShown = 1;
  }

  function realTick(dt){
    motionTick(dt);
    for (const b of S.balls) b.grow = b.leaving ? Math.max(0, b.grow - dt / 3) : Math.min(1, b.grow + dt / 3);
    for (let i = S.balls.length - 1; i >= 0; i--){
      const b = S.balls[i];
      if (b.leaving){ if (b.grow <= 0) S.balls.splice(i, 1); continue; }   // a new day: gone, never banked
      if (!b.banking) continue;
      b.g = Math.min(1, b.g + dt / 4);
      if (b.g >= 1){ S.balls.splice(i, 1); S.bank += 1; S.bankShown += 1; }
    }
    S.bankShown += (S.bank - S.bankShown) * (1 - Math.exp(-dt / 2.5));
    // shown seeds follow slowly: a seed glides home over its ~30 s; a big jump (Simulator, new day) still takes ~10 s
    S.homeShown += (S.home - S.homeShown) * (1 - Math.exp(-dt / 3.5));
    Plant.tick(dt);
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
                   'uTilt','uBright','uLineHW','uTime','uMode','uColA','uColB','SP','uSurface','uShear','uFocal','uFrost','uGrain','uRecline','uRoll','uSTilt','uWilt','uDeep','uTint','uTintAmt','uComp','uRtot']) U[n] = gl.getUniformLocation(prog, n);

  const ballBuf = new Float32Array(31 * 4);

  function resize(){}   // Posture Buddy: the visual sets the canvas size

  const FIT = 0.94, FIT_OUT = 0.8, FIT_IN = 4.0;     // Posture Buddy: share of the screen the frame fills; easing out / back in (s)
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
    const wantFocal = FIT * dist0 / Math.max(halfX / roomX, (top - bottom) / 2 * persp / roomY, 0.05);
    // widen quickly (never cut the form off), settle back slowly
    const tau = fit.focal !== null && wantFocal < fit.focal ? FIT_OUT : FIT_IN;
    const k = fit.t === null ? 1 : 1 - Math.exp(-Math.min(0.2, Math.max(0, tReal - fit.t)) / tau);
    fit.focal = fit.focal === null ? wantFocal : fit.focal + (wantFocal - fit.focal) * k;
    fit.y = fit.y === null ? midY : fit.y + (midY - fit.y) * k;
    fit.t = tReal;
    const focal = Math.min(40, Math.max(0.5, fit.focal * view.focal / 1.9));

    // ---- camera ----
    const camA = view.spin ? Math.sin(tReal * 0.05) * 0.5 : 0;
    const dist = 5.0;
    const ro = [Math.sin(camA) * dist, fit.y + 0.8, Math.cos(camA) * dist];
    const H = Math.min(canvas.width, canvas.height);   // Posture Buddy: line width from the shorter side
    const pxWorld = dist * 2 / (focal * H);
    gl.uniform1f(U.uFocal, focal);
    const lineHW = Math.min(0.32, 0.75 * pxWorld / view.sp);
    gl.uniform1f(U.SP, view.sp);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform3f(U.uRo, ro[0], ro[1], ro[2]);
    gl.uniform3f(U.uTa, 0, fit.y, 0);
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
    // posture tint from the jello blob's palette (slump, lean back, head, side, shoulders), blended by strength, at most 30%
    const TW = [[[0.29, 0.32, 0.85], sm.trunk], [[0.35, 0.72, 0.94], sm.recline], [[0.96, 0.65, 0.25], sm.head],
                [[0.95, 0.83, 0.36], Math.abs(sm.tilt) / MAX_TILT], [[1.0, 0.44, 0.57], Math.max(sm.prot, sm.elevL, sm.elevR)]];
    let tw = 0, tpeak = 0; const tc = [0, 0, 0];
    for (const [c, w] of TW) { tc[0] += c[0] * w; tc[1] += c[1] * w; tc[2] += c[2] * w; tw += w; tpeak = Math.max(tpeak, w); }
    if (tw > 1e-3) gl.uniform3f(U.uTint, tc[0] / tw, tc[1] / tw, tc[2] / tw); else gl.uniform3f(U.uTint, 1, 1, 1);
    gl.uniform1f(U.uTintAmt, 0.3 * ss(0, 0.7, tpeak));
    gl.uniform1f(U.uShear, view.surface ? 0.7 : 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const Plant = (() => {
    const pc = pcCanvas, ctx = pc.getContext('2d');
    const FULL_WEEK = 5 * MAX_PER_DAY + 1, BLOW_SECONDS = 7, DEG = Math.PI / 180;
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
    const UP = [0,1,0], DOWN = [0,-1,0];
    const BASE_AZ = 25 * DEG;
    const RIGHT0 = [Math.cos(BASE_AZ), 0, -Math.sin(BASE_AZ)];     // fixed world "screen right" for the lean
    const TOWARD0 = [Math.sin(BASE_AZ), 0, Math.cos(BASE_AZ)];     // toward the viewer
    const DROOP_DIR = V.norm([0.8, 0, -0.6]);
    const BACK_DIR = V.mul(DROOP_DIR, -1);                          // leaning back: the opposite way to the slump
    const NOD_DIR = V.norm(V.add(V.mul(TOWARD0, 0.6), RIGHT0));
    const perp = a => { const u = V.norm(V.cross(a, Math.abs(a[1]) < 0.9 ? UP : [1,0,0])); return [u, V.cross(a, u)]; };
    const KIND = {
      stem:  { w:0.8,  a:0.34, c:0 },
      stalk: { w:0.6,  a:0.30, c:0.35 },
      beak:  { w:0.55, a:0.20, c:0.7 },
      pappus:{ w:0.45, a:0.15, c:1 },
    };
    let cam, offX = 0, px = 1, batches = new Map(), snap = true, blow = null;
    // Posture Buddy: framing. The zoom and centre frame an envelope of every posture's full strength at the current
    // amount of growth (and the whole camera sway), so posture never moves the camera: the stem's foot stays put on
    // screen and the plant keeps its scale. Only growth (desk time) changes the framing, slowly.
    const PFIT = 0.92, PFIT_EASE = 3.0;
    const PLANT_SCALE = 1.25;   // the plant is drawn this much bigger than the envelope fit, grown from the stem's foot
    let fitZ = 1, fitX = 0, fitY = 0, fitT = null, box = null, measuring = false, env = null;
    const grow = p => { if (box) { box[0] = Math.min(box[0], p[0]); box[1] = Math.max(box[1], p[0]); box[2] = Math.min(box[2], p[1]); box[3] = Math.max(box[3], p[1]); } };

    function units(){ let u = S.bankShown; for (const b of S.balls) u += ss(0, 1, b.grow); return u; }
    function resize(){}   // Posture Buddy: the visual sets the canvas size
    function makeCamera(az){
      const W = pc.width, H = pc.height, M = Math.min(W, H);   // Posture Buddy: scale from the shorter side
      const target = [0, 1.22, 0], D = 4.3, el = 12 * DEG, foc = 2.85 * view.focal / 1.9;
      const C = V.add(target, [Math.sin(az)*Math.cos(el)*D, Math.sin(el)*D, Math.cos(az)*Math.cos(el)*D]);
      const f = V.norm(V.sub(target, C)), r = V.norm(V.cross(f, UP)), u = V.cross(r, f);
      return { project(p){ const q = V.sub(p, C); const z = V.dot(q, f);
        return [W/2 + fitX + fitZ*foc*V.dot(q, r)/z*M/2, H/2 + fitY - fitZ*foc*V.dot(q, u)/z*M/2, z]; } };   // Posture Buddy: fitted
    }
    const depthA = z => clamp(1.25 - (z - 3.2) / 3.0, 0.45, 1);
    function bucket(key, make){ let b = batches.get(key); if (!b){ b = make(); batches.set(key, b); } return b; }
    // single dandelion in colour: seeds brighter and each seed tip glows (a soft sprite, batched)
    const BUDS = () => view.mode === 2 && view.surface === 2;
    let tips = [], budSprite = null, budKey = '';
    function seg(kind, a, b, alpha){
      if (alpha <= 0.004) return;
      if (BUDS()) alpha *= kind === 'stem' ? 1.8 : 1.6;
      const p = cam.project(a), q = cam.project(b);
      grow(p); grow(q);
      if (measuring) return;
      const K = KIND[kind], lvl = Math.round(clamp(K.a * alpha * depthA((p[2] + q[2]) / 2), 0, 1) * 48);
      if (!lvl) return;
      bucket(kind + lvl, () => ({ kind, lvl, pts:[] })).pts.push(p[0], p[1], q[0], q[1]);
    }
    function dot(a, alpha, r){
      if (alpha <= 0.004) return;
      const p = cam.project(a), lvl = Math.round(clamp(0.7 * alpha * depthA(p[2]) * (BUDS() ? 1.4 : 1), 0, 1) * 48);
      grow(p);
      if (measuring) return;
      if (BUDS()) tips.push(p[0], p[1], alpha * depthA(p[2]));
      if (!lvl) return;
      bucket('dot' + r + '_' + lvl, () => ({ kind:'dot', r, lvl, pts:[] })).pts.push(p[0], p[1]);
    }
    function colorFor(c){
      if (view.mode === 0) return [0.91, 0.94, 1];
      if (view.mode === 1) return view.colA;
      if (view.surface === 2 && c > 0) c = 0.55 + 0.45 * c;     // single dandelion: only the stem stays green
      return V.mix(view.colA, view.colB, c);                     // Bottom colour = stem, Top colour = seeds
    }
    const rgba = (c, a) => `rgba(${Math.round(c[0]*255)},${Math.round(c[1]*255)},${Math.round(c[2]*255)},${a})`;
    function flush(){
      ctx.lineCap = 'round';
      for (const b of batches.values()){
        const a = b.lvl / 48;
        if (b.kind === 'dot'){
          ctx.fillStyle = rgba(colorFor(1), a);
          const r = Math.max(0.5, b.r * px);
          ctx.beginPath();
          for (let i = 0; i < b.pts.length; i += 2){ ctx.moveTo(b.pts[i] + r, b.pts[i+1]); ctx.arc(b.pts[i], b.pts[i+1], r, 0, 6.2832); }
          ctx.fill();
        } else {
          const K = KIND[b.kind];
          ctx.strokeStyle = rgba(colorFor(K.c), a); ctx.lineWidth = Math.max(0.5, K.w * px);
          ctx.beginPath();
          for (let i = 0; i < b.pts.length; i += 4){ ctx.moveTo(b.pts[i], b.pts[i+1]); ctx.lineTo(b.pts[i+2], b.pts[i+3]); }
          ctx.stroke();
        }
      }
      batches = new Map();
      if (tips.length){
        const key = view.colB.join();
        if (!budSprite || budKey !== key){
          budSprite = document.createElement('canvas'); budSprite.width = budSprite.height = 64; budKey = key;
          const g2 = budSprite.getContext('2d'), gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32), c = view.colB;
          gr.addColorStop(0, rgba(c, 1)); gr.addColorStop(0.25, rgba(c, 0.35)); gr.addColorStop(1, rgba(c, 0));
          g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
        }
        const r = 5 * px;
        for (let i = 0; i < tips.length; i += 3){
          ctx.globalAlpha = Math.min(1, 0.55 * tips[i+2]);
          ctx.drawImage(budSprite, tips[i] - r, tips[i+1] - r, 2 * r, 2 * r);
        }
        ctx.globalAlpha = 1; tips = [];
      }
    }
    function glow(p, R, alpha){
      if (measuring) return;
      const q = cam.project(p), r = R * px;
      const g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], r);
      const c = colorFor(view.mode === 2 && view.surface === 2 ? 1 : 0.6);   // single dandelion: the head glows seed-coloured
      g.addColorStop(0, rgba(c, 0.55 * alpha)); g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 6.2832); ctx.fill();
    }

    // A globe of seeds (one dandelion head). Seed directions follow a fixed low-discrepancy sequence,
    // so new seeds never move the existing ones.
    function globe(c, axis, R, nF, key, o, t){
      const [hu, hv] = perp(axis);
      const n = Math.ceil(nF), full = Math.floor(nF);
      const cosMax = Math.cos(o.phiMax);
      const foldN = o.fold / 0.62, open = 0.95 * (1 - 0.7 * foldN);
      for (let i = 0; i < n; i++){
        const wi = i < full ? 1 : nF - full, w = wi * o.alpha;
        const u1 = frac(0.5 + i * 0.7548776662), u2 = frac(0.5 + i * 0.5698402910);
        const cphi = 1 - (1 - cosMax) * u1, sphi = Math.sqrt(Math.max(0, 1 - cphi*cphi)), th = 6.2832 * u2;
        let d = V.norm(V.add(V.add(V.mul(hu, sphi*Math.cos(th)), V.mul(hv, sphi*Math.sin(th))), V.mul(axis, cphi)));
        d = V.norm(V.mix(d, axis, o.fold));                       // shoulders: fold into a bud
        d = V.norm(V.mix(d, DOWN, 0.45 * o.sag));                  // trunk: seeds sag, the head hangs
        const h1 = rnd(key + i, 1), h2 = rnd(key + i, 2), h3 = rnd(key + i, 3), h4 = rnd(key + i, 4), h5 = rnd(key + i, 5), h6 = rnd(key + i, 6);
        const len = R * (0.92 + 0.12 * h1) * (1 - 0.15 * foldN) * (0.6 + 0.4 * wi);
        const base = V.add(c, V.mul(d, R * 0.13));
        let tip = V.add(c, V.mul(d, len)), pd = d;
        const a = ss(h2, h2 + 0.2, o.drift);                       // stack: this seed lets go and drifts
        if (a > 0){
          const bob = [Math.sin(t*0.22 + h3*6)*0.04, Math.sin(t*0.18 + h4*6)*0.05, Math.sin(t*0.2 + h5*6)*0.04];
          const off = V.add(V.add(V.mul(d, R*(0.35 + 1.5*h3)), V.mul(UP, R*(0.15 + 0.9*h4) + o.lift * (0.6 + 0.8*h3))),
                      V.add(V.add(V.mul(hu, (h5 - 0.5)*R*0.9), V.mul(hv, (h6 - 0.5)*R*0.9)), V.add(bob, V.mul(RIGHT0, o.wind * (0.5 + h6)))));
          tip = V.add(tip, V.mul(off, a));
          pd = V.norm(V.mix(d, UP, 0.55 * a));                     // drifting parachutes turn upward
        }
        if (a < 1) seg('beak', base, tip, w * (1 - a));
        if (a > 0) seg('beak', V.sub(tip, V.mul(pd, R * 0.4)), tip, w * a * 1.2);
        const [pu, pv] = perp(pd), plen = R * 0.36;
        for (let k = 0; k < o.fil; k++){
          const ang = k / o.fil * 6.2832 + i;
          const fd = V.norm(V.add(V.mul(pd, 0.6), V.mul(V.add(V.mul(pu, Math.cos(ang)), V.mul(pv, Math.sin(ang))), open)));
          seg('pappus', tip, V.add(tip, V.mul(fd, plen)), w);
        }
        dot(tip, w, o.dotR);
      }
    }

    // Single dandelion, "turning back time": SEEDS seeds, `home` of them back on the head (fractional: the next one is
    // on its way). The rest float in the air around the head, parachutes up, drifting gently downwind. A returning seed
    // retraces the blow backwards: an upwind arc from the air back onto the head, turning as it comes.
    const WIND = V.norm(V.add(RIGHT0, V.mul(TOWARD0, 0.25)));
    function returnGlobe(c, axis, R, home, o, t){
      const [hu, hv] = perp(axis);
      const cosMax = Math.cos(o.phiMax);
      const foldN = o.fold / 0.62, open = 0.95 * (1 - 0.7 * foldN);
      for (let i = 0; i < SEEDS; i++){
        const rank = (i * 29) % SEEDS;                              // the order seeds come home: scattered over the head
        const e = ss(0, 1, clamp(home - rank, 0, 1));             // 0 = in the air, 1 = home
        const u1 = frac(0.5 + i * 0.7548776662), u2 = frac(0.5 + i * 0.5698402910);
        const cphi = 1 - (1 - cosMax) * u1, sphi = Math.sqrt(Math.max(0, 1 - cphi*cphi)), th = 6.2832 * u2;
        let d = V.norm(V.add(V.add(V.mul(hu, sphi*Math.cos(th)), V.mul(hv, sphi*Math.sin(th))), V.mul(axis, cphi)));
        d = V.norm(V.mix(d, axis, o.fold));                       // shoulders: fold into a bud
        d = V.norm(V.mix(d, DOWN, 0.45 * o.sag));                  // trunk: seeds sag, the head hangs
        const h1 = rnd(i, 1), h2 = rnd(i, 2), h3 = rnd(i, 3), h4 = rnd(i, 4), h5 = rnd(i, 5), h6 = rnd(i, 6);
        const len = R * (0.92 + 0.12 * h1) * (1 - 0.15 * foldN);
        const base = V.add(c, V.mul(d, R * 0.13)), homeTip = V.add(c, V.mul(d, len));
        // where it floats: around the head, leaning downwind and a little up, bobbing slowly
        const away = V.norm(V.add(V.add(V.mul([2*h3 - 1, 2*h4 - 1, 2*h5 - 1], 1.0), V.mul(WIND, 0.45)), V.mul(UP, 0.1)));
        const bob = [Math.sin(t*0.21 + h3*6)*0.05, Math.sin(t*0.17 + h4*6)*0.06, Math.sin(t*0.19 + h5*6)*0.05];
        const air = V.add(V.add(c, V.mul(away, R * (1.35 + 0.8 * h6))), V.mul(bob, R / 0.55));
        const pdAir = V.norm(V.add(V.add(UP, V.mul(WIND, 0.35)), [Math.sin(t*0.3 + h1*6)*0.12, 0, Math.cos(t*0.27 + h2*6)*0.12]));
        // the way home: straight between air and head, bowed upwind (the blow played backwards)
        const arc = V.mul(V.add(V.mul(UP, 0.45), V.mul(WIND, -0.35)), R * (0.5 + 0.6 * h2) * Math.sin(Math.PI * e));
        const tip = V.add(V.add(V.mul(air, 1 - e), V.mul(homeTip, e)), arc);
        const pd = V.norm(V.mix(pdAir, d, e));
        const stalk = e >= 1 ? Math.hypot(...V.sub(homeTip, base)) : R * (0.4 + 0.45 * e);
        const w = o.alpha * (0.8 + 0.2 * e);
        seg('beak', V.sub(tip, V.mul(pd, stalk)), tip, w * (e >= 1 ? 1 : 1.2));
        const [pu, pv] = perp(pd), plen = R * 0.36, spin = i + (1 - e) * 3 * Math.sin(t * 0.15 + h6 * 6);   // turning in the air
        const opn = e >= 1 ? open : 0.95;
        for (let k = 0; k < o.fil; k++){
          const ang = k / o.fil * 6.2832 + spin;
          const fd = V.norm(V.add(V.mul(pd, 0.6), V.mul(V.add(V.mul(pu, Math.cos(ang)), V.mul(pv, Math.sin(ang))), opn)));
          seg('pappus', tip, V.add(tip, V.mul(fd, plen)), w);
        }
        dot(tip, w, o.dotR);
      }
    }

    // The whole plant for a given amount of growth U and posture state.
    function plant(U, p, t, branch, extra = {}){
      const g = Math.sqrt(clamp(U / FULL_WEEK, 0, 1));
      const rec = p.recline || 0;
      const L = (0.6 + 1.1 * g) * (1 - 0.12 * p.trunk - 0.05 * rec);
      const R = 0.18 + 0.5 * g;
      const alpha = extra.alpha ?? 1;
      // stem: droop (trunk) hooks the top over; lean (side) curves the whole stem
      const sway = V.add(V.mul(RIGHT0, 0.02 * Math.sin(t * 0.22)), V.mul(TOWARD0, 0.014 * Math.sin(t * 0.17 + 1)));
      // leaning back: a gentle arc back along the whole stem (no hook), the head looking up
      const bendVec = V.add(V.add(V.add(V.mul(DROOP_DIR, 190 * DEG * p.trunk), V.mul(BACK_DIR, 40 * DEG * rec)), V.mul(RIGHT0, p.tilt)), sway);
      const bend = Math.hypot(...bendVec), bdir = bend > 1e-6 ? V.mul(bendVec, 1 / bend) : RIGHT0;
      const lean = Math.abs(p.tilt) / MAX_TILT;
      const pw = 1.35 + 2.2 * (p.trunk / (p.trunk + lean + 1e-6)) * Math.min(1, p.trunk * 1.5);
      const N = 40; let pos = [0,0,0], T = UP; const stem = [pos];
      for (let i = 1; i <= N; i++){
        const a = bend * Math.pow(i / N, pw);
        T = V.add(V.mul(UP, Math.cos(a)), V.mul(bdir, Math.sin(a))); pos = V.add(pos, V.mul(T, L / N)); stem.push(pos);
      }
      // head: forward head tips it forward on a short neck
      const nod = 85 * DEG * p.head;
      const fwd = V.norm(V.sub(NOD_DIR, V.mul(T, V.dot(NOD_DIR, T))));
      let axis = V.norm(V.add(V.mul(T, Math.cos(nod)), V.mul(fwd, Math.sin(nod))));
      if (rec > 0){
        const back = V.norm(V.sub(BACK_DIR, V.mul(axis, V.dot(BACK_DIR, axis)))), up = 35 * DEG * rec;
        axis = V.norm(V.add(V.mul(axis, Math.cos(up)), V.mul(back, Math.sin(up))));
      }
      const neck = V.add(pos, V.mul(V.norm(V.add(T, axis)), 0.12 * p.head * (R / 0.55)));
      const centre = V.add(neck, V.mul(axis, 0.05 * R / 0.55));
      if (!extra.noStem){
        // keep the plant in frame: drift halfway toward centring the head
        const s1 = V.norm(V.cross(T, [0,0,1])), s2 = V.norm(V.cross(T, s1));
        for (let k = 0; k < 5; k++){
          const ang = k / 5 * 6.2832, off = V.add(V.mul(s1, Math.cos(ang) * 0.012), V.mul(s2, Math.sin(ang) * 0.012));
          for (let i = 1; i < stem.length; i++){ const s = 1 - i / stem.length * 0.4;
            seg('stem', V.add(stem[i-1], V.mul(off, s)), V.add(stem[i], V.mul(off, s)), alpha); }
        }
        if (p.head > 0.01) seg('stem', pos, neck, alpha * 1.4);
        glow(centre, 6 + 4 * g, alpha);
      }
      const o = {
        phiMax: (165 - 95 * p.head) * DEG, fold: 0.62 * p.shoulder, sag: p.trunk,
        drift: extra.drift ?? p.stack, lift: extra.lift || 0, wind: extra.wind || 0, alpha,
      };
      if (!branch){
        if (view.surface === 2) returnGlobe(centre, axis, R, extra.home ?? S.homeShown, { ...o, fil: 8, dotR: 0.9 }, t);
        else globe(centre, axis, R, 20 + 5 * U, 0, { ...o, fil: 8, dotR: 0.9 }, t);
        return;
      }
      // branching: every 20-min cluster is its own stalk with a small seed head
      const K = Math.max(1, U), n = Math.ceil(K), full = Math.floor(K);
      const [hu, hv] = perp(axis), cosMax = Math.cos(o.phiMax);
      const Rb = R * 1.05, r0 = 0.09 + 0.15 * g;
      for (let i = 0; i < n; i++){
        const w = (i < full ? 1 : K - full);
        const u1 = frac(0.5 + i * 0.7548776662), u2 = frac(0.5 + i * 0.5698402910);
        const cphi = 1 - (1 - cosMax) * u1, sphi = Math.sqrt(Math.max(0, 1 - cphi*cphi)), th = 6.2832 * u2;
        let d = V.norm(V.add(V.add(V.mul(hu, sphi*Math.cos(th)), V.mul(hv, sphi*Math.sin(th))), V.mul(axis, cphi)));
        d = V.norm(V.mix(d, axis, o.fold));
        d = V.norm(V.mix(d, DOWN, 0.45 * o.sag));
        const len = Rb * (0.75 + 0.35 * rnd(5000 + i, 1)) * (1 - 0.2 * p.shoulder) * (0.5 + 0.5 * w);
        const sub = V.add(centre, V.mul(d, len));
        if (!extra.noStem) seg('stalk', centre, sub, alpha * w);
        globe(sub, d, r0 * (0.85 + 0.3 * rnd(5000 + i, 2)) * (0.4 + 0.6 * w), 12, 10000 + i * 64,
              { ...o, phiMax: 160 * DEG, fold: 0.4 * p.shoulder, alpha: alpha * w, fil: 5, dotR: 0.7 }, t);
      }
    }

    // The box (in unfitted screen space) that holds the plant at growth U in every pose at full strength.
    const ENV_POSES = [{}, { trunk:1, stack:0.5 }, { recline:1, stack:0.5 }, { head:1, stack:0.7 }, { shoulder:1 },
      { trunk:0.6, head:0.6, stack:1 }, { tilt:MAX_TILT }, { tilt:-MAX_TILT }, { tilt:MAX_TILT, head:1 }, { tilt:-MAX_TILT, trunk:1 },
      { tilt:MAX_TILT, recline:1 }, { stack:1 }];
    function envelope(U, branch){
      const W = pc.width, H = pc.height;
      if (env && env.W === W && env.H === H && env.branch === branch && Math.abs(env.U - U) < 0.02) return env.b;
      const keep = [fitZ, fitX, fitY]; fitZ = 1; fitX = fitY = 0;
      box = [Infinity, -Infinity, Infinity, -Infinity]; measuring = true;
      for (const da of [-0.5, -0.25, 0, 0.25, 0.5]){
        cam = makeCamera(BASE_AZ + (view.spin ? da : 0));
        for (const q of ENV_POSES) for (const hm of view.surface === 2 ? [0, SEEDS] : [null]){
          const p = { trunk:0, recline:0, stack:0, head:0, shoulder:0, tilt:0, ...q };
          if (view.surface !== 2) { p.trunk = Math.max(p.trunk, p.recline); p.recline = 0; }
          plant(U, p, 0, branch, hm === null ? {} : { home: hm });
        }
        if (!view.spin) break;
      }
      const foot = cam.project([0, 0, 0])[1];   // the stem's foot (on the sway axis, so the same for every sway angle)
      const b = box; box = null; measuring = false; [fitZ, fitX, fitY] = keep;
      const padX = 0.06 * (b[1] - b[0]), padY = 0.06 * (b[3] - b[2]);   // margin, so seed bob never trips the safety
      b[0] -= padX; b[1] += padX; b[2] -= padY; b[3] += padY;
      env = { U, W, H, branch, b, foot };
      return b;
    }

    function draw(tReal){
      resize();
      px = Math.min(pc.width, pc.height) / 300;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, pc.width, pc.height);
      ctx.globalCompositeOperation = 'lighter';
      const branch = view.surface === 3, U = units();
      const e = envelope(U, branch);
      cam = makeCamera(BASE_AZ + (view.spin ? Math.sin(tReal * 0.05) * 0.5 : 0));
      const p = { trunk:sm.trunk, recline:view.surface === 2 ? sm.recline : 0, stack:sm.stack, head:sm.head, shoulder:sm.shoulder, tilt:sm.tilt };
      box = [Infinity, -Infinity, Infinity, -Infinity];
      plant(U, p, tReal, branch);
      const b = box; box = null;
      if (e[1] > e[0] && e[3] > e[2]) {       // Posture Buddy: ease the framing toward the envelope
        const W = pc.width, H = pc.height;
        // safety: anything this frame draws outside the envelope (in unfitted space) widens it
        const u = [...e];
        if (b[1] > b[0]) {
          const un = (v, c, o) => c + (v - c - o) / fitZ;
          u[0] = Math.min(u[0], un(b[0], W/2, fitX)); u[1] = Math.max(u[1], un(b[1], W/2, fitX));
          u[2] = Math.min(u[2], un(b[2], H/2, fitY)); u[3] = Math.max(u[3], un(b[3], H/2, fitY));
        }
        const z0 = PFIT * Math.min(W / (u[1] - u[0]), H / (u[3] - u[2]));
        const wantX = -((u[0] + u[1]) / 2 - W / 2) * z0, wantY0 = -((u[2] + u[3]) / 2 - H / 2) * z0;
        // scale up about the stem's foot, so the foot stays where the envelope fit put it, but never so far that the
        // envelope (every pose, every seed) would leave the screen
        const fx = W / 2 + wantX, fys = H / 2 + wantY0 + z0 * (env.foot - H / 2), m = 0.02 * Math.min(W, H);
        const lim = [(fys - m) / Math.max(1e-6, env.foot - u[2]), (H - m - fys) / Math.max(1e-6, u[3] - env.foot),
                     (fx - m) / Math.max(1e-6, W / 2 - u[0]), (W - m - fx) / Math.max(1e-6, u[1] - W / 2)];
        const z = Math.max(z0, Math.min(z0 * PLANT_SCALE, ...lim)), fy = env.foot - H / 2, wantY = wantY0 + (z0 - z) * fy;
        const k = snap || fitT === null ? 1 : 1 - Math.exp(-Math.min(0.2, Math.max(0, tReal - fitT)) / PFIT_EASE);
        fitZ = clamp(fitZ + (z - fitZ) * k, 0.2, 12); fitX += (wantX - fitX) * k; fitY += (wantY - fitY) * k;
        fitT = tReal;
      }
      snap = false;
      if (blow){
        const k = blow.t / BLOW_SECONDS;
        plant(blow.U, p, tReal, branch, { noStem:true, drift: ss(0, 0.35, k), lift: k * 2.2, wind: k * 1.6, alpha: 1 - ss(0.45, 1, k) });
      }
      flush();
    }
    return {
      draw, units,
      startBlow(){ if (view.surface !== 2) blow = { U: units(), t: 0 }; },
      tick(dt){ if (blow){ blow.t += dt; if (blow.t > BLOW_SECONDS) blow = null; } },
      resnap(){ snap = true; fitT = null; env = null; },
    };
  })();

  // Posture Buddy: forget the eased framing, so the next frame frames the form at once (stills, presets).
  const refit = () => { fit.focal = fit.y = fit.t = null; Plant.resnap(); };
  return { input, sm, S, mo, view, advance, newDay, realTick, settleMotion, spawnBall, drawMetaball: draw, Plant, gl, refit, nextWorkMorning, DAYS };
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

const SURFACE = { liquid: 1, grain: 1, contour: 0, dandelion: 2, branching: 3 };

export class EmaVisual {
  // surface: "liquid" | "contour" | "dandelion" | "branching"
  // maxPixels caps the drawing buffer. The metaballs draw sharp (up to 2.4 MP, the screen's pixel ratio up to 2) and
  // step their resolution down and back up to hold a smooth frame rate (adapt below); the dandelion keeps its cap.
  constructor(container, { surface = "liquid", maxPixels } = {}) {
    this.container = container;
    this.maxPixels = maxPixels ?? (SURFACE[surface] >= 2 ? 300_000 : 2_400_000);
    this.adapt = { scale: 1, acc: 0, n: 0 };
    this.view = { mode: 0, colA: [1, 1, 1], colB: [0.31, 0.70, 1], led: false, spin: true, sp: 0.055, surface: SURFACE[surface], grain: surface === "grain" ? 1 : 0, focal: 1.9 };
    // single dandelion: green stem grading to glowing whitish-yellow seeds (the Moss colours from the ema-visualization repo)
    if (surface === "dandelion") Object.assign(this.view, { mode: 2, colA: [0x1f / 255, 0xa3 / 255, 0x6a / 255], colB: [0xe9 / 255, 1, 0xb8 / 255] });
    this.plant = this.view.surface >= 2;
    const canvas = () => Object.assign(document.createElement("canvas"), { style: "position:absolute; inset:0; width:100%; height:100%; display:block; background:#000" });
    this.glCanvas = canvas(); this.pcCanvas = canvas();
    (this.plant ? this.glCanvas : this.pcCanvas).style.display = "none";
    container.append(this.glCanvas, this.pcCanvas);
    this.ema = createEma({ glCanvas: this.glCanvas, pcCanvas: this.pcCanvas, view: this.view });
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

  // Simulator (main.js): extra desk time on top of real time, the next day, and where the day stands. Metaballs: a new
  // day starts over (Day N, as on the jello blob); the dandelion keeps its week (next workday morning, weekday and time).
  advanceDesk(sec) { if (sec > 0) this.ema.advance(sec); }
  nextDay() {
    if (this.view.surface < 2) return this.ema.newDay();
    const S = this.ema.S; this.ema.advance(this.ema.nextWorkMorning(S.clock) - S.clock, true);
  }
  deskInfo() {
    const S = this.ema.S, t = S.clock % 86400 + 4 * 3600;   // clock 0 = Monday 04:00
    const day = this.ema.DAYS[Math.floor(S.clock / 86400) % 7];
    const hh = Math.floor(t / 3600) % 24, mm = Math.floor(t % 3600 / 60);
    if (this.view.surface < 2)
      return { todaySec: S.presentToday, when: `Day ${S.day}`, detail: `${S.todayCount} metaball${S.todayCount === 1 ? "" : "s"} today` };
    return { todaySec: S.presentToday, when: `${day} ${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`,
             detail: this.view.surface === 2 ? `seeds home ${S.home.toFixed(1)} / 48`
               : `${S.todayCount} metaball${S.todayCount === 1 ? "" : "s"} today · core from earlier days ${Math.round(S.bank)} metaball${Math.round(S.bank) === 1 ? "" : "s"}` };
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
    this.#draw(this.ema);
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
    for (const e of [this.ema, this.lcd?.e]) e?.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.lcd?.tex.dispose(); this.lcd?.mat.dispose();
    this.glCanvas.remove(); this.pcCanvas.remove();
  }
}
