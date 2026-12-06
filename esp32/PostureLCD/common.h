// PostureLCD: what the four visuals share: the screen, small maths, colours, noise, motion, and drawing into one strip
// of the screen at a time (the screen is drawn in four strips of 60 rows; fb is the strip being drawn, rows by0..by1-1).
#pragma once
#include <Arduino.h>
#include <LovyanGFX.hpp>
#include <math.h>
#pragma GCC optimize("O2")   // this sketch's own code is built for speed (Arduino builds for size by default)

// ---------------- screen ----------------
#if defined(ARDUINO_XIAO_ESP32S3)
static constexpr int PIN_MOSI = 9, PIN_SCLK = 7, PIN_CS = 2, PIN_DC = 3, PIN_RST = 4;
static constexpr int PIN_BL = -1;                                            // BL wired to 3V3: always on
static constexpr int PIN_KNOB_CLK = -1, PIN_KNOB_DT = -1, PIN_KNOB_SW = -1;  // no knob
static constexpr uint32_t SPI_HZ = 40000000;   // the XIAO's pins go through the GPIO matrix: 40 MHz
#else
static constexpr int PIN_MOSI = 11, PIN_SCLK = 12, PIN_CS = 10, PIN_DC = 9, PIN_RST = 8;
static constexpr int PIN_BL = 14;                                            // the backlight, switched by the board
static constexpr int PIN_KNOB_CLK = 6, PIN_KNOB_DT = 5, PIN_KNOB_SW = 4;     // the KY-040 knob (+ on 3V3)
static constexpr uint32_t SPI_HZ = 80000000;   // the S3's direct SPI pins
#endif
static constexpr int W = 320, H = 240, BH = 60, STRIPS = H / BH;   // landscape, as the USB option (esp32/PostureBuddy)

class LGFX : public lgfx::LGFX_Device {
  lgfx::Panel_ST7789 panel;
  lgfx::Bus_SPI bus;
  lgfx::Light_PWM light;   // the backlight on PIN_BL (tft.setBrightness 0..255), when it isn't wired to 3V3
 public:
  LGFX() {
    auto b = bus.config();
    b.spi_host = SPI2_HOST; b.spi_mode = 0; b.freq_write = SPI_HZ;
    b.pin_sclk = PIN_SCLK; b.pin_mosi = PIN_MOSI; b.pin_miso = -1; b.pin_dc = PIN_DC;
    b.dma_channel = SPI_DMA_CH_AUTO;
    bus.config(b); panel.setBus(&bus);
    auto p = panel.config();
    p.pin_cs = PIN_CS; p.pin_rst = PIN_RST; p.panel_width = 240; p.panel_height = 320;
    p.invert = true; p.readable = false;
    panel.config(p);
    if (PIN_BL >= 0) {
      auto l = light.config();
      l.pin_bl = PIN_BL; l.invert = false; l.freq = 44100; l.pwm_channel = 7;
      light.config(l); panel.setLight(&light);
    }
    setPanel(&panel);
  }
};
static LGFX tft;
static uint16_t *fb;              // the strip being drawn (RGB565, row by row)
static int by0 = 0, by1 = BH;     // its rows on the screen

// ---------------- the posture and the day (set by the main loop) ----------------
struct Posture { float trunk, lateral, head, protraction, elevL, elevR, wellbeing, confidence, headRoll, shoulderTilt; };
static Posture P = {0, 0, 0, 0, 0, 0, 1, 0, 0, 0};
static bool present = false;   // someone in view
// The day, as the app's visual has it (the app sends it over Bluetooth and the main loop mirrors it), or counted here
// when no app is connected. As in the app, every visual starts on a fresh day.
static float deskSec = 0;      // today's time in view: the jello blob's sprouts
static float seedsHome = 0;    // the dandelion: seeds home, as shown (follows the count within a few seconds)
static int ballsToday = 0;     // the metaballs born today (one per 20 min in view)
static int dayNo = 1;          // the day (the Simulator's "Next day"): today's metaballs shrink away

// ---------------- colours (0..1 sRGB) ----------------
struct Col { float r, g, b; };
// The person's colours, as the app works them out (src/palette.js): the jello blob's seven, or a metaball's posture
// tints, poor health and its own four body colours. Set by the main loop for the visual on screen.
enum { C_CALM, C_SLUMP, C_RECLINE, C_HEAD, C_LEAN, C_TENSE, C_MURKY, C_BODY0, C_BODY1, C_BODY2, C_BODY3, NCOL };
static Col pal[NCOL];
static inline Col hexCol(uint32_t h) { return {((h >> 16) & 255) / 255.f, ((h >> 8) & 255) / 255.f, (h & 255) / 255.f}; }
static inline Col cmix(Col a, Col b, float t) { return {a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t}; }
static inline Col cmul(Col a, float s) { return {a.r * s, a.g * s, a.b * s}; }
static inline Col cadd(Col a, Col b) { return {a.r + b.r, a.g + b.g, a.b + b.b}; }
static inline Col cmulc(Col a, Col b) { return {a.r * b.r, a.g * b.g, a.b * b.b}; }
static inline float lumOf(Col c) { return 0.299f * c.r + 0.587f * c.g + 0.114f * c.b; }
static inline float toLin(float c) { return c <= 0.04045f ? c / 12.92f : powf((c + 0.055f) / 1.055f, 2.4f); }
static inline float toSrgb(float x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x <= 0.0031308f ? 12.92f * x : 1.055f * powf(x, 1 / 2.4f) - 0.055f; }
static inline Col linOf(Col c) { return {toLin(c.r), toLin(c.g), toLin(c.b)}; }

// ---------------- small maths ----------------
static constexpr float DEG = (float)M_PI / 180;
struct V3 { float x, y, z; };
static inline V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline V3 operator*(V3 a, float s) { return {a.x * s, a.y * s, a.z * s}; }
static inline float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static inline float len3(V3 a) { return sqrtf(dot(a, a)); }
static inline V3 norm(V3 a) { float l = len3(a); if (l < 1e-9f) l = 1; return a * (1 / l); }
static inline V3 mix(V3 a, V3 b, float t) { return a + (b - a) * t; }
// v turned about the unit axis a by ang (right-handed)
static inline V3 rotAxis(V3 v, V3 a, float ang) { float c = cosf(ang), s = sinf(ang); return v * c + cross(a, v) * s + a * (dot(a, v) * (1 - c)); }
// the shortest turn that takes (0,1,0) to the unit vector d, applied to v
static inline V3 fromUp(V3 v, V3 d) {
  V3 ax = {d.z, 0, -d.x};   // (0,1,0) x d
  float s = sqrtf(ax.x * ax.x + ax.z * ax.z);
  if (s < 1e-6f) return d.y > 0 ? v : V3{v.x, -v.y, -v.z};
  return rotAxis(v, ax * (1 / s), atan2f(s, d.y));
}
static inline float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
static inline float lerpf(float a, float b, float t) { return a + (b - a) * t; }
static inline float ss(float a, float b, float x) { float t = clampf((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
static inline float smin(float a, float b, float k) { float h = fmaxf(k - fabsf(a - b), 0) / k; return fminf(a, b) - h * h * k * 0.25f; }
static inline int iround(float x) { return (int)(x + (x >= 0 ? 0.5f : -0.5f)); }   // quicker than lroundf, floorf, ceilf
static inline int ifloor(float x) { int i = (int)x; return i - (x < (float)i); }
static inline int iceil(float x) { int i = (int)x; return i + (x > (float)i); }
static inline float fracf(float x) { return x - ifloor(x); }
// a quick sine (off by under 0.001): for the many small wobbles worked out every frame
static inline float fsin(float x) {
  x *= 0.15915494f; x -= ifloor(x + 0.5f);   // in turns, -0.5 .. 0.5
  float y = 8 * x - 16 * x * fabsf(x);
  return y + 0.225f * (y * fabsf(y) - y);
}
static inline float fcos(float x) { return fsin(x + 1.5707963f); }
static float hash01(uint32_t n) { n = (n ^ 61) ^ (n >> 16); n = n + (n << 3); n ^= n >> 4; n *= 0x27d4eb2d; n ^= n >> 15; return n / 4294967296.0f; }
static float rnd(int i, int j) { return hash01((uint32_t)(i * 977 + j * 7919 + 13)); }

// value noise (as src/ema.js hash13 / vnoise), 0..1
static inline float hash13(float x, float y, float z) {
  x = fracf(x * 0.1031f); y = fracf(y * 0.1031f); z = fracf(z * 0.1031f);
  const float d = x * (z + 31.32f) + y * (y + 31.32f) + z * (x + 31.32f);
  x += d; y += d; z += d;
  return fracf((x + y) * z);
}
static float vnoise3(float x, float y, float z) {
  const int xi = ifloor(x), yi = ifloor(y), zi = ifloor(z);
  float fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const float X = xi, Y = yi, Z = zi;
  const float a = lerpf(hash13(X, Y, Z), hash13(X + 1, Y, Z), fx), b = lerpf(hash13(X, Y + 1, Z), hash13(X + 1, Y + 1, Z), fx);
  const float c = lerpf(hash13(X, Y, Z + 1), hash13(X + 1, Y, Z + 1), fx), d = lerpf(hash13(X, Y + 1, Z + 1), hash13(X + 1, Y + 1, Z + 1), fx);
  return lerpf(lerpf(a, b, fy), lerpf(c, d, fy), fz);
}

// ---------------- motion: critically damped glide, as the app's (the jello blob's springs) ----------------
struct Glide { float x = 0, v = 0; };
static void glide(Glide &g, float target, float time, float dt) {
  float w = 2 / time, a = w * dt, e = 1 / (1 + a + 0.48f * a * a + 0.235f * a * a * a), c = g.x - target, tmp = (g.v + w * c) * dt;
  g.x = target + (c + tmp) * e; g.v = (g.v - w * tmp) * e;
}
static inline float KT(float k) { return 2 / sqrtf(k); }

// ---------------- drawing into the strip (RGB565) ----------------
struct Ink { int r, g, b, a; };   // a colour in RGB565 steps x256, and how opaque, x256
static inline Ink ink(Col c, float a) { return {iround(c.r * 31 * 256), iround(c.g * 63 * 256), iround(c.b * 31 * 256), iround(a * 256)}; }
static inline uint16_t *px(int x, int y) { return fb + (y - by0) * W + x; }
static inline void addPx(uint16_t *q, int r, int g, int b) {
  uint16_t v = *q;
  int R5 = (v >> 11) + r, G6 = ((v >> 5) & 63) + g, B5 = (v & 31) + b;
  *q = (uint16_t)(((R5 > 31 ? 31 : R5) << 11) | ((G6 > 63 ? 63 : G6) << 5) | (B5 > 31 ? 31 : B5));
}
static inline void blendPx(uint16_t *q, const Ink &k) {
  uint16_t v = *q;
  int R5 = v >> 11, G6 = (v >> 5) & 63, B5 = v & 31;
  R5 = (R5 * 256 + (((k.r - R5 * 256) * k.a) >> 8) + 128) >> 8;
  G6 = (G6 * 256 + (((k.g - G6 * 256) * k.a) >> 8) + 128) >> 8;
  B5 = (B5 * 256 + (((k.b - B5 * 256) * k.a) >> 8) + 128) >> 8;
  *q = (uint16_t)((R5 << 11) | (G6 << 5) | B5);
}
static const uint8_t BAYER[16] = {0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5};
static float BAYERF[16];   // (BAYER + 0.5) / 16
// a colour (0..1 sRGB) to RGB565 with ordered dithering (hides the steps between RGB565's few shades)
static inline uint16_t dither565(float r, float g, float b, float th) {
  int R5 = (int)(r * 31 + th), G6 = (int)(g * 63 + th), B5 = (int)(b * 31 + th);
  R5 = R5 < 0 ? 0 : R5 > 31 ? 31 : R5; G6 = G6 < 0 ? 0 : G6 > 63 ? 63 : G6; B5 = B5 < 0 ? 0 : B5 > 31 ? 31 : B5;
  return (uint16_t)((R5 << 11) | (G6 << 5) | B5);
}
// a 1-pixel line (Bresenham), added; c = how much it adds, in RGB565 steps
static void addLine(int x0, int y0, int x1, int y1, const uint8_t *c) {
  const int r = c[0], g = c[1], b = c[2];
  if (!(r | g | b) || (y0 < by0 && y1 < by0) || (y0 >= by1 && y1 >= by1)) return;
  int dx = abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -abs(y1 - y0), sy = y0 < y1 ? 1 : -1, err = dx + dy;
  for (int n = 0; n < 600; n++) {
    if (x0 >= 0 && x0 < W && y0 >= by0 && y0 < by1) addPx(px(x0, y0), r, g, b);
    if (x0 == x1 && y0 == y1) break;
    int e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
// a filled polygon (scanlines), blended
static void fillPoly(const float (*P)[2], int n, const Ink &k) {
  float ymin = 1e9f, ymax = -1e9f;
  for (int i = 0; i < n; i++) { ymin = fminf(ymin, P[i][1]); ymax = fmaxf(ymax, P[i][1]); }
  const int y0 = max(by0, iceil(ymin)), y1 = min(by1 - 1, ifloor(ymax));
  float xs[64];
  for (int y = y0; y <= y1; y++) {
    int m = 0; const float yc = y + 0.5f;
    for (int i = 0, j = n - 1; i < n; j = i++) {
      float xa = P[i][0], ya = P[i][1], xb = P[j][0], yb = P[j][1];
      if ((ya <= yc) != (yb <= yc) && m < 64) {
        if (ya > yb) { float s = xa; xa = xb; xb = s; s = ya; ya = yb; yb = s; }   // same answer for a shared edge either way round
        xs[m++] = xa + (yc - ya) / (yb - ya) * (xb - xa);
      }
    }
    for (int i = 1; i < m; i++) { float v = xs[i]; int j = i - 1; while (j >= 0 && xs[j] > v) { xs[j + 1] = xs[j]; j--; } xs[j + 1] = v; }
    for (int q = 0; q + 1 < m; q += 2) {
      const int xa = max(0, iceil(xs[q] - 0.5f)), xb = min(W - 1, ifloor(xs[q + 1] - 0.5f));
      uint16_t *row = px(0, y);
      for (int x = xa; x <= xb; x++) blendPx(row + x, k);
    }
  }
}
// a ribbon along points (x, y) with a width at each, as a polygon of 2n points
static void ribbonPoly(const float (*P)[2], const float *wd, int n, float (*out)[2]) {
  for (int i = 0; i < n; i++) {
    const float *a = P[max(0, i - 1)], *b = P[min(n - 1, i + 1)];
    float tx = b[0] - a[0], ty = b[1] - a[1], tl = sqrtf(tx * tx + ty * ty); if (tl < 1e-6f) tl = 1; tx /= tl; ty /= tl;
    const float w = wd[i] / 2;
    out[i][0] = P[i][0] - ty * w; out[i][1] = P[i][1] + tx * w;
    out[2 * n - 1 - i][0] = P[i][0] + ty * w; out[2 * n - 1 - i][1] = P[i][1] - tx * w;
  }
}
// a soft glow, added, dithered
static uint16_t glowLut[1025];   // 1 - distance from the centre, looked up by the squared distance (0 .. 1 in 1024 steps)
static void addGlow(float cx, float cy, float r, Col c, float a, int power) {
  if (r < 0.5f || a <= 0.004f) return;
  const int ya = max(by0, ifloor(cy - r)), yb = min(by1 - 1, iceil(cy + r));
  if (ya > yb) return;
  const int xa = max(0, ifloor(cx - r)), xb = min(W - 1, iceil(cx + r));
  const float inv = 1024 / (r * r);
  const uint32_t cr = (uint32_t)(c.r * 31 * a * 256), cg = (uint32_t)(c.g * 63 * a * 256), cb = (uint32_t)(c.b * 31 * a * 256);
  for (int y = ya; y <= yb; y++) {
    const float dy = y + 0.5f - cy, dy2 = dy * dy;
    const uint8_t *bay = BAYER + (y & 3) * 4;
    uint16_t *row = px(0, y);
    for (int x = xa; x <= xb; x++) {
      const float dx = x + 0.5f - cx, u = (dx * dx + dy2) * inv;
      if (u >= 1024) continue;
      uint32_t k = glowLut[(int)u];
      if (power == 2) k = (k * k) >> 16;
      const int th = bay[x & 3] * 16 + 8;
      const int rr = (int)(((cr * k) >> 16) + th) >> 8, gg = (int)(((cg * k) >> 16) + th) >> 8, bb = (int)(((cb * k) >> 16) + th) >> 8;
      if (rr | gg | bb) addPx(row + x, rr, gg, bb);
    }
  }
}

// ---------------- a coarse grid of the picture (metaballs, jello blob) ----------------
// Their smooth shapes are worked out every CELL pixels (distance to the outline in pixels, and the colour there), and
// each pixel is filled in between: the outline from the distance (sharp, anti-aliased), the colour smoothly.
static constexpr int CELL = 4, GW = W / CELL + 1, GH = H / CELL + 1;
static float *gD, *gR, *gG, *gB, *gA;   // in PSRAM; gA: a spare value per sample for the visual's own use
static int16_t gRowMin[GH], gRowMax[GH];  // per grid row: the columns with something to draw (-1: none)
static int gBox[4] = {0, GH - 1, 0, GW - 1};   // the part of the grid in use: rows i0..i1, columns j0..j1
static float expLut[129];                 // exp(-i / 16)
static float srgbLut[1025];               // linear 0..1 -> sRGB
static float pow08Lut[257];               // x^0.8 for x in 0..2
static inline float srgbFast(float x) { return srgbLut[(int)(clampf(x, 0, 1) * 1024 + 0.5f)]; }
static inline float pow08(float x) { return pow08Lut[(int)(clampf(x, 0, 2) * 128 + 0.5f)]; }

// The grid's rows are worked out on both cores at once: job(0) on this one (the loop's), job(1) on the other (which
// otherwise only runs Bluetooth, at a higher priority, so it is never held up). Each job takes every other row.
static void (*splitJob)(int) = nullptr;
static SemaphoreHandle_t splitGo, splitDone;
static void splitTask(void *) { for (;;) { xSemaphoreTake(splitGo, portMAX_DELAY); splitJob(1); xSemaphoreGive(splitDone); } }
static void initSplit() {
  splitGo = xSemaphoreCreateBinary(); splitDone = xSemaphoreCreateBinary();
  xTaskCreatePinnedToCore(splitTask, "grid", 8192, nullptr, 1, nullptr, 1 - xPortGetCoreID());
}
static void split(void (*job)(int)) { splitJob = job; xSemaphoreGive(splitGo); job(0); xSemaphoreTake(splitDone, portMAX_DELAY); }

// Starts a frame's grid: clears what the last frame used, and notes the part this one uses.
static void gridBegin(int i0, int i1, int j0, int j1) {
  for (int i = gBox[0]; i <= gBox[1]; i++) for (int j = gBox[2]; j <= gBox[3]; j++) { const int k = i * GW + j; gD[k] = 1e4f; gR[k] = gG[k] = gB[k] = 0; gA[k] = 1; }
  gBox[0] = i0; gBox[1] = i1; gBox[2] = j0; gBox[3] = j1;
}

static void initCommon() {
  for (int i = 0; i <= 1024; i++) glowLut[i] = (uint16_t)iround((1 - sqrtf(i / 1024.f)) * 65535);
  for (int i = 0; i < 16; i++) BAYERF[i] = (BAYER[i] + 0.5f) / 16;
  for (int i = 0; i <= 128; i++) expLut[i] = expf(-i / 16.f);
  for (int i = 0; i <= 1024; i++) srgbLut[i] = toSrgb(i / 1024.f);
  for (int i = 0; i <= 256; i++) pow08Lut[i] = powf(i / 128.f, 0.8f);
  const size_t n = GW * GH * sizeof(float);
  gD = (float *)heap_caps_malloc(n, MALLOC_CAP_SPIRAM); gR = (float *)heap_caps_malloc(n, MALLOC_CAP_SPIRAM);
  gG = (float *)heap_caps_malloc(n, MALLOC_CAP_SPIRAM); gB = (float *)heap_caps_malloc(n, MALLOC_CAP_SPIRAM);
  gA = (float *)heap_caps_malloc(n, MALLOC_CAP_SPIRAM);
  if (gD && gR && gG && gB && gA) gridBegin(0, GH - 1, 0, GW - 1);
}
// Marks which columns of each grid row have something to draw (after the visual has filled the grid).
static void gridRows(float dMax) {
  for (int i = 0; i < GH; i++) {
    int a = -1, b = -1;
    if (i >= gBox[0] && i <= gBox[1]) for (int j = gBox[2]; j <= gBox[3]; j++) {
      const int k = i * GW + j;
      if (gD[k] < dMax || gR[k] + gG[k] + gB[k] > 0.004f) { if (a < 0) a = j; b = j; }
    }
    gRowMin[i] = a; gRowMax[i] = b;
  }
}
// Fills the strip from the grid. mode 0: the colour only (soft forms); 1: inside the outline only, anti-aliased;
// 2: as 1, with a glow of colour `glow` outside it, fading over glowPx pixels.
static void fillFromGrid(int mode, Col glow = {0, 0, 0}, float glowPx = 1) {
  static float rd[GW], rr[GW], rg[GW], rb[GW];
  const float gInv = 16 / glowPx;
  for (int y = by0; y < by1; y++) {
    const int i0 = y / CELL, i1 = min(i0 + 1, GH - 1);
    const float fy = (float)(y - i0 * CELL) / CELL;
    int c0 = GW, c1 = -1;
    if (gRowMax[i0] >= 0) { c0 = min(c0, (int)gRowMin[i0]); c1 = max(c1, (int)gRowMax[i0]); }
    if (gRowMax[i1] >= 0) { c0 = min(c0, (int)gRowMin[i1]); c1 = max(c1, (int)gRowMax[i1]); }
    if (c1 < 0) continue;
    c0 = max(0, c0 - 1); c1 = min(GW - 1, c1 + 1);
    const int k0 = i0 * GW, k1 = i1 * GW;
    for (int j = c0; j <= c1; j++) {
      rd[j] = gD[k0 + j] + (gD[k1 + j] - gD[k0 + j]) * fy;
      rr[j] = gR[k0 + j] + (gR[k1 + j] - gR[k0 + j]) * fy;
      rg[j] = gG[k0 + j] + (gG[k1 + j] - gG[k0 + j]) * fy;
      rb[j] = gB[k0 + j] + (gB[k1 + j] - gB[k0 + j]) * fy;
    }
    uint16_t *row = px(0, y);
    const float *bay = BAYERF + (y & 3) * 4;
    const int xa = c0 * CELL, xb = min(W - 1, c1 * CELL - 1);
    for (int x = xa; x <= xb; x++) {
      const int j = x / CELL; const float fx = (float)(x - j * CELL) / CELL;
      float r = rr[j] + (rr[j + 1] - rr[j]) * fx, g = rg[j] + (rg[j + 1] - rg[j]) * fx, b = rb[j] + (rb[j + 1] - rb[j]) * fx;
      if (mode) {
        const float d = rd[j] + (rd[j + 1] - rd[j]) * fx, cov = clampf(0.5f - d, 0, 1);
        r *= cov; g *= cov; b *= cov;
        if (mode == 2 && d > -0.5f) {
          const float e = expLut[min(128, max(0, (int)(d * gInv)))] * (1 - cov);
          r += glow.r * e; g += glow.g * e; b += glow.b * e;
        }
      }
      if (r + g + b > 0.002f) row[x] = dither565(r, g, b, bay[x & 3]);
    }
  }
}
