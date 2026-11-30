# Implementation prompt: metaball colours (draft for Jihoon's review)

Repo: `Posture_phygital`, branch `ema-companion`. Files: `src/palette.js`, `src/ema.js`, `src/visuals.js`, `src/main.js`,
`index.html`, `src/display.js`, `pi/live.js`, `README.md`.
This builds on the uncommitted Colours work already in the working tree: the Colours row, `src/palette.js`, the
15-byte Bluetooth settings, the renamed Visual menu, and the jello blob on every reload. Keep everything uncommitted.
Reference: the simulator at `http://localhost:8786/meta/index.html`. It uses scratch copies of `ema.js` and `palette.js`
in the session scratchpad (`sandprev/meta/`), which may be cleared; this prompt is the full spec.

Decisions: A.1 B.1 C.1 D.1 E.1 F.1 G.1.

## 1. What changes for the person

- **Each metaball gets three colours of its own** (A.1), which replace its built-in colours. They show all the time, not
  only when posture drifts. The liquid and the particle keep **separate** sets (B.1). Each starts from its built-in
  colours, so nothing looks different until the person picks.

  | | Colour 1 | Colour 2 | Colour 3 |
  |---|---|---|---|
  | Particle (one side → the other) | side `#294dff` | middle `#ff5c9e` | other side `#ff9e2e` |
  | Liquid (thin edge → thick core) | edge `#0dd9ff` | middle `#5938ff` | core `#ff1f0f` |

- **Posture tints come from the same three** (C.1). They are still blended by strength, at most 30% of the form, as now.
  - Slump forward → colour 1; lean back → a lighter shade of 1.
  - Forward head → colour 3; side balance → a lighter shade of 3.
  - Shoulders (rolled forward or raised) → colour 2.
- **Poor health is always today's murky olive `#7d735e`** (E.1), whatever the colours.
- **Unchanged:**
  - the milky white of tense shoulders;
  - dimming to half when nobody is in view;
  - the jello blob (its four swatches and its colours);
  - the dandelion (no Colours row);
  - the companion page (default colours).

## 2. Corner card (`index.html`, `src/main.js`, `src/visuals.js`)

- **The Colours row depends on the visual on screen.** The "Colours" label and ↺ stay on one line, as now.
  - Jello Blob: the four swatches, unchanged.
  - Liquid or Particle: **three equal swatches labelled 1, 2, 3** across the card's full width (G.1). Under them is a
    **blend bar** (full width, 8 px high, rounded) that draws in JS exactly the blend the shader makes (section 4):
    - particle: `mix(mix(c1, c2, ss(-0.15, 0.7, t)), c3, ss(0.3, 1.15, t))`;
    - liquid: edge → middle `ss(0, 0.4, t)`, → blend `ss(0.35, 0.7, t)`, → core `ss(0.65, 1, t)`.
  - Dandelion: row hidden, as now.
- **Pickers only** (F.1), with the same white dot on a gently adjusted swatch. Neither metaball shows notes or warnings
  underneath (Jihoon, after testing): only the white dot.
- **Tooltips:**
  - Particle 1: "Colour 1: one side of the form. Slumping pulls the form toward it; leaning back toward a lighter shade".
  - Particle and liquid 2: "Colour 2: the middle. Rolled forward or raised shoulders pull the form toward it".
  - Particle 3: "Colour 3: the other side. Forward head pulls the form toward it; side balance toward a lighter shade".
  - Liquid 1: "Colour 1: the thin edge (and the faint rim). …", with the rest as particle 1.
  - Liquid 3: "Colour 3: the thick core. …", with the rest as particle 3.
- **↺ resets only the visual on screen.** The good-posture strip closes when a metaball is picked.
- **Saved in the browser:** the blob keeps `posture-buddy.colours`. The metaballs use `posture-buddy.colours.ema-liquid`
  and `posture-buddy.colours.ema-grain`, as JSON `[c1, c2, c3]` (integers 0–0xffffff). Anything broken falls back to the
  built-in colours.
- **`src/visuals.js`:** the `colours` flag becomes `"blob"` (jello blob), `"meta"` (liquid, particle) or `false`
  (dandelion). The UI uses it to pick which swatches to show.
- **`setVisual` and `applyColours`** work out the palette for the visual on screen: `derive(picks)` for the blob,
  `deriveMeta(name, metaPicks[name])` for a metaball. They pass it to `Visual.setPalette` before the visual is built, so
  its first frame already has the right colours.

## 3. `src/palette.js`

- **Refactor without changing the blob's results:**
  - `fix(name, hex, hue, paleReason)`: the pale limit applies only when a reason is given.
  - Move the lighter-shade function to module level as `partner(lch, relation, calmHue)`.
  - `derive()` must return exactly what it does today. Check the defaults and 3,000 random pick sets against the
    current version.
- **Add the metaball part:**
  - `META_KINDS = { "ema-grain": "grain", "ema-liquid": "liquid" }`.
  - `META_DEFAULTS`: the table above.
  - `deriveMeta(name, picks)` → `{ colours, shown, notes, warnings }`, where:
    - `colours = { slump, recline, head, lean, tense, murky, body: { grain | liquid: [four 0xRRGGBB] } }`;
    - `shown` is what the three picks became, after the gentle fixes.
  - `readMetaPicks(name, text)`.
- **Gentle fixes:** as the blob's (J.1), but the pale limit (L > 0.85 → 0.85) applies to **all three** colours. Notes:
  - "Colour N made lighter: very dark colours sink into the black screen."
  - "Colour N made deeper: very pale colours hide the milky white that raised shoulders bring."
  - "Colour N given more colour: greys look like the poor-health colour."

  A grey pick takes the hue furthest from the other two. A note appears only when the hex visibly changes. The defaults
  pass unchanged: the lowest lightness is 0.525 and the highest 0.816.
- **Lighter shades:** use the blob's relationships (`PAIRS.trunk` for colour 1, `PAIRS.headSide` for colour 3), turned
  toward the middle of the widest hue gap between the three colours. This is a good-posture hue nobody sees, and the
  shade stops 30° short of it, as on the blob.
- **Liquid's fourth ink colour (D.1):** blended between Middle and Core the way today's magenta `#ff2ecc` sits between
  `#5938ff` and `#ff1f0f`, in OKLCH:
  - the same share of the hue turn;
  - the same lift above their average lightness, as a share of the room left up to 0.97;
  - the same saturation relative to their average.

  The defaults give back `#ff2ecc`.
- **Warnings:** colours less than 30° apart in hue give "Colours 1 and 3 look alike, so slumping and forward head look
  the same." The names are 1 = slumping, 2 = shoulders, 3 = forward head. If all three are alike, show one sentence:
  "All three colours look alike, so slumping, shoulders and forward head look the same."

## 4. `src/ema.js`

- **New uniforms `uBody0`–`uBody3`.**
  - Particle `grainColour`: `A, B, C` = `uBody0, uBody1, uBody2` (replacing the constant blue, pink and orange).
  - Liquid `inkColour`: the four stops = `uBody0`–`uBody3` (edge, middle, blend, core).
  - The liquid's faint rim (`vec3(0.1, 0.8, 1.0)`) and its outer glow (`vec3(0.1, 0.75, 1.0)`) take `uBody0`.
- **Module-level `BODY = { grain: [...], liquid: [...] }`:**
  - The defaults are today's exact float constants, so the default look is pixel-identical. The particle's fourth entry
    repeats its third.
  - `EmaVisual.setPalette(hexes)` also takes `hexes.body`.
  - The render uploads `BODY[view.grain ? "grain" : "liquid"]`.
- **Tints and poor health** keep using `TINT` as now; they're filled from `deriveMeta`. Update the comments
  ("the jello blob palette" → "the person's colours").

## 5. Bluetooth to the Pi (`src/display.js`, `pi/live.js`)

- **The settings message stays 15 bytes.** Config bytes 4–12 carry the three colours **of the visual on screen**:
  - blob: Trunk, Head & side, Shoulders;
  - metaball: colours 1, 2, 3.

  Bytes 13–14 carry the blob's good-posture hue (0xFFFF = automatic; always 0xFFFF for a metaball).
- **Helpers in `palette.js`:**
  - `colourBytes(name, picks)` (app side);
  - `coloursFor(name, bytes)` (Pi side), which returns what `setPalette` needs: `derive` for the blob, `deriveMeta` for a
    metaball, and the defaults for anything else.
  - `main.js` hands `display` the picks for the visual on screen whenever the visual or the colours change.
- **On the Pi,** apply the colours when either the visual or the colour bytes change, and before building a newly loaded
  visual. A 4-byte message from an older app still gives the defaults.
- **The Pi needs both `pi/` and `src/` updated together.**

## 6. README

- **Colours paragraph:** the metaballs now have three colours of their own (1, 2, 3, with what each is on the liquid and
  the particle). Posture pulls toward them, poor health is always the murky olive, and each visual keeps its own colours.
- **Bluetooth paragraph:** the colour bytes are for the visual on screen.

## 7. Checks before handing back

- **Default colours:**
  - At rest, both metaballs are pixel-identical to today. Use a same-frame A/B readback with the old constants against
    the new uniforms.
  - `derive()` for the blob is unchanged (defaults and 3,000 random sets).
  - `deriveMeta` defaults give no notes and the blend `#ff2ecc`.
- **Each metaball keeps its own colours:**
  - Picking for the particle leaves the liquid unchanged, and the reverse.
  - ↺ resets only the visual on screen.
  - After a reload, the jello blob shows and every visual's colours are remembered.
- **Gentle fixes and warnings:**
  - A dark grey and a near-white give the notes and white dots.
  - Three blues give the single warning.
- **Presets:** Slump, Forward head and Raised pull the form toward 1, 3 and 2.
- **Poor health:** the form turns olive.
- **The corner card:**
  - The blend bar matches the form.
  - Three equal swatches show for a metaball and four for the blob.
  - The row is hidden for the dandelion.
- **The Pi path,** on a test copy of `pi/live.js`:
  - blob and metaball colours arrive from the message;
  - switching visuals re-applies them;
  - a 4-byte message gives the defaults.
- **Finally:** no console errors. Don't start a study session. Don't commit.
