# Implementation prompt: right column, Simulator toggle, health pause (draft for Jihoon's review)

Repo: `Posture_phygital`, branch `ema-companion`. Files: `index.html`, `src/main.js`, `src/pipeline.js`.
Keep everything uncommitted. Never press "Start session" while testing. Reference picture: `docs/right_column_mockup.png`.

## 1. Right column order (top to bottom)

1. **Real-time score block** (`#scoreBlock`): Simulator switch, score and health, status line, the five scores, model line.
   While the Simulator is on, the simulator controls (section 4) sit inside this block too.
2. Divider (1 px `var(--line)`).
3. **Study**: the whole current Study box inside a `<details>`, **closed on every load**. Its header shows a one-line
   status on the right: "not running", or e.g. "P03 · session 2 running". The contents don't change (study design comes later).
4. Divider.
5. **Hardware test** (Screen, Pi address, Orientation, Brightness, Connect, preview): always open, as now.

Remove the old "Manual" and "Simulator" dropdowns; their jobs move into the score block.

## 2. Score block

- **Simulator switch**: small toggle labelled "Simulator", top right of the block, above "health (slow)".
- **Score row**: "posture now" big number (left) and "health (slow)" (right), as now.
- **Status line** (`#holdStatus`): unchanged with the camera; "simulator · drag the sliders" while simulating.
- **Five scores, in this order**: Trunk slump, Forward head, Ear–shoulder–hip, Side balance, Shoulders.
  - **Shoulders** is a cluster: the label "Shoulders" lines up on the left with the other four, with its score on the
    right; under it, indented with a thin guide line, two sub-rows: **rolled forward** and **raised**.
    The Shoulders score is the larger of the two (as the real score already works).
- **Number on the right of each row**: the score, 100 = as calibrated (today it shows the severity; switch it so it reads
  like the big number), with the direction where it applies: Trunk "back" / "fwd", Side "L" / "R".
- **Bar style (same with the camera and in the Simulator):**
  - White track.
  - Two-way rows (Trunk slump, Side balance) have a middle tick and fill **from the middle** toward the value:
    lean back = sky blue `#6fb7f0`, slump forward = violet `#9a7cf0`, left = teal `#3fc1b0`, right = coral `#ff8a65`.
  - One-way rows (Forward head, Ear–shoulder–hip, rolled forward, raised) fill from the left in grey-blue `#9fb0bf`.
  - The big number keeps its green / amber / red colouring.

## 3. Simulator switched on

- **The bars become sliders** (draggable handle on the same track), except **Ear–shoulder–hip**: it stays a plain bar,
  slightly darker, with a small "auto" tag, and moves by itself (= min(1, 0.5·|trunk| + 0.7·head)).
- **Two-way sliders rest in the middle** (= calibrated posture) and fill outward in their direction colour.
- **Extras (not scored)**: under the five, dimmed (about 55 % opacity) with a dashed line above: Head tilt (±35°) and
  Shoulder tilt (±20°), both two-way. They move the jello blob and the metaballs; they don't change any score, and the
  dandelion ignores them.
- **Reset to calibrated** button: every slider back to the middle / zero.
- **Sliders remember** their positions when the Simulator is turned off and on again (until Reset or reload).
- **Mapping to what the visuals use**: trunk = Trunk slump (signed), head = Forward head, lateral = Side balance (signed),
  protraction = rolled forward, elevL = elevR = raised, headRoll = Head tilt, shoulderTilt = Shoulder tilt.
  Score = `simScore()` as now; health = `sim.health` as now.
- **Simulator controls**, inside the score block under Reset (all inside the amber border):
  1. **Tracker line** (boxed): day and time · desk time today · what this visual has grown
     (metaballs: "7 metaballs today · core from earlier days 12 metaballs"; dandelion: "seeds home 31 / 48";
     jello blob: "3 sprouts"). Score and health are left out (they repeat the numbers above).
  2. **Speed** select (**default 1×** when switched on) and the **in view** checkbox. Hovering "in view" shows a floating
     bubble: "Pretends someone is sitting at the desk. Untick it to simulate stepping away: desk time stops (no new
     metaballs, sprouts or dandelion growth) and the visual shows its 'away' state."
  3. Buttons **+20 min**, **Next day**, **Reset day** (the old "Reset", renamed).
- **Amber borders** (`#b8913a`):
  - Around the whole score block including the simulator controls (2 px, rounded).
  - Around the 3D view (`#stage`): a 3 px inset border with a small "SIMULATOR" tag at the top right. It sits above the
    visual's canvases but below the corner card and the banner, and ignores clicks.
  - **Participant view**: the stage border and tag are hidden; the Simulator keeps driving the visual.
- **Switching off** removes both borders, hides the simulator controls, and returns to the camera data.
- **During a study session**: no change for now (to be decided with the study design).

## 4. Health while nobody is in view

- **Paused label**: while no one is in view (camera on but nobody seen; or the Simulator with "in view" unticked),
  the health number dims and shows "paused" under it. Same height, so nothing moves.
- **No jump on return** (`src/pipeline.js`, `liveHealth`): when the person comes back, health continues from where it
  froze and slides gradually again. The time away is ignored (only the gap since the last frame, capped at 0.5 s, counts).
  This also applies to the companion page, which uses the same pipeline. The study's own health measure and the
  recorded data are unchanged.

## 5. Layout stability

Keep the fixed heights from the earlier jump fix (rows 18 px, value column 64 px, one-line status, two-line footer).
Switching between camera and Simulator, or between seen and away, must not make anything below jump.

## 6. Checks before handing back

- `?visual=ema-dandelion`, the jello blob and `ema-liquid`: each slider moves the visual in the expected direction;
  Extras move the blob and liquid, not the dandelion.
- Two-way fills start at the middle and use the right colours; Shoulders score = larger of its two sub-rows.
- Amber borders on/off, the "in view" bubble, Speed default 1×, Reset to calibrated, sliders remembered.
- Study dropdown closed on load with the status line; hardware section unchanged.
- Participant view: no stage border; panel hidden as before.
- Health: dims with "paused" when away and doesn't jump on return (test with a test photo, then switch Source).
- No console errors. Don't start a study session. Don't commit.
