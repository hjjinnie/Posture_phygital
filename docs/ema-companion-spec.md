# EMA visuals on the companion page — draft spec

Status: **draft for discussion** (Jihoon Park, 2026-11-25). Nothing is built yet; the questions at the end decide the design.
Preview: [companion_preview.png](companion_preview.png) (rendered by [companion_preview.html](companion_preview.html)).

## Goal

The companion page (`chrome.html`, `/chrome`) is the base for the study: a small always-on-top window (170 × 210) with the
jello blob, the live score, rewards for a long-held posture and movement-break reminders. Add the two EMA visuals as
options there, next to the blob:

1. **Liquid metaball** (from `src/ema.js`, surface `liquid`)
2. **Posture dandelion** (surface `dandelion`, and possibly `branching`; see question 1)

The blob stays the default, and nothing about a blob session changes.

## What exists today

| Part of the app | Jello blob | EMA liquid / dandelion |
|---|---|---|
| Main app (`index.html`) visual menu | Yes | Yes (all four) |
| Pi screen (`pi/live.js`) | Yes | Yes (all four) |
| Companion page (`/chrome`) | **Only option** | No |

The companion page creates the blob directly (`new JelloBlob(...)` in `src/companion.js`) and drives it with four things.
Only the first works for EMA as is:

| Companion page drives | Blob | EMA today |
|---|---|---|
| Live posture → shape (`setTarget`) | Yes | Yes (same interface) |
| Rewards: joy / distress 0…1 (`setMood`) | Smile, hops, leaf sprouts / frown, shiver, sweat | **Missing** |
| Movement break: "Time to move!" | The blob travels in a circle (the page moves the blob's camera) | **Missing** (EMA frames itself) |
| Passive sessions: alive, doesn't react | Fixed neutral posture | Works (fixed upright), but see question 4 |

## What the preview shows (actual window size)

- **Liquid, upright:** reads well, and fills the window.
- **Liquid, slumped:** the liquid flows into a small puddle and almost disappears at this size. The form should keep a
  minimum on-screen size, or the window looks empty while the user slumps.
- **Dandelion:** the lines are thin and faint at 170 px, and branching is sparse an hour into a session. The window needs
  thicker lines and brighter seeds.
- **Background:** EMA draws on black and the card is `#101418`. Use black for the whole card with an EMA visual.

## Proposal

### 1. Choosing the visual

- New **Visual** menu on the companion control page, beside Active / Passive: *Jello blob* (default), *Liquid metaball*,
  *Dandelion*. Locked while a session runs, like the mode.
- Also `?visual=ema-liquid` / `ema-dandelion` in the URL, so a study link can set it.
- Recorded in the session header (`visual`) and in the file name (`companion_<time>_<mode>_<visual>.jsonl`), so the
  dashboard can tell sessions apart.

### 2. Rewards (joy and distress)

The companion page already computes `joy` and `distress` (0 until a posture has lasted 5 min, strongest at 15 min).
EMA gets a `setMood(joy, distress)` like the blob. EMA's own rules apply: slow and subtle, nothing that shivers or
flickers, and no clash with what a posture parameter already shows (frost = shoulders on the liquid; seeds drifting
away = ear–shoulder–hip stack on the dandelion).

| | Joy (good posture held) | Distress (poor posture held) |
|---|---|---|
| **Liquid** | The studio light brightens, the iridescence rim gets richer, and a few small bubbles rise slowly inside | The light dims and the liquid turns grey; a heavy drop slowly gathers and falls from the bottom (the blob's sweat drop) |
| **Dandelion** | The seed tips glow brighter, and a few seeds lift, float up and come back | The glow fades and the stem greys; a few seeds slowly fall to the ground and come back when distress ends |

Both scale with the level (0.35 at 5 min → 1 at 15 min) and fade out over a few seconds when the run ends.

### 3. Movement break

The blob circles around the window. Two options for EMA:

- **A. Same as the blob:** the form slowly circles. The cue is the same across visuals, which is cleaner for the study.
- **B. Breathing (recommended for EMA):** the form slowly swells and settles (4 s in, 6 s out) while asking, and keeps the
  rhythm through the 30 s countdown as a guided breath. It fits the mindful framing better, but the cue differs from the blob's.

The prompt and buttons under the visual stay the same in either case.

### 4. Desk time

EMA grows one unit (metaball / seed cluster) every 20 minutes at the desk. Today `src/ema.js` starts fresh on every page
load, so a 1–2 hour study session shows 1 to 6 units, and nothing carries over to the next session. See question 5.

### 5. Window fit

- Card background black for EMA.
- Liquid: a minimum framed size, so the slumped puddle still fills part of the window.
- Dandelion: line width and seed size scaled up for small windows (from the stage size, so the main app and Pi don't change).

## Files the change would touch

| File | Change |
|---|---|
| `src/companion.js` | Build the chosen visual through `VISUALS` instead of `new JelloBlob`; the break cue goes through the visual |
| `src/ema.js` | `setMood(joy, distress)`, a break cue, small-window fit; no change to the existing mappings |
| `chrome.html` | The Visual menu |
| `src/study.js` / dashboard | The `visual` field, if needed for the summary |
| `README.md` | Companion page section |

The Pi and the main app are untouched. The change goes to Lisa's repository as a pull request from
`jihoonpark-mde/Posture_phygital`, branch `ema-companion`; Lisa merges and deploys when it suits the study schedule.

## Open questions

1. **Which dandelion?** Single only, or both single and branching? (Recommended: single only. Branching is sparse in a
   short session and too fine at 170 px.)
2. **Reward looks:** are the joy and distress ideas in section 2 the right direction for each visual?
3. **Break cue:** A (circle, same as the blob) or B (breathing)?
4. **Passive sessions:** should EMA still grow with desk time while it doesn't react to posture? (Recommended: yes. It's
   "alive but not reacting", as with the blob.)
5. **Desk time across sessions:** start fresh every session, or keep each participant's growth across sessions and days
   (the full EMA time model, stored per participant)?
6. **Study design:** is the visual a new study condition (each participant sees one visual), or an option for later,
   after the blob study? This decides how much logging and dashboard work is needed.
