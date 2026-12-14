import { Suspense, lazy, useCallback, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import Nav from "../components/Nav";
import CursorGlow from "../animation/CursorGlow";
import HeroOverlay from "./HeroOverlay";
import LockControls from "./LockControls";
import CardPortals from "./CardPortals";
import Blackout from "./Blackout";
import ContactFinale from "./ContactFinale";
import IntroVideo from "./IntroVideo";
import OutroVideo from "./OutroVideo";
import { sceneReady, waitFor } from "./loading";
import {
  journey,
  startJourney,
  stations,
  ramp,
  unlockCard,
  BLACKOUT,
  CONTACT,
  LAUNCH_DELAY_MS,
  TOTAL_SCREENS,
  scrollYFor,
} from "./journey";

gsap.registerPlugin(ScrollToPlugin);

// The 3D scene (three.js and everything built on it, most of the site's
// JavaScript) is its own chunk, downloaded while the intro video holds and
// plays. The first call starts the download; later calls return the same
// promise, which is also what the intro waits on.
let canvasModule = null;
const loadCanvas = () => (canvasModule ??= import("./SpaceCanvas"));
const SpaceCanvas = lazy(loadCanvas);

// After the intro video ends on white, stay white until the scene is ready
// (skybox loaded, shaders compiled), for at least minMs so it reads as a
// beat, at most maxMs so a slow GPU can't freeze the page on white.
const WHITE_HOLD = { minMs: 1500, maxMs: 2500 };

// Where each nav anchor flies the camera to (journey progress).
const anchorProgress = {
  "#top": 0,
  ...Object.fromEntries(stations.map((s) => [`#${s.id}`, s.at])),
  "#contact": CONTACT.end,
};

function flyTo(hash) {
  const p = anchorProgress[hash];
  if (p === undefined || document.documentElement.classList.contains("scroll-locked")) return;
  // Leave any locked-on card first; the camera eases back to the path.
  unlockCard(gsap);
  history.pushState(null, "", hash);
  const html = document.documentElement;
  html.style.scrollBehavior = "auto";
  // Longer trips take longer, but never feel sluggish.
  const distance = Math.abs(p - journey.target);
  gsap.to(window, {
    scrollTo: { y: scrollYFor(p), autoKill: true },
    duration: 1.2 + distance * 3,
    ease: "power2.inOut",
    onComplete: () => (html.style.scrollBehavior = ""),
  });
}

// If the white hold is still waiting on the scene this long into a first
// visit, a joke gets typed out so the wait reads as intentional.
const QUIP = "Heavy package load times, am I right?";
const QUIP_AFTER_MS = 3000;
const TYPE_SECONDS_PER_CHAR = 0.04;

// Types QUIP into the element's [data-quip-text] span, one letter at a time.
function typeOut(quipEl) {
  const textEl = quipEl.querySelector("[data-quip-text]");
  const typed = { chars: 0 };
  gsap.set(quipEl, { opacity: 1 });
  return gsap.to(typed, {
    chars: QUIP.length,
    duration: QUIP.length * TYPE_SECONDS_PER_CHAR,
    ease: "none",
    onUpdate: () => {
      textEl.textContent = QUIP.slice(0, Math.round(typed.chars));
    },
  });
}

// Holds on the white screen until the scene is ready (see WHITE_HOLD), then
// plays the opening pan (tlRef's timeline). Reads the ref when it fires, so
// after unmount (ref cleared) it does nothing.
// With shouldQuip, a load still running QUIP_AFTER_MS into the hold types
// out the quip; it fades as soon as the load is done.
function holdOnWhite(tlRef, quipEl, { minMs, shouldQuip }) {
  let typing = null;
  const quipTimer = shouldQuip
    ? setTimeout(() => {
        if (tlRef.current) typing = typeOut(quipEl);
      }, QUIP_AFTER_MS)
    : null;
  waitFor(sceneReady, { ...WHITE_HOLD, minMs }).then(() => {
    clearTimeout(quipTimer);
    if (typing) {
      typing.kill();
      gsap.to(quipEl, { opacity: 0, duration: 0.25 });
    }
    tlRef.current?.play();
  });
}

export default function SpaceApp({ onOpenResume }) {
  const whiteRef = useRef(null);
  const quipRef = useRef(null);
  const tlRef = useRef(null);
  // The Blender keyhole intro plays first (once per session) and ends on
  // white; the white → sun → hero opening starts when it's done and the
  // scene is ready.
  const [showVideo, setShowVideo] = useState(() => sessionStorage.getItem("intro-played") !== "1");
  const onVideoDone = useCallback(() => {
    setShowVideo(false);
    holdOnWhite(tlRef, quipRef.current, { minMs: WHITE_HOLD.minMs, shouldQuip: true });
  }, []);

  useLayoutEffect(() => {
    // The flight always starts from the top so the opening shot plays.
    history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    const html = document.documentElement;
    // No visible scrollbar in the 3D version, and no scrolling at all until
    // the hero has landed and sat there for LAUNCH_DELAY_MS ("Scroll to
    // launch" appears at the same moment, see HeroOverlay).
    html.classList.add("space-mode", "scroll-locked");
    const stop = startJourney(gsap);
    const checkLanded = () => {
      if (journey.heroLandedAt && performance.now() > journey.heroLandedAt + LAUNCH_DELAY_MS) {
        html.classList.remove("scroll-locked");
        gsap.ticker.remove(checkLanded);
      }
    };
    gsap.ticker.add(checkLanded);

    // Opening shot: the page is bright white (matching the end of the
    // Blender intro), which is revealed to be the camera staring into a
    // star. The white fades, then the camera pans over to the hero.
    journey.intro = 0;
    const tl = gsap.timeline({ paused: true });
    tlRef.current = tl;
    tl.to(whiteRef.current, { opacity: 0, duration: 2.2, ease: "power1.inOut" }, 0)
      .set(whiteRef.current, { display: "none" })
      .to(journey, { intro: 1, duration: 3.4, ease: "power2.inOut" }, 1.1);
    // Repeat visit (no video): the white screen is the loading screen, so
    // no minimum hold; go as soon as the scene is ready.
    if (sessionStorage.getItem("intro-played") === "1") holdOnWhite(tlRef, quipRef.current, { minMs: 0, shouldQuip: false });

    // Past the outro point the screen is black, nav included; the nav comes
    // back with the contact section.
    const header = document.querySelector("header");
    const fadeNav = () => {
      if (!header) return;
      const p = journey.value;
      const o = (1 - ramp(p, BLACKOUT.start, BLACKOUT.end)) + ramp(p, CONTACT.start, CONTACT.end);
      header.style.opacity = String(Math.min(1, o));
      header.style.visibility = o < 0.01 ? "hidden" : "";
    };
    gsap.ticker.add(fadeNav);

    return () => {
      gsap.ticker.remove(fadeNav);
      gsap.ticker.remove(checkLanded);
      html.classList.remove("space-mode", "scroll-locked");
      tl.kill();
      tlRef.current = null;
      stop();
    };
  }, []);

  return (
    <>
      <Suspense fallback={null}>
        <SpaceCanvas isPaused={showVideo} />
      </Suspense>
      <CursorGlow />
      <Nav onOpenResume={onOpenResume} onNavigate={flyTo} />
      <main>
        <HeroOverlay onOpenResume={onOpenResume} />
        <CardPortals />
        {/* The scroll track: its height is the length of the flight. */}
        <div aria-hidden="true" style={{ height: `${TOTAL_SCREENS * 100}vh` }} />
      </main>
      <LockControls />
      <Blackout />
      <ContactFinale onOpenResume={onOpenResume} />
      <OutroVideo />
      <div
        ref={whiteRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center bg-white px-6"
      >
        <p ref={quipRef} className="text-center text-lg font-medium text-ink/70 opacity-0 md:text-xl">
          <span data-quip-text />
          <span className="ml-0.5 animate-pulse">|</span>
        </p>
      </div>
      {showVideo && <IntroVideo holdUntil={loadCanvas()} onDone={onVideoDone} />}
    </>
  );
}
