import gsap from "gsap";
import { journey, stations, unlockCard, scrollYFor, OUTRO, OUTRO_SECONDS, CONTACT } from "./journey";

// Every stop the camera can fly to, in order. The nav links and the
// Next / Previous buttons both go through flyTo with these.
export const stops = [
  { hash: "#top", label: "Home", at: 0 },
  ...stations.map((s) => ({ hash: `#${s.id}`, label: s.label, at: s.at })),
  { hash: "#contact", label: "Contact", at: CONTACT.end },
];

let flight = null;

const clampToOutro = (p) => Math.min(OUTRO.end, Math.max(OUTRO.start, p));
// Longer trips take longer, but never feel sluggish.
const travelSeconds = (a, b) => 1.2 + Math.abs(b - a) * 3;

// Scrolls the page (and with it the camera) to a stop.
//
// A trip that crosses the outro flies in up to three legs:
//   1. ease up to the edge of the outro
//   2. through it at a constant speed, taking exactly as long as the video
//      would, so the video plays at its normal speed (backwards, when the
//      trip goes the other way)
//   3. ease out to the stop
// Any other trip is one eased leg.
export function flyTo(hash) {
  const stop = stops.find((s) => s.hash === hash);
  const html = document.documentElement;
  if (!stop || html.classList.contains("scroll-locked")) return;

  // Leave any locked-on card first; the camera eases back to the path.
  unlockCard(gsap);
  history.pushState(null, "", hash);
  flight?.kill();
  // CSS smooth scrolling would fight every step of the tween.
  html.style.scrollBehavior = "auto";
  const done = () => {
    html.style.scrollBehavior = "";
    flight = null;
  };
  // If the visitor scrolls during the flight, they win: stop all legs.
  const leg = (p, duration, ease) => ({
    scrollTo: { y: scrollYFor(p), autoKill: true, onAutoKill: () => (flight?.kill(), done()) },
    duration,
    ease,
  });

  const from = journey.target;
  const to = stop.at;
  flight = gsap.timeline({ onComplete: done });

  const crossesOutro = Math.min(from, to) < OUTRO.end && Math.max(from, to) > OUTRO.start;
  if (!crossesOutro) {
    flight.to(window, leg(to, travelSeconds(from, to), "power2.inOut"));
    return;
  }

  const enter = clampToOutro(from);
  const exit = clampToOutro(to);
  if (enter !== from) flight.to(window, leg(enter, travelSeconds(from, enter), "power2.in"));
  const share = Math.abs(exit - enter) / (OUTRO.end - OUTRO.start);
  flight.to(window, leg(exit, OUTRO_SECONDS * share, "none"));
  if (exit !== to) flight.to(window, leg(to, travelSeconds(exit, to), "power2.out"));
}
