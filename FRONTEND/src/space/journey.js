// Shared contract for the 3D "flight through space" portfolio.
// Every part of the scene (camera, planets, cards, black hole) reads
// from here, so the journey's timing lives in exactly one place.
//
// Progress runs 0 → 1 over the whole page scroll.
//   0.00         hero in open space
//   stations     one planet per section; its card is readable around `at`
//   OUTRO        the black-hole outro video, scrubbed by scroll (OutroVideo)
//   BLACKOUT     plain black under the video (all you see if it can't play)
//   CONTACT      contact section fades in on black
//
// No three.js import here on purpose: this file loads up front, and three.js
// lives in a chunk that downloads while the intro video plays. Functions that
// fill in a vector take it as a required `target` argument instead.

// Camera flies toward -Z. One unit of progress = JOURNEY_LENGTH units of travel.
export const JOURNEY_LENGTH = 600;

// Past the last card: a stretch of open space, then the outro video. Scroll
// position inside OUTRO picks the video frame (scroll back = it reverses).
export const OUTRO = { start: 0.7, end: 0.9 };
// Length of the outro video. Next/Previous scroll through OUTRO in exactly
// this long, so the video plays at its normal speed.
export const OUTRO_SECONDS = 6.25;
// Under the video, which is opaque by then. Only seen if the video can't play.
export const BLACKOUT = { start: OUTRO.start + 0.05, end: OUTRO.start + 0.1 };
export const CONTACT = { start: 0.95, end: 0.99 };

// How long the hero sits still after landing before scrolling unlocks and
// "Scroll to launch" appears.
export const LAUNCH_DELAY_MS = 2000;

// side: which side of the camera path the planet sits on (-1 left, 1 right).
// The card appears on the opposite side so the planet and card frame each other.
export const stations = [
  {
    id: "experience",
    label: "Experience",
    at: 0.16,
    side: 1,
    radius: 9,
    colors: { base: "#2f5d3a", shade: "#173021", light: "#9cbfa3", accent: "#e8c07d" },
    rings: false,
  },
  {
    id: "work",
    label: "Work",
    at: 0.32,
    side: -1,
    radius: 12,
    colors: { base: "#c76b4a", shade: "#5e2b1f", light: "#f2b38c", accent: "#9cbfa3" },
    rings: true,
  },
  {
    id: "skills",
    label: "Skills",
    at: 0.47,
    side: 1,
    radius: 7,
    colors: { base: "#4b6fa8", shade: "#1f2f4f", light: "#a9c6f0", accent: "#f1eee7" },
    rings: false,
  },
  {
    id: "podcast",
    label: "Podcast",
    at: 0.61,
    side: -1,
    radius: 10,
    colors: { base: "#7a5ba6", shade: "#33244a", light: "#d1b8f5", accent: "#e8c07d" },
    rings: true,
  },
];

const clamp01 = (v) => Math.min(1, Math.max(0, v));
// 0 → 1 as p goes a → b (clamped), smoothstepped.
export function ramp(p, a, b) {
  const t = clamp01((p - a) / (b - a));
  return t * t * (3 - 2 * t);
}

// 0 → 1 just before OUTRO: the camera turns into the exact pose and field of
// view the outro video was rendered from (CameraRig), so frame 1 lines up.
const OUTRO_POSE_SPAN = 0.03;
export function outroPose(p) {
  return ramp(p, OUTRO.start - OUTRO_POSE_SPAN, OUTRO.start);
}
// How far through the outro video progress p is, 0 → 1. Linear on purpose:
// the scroll map is linear here too, so steady scrolling = steady playback.
export function outroProgress(p) {
  return clamp01((p - OUTRO.start) / (OUTRO.end - OUTRO.start));
}

// The camera's position along its gently weaving path.
export function cameraPositionAt(p, target) {
  const z = -p * JOURNEY_LENGTH;
  return target.set(Math.sin(p * Math.PI * 3) * 6, Math.sin(p * Math.PI * 2) * 3, z);
}

// Where a station's planet sits in the world: alongside the path, a bit
// ahead of where the camera is when progress === station.at, so the
// planet is framed in view at that moment.
const PLANET_LEAD = 34; // how far ahead (in -Z) of the camera the planet sits
const PLANET_OFFSET = 18; // sideways distance from the path
export function planetPosition(station, target) {
  cameraPositionAt(station.at, target);
  target.z -= PLANET_LEAD;
  target.x += station.side * (PLANET_OFFSET + station.radius * 0.6);
  target.y += 2;
  return target;
}

// ---- Cards in the world ----------------------------------------------------
// Each station's card is a real object in the 3D scene (so planets, rings and
// asteroids that pass between it and the camera cover it). It sits ahead of
// the camera's position at station.at, on the opposite side from the planet,
// turned to face that camera position. At station.at the card fills most of
// its half of the screen; as you scroll on you simply fly past it.
export const CARD = {
  distance: 15, // ahead (-Z) of the camera position at station.at
  offsetX: 7.5, // sideways, toward the side opposite the planet
  offsetY: 0.4,
  lockDistance: 11, // camera distance from the card when locked on
};
export function cardPosition(station, target) {
  cameraPositionAt(station.at, target);
  target.z -= CARD.distance;
  target.x += -station.side * CARD.offsetX;
  target.y += CARD.offsetY;
  return target;
}
// The point the card faces (camera position when progress === station.at).
export function cardFacing(station, target) {
  return cameraPositionAt(station.at, target);
}

// How "present" a station's card is: 0 far away, 1 fully readable.
// `phase` is negative before the station, 0 at it, positive after (passed).
export function stationPhase(p, station) {
  return (p - station.at) / 0.07;
}

// ---- Scroll → progress map -------------------------------------------------
// Scrolling isn't linear: the camera lingers at the hero and at each card
// (a "dwell" where progress barely moves) and glides between them. Lengths
// are in screens of scrolling; their sum is the page height.
const SCREENS_PER_PROGRESS = 20; // travel speed between stops (higher = slower)
const HERO_HOLD = 0.8;
const DWELL = { half: 0.008, screens: 1.6 };
const OUTRO_SCREENS = 3; // scrubbing the outro video
const AFTER_OUTRO = 1.2; // black → contact
const END_HOLD = 0.6;

// [scrollScreens, progress] knots; piecewise-linear between them.
const knots = (() => {
  const k = [[0, 0], [HERO_HOLD, 0]];
  let s = HERO_HOLD;
  let p = 0;
  const travelTo = (np) => {
    s += (np - p) * SCREENS_PER_PROGRESS;
    p = np;
    k.push([s, p]);
  };
  for (const st of stations) {
    travelTo(st.at - DWELL.half);
    s += DWELL.screens;
    p = st.at + DWELL.half;
    k.push([s, p]);
  }
  travelTo(OUTRO.start);
  // Linear through the outro, so scroll speed maps to playback speed.
  s += OUTRO_SCREENS;
  p = OUTRO.end;
  k.push([s, p]);
  // Everything past the outro is black + contact: a short scroll.
  s += AFTER_OUTRO;
  p = 1;
  k.push([s, p]);
  s += END_HOLD;
  k.push([s, 1]);
  return k;
})();
const totalScreens = knots[knots.length - 1][0];
// page height = TOTAL_SCREENS * 100vh (plus one screen for the viewport)
export const TOTAL_SCREENS = Math.ceil(totalScreens) + 1;

function interp(x, xi, yi) {
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1];
    const b = knots[i];
    if (x <= b[xi] || i === knots.length - 1) {
      const span = b[xi] - a[xi];
      if (span <= 0) return a[yi];
      return a[yi] + ((x - a[xi]) / span) * (b[yi] - a[yi]);
    }
  }
  return 1;
}
// Scroll fraction (0..1) → journey progress.
export function scrollToProgress(f) {
  return clamp01(interp(f * totalScreens, 0, 1));
}
// Journey progress → scroll fraction. For a station's `at` this lands in
// the middle of its dwell.
export function progressToScroll(p) {
  const st = stations.find((x) => Math.abs(x.at - p) < 1e-6);
  if (st) {
    const i = knots.findIndex((kn) => Math.abs(kn[1] - (st.at + DWELL.half)) < 1e-9);
    if (i > 0) return clamp01((knots[i][0] - DWELL.screens / 2) / totalScreens);
  }
  return clamp01(interp(p, 1, 0) / totalScreens);
}

// ---- Shared scroll state -------------------------------------------------
// A plain mutable object (no React re-renders). `target` is the raw scroll
// progress; `value` eases toward it every frame for a floaty feel.
// Read `journey.value` inside useFrame / gsap.ticker callbacks.
export const journey = {
  target: 0,
  value: 0,
  velocity: 0,
  // Opening shot, tweened 0 → 1 by the app on load (see playIntro):
  //   0   camera stares straight into the bright star INTRO_STAR (screen white)
  //   →1  camera pans from the star over to the hero / flight path
  // Cards and the hero overlay stay hidden until intro is near 1.
  intro: 0,
  // performance.now() when the hero's entrance finished (set by HeroOverlay).
  heroLandedAt: 0,
  // Lock-on: clicking a card flies the camera to face it squarely.
  // lock.id is the locked station id (or null); lock.amount eases 0 ↔ 1 and
  // is what the camera blends by. Set via lockCard / unlockCard only.
  lock: { id: null, amount: 0 },
};

export function lockCard(gsap, id) {
  journey.lock.id = id;
  gsap.to(journey.lock, { amount: 1, duration: 1.4, ease: "power3.inOut", overwrite: true });
}
export function unlockCard(gsap) {
  if (!journey.lock.id) return;
  gsap.to(journey.lock, {
    amount: 0,
    duration: 1.1,
    ease: "power2.inOut",
    overwrite: true,
    onComplete: () => {
      if (journey.lock.amount === 0) journey.lock.id = null;
    },
  });
}

// The bright toon star the camera stares into at load, off to the upper
// left of the start of the path. Doubles as the scene's "sun".
export const INTRO_STAR = { position: [-110, 55, 45], radius: 40, color: "#fff6e0" };

// Eases the value toward the target; driven by startJourney below.
export function stepJourney(dt) {
  const prev = journey.value;
  const k = 1 - Math.exp(-dt * 2.2); // low = floatier, slower glide
  journey.value += (journey.target - journey.value) * k;
  if (Math.abs(journey.target - journey.value) < 1e-5) journey.value = journey.target;
  journey.velocity = dt > 0 ? (journey.value - prev) / dt : 0;
}

// Wires window scroll → journey.target and eases journey.value on the
// GSAP ticker (runs before rAF consumers). Call once from the app root;
// returns a cleanup. Everyone else only READS journey.value.
export function startJourney(gsap) {
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    journey.target = scrollToProgress(max > 0 ? clamp01(window.scrollY / max) : 0);
  };
  onScroll();
  journey.value = journey.target;
  const tick = (_time, deltaMs) => stepJourney(Math.min(deltaMs, 100) / 1000);
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  gsap.ticker.add(tick);
  return () => {
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onScroll);
    gsap.ticker.remove(tick);
  };
}

// Scroll pixel position that puts the journey at progress p (nav links).
export function scrollYFor(p) {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  return progressToScroll(p) * max;
}

// Phones / small screens get a lighter scene (fewer particles, lower DPR).
export const LOW_POWER =
  typeof window !== "undefined" &&
  (window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 768);
