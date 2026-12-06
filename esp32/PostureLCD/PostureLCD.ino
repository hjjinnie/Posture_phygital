// Posture Buddy on the ESP32-S3's LCD over Bluetooth (prototype): the app's "ESP32 LCD (Bluetooth)" screen option.
//
// The app sends only the posture (20 bytes, ~30 times a second), the screen settings (visual, orientation,
// brightness and the person's colours) and its visual's day (below); this board draws the visual itself on the Waveshare 2" LCD, landscape 320x240,
// as the USB option does. Its Bluetooth service is its own, so it only appears under that option (never under the
// Raspberry Pi's). It shows up in Chrome's Bluetooth list as "ESP32 Posture LCD".
//
// All four visuals, each a flat (2D) version of the app's, with the same motion, colours and day model:
//   blob.h       the jello blob          metaball.h  the liquid and the particle metaball
//   dandelion.h  the single dandelion    common.h    the screen, maths and drawing they share
// The screen is drawn in four strips of 60 rows kept in the chip's fast internal memory: while one strip goes out to
// the screen (DMA), the next one is drawn. Orientation flips the strips; brightness lifts faint and mid tones as the
// app does (1 - (1 - v)^b; black stays black).
//
// The day is the app's: a few times a second the app sends its visual's day (desk time, the metaballs born today, the
// dandelion's seeds home, each sprout's growth and look), and the board shows exactly that, so it matches the web page.
// As in the app, every visual starts on a fresh day: a reload of the page (a new visual there), another visual chosen,
// and the app leaving (Bluetooth closed) all start a fresh day here too; the app's next message brings it back. With no
// app (USB tests) the board counts the day itself, from time in view: a metaball every 20 min, a blob sprout every 20 min
// (6 at 2 h), a dandelion seed home every 2.7 min (all by 8 h). DESK_SPEED speeds that up for testing.
//
// USB serial (115200): one line a second (frame rate, where the time goes, Bluetooth, the day), and test commands, one
// per line: v N (visual: 0 jello blob, 1 liquid metaball, 2 particle metaball, 3 dandelion), f N (orientation: 0
// normal, 1 flip vertical, 2 flip horizontal, 3 rotate 180), b X (brightness 1..4), p trunk lateral head protraction
// elevL elevR wellbeing confidence headRoll shoulderTilt (a posture, held 10 min), d S (today's desk time, seconds),
// n (a new day, as the Simulator's "Next day"), y HEX (a day message, as the app sends it), s (a screenshot: "SHOT 320 240" and the picture as sent to the screen: RGB565, high byte first).
//
// Boards (chosen at compile time) and wiring (LCD pin -> board pin; VCC -> 3V3, GND -> GND):
//   XIAO ESP32-S3:      DIN->D10, CLK->D8, CS->D1, DC->D2, RST->D3, BL->3V3 (always on)
//     arduino-cli compile --upload -p <port> -b "esp32:esp32:XIAO_ESP32S3:PSRAM=opi" PostureLCD
//   ESP32-S3 N16R8 dev board, the device: DIN->11, CLK->12, CS->10, DC->9, RST->8 (as esp32/PostureBuddy), BL->14 (the
//     board switches the backlight; esp32/PostureBuddy doesn't, so its screen stays dark on this wiring).
//     KY-040 knob: CLK->6, DT->5, SW->4, + ->3V3, GND->GND. Power: PowerBoost 1000C (1200 mAh LiPo) 5V/GND -> 5V/GND.
//     The knob: turn for the next / previous visual (until the app's settings next change), press for the next backlight
//     step (100, 59, 27, 8 %), hold 3 s for the screen off and deep sleep; a press wakes it (a restart, with the same
//     visual and backlight). Each is printed on USB serial ("KNOB ...").
//     arduino-cli compile --upload -p <port> -b "esp32:esp32:esp32s3:CDCOnBoot=cdc,FlashSize=16M,PartitionScheme=app3M_fat9M_16MB,PSRAM=opi" PostureLCD
// Needs PSRAM (both boards have 8 MB). Libraries: LovyanGFX; the core's BLE library (arduino-esp32 4.x).

#include <Arduino.h>
#include <BLE.h>
#include <esp_sleep.h>
#include <driver/gpio.h>
#include <driver/rtc_io.h>
#include "common.h"
#include "dandelion.h"
#include "metaball.h"
#include "blob.h"

static constexpr float DESK_SPEED = 1.0f;   // 1 = real time; e.g. 60 makes a minute in view count as an hour

// ---------------- Bluetooth (its own service; the same messages as the Pi's, with the colours worked out) ----------------
static const BLEUUID UUID_SERVICE("6e3a1001-7b2c-4f5d-9e8a-3c1d5b7a2f40");
static const BLEUUID UUID_STATE("6e3a1002-7b2c-4f5d-9e8a-3c1d5b7a2f40");    // 20 bytes, write without response
static const BLEUUID UUID_CONFIG("6e3a1003-7b2c-4f5d-9e8a-3c1d5b7a2f40");   // 37 bytes, write
static const BLEUUID UUID_STATUS("6e3a1004-7b2c-4f5d-9e8a-3c1d5b7a2f40");   // 6 bytes, read + notify
static const BLEUUID UUID_DAY("6e3a1005-7b2c-4f5d-9e8a-3c1d5b7a2f40");      // 50 bytes, write (the app's day)
static BLEServer server;
static BLECharacteristic statusChr;
static portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
static Posture rxPosture = {0, 0, 0, 0, 0, 0, 1, 0, 0, 0};
static volatile uint32_t rxAt = 0;          // millis() of the last posture
static volatile bool rxSerial = false;      // it came from a USB test command (held 10 min)
static volatile bool connected = false;
// settings: visual (0 jello blob, 1 liquid, 2 particle, 3 dandelion), orientation, brightness, colours
enum { V_BLOB, V_LIQUID, V_GRAIN, V_DAND, NVIS };
static const char *VIS_NAMES[NVIS] = {"jello blob", "liquid metaball", "particle metaball", "dandelion"};
static volatile uint8_t setVisual = V_BLOB, setFlip = 0;
static volatile float setBright = 1;
static uint8_t rxCol[33];                   // the person's colours, as sent: calm, slump, recline, head, lean, tense,
static volatile int rxColFor = -1;          // murky, body 1..4 (RGB); for this visual
static volatile bool colDirty = true;

// ---------------- the knob (KY-040; the dev board only): turn for the visual, press for the backlight, hold to sleep ----------------
static constexpr int KNOB_DIR = 1;             // -1 if turning clockwise goes to the previous visual
static constexpr uint32_t HOLD_MS = 3000;      // hold the knob this long: screen off, deep sleep; a press wakes it (a restart)
static const uint8_t LIGHT[4] = {255, 150, 70, 20};                 // backlight steps (of 255), a press for the next
RTC_DATA_ATTR static uint8_t keptVisual = V_BLOB, keptLight = 0;    // kept through deep sleep
static volatile int knobSteps = 0;             // clicks turned since the loop last looked (+ one way, - the other)
static void IRAM_ATTR knobIsr() {              // both knob pins: a quadrature state table, four edges per click
  static uint8_t state = 0; static int8_t acc = 0;
  static const int8_t tbl[16] = {0, -1, 1, 0, 1, 0, 0, -1, -1, 0, 0, 1, 0, 1, -1, 0};
  state = ((state << 2) | (gpio_get_level((gpio_num_t)PIN_KNOB_CLK) << 1) | gpio_get_level((gpio_num_t)PIN_KNOB_DT)) & 15;
  acc += tbl[state];
  if (acc >= 4) { knobSteps = knobSteps + 1; acc = 0; }
  else if (acc <= -4) { knobSteps = knobSteps - 1; acc = 0; }
}
static void goToSleep() {
  keptVisual = setVisual;
  tft.setBrightness(0);                        // the screen goes dark at once
  tft.waitDMA();
  tft.sleep();                                 // the panel into its own sleep mode
  Serial.println("KNOB held 3 s -> deep sleep (press the knob to wake)");
  while (digitalRead(PIN_KNOB_SW) == LOW) delay(10);   // let go first, or the press would wake it straight away
  delay(50);
  gpio_hold_en((gpio_num_t)PIN_BL); gpio_deep_sleep_hold_en();   // the backlight pin stays low (off) while asleep
  esp_sleep_enable_ext0_wakeup((gpio_num_t)PIN_KNOB_SW, 0);       // a press pulls SW low
  rtc_gpio_pullup_en((gpio_num_t)PIN_KNOB_SW); rtc_gpio_pulldown_dis((gpio_num_t)PIN_KNOB_SW);
  esp_deep_sleep_start();
}
static bool knobWake() {                       // before tft.init(): undo the sleep's pin hold; true after a wake by the knob
  if (PIN_KNOB_SW < 0) return false;
  gpio_hold_dis((gpio_num_t)PIN_BL); gpio_deep_sleep_hold_dis();
  rtc_gpio_deinit((gpio_num_t)PIN_KNOB_SW);    // after a wake the pin is still in the RTC domain
  return esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_EXT0;
}
static void knobSetup() {
  if (PIN_KNOB_SW < 0) return;
  pinMode(PIN_KNOB_CLK, INPUT_PULLUP); pinMode(PIN_KNOB_DT, INPUT_PULLUP); pinMode(PIN_KNOB_SW, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(PIN_KNOB_CLK), knobIsr, CHANGE);
  attachInterrupt(digitalPinToInterrupt(PIN_KNOB_DT), knobIsr, CHANGE);
}
static void knobPoll() {                       // once a frame: turning, a press, a long hold
  if (PIN_KNOB_SW < 0) return;
  int n; noInterrupts(); n = knobSteps; knobSteps = 0; interrupts();
  if (n) {
    int v = ((int)setVisual + KNOB_DIR * n) % NVIS; if (v < 0) v += NVIS;
    setVisual = v; colDirty = true;
    Serial.printf("KNOB turned %+d -> %s\n", n, VIS_NAMES[v]);
  }
  static bool armed = false, down = false, held = false;   // armed: ignore the press that woke the board until it's let go
  static uint32_t t0 = 0, edge = 0;
  const bool lo = digitalRead(PIN_KNOB_SW) == LOW;
  const uint32_t now = millis();
  if (!armed) { if (!lo) armed = true; return; }
  if (lo && !down && now - edge > 30) { down = true; held = false; t0 = now; edge = now; }
  else if (!lo && down && now - edge > 30) {
    down = false; edge = now;
    if (!held) {                               // a short press: the next backlight step
      keptLight = (keptLight + 1) & 3; tft.setBrightness(LIGHT[keptLight]);
      Serial.printf("KNOB pressed -> backlight %d%%\n", (LIGHT[keptLight] * 100 + 127) / 255);
    }
  }
  if (down && !held && now - t0 >= HOLD_MS) { held = true; goToSleep(); }
}

static void onState(BLECharacteristic c, const BLEConnInfo &) {
  size_t n = 0;
  const uint8_t *d = c.getValue(&n);
  if (n < 20) return;
  int16_t v[10];
  memcpy(v, d, 20);
  const Posture p = {v[0] / 1000.f, v[1] / 1000.f, v[2] / 1000.f, v[3] / 1000.f, v[4] / 1000.f, v[5] / 1000.f, v[6] / 1000.f, v[7] / 1000.f,
                     v[8] / 100.f, v[9] / 100.f};
  portENTER_CRITICAL(&mux); rxPosture = p; rxAt = millis(); rxSerial = false; portEXIT_CRITICAL(&mux);
}
// Settings, 37 bytes: visual, orientation (0 normal, 1 flip vertical, 2 flip horizontal, 3 rotate 180), brightness x10,
// version (1), then 11 colours as RGB (src/display.js espConfigBytes).
static void onConfig(BLECharacteristic c, const BLEConnInfo &) {
  size_t n = 0;
  const uint8_t *d = c.getValue(&n);
  if (n < 3) return;
  const uint8_t vis = d[0] < NVIS ? d[0] : V_BLOB;
  portENTER_CRITICAL(&mux);
  setVisual = vis; setFlip = d[1] & 3; setBright = fmaxf(1, d[2] / 10.f);
  if (n >= 37) { memcpy(rxCol, d + 4, 33); rxColFor = vis; colDirty = true; }
  portEXIT_CRITICAL(&mux);
}

// The app's day, 50 bytes (src/display.js espDayBytes), about four times a second: version (1), visual, the app's
// visual (uint16 LE: a new one is a fresh day: a reload, or another visual chosen), the day number (Simulator "Next
// day"), the metaballs born today, desk time (float32 LE, seconds), the dandelion's seeds home as shown (float32 LE),
// then the jello blob's six sprouts (blob.h setSprouts).
static constexpr int DAY_BYTES = 50;
static uint8_t rxDay[DAY_BYTES];
static volatile uint32_t rxDaySeq = 0, rxDayAt = 0;
static volatile bool rxDaySerial = false;   // it came from a USB test command
static void takeDay(const uint8_t *d, size_t n, bool serial) {
  if (n < DAY_BYTES || d[0] != 1) return;
  portENTER_CRITICAL(&mux); memcpy(rxDay, d, DAY_BYTES); rxDaySeq++; rxDayAt = millis(); rxDaySerial = serial; portEXIT_CRITICAL(&mux);
}
static void onDay(BLECharacteristic c, const BLEConnInfo &) { size_t n = 0; const uint8_t *d = c.getValue(&n); takeDay(d, n, false); }

// the day counted here (no app): seeds home (the shown value follows it)
static float homeCount = 0;

// ---------------- the person's colours for the visual on screen ----------------
static const uint32_t DEF_BLOB[7] = {0x5fd6b4, 0x4a52d8, 0x58b7f0, 0xf5a540, 0xf2d45c, 0xff6f91, 0x7d735e};   // as the app
static const Col DEF_LIQUID[4] = {{0.05f, 0.85f, 1.00f}, {0.35f, 0.22f, 1.00f}, {1.00f, 0.18f, 0.80f}, {1.00f, 0.12f, 0.06f}};
static const Col DEF_GRAIN[4] = {{0.16f, 0.30f, 1.00f}, {1.00f, 0.36f, 0.62f}, {1.00f, 0.62f, 0.18f}, {1.00f, 0.62f, 0.18f}};
static void applyColours(int vis) {
  for (int i = 0; i < 7; i++) pal[i] = hexCol(DEF_BLOB[i]);
  for (int i = 0; i < 4; i++) pal[C_BODY0 + i] = vis == V_GRAIN ? DEF_GRAIN[i] : DEF_LIQUID[i];
  uint8_t c[33]; int forVis;
  portENTER_CRITICAL(&mux); memcpy(c, rxCol, 33); forVis = rxColFor; portEXIT_CRITICAL(&mux);
  if (forVis != vis) return;   // nothing sent for this visual yet: the built-in colours
  const int from = vis == V_BLOB ? 0 : 1, to = vis == V_BLOB ? 7 : 11;   // the blob: its seven; a metaball: tints, murky, body
  for (int i = from; i < to; i++) pal[i] = {c[i * 3] / 255.f, c[i * 3 + 1] / 255.f, c[i * 3 + 2] / 255.f};
}

// ---------------- strips, orientation, brightness ----------------
static uint16_t *strip[2];
static uint16_t *shot = nullptr;             // a screenshot (PSRAM), when asked for
static bool shotWanted = false, shotReady = false;
static LGFX_Sprite note(&tft);
static uint16_t swR[32], swG[64], swB[32];   // brightness curve per channel, already in the screen's byte order
static float lutFor = -1;
static void brightLut(float b) {
  for (int i = 0; i < 32; i++) { const int v = iround(31 * (1 - powf(1 - i / 31.f, b))); swR[i] = __builtin_bswap16((uint16_t)(v << 11)); swB[i] = __builtin_bswap16((uint16_t)v); }
  for (int i = 0; i < 64; i++) { const int v = iround(63 * (1 - powf(1 - i / 63.f, b))); swG[i] = __builtin_bswap16((uint16_t)(v << 5)); }
  lutFor = b;
}
// to the screen's byte order (high byte first), with the brightness curve
static void toPanel(uint16_t *s, float bright) {
  if (bright > 1.001f) {
    if (bright != lutFor) brightLut(bright);
    for (int i = 0; i < W * BH; i++) { const uint16_t v = s[i]; s[i] = swR[v >> 11] | swG[(v >> 5) & 63] | swB[v & 31]; }
  } else {
    uint32_t *w = reinterpret_cast<uint32_t *>(s);
    for (int i = 0; i < W * BH / 2; i++) { const uint32_t v = w[i]; w[i] = ((v & 0x00FF00FFu) << 8) | ((v >> 8) & 0x00FF00FFu); }
  }
}
static void flipStrip(uint16_t *s, bool h, bool v) {
  static uint16_t tmp[W];
  if (h) for (int y = 0; y < BH; y++) { uint16_t *r = s + y * W; for (int a = 0, b = W - 1; a < b; a++, b--) { const uint16_t t = r[a]; r[a] = r[b]; r[b] = t; } }
  if (v) for (int a = 0, b = BH - 1; a < b; a++, b--) { memcpy(tmp, s + a * W, W * 2); memcpy(s + a * W, s + b * W, W * 2); memcpy(s + b * W, tmp, W * 2); }
}

// ---------------- USB test commands ----------------
static void command(char *line) {
  char c = line[0]; char *a = line + 1;
  if (c == 'v') { setVisual = constrain(atoi(a), 0, NVIS - 1); colDirty = true; }
  else if (c == 'f') setFlip = atoi(a) & 3;
  else if (c == 'b') setBright = fmaxf(1, atof(a));
  else if (c == 'd') { deskSec = fmaxf(0, atof(a)); homeCount = fminf(dand::SEEDS, deskSec / dand::SEED_EVERY); blob::setDesk(); }
  else if (c == 'n') { dayNo++; deskSec = homeCount = 0; blob::seedSprouts(); }
  else if (c == 'y') {
    uint8_t d[DAY_BYTES]; size_t n = 0;
    while (*a == ' ') a++;
    for (; n < DAY_BYTES && isxdigit(a[0]) && isxdigit(a[1]); a += 2) { const char h[3] = {a[0], a[1], 0}; d[n++] = (uint8_t)strtoul(h, nullptr, 16); }
    takeDay(d, n, true);
  }
  else if (c == 's') shotWanted = true;
  else if (c == 'p') {
    float v[10] = {0, 0, 0, 0, 0, 0, 1, 1, 0, 0};
    for (int i = 0; i < 10; i++) { while (*a == ' ') a++; if (!*a) break; v[i] = strtof(a, &a); }
    const Posture p = {v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9]};
    portENTER_CRITICAL(&mux); rxPosture = p; rxAt = millis(); rxSerial = true; portEXIT_CRITICAL(&mux);
  }
}
static void serialCommands() {
  static char buf[160]; static int n = 0;
  while (Serial.available()) {
    const char ch = Serial.read();
    if (ch == '\n' || ch == '\r') { if (n) { buf[n] = 0; command(buf); n = 0; } }
    else if (n < (int)sizeof buf - 1) buf[n++] = ch;
  }
}

// ---------------- the visual on screen ----------------
static void enterVisual(int v) {
  if (v == V_BLOB) blob::enter(); else if (v == V_DAND) dand::enter(); else meta::enter(v == V_GRAIN);
}
static void updateVisual(int v, float t, float dt) {
  if (v == V_BLOB) blob::update(t, dt); else if (v == V_DAND) dand::update(t, dt); else meta::update(t, dt);
}
static void drawVisual(int v) {
  memset(fb, 0, W * BH * 2);
  if (v == V_BLOB) blob::drawStrip(); else if (v == V_DAND) dand::drawStrip(); else meta::drawStrip();
}

// ---------------- the day: the app's, or counted here ----------------
static uint16_t dayFrom = 0;              // the app's visual whose day is shown (0: counted here)
static float deskAt = 0, deskRate = 0;    // the app's desk time, and how fast it was going (in between its messages)
static uint32_t deskMs = 0;
static void freshDay() { deskSec = seedsHome = homeCount = 0; ballsToday = 0; dayNo = 1; blob::seedSprouts(); dayFrom = 0; }

static void dayStep(float dt, int vis) {
  uint8_t m[DAY_BYTES]; uint32_t seq, at; bool serial;
  portENTER_CRITICAL(&mux); seq = rxDaySeq; at = rxDayAt; serial = rxDaySerial; memcpy(m, rxDay, DAY_BYTES); portEXIT_CRITICAL(&mux);
  static uint32_t seen = 0;
  const bool live = at && millis() - at < 3000 && (connected || serial);
  if (seq != seen && live && m[1] == vis) {   // a message for the visual on screen
    seen = seq;
    const uint16_t from = m[2] | m[3] << 8;
    float desk, home; memcpy(&desk, m + 6, 4); memcpy(&home, m + 10, 4);
    const bool fresh = from != dayFrom, newDay = m[4] != (uint8_t)dayNo;
    const uint32_t ms = millis();
    deskRate = !fresh && !newDay && ms - deskMs < 2000 && desk >= deskAt ? (desk - deskAt) * 1000.f / max<uint32_t>(1, ms - deskMs) : 0;
    deskAt = deskSec = fmaxf(0, desk); deskMs = ms;
    seedsHome = homeCount = fminf(dand::SEEDS, fmaxf(0, home));
    ballsToday = min<int>(m[5], meta::MAX_PER_DAY); dayNo = m[4];
    if (vis == V_BLOB) blob::setSprouts(m + 14);
    if (fresh) { dayFrom = from; enterVisual(vis); }   // the app's visual is new: shown as it is, at once
    return;
  }
  if (dayFrom && live) { deskSec = deskAt + deskRate * fminf((millis() - deskMs) / 1000.f, 0.4f); return; }   // in between
  if (dayFrom && !connected && !serial) { freshDay(); enterVisual(vis); }   // the app left: a fresh day until it's back
  // counted here (no app, or USB tests), as the app counts it
  const float add = present ? dt * DESK_SPEED : 0;
  deskSec += add; blob::tickDesk(add);
  homeCount = fminf(dand::SEEDS, homeCount + add / dand::SEED_EVERY);
  seedsHome += (homeCount - seedsHome) * (1 - expf(-dt / 3.5f));
  ballsToday = min(meta::MAX_PER_DAY, (int)(deskSec / meta::BALL_SECONDS));
}

void setup() {
  Serial.begin(115200);
  const bool woke = knobWake();
  if (woke) setVisual = keptVisual; else keptLight = 0;   // back from sleep: the visual and backlight it had
  tft.init();
  tft.setRotation(1);   // landscape, 320 wide x 240 high (as esp32/PostureBuddy)
  tft.fillScreen(TFT_BLACK);
  tft.setBrightness(LIGHT[keptLight]);   // the backlight on (PIN_BL; nothing when BL is wired to 3V3)
  knobSetup();
  for (auto &s : strip) s = (uint16_t *)heap_caps_malloc(W * BH * 2, MALLOC_CAP_DMA | MALLOC_CAP_INTERNAL);
  initCommon();
  shot = (uint16_t *)heap_caps_malloc(W * H * 2, MALLOC_CAP_SPIRAM);
  if (!strip[0] || !strip[1] || !gD || !gA || !shot) { for (;;) { Serial.println("not enough memory (is PSRAM enabled? PSRAM=opi)"); delay(1000); } }
  initSplit();
  dand::init(); meta::init(); blob::init();

  BLE.begin("ESP32 Posture LCD");
  BLE.setMTU(185);
  server = BLE.createServer();
  server.onConnect([](BLEServer, const BLEConnInfo &c) { connected = true; Serial.printf("CONNECTED mtu=%u\n", c.getMTU()); });
  server.onDisconnect([](BLEServer s, const BLEConnInfo &, uint8_t reason) { connected = false; Serial.printf("DISCONNECTED 0x%02X\n", reason); s.startAdvertising(); });
  BLEService svc = server.createService(UUID_SERVICE);
  BLECharacteristic st = svc.createCharacteristic(UUID_STATE, BLEProperty::WriteNR | BLEProperty::Write, BLEPermission::WriteOpen);
  st.onWrite(onState);
  BLECharacteristic cf = svc.createCharacteristic(UUID_CONFIG, BLEProperty::Write, BLEPermission::WriteOpen);
  cf.onWrite(onConfig);
  BLECharacteristic dy = svc.createCharacteristic(UUID_DAY, BLEProperty::Write | BLEProperty::WriteNR, BLEPermission::WriteOpen);
  dy.onWrite(onDay);
  statusChr = svc.createCharacteristic(UUID_STATUS, BLEProperty::Read | BLEProperty::Notify, BLEPermission::ReadOpen);
  server.start();
  BLEAdvertising adv = BLE.getAdvertising();
  adv.addServiceUUID(UUID_SERVICE);
  adv.start();
  Serial.println("READY: advertising as \"ESP32 Posture LCD\"");
}

void loop() {
  static uint32_t last = 0, frames = 0, lastStatus = 0, mathUs = 0, drawUs = 0, frameUs = 0;
  static float t = 3;
  static int vis = -1;
  serialCommands();
  knobPoll();
  auto step = [&]() {   // a frame's maths: the posture, the day, the settings, then the visual's own
    const uint32_t a = micros();
    const float dt = last ? fminf(0.1f, (a - last) / 1e6f) : 1 / 30.f;
    last = a; t += dt;
    Posture s; uint32_t at; bool hold;
    portENTER_CRITICAL(&mux); s = rxPosture; at = rxAt; hold = rxSerial; portEXIT_CRITICAL(&mux);
    const bool fresh = at && (hold ? millis() - at < 600000 : connected && millis() - at < 3000);   // no posture for 3 s: nobody in view
    P = s; present = fresh && s.confidence > 0.5f;
    const int want = setVisual;
    if (want != vis || colDirty) { colDirty = false; applyColours(want); }
    if (want != vis) { vis = want; freshDay(); enterVisual(vis); }   // as in the app, a visual starts on a fresh day
    dayStep(dt, vis);
    updateVisual(vis, t, dt);
    mathUs += micros() - a;
  };
  if (!last) step();   // the very first frame
  const uint32_t now = micros();
  const uint8_t flip = setFlip; const float bright = setBright;
  const bool fv = flip == 1 || flip == 3, fh = flip == 2 || flip == 3;
  const char *msg = !connected && !rxSerial ? "Bluetooth: waiting for the app" : nullptr;
  const bool takeShot = shotWanted; shotWanted = false;
  static bool wasBlack[STRIPS];   // per strip of the screen: black when last sent
  static int cur = 0;             // the buffer to draw into: the other one may still be going out
  tft.startWrite();
  for (int b = 0; b < STRIPS; b++) {
    const uint32_t a = micros();
    fb = strip[cur]; by0 = b * BH; by1 = by0 + BH;
    drawVisual(vis);
    const int y = fv ? H - by1 : by0, phys = y / BH;
    const bool noted = msg && y == H - BH;
    bool black = !noted;
    if (black) { const uint32_t *w = reinterpret_cast<const uint32_t *>(fb); for (int i = 0; i < W * BH / 2; i++) if (w[i]) { black = false; break; } }
    if (black && wasBlack[phys] && !takeShot) { drawUs += micros() - a; continue; }   // still black on the screen: nothing to send
    wasBlack[phys] = black;
    flipStrip(fb, fh, fv);
    toPanel(fb, bright);
    if (noted) {   // a small note at the bottom of the screen
      note.setBuffer(fb, W, BH, 16);
      note.setTextColor(0x4208); note.setTextDatum(lgfx::bottom_center);
      note.drawString(msg, W / 2, BH - 4);
    }
    if (takeShot) memcpy(shot + y * W, fb, W * BH * 2);   // the picture as it goes to the screen
    drawUs += micros() - a;
    tft.pushImageDMA(0, y, W, BH, reinterpret_cast<const lgfx::swap565_t *>(fb));   // goes out while the next strip is drawn
    cur ^= 1;
  }
  step();   // the next frame's maths, while the last strip is still going out
  tft.endWrite();
  frameUs += micros() - now; frames++;
  if (takeShot) shotReady = true;

  if (shotReady) {   // the screenshot, over USB
    shotReady = false;
    Serial.printf("SHOT %d %d\n", W, H);
    const uint8_t *p = reinterpret_cast<const uint8_t *>(shot);
    for (size_t o = 0; o < (size_t)W * H * 2; o += 4096) Serial.write(p + o, min((size_t)4096, (size_t)W * H * 2 - o));
    Serial.println();
  }
  if (millis() - lastStatus >= 1000) {   // once a second: the drawing rate, to the app and to USB
    const uint8_t fps = (uint8_t)min<uint32_t>(255, frames);
    Serial.printf("FPS %u | per frame: maths %.1f ms, drawing %.1f ms, whole frame %.1f ms | %s | bluetooth %s, %s | "
                  "day %d (%s): desk %.1f min, %d metaballs, %.1f seeds home\n",
                  fps, mathUs / 1000.f / frames, drawUs / 1000.f / frames, frameUs / 1000.f / frames, VIS_NAMES[vis],
                  connected ? "connected" : "waiting", present ? "someone in view" : "nobody in view",
                  dayNo, dayFrom ? "the app's" : "counted here", deskSec / 60, ballsToday, seedsHome);
    frames = mathUs = drawUs = frameUs = 0; lastStatus = millis();
    uint8_t m[6] = {fps, (uint8_t)(W & 255), (uint8_t)(W >> 8), (uint8_t)(H & 255), (uint8_t)(H >> 8), 1};
    statusChr.setValue(m, sizeof m);
    if (connected) statusChr.notify(m, sizeof m);
  }
}
