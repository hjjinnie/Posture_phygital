// The person's colours for the jello blob and the metaballs (the dandelion keeps its own). For the jello blob they pick
// three, one per posture group, and may choose the good-posture colour on a strip; this turns those into the seven
// colours it uses. Each metaball has three colours of its own (deriveMeta, at the end). Worked out in OKLCH (perceptual lightness L, chroma C, hue H), so "lighter" looks equally lighter for
// every hue:
//   slump, forward head, shoulders = the picks themselves (after the gentle fixes below)
//   lean back, side balance        = a lighter shade of their pick, turned toward the good-posture colour
//   good posture                   = the middle of the widest hue gap between the three picks, soft; or a hue chosen
//                                    on a strip that only offers hues clear of the picks
//   poor health                    = the good-posture colour drained to a warm, muddy grey
// Every step copies a relationship from today's palette (TODAY), so the default picks (indigo, amber, hot pink) give
// back the original seven colours.
export const DEFAULT_PICKS = { trunk: 0x4a52d8, headSide: 0xf5a540, shoulders: 0xff6f91 };
export const TODAY = { calm: 0x5fd6b4, slump: 0x4a52d8, recline: 0x58b7f0, head: 0xf5a540, lean: 0xf2d45c, tense: 0xff6f91, murky: 0x7d735e };
export const PICK_LABELS = { trunk: "Trunk", headSide: "Head & side", shoulders: "Shoulders" };
const KEYS = ["trunk", "headSide", "shoulders"];

const LIGHT = [0.50, 0.85];   // picks are kept between these lightnesses: darker sinks into the black screen, paler leaves no lighter shade
const MIN_C = 0.08;           // and get at least this much colour (greyer looks like poor health)
const GREY = 0.03;            // below this chroma a pick has no hue of its own
export const NEAR_HUE = 30;   // picks closer than this (degrees) read as the same colour: warn; good posture keeps clear
const LMAX = 0.97;            // a lighter shade moves its lightness this way, by a share of the room left
const MUD = 60;               // the warm hue poor health drains toward

const lin = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const gam = x => (x = Math.min(1, Math.max(0, x))) <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
const deg = x => ((x % 360) + 360) % 360;
const hueDiff = (a, b) => ((b - a + 540) % 360) - 180;   // signed, shortest way from a to b

function toLch(hex) {
  const r = lin(hex >> 16 & 255), g = lin(hex >> 8 & 255), b = lin(hex & 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return [L, Math.hypot(A, B), deg(Math.atan2(B, A) * 180 / Math.PI)];
}
function linRgb(L, C, H) {
  const a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
        s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
          -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
}
const inGamut = (L, C, H) => linRgb(L, C, H).every(v => v >= -1e-4 && v <= 1 + 1e-4);
// The most chroma a screen can show at this lightness and hue.
function maxC(L, H) {
  let lo = 0, hi = 0.4;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; inGamut(L, m, H) ? lo = m : hi = m; }
  return lo;
}
// To a screen colour, keeping lightness and hue (only chroma gives way).
function toHex([L, C, H]) {
  const [r, g, b] = linRgb(L, Math.min(C, maxC(L, H)), H).map(gam);
  return Math.round(r * 255) << 16 | Math.round(g * 255) << 8 | Math.round(b * 255);
}
export const hexStr = h => "#" + h.toString(16).padStart(6, "0");

// Today's relationships. Each pair keeps its own: how much lighter its partner is (share of the lightness left), how
// far its hue turns toward the good-posture hue, and how saturated it is next to the pick (each against the most the
// screen can show at that lightness and hue).
function relation(pick, partner) {
  const [L1, C1, H1] = toLch(pick), [L2, C2, H2] = toLch(partner);
  return { lift: (L2 - L1) / (LMAX - L1), turn: Math.abs(hueDiff(H1, H2)), sat: (C2 / maxC(L2, H2)) / (C1 / maxC(L1, H1)) };
}
const PAIRS = { trunk: relation(TODAY.slump, TODAY.recline), headSide: relation(TODAY.head, TODAY.lean) };
const CALM = toLch(TODAY.calm), MURKY = toLch(TODAY.murky);
const MURK = hueDiff(CALM[2], MURKY[2]) / hueDiff(CALM[2], MUD);   // how far toward mud poor health's hue turns

// Good posture at this hue: today's soft lightness and colourfulness.
export const calmColour = h => toHex([CALM[0], CALM[1], h]);
// The hue nearest to h that is at least NEAR_HUE from every pick hue (three picks block at most 180°, so one exists).
export function nearestClear(h, hues) {
  const clear = x => hues.every(p => Math.abs(hueDiff(x, p)) >= NEAR_HUE);
  for (let d = 0; d <= 180; d += 0.5) { if (clear(deg(h - d))) return deg(h - d); if (clear(deg(h + d))) return deg(h + d); }
  return h;
}

// The middle of the widest gap between these hues (none: null; one: straight across).
function widestGap(hues) {
  if (!hues.length) return null;
  const hs = [...hues].sort((a, b) => a - b);
  let gap = -1, mid = 0;
  hs.forEach((h, i) => { const g = deg(hs[(i + 1) % hs.length] - h) || 360; if (g > gap) { gap = g; mid = deg(h + g / 2); } });
  return mid;
}
// The gentle fixes: what a pick becomes, and why (no note when nothing visibly changes). hue: for a grey pick, the hue
// to give it.
const PARTNER = { trunk: "leaning back", headSide: "side balance" };   // shoulders have no lighter shade, so no pale limit
const paleWhy = key => PARTNER[key] && `it was too light to leave a lighter shade for ${PARTNER[key]}`;
// n: the pick's name in the notes; pale: why a very light pick is made deeper (none: no pale limit)
function fix(n, hex, hue, pale) {
  let [L, C, H] = toLch(hex); const why = [];
  if (hue != null) H = hue;
  const raw = [L, C, H];
  if (L < LIGHT[0]) { L = LIGHT[0]; why.push(`${n} made lighter: very dark colours sink into the black screen.`); }
  if (L > LIGHT[1] && pale) { L = LIGHT[1]; why.push(`${n} made deeper: ${pale}.`); }
  if (C < MIN_C) { C = Math.min(MIN_C, maxC(L, H)); why.push(`${n} given more colour: greys look like the poor-health colour.`); }
  const lch = [L, Math.min(C, maxC(L, H)), H], fixed = why.length ? toHex(lch) : hex;
  return fixed === hex ? { lch: raw, hex, why: [] } : { lch, hex: fixed, why };
}

// A lighter shade (leaning back, side balance): turns toward the good-posture hue, but stops NEAR_HUE short of it so it
// never looks like it.
const sat = (L, C, H) => { const m = maxC(L, H); return m > 0 ? C / m : 0; };   // share of the most the screen can show
function partner([L, C, H], r, calmH) {
  const L2 = L + r.lift * (LMAX - L), d = hueDiff(H, calmH), H2 = deg(H + Math.sign(d) * Math.min(r.turn, Math.max(0, Math.abs(d) - NEAR_HUE)));
  return [L2, Math.min(1, r.sat * sat(L, C, H)) * maxC(L2, H2), H2];
}

// picks: { trunk, headSide, shoulders } as 0xRRGGBB, plus calm (a hue in degrees) when good posture was chosen by hand.
// Returns the seven colours, what each pick became (shown), the notes and warnings for the person, the pick hues and
// the good-posture hue (for the strip), and whether good posture is automatic.
export function derive(picks = DEFAULT_PICKS) {
  const raw = Object.fromEntries(KEYS.map(k => [k, toLch(picks[k])]));
  // A grey pick has no hue of its own: it takes the hue furthest from the other picks (its default's when all are grey).
  const hues = KEYS.filter(k => raw[k][1] >= GREY).map(k => raw[k][2]), f = {};
  for (const k of KEYS) {
    const hue = raw[k][1] < GREY ? widestGap(hues) ?? toLch(DEFAULT_PICKS[k])[2] : null;
    if (hue != null) hues.push(hue);
    f[k] = fix(PICK_LABELS[k], picks[k], hue, paleWhy(k));
  }
  // good posture: the person's hue (moved clear of the picks if a pick has come too close), or else the middle of the
  // widest gap between the three hues (never within 60° of a pick)
  const pickH = KEYS.map(k => f[k].lch[2]), calmAuto = picks.calm == null;
  let calmH = calmAuto ? widestGap(pickH) : nearestClear(deg(picks.calm), pickH), calmNote = [];
  if (!calmAuto && Math.abs(hueDiff(calmH, deg(picks.calm))) > 0.5) {
    const near = KEYS.reduce((a, k) => Math.abs(hueDiff(picks.calm, f[k].lch[2])) < Math.abs(hueDiff(picks.calm, f[a].lch[2])) ? k : a);
    calmNote = [`Good posture moved to stay clear of ${PICK_LABELS[near]}.`];
  }
  const colours = {
    calm: toHex([CALM[0], CALM[1], calmH]),
    slump: f.trunk.hex, recline: toHex(partner(f.trunk.lch, PAIRS.trunk, calmH)),
    head: f.headSide.hex, lean: toHex(partner(f.headSide.lch, PAIRS.headSide, calmH)),
    tense: f.shoulders.hex,
    murky: toHex([MURKY[0], MURKY[1], deg(calmH + MURK * hueDiff(calmH, MUD))]),
  };
  const notes = [...KEYS.flatMap(k => f[k].why), ...calmNote];
  const warnings = [];
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++)
    if (Math.abs(hueDiff(f[KEYS[i]].lch[2], f[KEYS[j]].lch[2])) < NEAR_HUE)
      warnings.push(`${PICK_LABELS[KEYS[i]]} and ${PICK_LABELS[KEYS[j]]} look alike, so those postures can't be told apart.`);
  return { colours, shown: Object.fromEntries(KEYS.map(k => [k, f[k].hex])), notes, warnings,
           hues: Object.fromEntries(KEYS.map((k, i) => [k, pickH[i]])), calmH, calmAuto };
}

// Saved picks (JSON text) back to picks; anything missing or broken falls back to the defaults (and automatic good posture).
export function readPicks(text) {
  const p = { ...DEFAULT_PICKS };
  try {
    const s = JSON.parse(text);
    for (const k of KEYS) if (Number.isInteger(s?.[k]) && s[k] >= 0 && s[k] <= 0xffffff) p[k] = s[k];
    if (Number.isFinite(s?.calm)) p.calm = deg(s.calm);
  } catch {}
  return p;
}

// The picks in the Pi's settings message (src/display.js -> pi/live.js): the three colours as RGB, then the
// good-posture hue x10 as uint16 LE (0xFFFF: automatic).
export const PICK_BYTES = 11;
export function packPicks(p) {
  const b = new Uint8Array(PICK_BYTES), calm = p.calm == null ? 0xffff : Math.round(deg(p.calm) * 10) % 3600;
  KEYS.forEach((k, i) => { b[i * 3] = p[k] >> 16 & 255; b[i * 3 + 1] = p[k] >> 8 & 255; b[i * 3 + 2] = p[k] & 255; });
  b[9] = calm & 255; b[10] = calm >> 8;
  return b;
}
export function unpackPicks(b) {
  const p = {};
  KEYS.forEach((k, i) => { p[k] = b[i * 3] << 16 | b[i * 3 + 1] << 8 | b[i * 3 + 2]; });
  const calm = b[9] | b[10] << 8;
  if (calm !== 0xffff) p.calm = calm / 10;
  return p;
}

// ---- the metaballs: three colours of their own (each metaball keeps its own three) ----
// Colours 1 -> 2 -> 3 run across the form: the particle from one side to the other, the liquid from the thin edge through
// the middle to the thick core (its fourth ink colour, between middle and core, is blended as today's magenta sits
// between blue-violet and red; the faint rim takes the edge colour). Posture pulls the form toward one of them, as on
// the blob: trunk -> 1 (leaning back: a lighter shade), shoulders -> 2, head & side -> 3 (side balance: a lighter shade).
// The lighter shades turn toward the middle of the widest gap between the three hues (a good-posture hue nobody sees).
// Poor health is always today's murky olive. The default colours are the built-in ones, so nothing changes until the
// person picks.
export const META_KINDS = { "ema-grain": "grain", "ema-liquid": "liquid" };
export const META_DEFAULTS = { "ema-grain": [0x294dff, 0xff5c9e, 0xff9e2e], "ema-liquid": [0x0dd9ff, 0x5938ff, 0xff1f0f] };
const META_SHOWS = ["slumping", "shoulders", "forward head"];   // what each colour also shows
const META_PALE = "very pale colours hide the milky white that raised shoulders bring";
// today's liquid: how the magenta sits between blue-violet (middle) and red (core): how far along the hue, how much
// lighter than their average (share of the room left), how saturated next to their average
const INK = (() => {
  const [m, b, c] = [0x5938ff, 0xff2ecc, 0xff1f0f].map(toLch), La = (m[0] + c[0]) / 2;
  return { t: hueDiff(m[2], b[2]) / hueDiff(m[2], c[2]), lift: (b[0] - La) / (LMAX - La), sat: sat(...b) / ((sat(...m) + sat(...c)) / 2) };
})();
function inkBlend(m, c) {
  const La = (m[0] + c[0]) / 2, L = La + INK.lift * (LMAX - La), H = deg(m[2] + INK.t * hueDiff(m[2], c[2]));
  return [L, Math.min(1, INK.sat * (sat(...m) + sat(...c)) / 2) * maxC(L, H), H];
}
// kind: "ema-grain" | "ema-liquid" (the visual's name); picks: [three 0xRRGGBB]. Returns the colours for EmaVisual.setPalette (the posture
// tints, poor health and body: { grain | liquid: [four] }), what each pick became, and the notes and warnings.
export function deriveMeta(kind, picks = META_DEFAULTS[kind]) {
  const raw = picks.map(toLch), hues = raw.filter(x => x[1] >= GREY).map(x => x[2]), f = [];
  picks.forEach((hex, i) => {
    const hue = raw[i][1] < GREY ? widestGap(hues) ?? toLch(META_DEFAULTS[kind][i])[2] : null;
    if (hue != null) hues.push(hue);
    f.push(fix(`Colour ${i + 1}`, hex, hue, META_PALE));
  });
  const calmH = widestGap(f.map(x => x.lch[2]));
  const body = META_KINDS[kind] === "liquid" ? [f[0].hex, f[1].hex, toHex(inkBlend(f[1].lch, f[2].lch)), f[2].hex]
    : [f[0].hex, f[1].hex, f[2].hex, f[2].hex];
  const colours = {
    slump: f[0].hex, recline: toHex(partner(f[0].lch, PAIRS.trunk, calmH)),
    head: f[2].hex, lean: toHex(partner(f[2].lch, PAIRS.headSide, calmH)),
    tense: f[1].hex, murky: TODAY.murky, body: { [META_KINDS[kind]]: body },
  };
  const alike = [[0, 1], [0, 2], [1, 2]].filter(([i, j]) => Math.abs(hueDiff(f[i].lch[2], f[j].lch[2])) < NEAR_HUE);
  const warnings = alike.length === 3 ? ["All three colours look alike, so slumping, shoulders and forward head look the same."]
    : alike.map(([i, j]) => `Colours ${i + 1} and ${j + 1} look alike, so ${META_SHOWS[i]} and ${META_SHOWS[j]} look the same.`);
  return { colours, shown: f.map(x => x.hex), notes: f.flatMap(x => x.why), warnings };
}
// Saved metaball picks (JSON text: [three 0xRRGGBB]); anything missing or broken: the built-in colours.
export function readMetaPicks(kind, text) {
  const p = [...META_DEFAULTS[kind]];
  try { const s = JSON.parse(text); if (Array.isArray(s)) s.slice(0, 3).forEach((x, i) => { if (Number.isInteger(x) && x >= 0 && x <= 0xffffff) p[i] = x; }); } catch {}
  return p;
}

// The Pi's settings message carries the colours of the visual on screen (src/display.js -> pi/live.js), PICK_BYTES long:
// the jello blob's picks as packPicks; a metaball's three colours as RGB, then 0xFFFF (it has no good-posture hue).
// The dandelion keeps its own colours (the bytes are then the blob's defaults, unused).
export function colourBytes(name, picks) {
  if (!META_KINDS[name]) return packPicks(name === "blob" && picks ? picks : DEFAULT_PICKS);
  const b = new Uint8Array(PICK_BYTES).fill(255);
  (picks ?? META_DEFAULTS[name]).forEach((c, i) => { b[i * 3] = c >> 16 & 255; b[i * 3 + 1] = c >> 8 & 255; b[i * 3 + 2] = c & 255; });
  return b;
}
// What the visual `name` draws with, from those bytes (null: the defaults), for its class's setPalette; null for a visual
// that keeps its own colours.
export function coloursFor(name, bytes) {
  if (META_KINDS[name]) return deriveMeta(name, bytes ? [0, 1, 2].map(i => bytes[i * 3] << 16 | bytes[i * 3 + 1] << 8 | bytes[i * 3 + 2]) : undefined).colours;
  if (name === "blob") return derive(bytes ? unpackPicks(bytes) : undefined).colours;
  return null;
}
