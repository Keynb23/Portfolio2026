import { useCallback, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import Nav from "../components/Nav";
import CursorGlow from "../animation/CursorGlow";
import SpaceCanvas from "./SpaceCanvas";
import BlackHoleWarp from "./BlackHoleWarp";
import HeroOverlay from "./HeroOverlay";
import LockControls from "./LockControls";
import CardPortals from "./CardPortals";
import WarpOverlay from "./WarpOverlay";
import ContactFinale from "./ContactFinale";
import IntroVideo from "./IntroVideo";
import { journey, startJourney, stations, ramp, unlockCard, STRETCH, BLACKOUT, CONTACT, TOTAL_SCREENS, scrollYFor } from "./journey";

gsap.registerPlugin(ScrollToPlugin);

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

export default function SpaceApp({ onOpenResume }) {
  const whiteRef = useRef(null);
  const tlRef = useRef(null);
  // The Blender keyhole intro plays first (once per session) and ends on
  // white; the white → sun → hero opening starts when it's done.
  const [showVideo, setShowVideo] = useState(() => sessionStorage.getItem("intro-played") !== "1");
  const onVideoDone = useCallback(() => {
    setShowVideo(false);
    tlRef.current?.play();
  }, []);

  useLayoutEffect(() => {
    // The flight always starts from the top so the opening shot plays.
    history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    const html = document.documentElement;
    // No visible scrollbar in the 3D version, and no scrolling at all until
    // the hero has landed and sat there for 2 seconds.
    html.classList.add("space-mode", "scroll-locked");
    const stop = startJourney(gsap);
    const checkLanded = () => {
      if (journey.heroLandedAt && performance.now() > journey.heroLandedAt + 2000) {
        html.classList.remove("scroll-locked");
        gsap.ticker.remove(checkLanded);
      }
    };
    gsap.ticker.add(checkLanded);

    // Opening shot: the page is bright white (matching the end of the
    // Blender intro), which is revealed to be the camera staring into a
    // star. The white fades, then the camera pans over to the hero.
    journey.intro = 0;
    const tl = gsap.timeline({ delay: 0.4, paused: true });
    tlRef.current = tl;
    tl.to(whiteRef.current, { opacity: 0, duration: 2.2, ease: "power1.inOut" }, 0)
      .set(whiteRef.current, { display: "none" })
      .to(journey, { intro: 1, duration: 3.4, ease: "power2.inOut" }, 1.1);
    if (sessionStorage.getItem("intro-played") === "1") tl.play();

    // Past the point of no return the screen goes fully black, nav included;
    // the nav comes back with the contact section.
    const header = document.querySelector("header");
    const fadeNav = () => {
      if (!header) return;
      const p = journey.value;
      const o = (1 - ramp(p, STRETCH.end - 0.06, BLACKOUT.end)) + ramp(p, CONTACT.start, CONTACT.end);
      header.style.opacity = String(Math.min(1, o));
      header.style.visibility = o < 0.01 ? "hidden" : "";
    };
    gsap.ticker.add(fadeNav);

    return () => {
      gsap.ticker.remove(fadeNav);
      gsap.ticker.remove(checkLanded);
      html.classList.remove("space-mode", "scroll-locked");
      tl.kill();
      stop();
    };
  }, []);

  return (
    <>
      <SpaceCanvas>
        <BlackHoleWarp />
      </SpaceCanvas>
      <CursorGlow />
      <Nav onOpenResume={onOpenResume} onNavigate={flyTo} />
      <main>
        <HeroOverlay onOpenResume={onOpenResume} />
        <CardPortals />
        {/* The scroll track: its height is the length of the flight. */}
        <div aria-hidden="true" style={{ height: `${TOTAL_SCREENS * 100}vh` }} />
      </main>
      <LockControls />
      <WarpOverlay />
      <ContactFinale onOpenResume={onOpenResume} />
      <div ref={whiteRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[100] bg-white" />
      {showVideo && <IntroVideo onDone={onVideoDone} />}
    </>
  );
}
