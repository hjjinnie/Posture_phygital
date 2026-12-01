# Implementation prompt: metaball and dandelion response speed, and mouse control (draft for Jihoon's review)

Repo: `Posture_phygital`, branch `ema-companion`. Files: `src/ema.js`, `README.md`. Nothing else should need to change.
This builds on the uncommitted colour work already in the working tree. Keep everything uncommitted.

References:
- The speed simulator at `http://localhost:8786/speed/index.html`. It uses a scratch copy of `ema.js` (`setMotion`) in
  the session scratchpad, which may be cleared; this prompt is the full spec.
- The jello blob (`src/blob.js`) for both the response and the mouse control.

Decisions: A.1 B.1 C.1 (response speed), and the same mouse control as the jello blob.

## 1. Why

User testing: the metaballs and the dandelion feel slow next to the jello blob. Measured from a sudden posture change
(time to start moving / halfway / 90%):

| | starts | halfway | 90% |
|---|---|---|---|
| Jello Blob | 0.13 s | 0.4 s | 0.9 s |
| Metaballs, today | 2.4 s | 6.0 s | 13 s |
| Dandelion, today | 2.2 s | 5.5 s | 11.7 s |

Target: the blob's numbers for all of them. The slow and subtle idea is dropped.

**After testing (Jihoon):** the blob's speed made the forms look jumpy, so posture runs **1.2× slower** than
the blob (`MOTION.pace = 1.2` on every posture glide time; health and presence unchanged): about half-way in 0.5 s and
settled in about 1.1 s.

## 2. Response speed (`src/ema.js`, `MOTION` and `motionTick`)

- **Each channel follows like the blob's springs.** Give every motion key its own glide time, `2 / sqrt(k)` with the
  blob's stiffness `k`. This makes the existing critically damped `glide()` behave exactly like the blob's `Spring`.

  | keys | k (as the blob) | glide time |
  |---|---|---|
  | `trunk`, `recline`, `tilt` | 18 (trunk, lateral) | 0.47 s |
  | `stack` | 20 | 0.45 s |
  | `head`, `roll`, `stilt`, `prot`, `shoulder` | 22 (head, head roll, shoulder tilt, protraction) | 0.43 s |
  | `elevL`, `elevR` | 30 (raised shoulders) | 0.37 s |
  | `wilt`, `deep` | 2 (health) | 1.41 s |
  | `away` | 6 (presence) | 0.82 s |

  Health stays slow anyway, because its input is the pipeline's 45 s average.
- **The metaballs gathering and scattering** (each ball's `b.g`) use the `stack` time divided by the ball's own `rate`,
  as now.
- **Removed (B.1):**
  - the 1.2 s input filter (`inputTau`);
  - the small-change deadband (`deadband`, about 2 score points);
  - the 25 s creep that went with the deadband (`creep`).

  The One Euro filter in the pipeline stays; it's what the blob relies on too.
- **Kept:** `MOTION.calm` (the 0.5–2 multiplier) still scales every glide time. Update the comments, which still say
  "glides there slowly… starts in ≈1.3 s, half way ≈6.5 s, settled ≈18 s".
- **Unchanged (C.1):**
  - the framing eases: metaballs `FIT_OUT` 0.8 s and `FIT_IN` 4 s, dandelion `PFIT_EASE` 3 s;
  - seeds flying home;
  - the core and new metaballs growing;
  - desk time.
- **Unchanged too:** `settleMotion()` (stills jump straight to the scores).

## 3. Mouse control (the same as the jello blob)

The blob uses three.js `OrbitControls` on its main camera. Give the metaballs and the dandelion the same feel by using
the same control.

- **In `EmaVisual`,** create a stand-in `THREE.PerspectiveCamera` and an `OrbitControls` on the visual's on-screen
  canvas.
  - Settings as the blob: `enableDamping = true` (it keeps gliding briefly after you let go), default rotate, zoom and
    pan speeds, and zoom limited to about half to double the starting distance (the blob: 2.5–12 around 5.5).
  - Limit the vertical angle so the view can't flip over the top or go far under the floor: from about 20° below the
    starting angle to about 80° above the ground.
  - Call `controls.update()` once per frame in `render()`, and `controls.dispose()` in `dispose()`.
- **Read the control each frame and apply it to the main view's camera:**
  - azimuth (left-right drag) and elevation (up-down drag) relative to the starting view;
  - zoom, as the ratio of the starting distance to the current distance;
  - pan (right-drag, or two fingers), as an offset of the target.
- **Metaballs** (`draw`, "camera"):
  - Turn `ro` around the target by the drag angles, on top of the slow automatic sway (`camA`).
  - Raise it by the elevation.
  - Multiply `focal` by the zoom ratio, after the automatic framing.
  - Shift both `ro` and `uTa` by the pan.
- **Dandelion** (`makeCamera`):
  - Add the drag azimuth to the swing angle (`swayAt`).
  - Add the drag elevation to `el`, which is 16° now.
  - Multiply `k` by the zoom ratio.
  - Shift the target by the pan.
  - `envelope()` (measured over the swing angles, so the framing never zooms) is unchanged; the person's turn and zoom
    come on top.
- **The slow automatic swing and sway keep running** around wherever the person turned the view.
- **The view stays where it's left,** as on the blob. A reload or switching visuals starts from the front again (a new
  instance).
- **Main view only.** The external screen and the Pi (`renderLcd`, a second model instance) keep the fixed view. Keep the
  orbit state off the shared `view` object, so the LCD instance never sees it.
- **No conflicts:** dragging on the visual must not reach the controls underneath it (the corner card and the right
  panel sit above the stage, as now). The page mustn't scroll on wheel or touch over the stage; `OrbitControls` already
  prevents that.
- **The Pi screen page** loads `ema.js` too. It already maps `three/addons/` (`pi/vendor/three/examples/jsm/`, which has
  `OrbitControls.js`), so the import works there. The Pi has no mouse, so nothing changes on screen.

## 4. README

- "What the artifact shows":
  - Replace "The EMA visuals add their own gentle glide (about half-way in 4 s, settled in about 10 s)" with: all the
    visuals follow posture at the same speed (about half-way in 0.4 s, settled in about 1 s).
  - Add a line: drag to turn the view, scroll to zoom and right-drag to pan, on every visual except on the external
    screen.

## 5. Checks before handing back

- **Step response,** from a sudden jump (Slump, Forward head, Raised):
  - the metaballs and dandelion start within about 0.15 s, are halfway at about 0.4 s and 90% within about 1 s, the
    same as the blob within ±0.05 s;
  - raised shoulders a little quicker;
  - health still slow.
- **Shiver:** with simulated jitter, the metaballs pass through no more wobble than the blob. Then the real check:
  Jihoon's webcam with the live camera, looking for visible shiver at rest on all three visuals. The test photos have
  no jitter, so they can't show it.
- **Mouse:**
  - Drag, scroll and right-drag turn, zoom and pan both metaballs and the dandelion like the blob, and the view glides
    briefly after letting go.
  - The vertical limits hold.
  - The automatic sway and swing continue.
  - The external-screen preview (Pi HDMI and Bluetooth) doesn't move.
  - Switching visuals resets the view.
  - No listeners are left after `dispose()`: switch visuals several times and check that dragging doesn't move an old
    one.
- **Unchanged:** the README state grids (`docs/shots.html`, which uses `settle()`), the companion page, and the Pi page
  (a test copy of `pi/live.js`) load and draw.
- **Finally:** no console errors. Don't start a study session. Don't commit.
