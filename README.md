# Posture Buddy

Real-time sitting-posture tracking from a laptop's front webcam (MediaPipe Pose Landmarker, lite by default),
rendered as an animated artifact that mirrors your body: the EMA liquid metaball or dandelion, or a jello blob. The same
picture can stream to a Raspberry Pi's HDMI screen (or a small ESP32-S3 LCD).

![The app running on a test photo, with the jello blob selected](docs/app.jpg)

**Pages** (https://posture-buddy.pages.dev, or locally from `serve.py`):
- `/` (`index.html`): the EMA landing page: the jello blob live, acting out postures, how EMA works in four steps, the
  other visuals (liquid and particle metaball, dandelion) animated the same way, and **Create account** / **Log in**.
  Any address with settings in it (`/?display=pi`, a study-key link) goes on to the app.
- `/start` (`start.html`): where Create account and Log in lead: a click-through preview of the planned product flow
  (log in, sign-up and onboarding, set-up, a session, and the dashboard with home, social and settings; `#dash` opens
  the dashboard). Nothing typed there is saved or sent; there are no accounts yet. The dashboard's **EMA right now** card
  is live, as the app: camera, calibrate, a live session (time, score, next break; not recorded), the character (the
  four visuals) and the EMA device over Bluetooth (Raspberry Pi or ESP32 screen). It shares the app's calibration,
  colours and Pi orientation and brightness saved in the same browser.
- `/app` (`app.html`): the research app below (all visuals, calibration, study sessions, the Pi and ESP32 screens).
- `/chrome` (`chrome.html`): the companion, EMA floating above other windows (Study 2: `/chrome?study=2`).
- `/dashboard` (`dashboard.html`): the study dashboard.

| EMA: Liquid Metaball | EMA: Dandelion | EMA: Jello Blob |
|---|---|---|
| ![EMA liquid metaball in six posture states](docs/ema-liquid-states.jpg) | ![EMA dandelion in six posture states](docs/ema-dandelion-states.jpg) | ![Jello blob in six posture states](docs/blob-states.jpg) |

Each grid shows the same six states: upright, slumped, forward head, leaning right, shoulders shrugged, and poor posture for minutes.

The EMA (Embodied Mindful Aesthetics) visuals are by Jihoon Park, from
[jihoonpark-mde/ema-visualization](https://github.com/jihoonpark-mde/ema-visualization) (private), ported into
`src/ema.js` with their rendering and motion largely as written. Two changes: every visual tracks only the current
day, like the jello blob (daily scores live on the dashboard), and the dandelion was redrawn. There are two metaball
styles, liquid and particle, and the dandelion. The metaballs add one metaball for every 20 minutes at the desk; the
dandelion starts each day with its 180 seeds scattered in the air and brings one home about every 2.7 minutes (all by
8 h). In this app the camera frames the form as it is now, so it fills the screen from the first minute.

## Run

No build step: three.js and MediaPipe load from a CDN. Serve the folder and open it in Chrome:

```bash
python3 serve.py
```

(`serve.py` is `python3 -m http.server 8785` that tells the browser to recheck files on each load, so edits show up.)

Open http://localhost:8785/app.html, press **Start camera**, sit tall, and press **Calibrate**.
Camera frames stay in the browser. The MediaPipe library does send usage metrics to Google (see its README).

Pick a visual from the **Visual** dropdown: **EMA: Jello Blob** (the default, and what every reload starts on),
**EMA: Liquid Metaball**, **EMA: Particle Metaball** or **EMA: Dandelion**; the external screen follows the choice.

When the camera can't read posture reliably (the reading checks, see **Companion** below), nothing is scored and the
score panel says why ("paused · turned away"), but the visual carries on: whatever paused it (reaching or stretching,
turning or looking away, leaning in, standing up, a hand in the way) it holds your last posture with its eyes open,
and fades part way to gray after 5 s. Its "nobody in view" look (asleep, dimmed) comes only when nobody is in the
camera at all for 5 s, gradually over 4 s. The timings are `PAUSE` in `src/main.js`.

**Colours** (under Visual; hidden for the dandelion, which keeps its own colours) sets the colours of the visual on
screen; each visual keeps its own, ↺ resets only those, and they're remembered and sent to the Pi over Bluetooth.
- **Jello blob**: three picks, **Trunk** (slumping shows this colour, leaning back a lighter shade of it), **Head & side**
  (forward head, and a lighter shade for side balance) and **Shoulders**. `src/palette.js` turns them into the seven
  colours the blob uses, copying how today's colours relate to each other, so the default picks (indigo, amber, hot
  pink) give the original look. **Good posture** is automatic (the middle of the widest gap between the picks' hues)
  unless chosen on its strip, which blocks hues within 30° of a pick; poor health is the good-posture colour drained to
  a muddy grey.
- **Liquid and particle metaball**: three colours of their own, **1, 2, 3**, which replace the built-in ones (a bar under
  them shows how they blend). The particle runs 1 → 2 → 3 from one side of the form to the other; the liquid from the
  thin edge (and the faint rim) through the middle to the thick core, with a fourth ink colour blended between middle
  and core. Posture pulls the form toward them (at most 30%): slumping → 1 (leaning back: a lighter shade), shoulders →
  2, forward head → 3 (side balance: a lighter shade). Poor health is always the murky olive. The defaults are the
  built-in colours (particle blue, pink, orange; liquid cyan, blue-violet, red), so they look as before. The colours
  never stand still: the liquid's ink is stirred round, billows and sinks like ink dropped in water, and the particle's
  gradient turns round the form while its colour patches flow.

A colour that is too dark, too light or too grey is gently adjusted, shown by a white dot on the swatch (no text).

URL options: `?visual=ema-liquid|ema-grain|ema-dandelion|blob`, `?model=lite|full|heavy` (lite is the default; heavy is more accurate but slower, and calibration is kept per model), `?hz=15` (inference rate), `?studymin=22` (study session length, shorten for a dry run),
`?src=front-man&autocal=1` (run on a test photo instead of the webcam; `visual`, `src` and `autocal` apply once and are then
cleared from the address bar, so a reload starts on the jello blob with the Webcam source and the camera off),
`?display=pi|esp32`, `?pi=10.12.194.1` (the Pi's address), `?connect=1` (connect to the Pi on load), `?dispfps=30`,
`?mainfps=30` (this window's frame rate while streaming), `?flip=none|v|h|both` (stream orientation), `?zoom=1.5` (a fixed framing for the external screen instead of the automatic one).
`bench.html` benchmarks the three models on the test photos.

## Companion (floating EMA)

https://posture-buddy.pages.dev/chrome (locally `chrome.html`) keeps EMA, the jello blob, in a small window that stays
above every other app while you work (Chrome's Document Picture-in-Picture, Chrome or Edge 116+). Drag it by its title
bar; keep the companion tab open (it runs the camera). **Start camera → Calibrate → Start session**; EMA floats as the
session starts. Without `?study=2`, the researcher also sets the participant ID, Active/Passive and the reminder interval
(15–60 min), and the active floating window shows the posture score.

- **Active:** EMA mirrors posture in real time, but its face, state colour and wilt change only once poor posture
  (score below 75) has lasted 15 s, easing in over 10 s; good posture brings them back within ~3 s (under 10 s of good
  posture pauses the poor-posture timer, 10 s resets it; stretching, reaching, moving and paused readings freeze it).
  A score above 90 for 5 minutes makes it happier (bigger smile, hops, growing until 15 minutes); below 75 for 5
  minutes, distressed (frown, shiver, sweat). **Passive:** EMA is alive but never reacts to posture; everything is
  still measured and recorded.
- **Reading checks (both modes):** when the camera can't read posture reliably (nobody in view, view obstructed, out of
  frame, too close or too far, turned away), nothing is scored or counted. After 2.5 s EMA fades to gray in a neutral
  pose and says why ("Paused. Face Screen"), dims after 5 s when nobody is in view, and asks to recalibrate after 5
  minutes. The rules are in `src/pipeline.js` (`SETTINGS.reading`); recordings made before them re-score unchanged.
- **Movement breaks:** the camera detects them (`src/breaks.js`): out of view, standing, moving, arm or seated
  stretches, or a mix, for about 30 s. Active sessions get reminders at the interval (from the session start or the
  last break), each shown for a minute while EMA circles the window; reminder 2 comes interval ÷ 4 after reminder 1,
  reminder 3 interval ÷ 8 after reminder 2, then the cycle restarts. EMA bobs during a break, then says "Nice break!".
- **Study 2** (`/chrome?study=2`; the team's tests: `/chrome?study=2&test=1`): the server assigns each tester a number at
  their first session (P01, P02…, saved as `s2-P01`; tests: `test1`…), kept in the browser ("I already have a participant
  number" re-enters it). New participants are active; P01–P13, who signed up while the groups alternated, keep theirs
  (odd active, even passive). Breaks every 25 min, no score, and the floating window has
  three buttons (session, recalibrate, camera). Progress toward 2 hours of use (camera on, someone in view) shows on the
  page; at 2 hours, or from 7 December 2026, a pop-up links the questionnaire with the number pre-filled. When it was shown
  and opened is saved in the participant's `study2.json`.
- Each session saves `companion_<date-time>_<mode>.jsonl` to the participant's study files: events (reading pauses,
  breaks, reminders, rewards, calibration, camera) and one row a second (study fields with the reading state, the live
  score, blank while paused, rewards, sustained-poor feedback, breaks), plus a `.summary.json` beside it, rewritten every
  minute. The dashboard's **Companion sessions** section lists every session from these (time in view and paused, mean
  score, share ≥ 90 and < 75, happy and distressed minutes, reminders, breaks, prompted / unprompted, median time from
  reminder to break), and a click shows the score per minute with reminders and breaks marked.
- Testing: `?src=front-man&autocal=1` (test photo), `?save=local` (saves to `data/` via `serve.py`, which also counts
  Study 2 numbers locally), `?rewardmin=0.2&sustainsec=5&intervalmin=1&remindersec=10&breakscale=0.2` (short timings),
  with `test=1`: `?mode=active|passive`.

## Hosted version

https://posture-buddy.pages.dev/app (Cloudflare Pages, free plan) runs the visuals, live posture tracking and study sessions
in Chrome with no setup. Study recordings are saved to Cloudflare (a D1 database, `posture-study`), protected by a
**study key**. The Raspberry Pi screen still needs the local app (`python3 serve.py`), because browsers block an https
page from reaching the Pi's local address; the local app can save study data to Cloudflare too.

**Study storage** (Study panel → **Save to**):
- **Cloudflare** (default): enter the study key once per browser. Works from the hosted site and the local app, so a
  session that drives the Pi screen still lands in the cloud. **Download** saves a participant's files.
- **This Mac (data/)**: only from the local app; files go to `data/<participant>/`.

**Dashboard:** https://posture-buddy.pages.dev/dashboard.html (or **Dashboard ↗** in the Study panel), with the same
study key. It shows every participant: mean posture score in the passive and active sessions side by side, share of time
in poor posture, and each session's score over the 22 minutes with the moments the study model ignored. The data comes
from each participant's `summary.json` and scored CSVs, so it updates as sessions are scored. In a participant's view,
pick any metric (posture score, trunk slump, ear–shoulder–hip, side balance, forward head, shoulders, display health,
head and shoulder tilt), the source (**Held**: what the study model counted; **4 s average**: every moment in view) and
the resolution (5 s, 15 s, 1 min), or tick **All posture dimensions** for a small chart per dimension.

**How data is stored:** one shared D1 database for the whole team, keyed by participant ID (each participant's
`participant.json`, `calibration_session1.json`/`calibration_session2.json`, `session1.jsonl`/`session2.jsonl`, `session1_scored.csv`/`session2_scored.csv`,
`summary.json`). Any researcher's browser with the study key reads and writes the same participants, so participant IDs
must be unique across the team (e.g. a shared ID sheet, or a prefix per researcher).

**Open access (currently on):** `OPEN_ACCESS = "true"` in `wrangler.toml` lets anyone using the site record, see and
change study data without the key. To require the key again, set it to `"false"` and run `./deploy.sh`; the key
already set in Cloudflare then applies.

**Setting the study key** (once, by you; it's never in the code). Choose a long passphrase and run, then type it when asked:

```bash
PATH=/usr/local/opt/node@20/bin:$PATH npx --yes wrangler@3 pages secret put STUDY_KEY --project-name posture-buddy
```

Then run `./deploy.sh` once so the site picks it up. Share the key only with researchers; changing it the same way
locks out old copies.

**Sharing access:** **Copy link with key** (in the Study panel and on the dashboard) copies a link that sets the key in
a colleague's browser when they open it; the key is then removed from the address bar, and it travels after `#`, so it
never reaches the server or its logs. Anyone with the link can record, see and change study data, so share it
privately. Changing the key cancels every link made with the old one.

**Publishing the latest commit:** `./deploy.sh` (uploads committed files only, never `data/`; `./deploy.sh --dev` runs
the same site and API locally with a test database). The API is `functions/api/data/[[path]].js`; the database and
project are in `wrangler.toml`.

## Layout

| file | role |
|---|---|
| `src/pose.js`, `src/pose-worker.js` | PoseLandmarker (VIDEO mode, GPU delegate), run in a worker so it doesn't hold up the page |
| `src/posture.js` | landmarks → frontal features → One Euro filter → calibrated severities |
| `src/pipeline.js` | what the artifact shows: ignores stretching, reaching, quick movement and absences; 4 s held posture; display health |
| `src/study.js` | study sessions: landmark recording, re-scoring recordings against a calibration, CSV and summary output |
| `data/` | study recordings and results, one folder per participant (not in git) |
| `src/visuals.js` | registry of visuals for the **Visual** dropdown; only the selected one is loaded |
| `src/ema.js` | EMA visuals (liquid/particle metaball, dandelion), by Jihoon Park; framed to the form's current size |
| `src/blob.js` | raymarched jello blob (same `setTarget` contract); main view capped at 0.3 MP to keep it fast |
| `src/palette.js` | the **Colours** row's rule: the blob's three picks (and good posture, if chosen) → its seven colours; each metaball's three → its own colours and posture tints |
| `src/display.js` | renders the selected visual's view for an external screen and streams it as JPEG frames: WebSocket to the Pi, or Web Serial to the ESP32 |
| `src/main.js` | camera, calibration, inference timer, UI |
| `serve.py` | local web server that keeps the browser from running stale code, and saves study data to `data/` |
| `functions/api/data/` | the hosted study data API (Cloudflare Pages Function, D1 database), protected by the study key |
| `dashboard.html`, `src/dashboard.js` | study dashboard: every participant's scores, passive vs active, sessions over time |
| `deploy.sh`, `wrangler.toml` | publish to Cloudflare Pages |
| `pi/` | Raspberry Pi screen: `posture_display.py` (receives frames), `posture_ble.py` (Bluetooth link), `screen.html` (full-screen page) and `live.js` (draws the visual on the Pi), `vendor/three/` (three.js for the Pi), `install.sh`, `kiosk.sh`, `fix-usb-net.sh`, `keep-logs.sh` |
| `esp32/PostureBuddy/` | Arduino sketch for the ESP32-S3 + ST7789 LCD |
| `esp32/lcd_test.py` | sends JPEG files to the board and reports frame rate (needs pyserial) |

## Posture study

Each participant does two 22-minute sessions while working on their laptop: one with the artifact **passive** (neutral,
only breathing, blinking and swaying, whatever their posture) and one **active** (mirroring their posture), in
counterbalanced order. Order A is passive → active, order B active → passive; the app suggests A for odd participant
numbers and B for even ones.

**Running a session** (researcher panel, top right):
1. Start the camera. Enter the participant ID (e.g. `P01`), check the order, pick session 1 or 2.
2. Press **Start session**, then **Participant view** to show only the artifact (Esc brings the panel back).
3. The app runs:
   - a 5 s **camera check** ("look at the screen and sit as you normally would"), in every session;
   - **calibration** ("sit tall") at the start of every session, passive and active;
   - the **22-minute timer**. At the end it saves everything and says "Session complete".

   **End early** stops a session and keeps what was recorded.

**What's saved** in `data/<participant>/`:

| File | Contents |
|---|---|
| `session1.jsonl`, `session2.jsonl` | the tracked body landmarks, about 15 per second (no video), plus events: camera check, calibration, timer start and end |
| `calibration_session1.json`, `calibration_session2.json` | the calibration taken at the start of each session |
| `session1_scored.csv`, `session2_scored.csv` | one row per second of the 22 minutes: present, status (held, or why it was ignored), display health, the 4 s average and the held posture's score and metrics |
| `summary.json` | per session: seconds held, seconds ignored by reason, mean held score, seconds in poor posture, mean and final display health, and the camera check's view of the participant |

Scores always come from the recordings, each session re-scored against its own calibration with the same code the live
display uses, as soon as the session ends. **Re-score** redoes a participant after any change to the settings in
`src/pipeline.js`. (Sessions recorded before per-session calibration fall back to the participant's shared
`calibration.json`, or to the other session's calibration; the dashboard shows which calibration each session used.)
Calibrating each session also absorbs small changes in the laptop, chair or screen angle between sessions; the camera
checks in `summary.json` still show if the setup moved.

**What the artifact shows:** the live posture (smoothed only by the One Euro filter), so it responds within seconds; the
blob's slow wellness is a 45 s average of the live score. The metaballs and the dandelion follow posture like the
jello blob's springs, 1.2× slower (moving at once, about half-way in 0.5 s, settled in about 1.1 s; the blob: 0.4 s and
0.9 s). On every visual you can drag to turn the
view, scroll to zoom and right-drag to pan (the external screen keeps the front view).

**The study model** (`SETTINGS` in `src/pipeline.js`) runs alongside and is what the scored CSVs record every second;
it doesn't drive the artifact:
- **Ignored, and 2 s after while settling back:** out of view; stretching (a wrist above the head); reaching (a wrist
  out beyond the shoulders); moving quickly (head or shoulders moving fast, lunging toward or away from the screen).
  Nothing changes while a moment is ignored.
- **Held posture:** once the posture has been steady for 4 s, its 4 s average counts.
- **Poor posture** (held score below 0.85): display health falls linearly over time, faster the worse the posture
  (the worst posture takes it from full to empty in 5 minutes).
- **Good posture:** a quick jump (30% of what's missing, over 2 s), then a slow linear rise, faster the better the
  posture (perfect posture fills it from empty in 3 minutes).
- `PosturePipeline.target()` turns this into a posture × time view (the last poor posture, more strongly the longer
  it's held). It's kept as an option; the artifact uses `liveTarget()`.

The server only accepts data from this machine, and never overwrites a recording or calibration: an earlier file is
kept as `<name>.<time>.bak`.

## Raspberry Pi screen (HDMI)

Two ways to drive the Pi's screen; the computer always does the tracking. Pick one under **Screen**:

- **Raspberry Pi (Bluetooth)** (recommended): no network, no address, nothing to set up on the computer. The app sends
  only the posture (~30 times a second, 20 bytes each) and the screen settings over Bluetooth LE, and the Pi draws the
  visual itself. Works from the hosted site and the local app, in Chrome or Edge on Mac or Windows (Safari and Firefox
  have no Web Bluetooth). The USB-C cable then only powers the Pi (a wall supply works too). See *Bluetooth* below.
- **Raspberry Pi (HDMI)** over the USB-C cable: the computer renders each frame and streams it. Needs the USB network
  link (`10.12.194.1`) and, from the hosted site, Chrome's local network permission.

### Over the USB cable

The Mac still does the tracking and 3D rendering; the Pi only shows the frames, full screen on its HDMI display.
Frames are ~0.5-megapixel JPEGs (~7–9 KB each) sent over a WebSocket; the Pi's Chromium decodes and scales them on its
GPU. The screen page reports its size, so the frames match its shape (544×960 on a portrait 1080×1920 panel).

Every visual frames itself so it fills the screen without being cut off. The EMA visuals frame the form as it is now
(about three-quarters of the screen, easing as it changes; ~29 fps for the liquid metaball on a portrait screen). The
metaballs are drawn 1.7× (liquid) and 1.4× (particle) bigger than that frame would make them, about 0.8 times the
jello blob's size; the frame widens only while metaballs are scattered or drifting in, then settles back. On the
ESP32's own Bluetooth drawing, the metaballs sit in the middle of the screen. The
blob frames itself from its own geometry: up to 2× closer than its LCD framing while compact, widening in the same frame
whenever anything would come within 7.5% of an edge (checked frame by frame through sudden switches between extreme
postures, on the Pi and on the ESP32's 4:3 LCD); `?zoom=1.5` fixes the blob's shot instead.
Nothing needs installing on the Pi beyond Raspberry Pi OS with desktop (the server is standard-library Python).

**One-time setup on the Pi** (Raspberry Pi 5, Raspberry Pi OS Trixie with desktop):

1. Turn on USB gadget mode so the USB-C cable to the Mac also carries a network link. Either tick
   *Enable USB Gadget Mode* in Raspberry Pi Imager 2.0 when writing the card, or on the Pi run:
   ```bash
   sudo apt install rpi-usb-gadget && sudo rpi-usb-gadget on && sudo reboot
   ```
   Plug the Pi's USB-C port into the Mac. The Mac sees a new network adapter, and the Pi is at `10.12.194.1`.
   A Pi 5 powered only by a laptop port may be short of power; a powered USB-C hub between them helps.
2. Copy the `pi/` and `src/` folders to the Pi and run `./install.sh` in `pi/` (no sudo needed). This runs
   `posture_display.py` and `posture_ble.py` as user services, opens the full-screen page when the desktop starts, and
   adds a labwc window rule (in `~/.config/labwc/rc.xml`) that parks and hides the mouse pointer when the page opens.
   The Bluetooth screen draws the app's visuals from `src/` with the copy of three.js in `pi/vendor/` (the Pi often has
   no internet).
   ```bash
   scp -r pi src <user>@10.12.194.1:posture-buddy/ && ssh <user>@10.12.194.1 posture-buddy/pi/install.sh
   ```

**USB network that never runs dry** (run once on the Pi: `sudo bash posture-buddy/pi/fix-usb-net.sh`): out of the box
the Pi hands computers only 12 addresses, each held for an hour, and every replug or restart takes a new one, so after a
dozen moves between laptops no computer gets an address ("no address available" in the Pi's log) and the cable link
looks plugged in but dead. The script widens the pool to 240 addresses with 2-minute leases and clears old leases at
every boot. Leave rpi-usb-gadget's own `rpi-usb-gadget-ics` service on: it is what brings the cable network up at boot.

**Orientation:** projected from above (the screen reflected in glass), the picture is seen mirrored, so the stream is
flipped vertically by default. **Orientation** next to **Screen** offers Normal, Flip vertical, Flip horizontal and
Rotate 180°; the preview shows what's sent, and this window's own view is never flipped. **Brightness** (default 2×)
lifts faint and mid tones on the screen while keeping black black and never clipping white (`?bright=2`).

**Each time:** in the app on the Mac, set **Screen** to *Raspberry Pi (HDMI)*, check the address (`10.12.194.1` over
USB, or the Pi's name or IP on Wi-Fi) and press **Connect**. The status line shows the stream rate and how fast the Pi
draws. While streaming, this window's own view runs at 30 fps so the Pi's stream gets the GPU time.

Measured with a 2018 MacBook Pro (Intel UHD 630 graphics), the blob and the heavy model, streaming over the USB cable
to a Raspberry Pi 5 with a portrait 1080×1920 Waveshare screen: ~28–29 fps received, ~7 KB per frame, and the Pi's page
draws each frame in 3–5 ms.

### Bluetooth

**Each time:** set **Screen** to *Raspberry Pi (Bluetooth)* and press **Connect**; Chrome lists nearby devices: pick
**Posture Buddy** (the first time on a Mac, allow Chrome to use Bluetooth). The status line shows the update rate and how
fast the Pi draws, e.g. "30 updates/s · Pi drawing 25 fps at 224×400". If the link drops (out of range, Pi restarted)
the app reconnects by itself; reloading the page needs Connect again, without the device list.

How it works: `pi/posture_ble.py` (BlueZ over D-Bus) makes the Pi a Bluetooth LE peripheral named "Posture Buddy" and
passes each write to `posture_display.py` (UDP on the Pi), which hands it to the screen page (`/live` WebSocket); the
page loads `pi/live.js` and draws the selected visual with the same framing, orientation and brightness as the stream.
Messages: posture = ten int16 values (20 bytes, fits one default Bluetooth packet), settings = 15 bytes (visual,
orientation, brightness, and the **Colours** of the visual on screen; a Pi with older code reads only the first 4), and the Pi notifies its drawing rate and size once a second. Whichever way sent something
last is what the screen shows, so the USB stream still works alongside.

The Pi 5's GPU can't draw the heavier visuals at full screen size (1080×1920: blob 3 fps, liquid metaball 3), so each is
drawn smaller and scaled up, stepping the size down or up to stay at 25 fps or more. Measured on a Pi 5 with the visual
framed to fill the screen: blob ~25 fps at 224×400, liquid metaball ~26 at 272×480, dandelions ~43 at 544×960. The
first time a visual is shown after an update, the Pi takes up to ~20 s to compile its shaders ("loading…" stays up
meanwhile); Chromium keeps them afterwards.

## ESP32-S3 LCD (alternative)

The computer does all the tracking and 3D rendering; the board only decodes and displays.
Each frame is a ~3–6 KB JPEG sent over the USB cable. On an ESP32-S3 N16R8 + Waveshare 2" ST7789 it runs at
~32 fps for the blob (decode + draw 20–22 ms per frame); the page sends 20 fps. When the stream stops, the last frame stays on screen;
at power-on the screen shows "loading..." until the first frame arrives.

1. Wire the LCD: DIN→GPIO11, CLK→GPIO12, CS→GPIO10, DC→GPIO9, RST→GPIO8, VCC→3V3, GND→GND, BL→3V3.
2. Install the **LovyanGFX** and **JPEGDEC** libraries.
3. Open `esp32/PostureBuddy/PostureBuddy.ino`. Board: *ESP32S3 Dev Module*, USB CDC On Boot: *Enabled*,
   Flash Size: *16MB*, Partition Scheme: *16M Flash (3MB APP/9.9MB FATFS)*, PSRAM: *OPI PSRAM*. Upload.
4. In Chrome or Edge, set **Screen** to *ESP32 LCD*, press **Connect** and pick the "USB JTAG/serial debug unit" port.
   Close the Arduino Serial Monitor first; only one program can hold the port.

Command-line equivalent of step 3:

```bash
arduino-cli compile --upload -p /dev/cu.usbmodem14201 -b "esp32:esp32:esp32s3:CDCOnBoot=cdc,FlashSize=16M,PartitionScheme=app3M_fat9M_16MB,PSRAM=opi" esp32/PostureBuddy
```

The SPI clock is 80 MHz. If the image shows noise or wrong colours, set `SPI_HZ` to 40 MHz in the sketch.
`?display=esp32&dispfps=20` picks it from the URL.

### Over Bluetooth (the board draws)

**ESP32 LCD (Bluetooth)** under **Screen**: no cable for data. As with the Pi over Bluetooth, the app sends only the
posture and the settings (visual, orientation, brightness and the person's colours, already worked out), and the board
draws the visual itself at 320×240: a flat (2D) version of each of the four visuals with the app's motion and colours
(`esp32/PostureLCD`, for the Seeed XIAO ESP32-S3 or the N16R8 board above; both need PSRAM). Its
Bluetooth service is its own, so the board ("ESP32 Posture LCD" in Chrome's list) appears only under this option and the
Pi only under its own. Measured on the N16R8 board (SPI 80 MHz): jello blob 25–39 fps, metaballs 25–57, dandelion 54.
The day on the board is the app's: four times a second the app also sends its visual's day (desk time, the metaballs
born today, the dandelion's seeds home, each sprout's growth and look), so the board shows the same sprouts, seeds and
metaballs as the page. A reload or another visual starts a fresh day on both, as does the Simulator's **Next day**; when
the app disconnects, the board starts a fresh day until it's back.

Flash `esp32/PostureLCD` (wiring for each board and the `arduino-cli` commands are at the top of the sketch; the same
libraries as above), then set **Screen** to *ESP32 LCD (Bluetooth)*, press **Connect** and pick "ESP32 Posture LCD".
Over USB serial it also takes test commands (pick a visual, set a posture or the desk time, start a new day, take a
screenshot) without the app.

## Body → visual

| posture dimension | frontal-camera signal | EMA liquid metaball | EMA dandelion | jello blob |
|---|---|---|---|---|
| Trunk slump / recline (spine ⟂ thighs) | shoulders sink + get nearer the camera | flows down into a puddle | stem bows toward you from low down / bends away | curls into a bean and turns indigo / arches back and turns sky blue (default colours: see **Colours**) |
| Ear–shoulder–hip stack | hips aren't visible, so inferred from head + trunk | metaballs scatter | (combined: the bow and the nod) | (combined) |
| Side balance (weight) | shoulder-line tilt + sideways shift | leans and pours toward the lean | wind pushes the stem toward the lean; the floating seeds drift that way, the wind picking up within about half a second, without ever jumping | jelly pools to one side and tips over, turns lemon |
| Forward head | ear-above-shoulder height ÷ shoulder width shrinks; head grows relative to shoulders; 3D ear-vs-shoulder depth | pinched at the waist | top of the stem curves and the head tips toward you | top lobe swells and droops, turns amber; head roll tilts the face |
| Shoulders protracted / raised | 3D shoulder span narrows; shoulders rise relative to ears | frosted and milky | rolled forward: seeds bundle up; raised: seeds lift off and hover, as if about to fly away | droplets bud off and rise above it, turns pink |
| Sustained posture (45 s average) | — | liquid: the skin ripples and shimmers; particle: fine same-size sand packs along the rim and sprays off it, fading as it drifts out, and keeps breaking up below 30 (both sink and turn murky, never dim) | stem bends a little, green turns olive, seeds dull beige (never dims) | floating and smiling → sinks, sags, goes dull, frowns |
| Time at the desk (not a posture) | someone in view | a new metaball every 20 min (up to 24); starts over each day, like the blob | a seed flies home about every 2.7 min (180 by 8 h); starts over each day | a leaf sprout every 20 min (6 by 2 h), each growing with health, up to 1.5× the blob |

Severities are relative to your calibration, not absolute angles; [docs/METRICS.md](docs/METRICS.md) explains each one.
Thresholds are in `TOLERANCE` in `src/posture.js`.

Test photos in `test-images/` (including the one in the screenshot above) are from Wikimedia Commons;
see [test-images/CREDITS.md](test-images/CREDITS.md).

## README images

`docs/shots.html?visual=ema-liquid`, `?visual=ema-dandelion` and `?visual=blob` draw the state grids. With the server running:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --window-size=1200,680 --virtual-time-budget=30000 --screenshot=blob-states.png "http://localhost:8785/docs/shots.html?visual=blob"
```
