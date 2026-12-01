# Posture Buddy: handoff for Claude Code (Nov 28, 2026)

Continue from here in Claude Code. This was written at the end of a long Cowork session with Jihoon. Read it fully before touching code.

---

## 1. Ground rules (from Jihoon and the project)

- **Repo:** Jihoon's fork `jihoonpark-mde/Posture_phygital`, branch **`ema-companion`**. Remotes: `origin` = fork, `upstream` = Lisa Han's `hjjinnie/Posture_phygital`.
- **Never push to Lisa's main.** It is live for the study. Work in the fork, then open a PR for Lisa to review.
- **Commit or push only when Jihoon asks.** Everything below is currently **uncommitted**.
- **Study data is real.** The local app saves to the real Cloudflare study data (14 participants). **Don't press "Start session" while testing** unless "Save to" is changed to "This Mac".
- **Look and feel:** visuals stay subtle and slow, never shivering.
- **Workflow Jihoon likes:**
  1. Ask clarifying questions first.
  2. Show a preview (rendered images in the Google Doc, or a short video for motion).
  3. Change the code only after he approves ("put into the code" / "go ahead").
  4. For big UI changes, he wants a written prompt or spec to approve first.
- **Language:** Jihoon writes in English (sometimes Korean). Reply in plain, non-technical language and keep it concise.

## 2. Running and testing

- Local folder (Google Drive synced): `~/Library/CloudStorage/GoogleDrive-jihoon_park@mde.harvard.edu/My Drive/2026 Fall/Design Engineering Studio/Project 3/Posture_phygital`
- Start the server, and keep that terminal open while viewing the app:
  ```
  cd ~/"Library/CloudStorage/GoogleDrive-jihoon_park@mde.harvard.edu/My Drive/2026 Fall/Design Engineering Studio/Project 3/Posture_phygital" && python3 serve.py
  ```
  Then open http://localhost:8785 in Chrome.
- Useful URL params:
  - `?visual=ema-dandelion` (also `ema-liquid`, `ema-grain`, `ema-branching`, jello blob is the default)
  - `?src=front-man` / `front-hunched` / `front-headdown` (test photos, no camera needed)
  - `&autocal` (calibrate on load)
  - `?model=heavy|full|lite`
- `window.app` exposes these for testing from the console:
  - `app.setSource(name)`, `app.calibrate()`, `app.stopSource()`
  - `app.visual` (the live visual; `app.visual.ema.S` is the desk/seed state)
- Manual/Simulator panels: open them and drag sliders to drive the visual without a camera.

## 3. Uncommitted changes (vs. `779401d`)

Modified: `README.md`, `index.html`, `pi/live.js`, `src/blob.js`, `src/companion.js`, `src/display.js`, `src/ema.js`, `src/main.js`, `src/visuals.js`.
Untracked: `docs/companion_preview.html`, `docs/companion_preview.png`, `docs/ema-companion-spec.md`.
Diff: 9 files, about 793 insertions and 174 deletions.

Hash prefixes (sha256) at handoff: `src/ema.js` 2c2fafdb08bdafd5, `index.html` 708fe29df910dbd3, `src/main.js` d4c67017aca212e2.

## 4. What was done this session (Nov 25–28)

### Metaballs (`src/ema.js`, liquid + particle "grain")

- **Forward head** pinches the waist into an hourglass. **Ear–shoulder–hip** combines a stretch and a pinch.
- **Volume:** stays constant. Droplets grow from zero size, and the blend radius scales with size, so there are no size jumps. The pinch lengthens the form instead of widening it.
- **Framing:** framed from an envelope of all poses (`frameEnvelope`, `POSES`, `shapeBounds`), so the whole shape always stays on screen.
- **Motion:** calmer (`MOTION.metaball` 5.6).
- **Liquid:** an "ink dropped in water" look (`inkField`, `inkColour`), transparent, with a cyan halo.
- **Particle:** a soft, blurred volumetric glow (`shadeGrainVolume`) instead of dithering.
- **Resolution:** higher (metaballs up to 2.4 MP with adaptive scale `#adaptRes`, DPR cap 2).

### Jello blob (`src/blob.js`)

- Sprouts on the head are a **desk-time barometer**: one sprout per 20 min at the desk, up to 6, and they keep growing until 8 h. They are no longer tied to joy or good posture.

### UI (`index.html`, `src/main.js`)

- **Corner card (`#controls`), top-left of the visual:**
  - Start camera and Calibrate buttons.
  - Source, Model and Visual menus.
  - A status line (`#camMsg`).
  - A small mirrored **viewfinder** (`#viewfinder`), shown only while a source runs and shaped like that source.
  - Hidden in participant view.
- **Start camera toggles.** It shows red "Stop camera" while on (`setCamButton`, `stopSource`). Stopping eases the visual back to its default (neutral target, confidence 0). It refuses to stop during a study session.
- **Calibrate button shows progress** (`calButton`, `calProgress`):
  1. Amber "Sit tall… 3/2/1" (webcam only).
  2. "Hold still…" with a left-to-right amber fill.
  3. Green "Calibrated ✓" for 2.5 s, or "Try again" on failure.
  - The button is locked while running, and resets if the camera stops.
- **Banner (`#banner`):**
  - Now `z-index: 6`. The EMA canvases (absolute, later in the DOM) used to hide it.
  - Centred in the space right of the corner card.
  - Full-centred in participant view.
- **"Posture now" section has fixed heights.** The `.metric` row is 18 px, the value column is 64 px with nowrap, `#score` and `#health` have fixed line heights, `#holdStatus` is one line, `#foot` is two lines, and both use `flex-shrink: 0`. The live bars no longer make the panel jump.
- **Simulator panel `<details id="sim">`** (added Nov 25):
  - Speed select (1× to 3600×) and an "in view" checkbox.
  - Buttons: +20 min, Next day, Reset.
  - A status line.
  - 8 raw posture sliders (`simSliders`). Health is computed as a 45 s average of `simScore` in simulated time.
  - Mutually exclusive with Manual.

### Dandelion: only the SINGLE dandelion matters now

Branching is set aside, and its code is untouched apart from the shared framing.

- **Lean back:**
  - The trunk score splits by direction for the single dandelion (`rawDev`: `trunk` when `rTrunk >= 0`, `recline` when < 0).
  - Leaning back gives a gentle 40° arc back (`BACK_DIR` = −`DROOP_DIR`) with no hook, and the head tilts up 35°.
  - Slumping still hooks forward.
- **Colours** (Moss colours from Jihoon's `ema-visualization` repo, swapped):
  - Stem green `#1fa36a` (`colA`), seeds whitish-yellow `#e9ffb8` (`colB`), `view.mode = 2`.
  - Each seed tip has a glow sprite (`BUDS()`, `tips`, `budSprite`).
  - Seed lines are brighter, and the head glow uses the seed colour.
- **Framing fix ("glitching"):**
  - The camera no longer re-fits every frame. It frames an **envelope** of every posture at full strength (`ENV_POSES`, `envelope()`, measured with `measuring = true`, cached per growth `U`, 6% pad).
  - The stem's foot stays put and the scale never changes with posture; only desk growth re-frames, slowly (`PFIT 0.92`, `PFIT_EASE 3`).
  - The dandelion glide slowed to `MOTION.dandelion = 5.0`.
- **Size:**
  - `PLANT_SCALE = 1.25`, zoomed about the stem's foot.
  - Clamped so the envelope never leaves the screen (2% margin). In practice it ends up about 1.18× because of the floating seeds.
- **"Turning back time" (latest, approved):**
  - Constants: `SEEDS = 48`, `SEED_RETURN_S = 30`, `SEED_LEAVE_S = 90`, `GOOD_DEV = 0.15`, `POOR_DEV = 0.4`.
  - Each workday starts with every seed **floating in the air** around a bare head (`S.home = 0`, reset in `closeDay`).
  - **Good posture over time** (worst of the 5 scores ≥ 81) brings one seed home per 30 s. **Poor posture** (any score ≤ 66) sends one away per 90 s. Nothing changes while away.
  - This runs in `tickSim`, so the Simulator speed applies.
  - `S.homeShown` eases toward `S.home` (τ 3.5 s). A returning seed arcs upwind back onto the head, turning as it comes (`returnGlobe`, `WIND`).
  - The seed count is fixed (desk time only grows the stem and head). There is no weekly blow-away for single, and no live "stack drift" for single.
  - The Simulator status shows "seeds home N / 48".
  - **Not persisted:** a reload starts the day over. Jihoon may want this saved later.

## 5. Google Doc state ("Visualization Summary")

- Doc: https://docs.google.com/document/d/1fu98bQ0RMiwKs3n5ssw-sMNWXlDBaVaxbEK3AteZqSo/edit
- **Table 1, "All three visuals side by side":** jello blob, liquid and particle metaballs. Pictures are from Nov 26.
- **Table 2, "Jello blob vs the dandelion":**
  - Columns: Feature | Jello blob | What the blob does | Dandelion | What the dandelion does. The Branching column was removed.
  - Dandelion pictures show a full head (48 seeds home) with current code.
- **"Turning back time" section** under table 2: explanation, a 5-frame strip, and a link to a preview video on Drive ("Dandelion - turning back time (preview).mp4", id `1ubPb36bElyO-t0qqyNPvcJbtJY-p-T97`).
- **Temporary Drive upload folders** (Jihoon hasn't said whether to trash them yet; ask first):
  - "Posture Buddy doc images (temp)"
  - "Dandelion colour (temp)"
  - "Dandelion framing (temp)"
  - "Dandelion turning back (temp)"
  - Loose files: `dandelion_leanback_proposed.png`, `head_liquid_pinch.png`, `head_particle_pinch.png`, `esh_liquid_stretch_pinch.png`, `esh_particle_stretch_pinch.png`, `jello_desk_sprouts_2h.png`
  - **Keep the preview video**, because the doc links to it.

## 6. OPEN TASK: merge the Manual and Simulator panels (not started in code)

### Jihoon's six requirements (his words, lightly cleaned)

1. Place the Manual tab and Simulator tab **right under the real-time score section**.
2. Add a **horizontal line** as a visual divider.
3. **Merge the parameters** of the two tabs, because some parameters in each tab are redundant.
4. When the Simulator tab is clicked, open the dropdown and draw a **boundary line in a different colour around the edges of the 3D view**, so it is clear the manually tuned parameters are driving the visual.
5. In the dropdown, the two big sub-groups are **Speed** and **Parameters**. To avoid confusion, the **parameter controls must be the same five as the real-time scores**: Trunk slump, Ear–shoulder–hip, Side balance, Forward head, Shoulders.
6. While the 3D view has that coloured boundary, the **"posture now" part of the right column gets the same boundary**, because its numbers then come from the simulator sliders.

### Current code structure (for reference)

- `index.html`: the order in `#panel` is Study box, score row (`#score`, `#health`), `#holdStatus`, `#metrics` (5 bars), `#foot`, `.lcd` (external screen), then `<details id="manual">` (`#sliders`) and `<details id="sim">` (speed, in view, buttons, `#simStatus`, `#simSliders`).
- `src/main.js`:
  - `SLIDERS` = trunk, lateral, head, headRoll, shoulderTilt, protraction, elevL, elevR, wellbeing.
  - `manual` object; `manualOn()`.
  - `sim` object; `simOn()`; `simScore()` (posture.js weights: 0.25·|trunk| + 0.15·stack + 0.2·|lateral| + 0.25·head + 0.15·shoulders, where stack = min(1, 0.5·|trunk| + 0.7·head) and shoulders = max(protraction, (elevL+elevR)/2)).
  - `simTarget()`, `simTick()`, `updateTarget()` (priority: sim, then manual, then passive study, then live pipeline).
  - `renderMetrics()` reads the live pipeline (`app.pipeline.live`).
  - `METRICS` notes: trunk "back" when < −0.05; lateral "L"/"R"; shoulders "fwd"/"up".

### Decisions still needed from Jihoon

He asked for plain-language explanations. These are the questions as last put to him, with my recommendations:

- **A. Ear–shoulder–hip slider.** The app calculates it from trunk and forward head; it isn't measured on its own. *Recommended:* read-only, so it moves by itself when Trunk slump or Forward head changes. Alternatives: dragging it moves trunk and head together (0.5 / 0.7 ratio); or independent (only the score and the dandelion react, while the jello blob and metaballs ignore it).
- **B. Shoulders slider.** The score combines shoulders rolled forward and shoulders raised (left/right). *Recommended:* controls rolled forward only. Alternatives: raises both equally; or a slider plus a forward/raised switch.
- **C. One tab or two.** *Recommended:* one "Simulator" tab with Speed and Parameters groups, Speed defaulting to **1×** so it doubles as plain manual tuning (the Manual tab goes away). Alternative: keep two tabs that share the same five sliders.
- **D. Boundary colour.** *Recommended:* amber (the same as the Calibrate fill, about `#b8913a` / `#8a6d24`). Alternatives: magenta or cyan.
- **Also confirm:**
  - Head tilt and shoulder tilt aren't in the five scores. Drop their sliders, or keep a small "Extras (not scored)" group? They affect the jello blob and metaballs.
  - Health has no slider; it keeps following posture over time.
  - Trunk slump and Side balance sliders are **signed** (lean back ↔ slump, left ↔ right).
  - The "in view" checkbox stays under Speed.

Jihoon was about to reply "go with your suggestions" or name the letters he wants changed. **Ask him again before coding.**

### Draft implementation prompt (finish it once the decisions are in, show it to Jihoon for approval, then code)

> In `index.html` / `src/main.js` of Posture Buddy (branch `ema-companion`, uncommitted, don't commit):
>
> 1. **Panel layout:** move the Simulator dropdown directly under the "posture now" block (after `#foot`, before the external-screen `.lcd` block), with a 1 px `var(--line)` horizontal divider above it (and below it, before `.lcd`). Remove the Manual dropdown; fold its role into the Simulator [decision C].
> 2. **Simulator dropdown contents, two labelled sub-groups:**
>    - **Speed:** speed select (default 1×), "someone in view" checkbox, +20 min / Next day / Reset buttons, status line.
>    - **Parameters:** exactly five rows, named and ordered like the five score bars:
>      - Trunk slump: −1 lean back … +1 slump (signed).
>      - Ear–shoulder–hip: [decision A].
>      - Side balance: −1 left … +1 right (signed).
>      - Forward head: 0…1.
>      - Shoulders: 0…1 [decision B].
>      - [Optional: "Extras (not scored)": head tilt, shoulder tilt.]
>
>      Map these to the 8 raw targets the visuals use (trunk, lateral, head, protraction, elevL, elevR, headRoll = 0, shoulderTilt = 0). Health keeps following `simScore` over time.
> 3. **While the Simulator is open:**
>    - **Visual frame:** draw a [decision D] 2–3 px inset boundary around the 3D view (`#stage`), e.g. a `body.sim-on #stage::after` overlay with `pointer-events: none` and a small "Simulator" tag. Make sure it sits above the EMA canvases (z-index) but below the corner card and banner.
>    - **Score panel frame:** draw the same boundary around the "posture now" block (score row + holdStatus + metrics + foot; wrap them in one container).
>    - **Score panel content:** fill that block from the sliders instead of the camera pipeline. Bars = the five slider severities (with the same "back" / "L" / "R" / "fwd" / "up" notes), big number = `simScore`, health = `sim.health`, the holdStatus line says "simulator".
>    - **Closing:** removes both boundaries and returns to live data.
> 4. **Heights:** keep the fixed heights from the earlier jump fix, so nothing moves when the panel switches between live and simulated data.
> 5. **Checks:** test with `?visual=ema-dandelion`, the jello blob and `ema-liquid`. Check the boundaries in normal and participant view (participant view hides the panel; the stage boundary should probably also hide there). Check the visual still responds to each slider. Don't start a study session.

## 7. Other loose ends

- When Jihoon asks: commit to `ema-companion` with a clear message, push to the fork, and open a PR to `hjjinnie/Posture_phygital`. Lisa reviews it.
- Seeds-home persistence across reloads (not requested yet; offer it).
- The doc's jello and metaball pictures are from Nov 26. The metaballs haven't changed since, but re-render them if visuals change.
- Earlier spec questions in `docs/ema-companion-spec.md` (companion page) are still open. Decided so far: the single dandelion is the one to develop.
