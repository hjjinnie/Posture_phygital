// The posture visuals the app can show. Each one takes a container and implements:
//   setTarget(state)  step(dt, time)  render()  renderLcd(renderer)  dispose()
// and exposes `lcdCamera` (the external screen's view). Modules load on first use, so only the chosen one costs anything.
// colours: which of the person's colours it shows (the Colours row; src/palette.js), through its class's setPalette:
// "blob" the jello blob's three picks and good posture, "meta" the metaball's own three, false none.
import * as THREE from "three";

// EMA visuals (src/ema.js) are by Jihoon Park, from jihoonpark-mde/ema-visualization.
const ema = surface => () => import("./ema.js").then(m => class extends m.EmaVisual {
  constructor(container, opts) { super(container, { ...opts, surface }); }
});
export const VISUALS = {   // in the Visual dropdown's order
  blob: { label: "EMA: Jello Blob", load: () => import("./blob.js").then(m => m.JelloBlob), colours: "blob" },
  "ema-liquid": { label: "EMA: Liquid Metaball", load: ema("liquid"), colours: "meta" },
  "ema-grain": { label: "EMA: Particle Metaball", load: ema("grain"), colours: "meta" },
  "ema-dandelion": { label: "EMA: Dandelion", load: ema("dandelion"), colours: false },   // keeps its own colours
};
// Shown on every load (the choice isn't remembered); a ?visual= link can still pick another.
export const DEFAULT_VISUAL = "blob";
// Visuals that were removed, and what to show instead (a ?visual= link, or an older app talking to the Pi). Anything else unknown falls back to DEFAULT_VISUAL.
export const RETIRED_VISUALS = { "ema-branching": "ema-dandelion" };

const BLACK = new THREE.Color(0x000000);

// LCD frames are drawn on black (suits the panel and compresses better) without the floor,
// which would otherwise read as a grey disc.
export function renderOnBlack(renderer, scene, camera, ground) {
  const bg = scene.background, fog = scene.fog?.color.getHex();
  scene.background = BLACK;
  scene.fog?.color.copy(BLACK);
  ground.visible = false;
  renderer.render(scene, camera);
  scene.background = bg;
  scene.fog?.color.setHex(fog);
  ground.visible = true;
}

// Frees a visual's WebGL context; browsers cap how many can be alive at once.
export function disposeRenderer(renderer) {
  renderer.dispose();
  renderer.forceContextLoss();
  renderer.domElement.remove();
}
