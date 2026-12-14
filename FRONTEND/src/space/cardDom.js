// The DOM side of the in-world cards: their design size, layout mode, the
// lock hint's config, and the host elements React portals into. Kept apart
// from cardLayout.js (the 3D math) because this file is loaded up front,
// and anything that imports three.js would drag all of three.js into the
// first download instead of letting it load during the intro video.
import { stations } from "./journey";

// Cards are fixed-size HTML (DESIGN, in CSS px) placed in the scene with a
// CSS 3D transform. Chrome rasterizes 3D-transformed layers at their
// on-screen scale, so text stays crisp even when scaled up a little.
export const DESIGN = {
  wide: { w: 800, h: 640 },
  tall: { w: 400, h: 760 },
};
// drei <Html transform distanceFactor={DISTANCE_FACTOR}>: 1 CSS px = DISTANCE_FACTOR / 400 world units.
export const DISTANCE_FACTOR = 4;

// "split": card fills the half of the screen opposite its planet (wide screens).
// "center": card centered (squarish screens), "tall": portrait card layout.
export function layoutMode(aspect) {
  if (aspect >= 1.45) return "split";
  if (aspect >= 0.9) return "center";
  return "tall";
}

// ---- Hosts for the in-world HTML ------------------------------------------
// One DOM element per card (plus the lock hint). React renders the content
// into them with portals from the main tree (CardPortals); the scene
// (CardsInSpace) mounts them in its CSS-3D layers and positions them each
// frame. Module-level so both sides share them without context.
function makeHost(name, pointerEvents = "auto") {
  const el = document.createElement("div");
  el.dataset.worldHtml = name;
  el.style.cssText = `position:absolute;top:0;left:0;visibility:hidden;pointer-events:${pointerEvents};`;
  return el;
}
export const hosts =
  typeof document === "undefined"
    ? {}
    : Object.fromEntries([...stations.map((s) => [s.id, makeHost(s.id)]), ["hint", makeHost("hint", "none")]]);

// ---- Lock hint sign ---------------------------------------------------------
// Floats on the path between the hero and the first card; the camera flies
// just under it. Fades in as the hero flies past, so it's read before the
// first card shows up. `at` and the show/hide windows move together: the
// sign faces the camera from 0.04 before `at`, which sets its size.
export const HINT = {
  at: 0.08,
  show: [0.03, 0.045],
  hide: [0.065, 0.074],
  cssW: 1100,
};
