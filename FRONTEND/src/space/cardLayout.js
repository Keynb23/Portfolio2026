// Where the content cards sit in the 3D world, how big they are, and the
// camera pose used when locked onto one. Shared by CardsInSpace (which
// places the cards) and CameraRig (which flies to them when locked).
import * as THREE from "three";
import { stations, cameraPositionAt, CARD } from "./journey";

// Cards are HTML rendered large and scaled down in 3D so text stays crisp.
// DESIGN is the layout size in CSS px; the card root gets `zoom: CARD_ZOOM`
// so the browser lays it out (and rasterizes it) at the larger size.
export const CARD_ZOOM = 1;
export const DESIGN = {
  wide: { w: 800, h: 640 },
  tall: { w: 400, h: 760 },
};
// drei <Html transform distanceFactor={DISTANCE_FACTOR}>: 1 CSS px = DISTANCE_FACTOR / 400 world units.
export const DISTANCE_FACTOR = 4;
const PX = DISTANCE_FACTOR / 400;

export const BASE_FOV = 60;
const FACING_TURN = 0.25; // 0 = parallel to the screen, 1 = faces the camera point
const UP = new THREE.Vector3(0, 1, 0);

// "split": card fills the half of the screen opposite its planet (wide screens).
// "center": card centered (squarish screens), "tall": portrait card layout.
export function layoutMode(aspect) {
  if (aspect >= 1.45) return "split";
  if (aspect >= 0.9) return "center";
  return "tall";
}

// The camera's resting pose on the path at progress p (no cursor parallax,
// no idle float): same math as CameraRig, with its steady-state bank.
const _m = new THREE.Matrix4();
const _look = new THREE.Vector3();
const _side = new THREE.Vector3();
const _bank = new THREE.Quaternion();
const _z = new THREE.Vector3(0, 0, 1);
export function pathPose(p, pos, quat) {
  cameraPositionAt(p, pos);
  cameraPositionAt(p + 0.02, _look);
  cameraPositionAt(p + 0.01, _side);
  _m.lookAt(pos, _look, UP);
  quat.setFromRotationMatrix(_m);
  const bank = -(_side.x - pos.x) * 0.12;
  quat.multiply(_bank.setFromAxisAngle(_z, bank));
  return quat;
}

// Computes every card's world transform for a viewport aspect ratio. Each
// card is placed in the frame of the camera's pose at station.at, so at that
// moment it sits squarely where it should on screen, CARD.distance ahead,
// turned to face that camera position (cardFacing).
export function computeCardLayout(aspect) {
  const mode = layoutMode(aspect);
  const design = mode === "tall" ? DESIGN.tall : DESIGN.wide;
  const ratio = design.h / design.w;
  const cssW = design.w * CARD_ZOOM;
  const tan = Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2));
  const D = CARD.distance;
  const hh = tan * D; // half the visible height at the card's depth
  const hw = hh * aspect;

  const P = new THREE.Vector3();
  const Q = new THREE.Quaternion();
  const f = new THREE.Vector3();
  const r = new THREE.Vector3();
  const u = new THREE.Vector3();
  const out = {};

  for (const s of stations) {
    pathPose(s.at, P, Q);
    f.set(0, 0, -1).applyQuaternion(Q);
    r.set(1, 0, 0).applyQuaternion(Q);
    u.set(0, 1, 0).applyQuaternion(Q);

    let width;
    let x = 0;
    if (mode === "split") {
      // Center of the free half; leave margins and room for the nav bar.
      width = Math.min(hw * 0.8, (2 * hh * 0.74) / ratio);
      x = -s.side * hw * 0.5;
    } else if (mode === "center") {
      width = Math.min(2 * hw * 0.86, (2 * hh * 0.76) / ratio);
    } else {
      width = Math.min(2 * hw * 0.9, (2 * hh * 0.8) / ratio);
    }
    const height = width * ratio;
    const y = -hh * 0.04; // a touch low: the nav bar sits at the top

    const position = P.clone().addScaledVector(f, D).addScaledVector(r, x).addScaledVector(u, y);
    // Orientation: mostly parallel to the screen at station.at (a card that
    // faces the camera *point* while off to the side renders as a strong
    // trapezoid with a wide-angle lens), turned a little toward the camera
    // position (cardFacing) so it still reads as an object in space.
    _m.lookAt(P, position, u); // +Z toward the camera position
    const quaternion = Q.clone().slerp(new THREE.Quaternion().setFromRotationMatrix(_m), FACING_TURN);

    out[s.id] = {
      position,
      quaternion,
      scale: width / (cssW * PX),
      width,
      height,
      mode,
    };
  }
  return out;
}

// Live registry the camera reads when locked (written by CardsInSpace).
export const cardWorld = {};

// Camera pose that frames a card squarely with comfortable margins.
const _n = new THREE.Vector3();
export function lockPose(card, fov, aspect, pos, quat) {
  const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const dH = card.height / (2 * tan * 0.82);
  const dW = card.width / (2 * tan * aspect * 0.88);
  const d = Math.max(dH, dW);
  _n.set(0, 0, 1).applyQuaternion(card.quaternion);
  pos.copy(card.position).addScaledVector(_n, d);
  // Nudge the camera up a hair so the card sits just below the nav bar.
  _side.set(0, 1, 0).applyQuaternion(card.quaternion);
  pos.addScaledVector(_side, card.height * 0.02);
  quat.copy(card.quaternion);
  return d;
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
// just under it. Shown for about a screen of scrolling.
export const HINT = {
  at: 0.13,
  show: [0.052, 0.07],
  hide: [0.104, 0.116],
  cssW: 900,
};
export function computeHintPose(aspect) {
  const position = cameraPositionAt(HINT.at, new THREE.Vector3());
  position.y += 1.4;
  const facing = cameraPositionAt(HINT.at - 0.04, new THREE.Vector3());
  const m = new THREE.Matrix4().lookAt(facing, position, UP);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(m);
  const dist = position.distanceTo(facing);
  const visibleW = 2 * Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) * dist * aspect;
  const width = Math.min(11, visibleW * 0.86);
  return { position, quaternion, scale: width / (HINT.cssW * PX) };
}
