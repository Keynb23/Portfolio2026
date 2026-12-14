import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { journey, unlockCard, scrollYFor, OUTRO_AT, CONTACT } from "./journey";
import { videoSize } from "./videoSize";

// The Blender black-hole outro (public/outro), played as a cutscene the
// first time the journey reaches OUTRO_AT:
//   1. scrolling locks and the camera eases into the pose the video's first
//      frame was rendered from (journey.outro, read by CameraRig)
//   2. the video fades in over its still first frame, then plays
//   3. it ends on black; the page jumps to contact, which is on black too
// After that (scrolling back up and down again), the Blackout layer covers
// the same stretch with a plain fade. If the video can't load, there is no
// cutscene at all: the Blackout fade is the whole outro.
//
// The video only starts downloading once the hero has landed, so it never
// competes with the intro for bandwidth.

const POSE_SECONDS = 0.9;
const FADE_IN_SECONDS = 0.3;

function jumpTo(p) {
  window.scrollTo({ top: scrollYFor(p), behavior: "instant" });
  // The scroll event that updates journey.target arrives next frame; set
  // both now so the camera doesn't glide through space to get there.
  journey.target = p;
  journey.value = p;
}

export default function OutroVideo() {
  const rootRef = useRef(null);
  const videoRef = useRef(null);
  const [isArmed, setIsArmed] = useState(false);
  // "waiting" → "playing" → "done". Also "unavailable" if the video failed
  // before it was needed.
  const phaseRef = useRef("waiting");

  useEffect(() => {
    const html = document.documentElement;
    let tween = null;

    const finish = () => {
      if (phaseRef.current !== "playing") return;
      phaseRef.current = "done";
      tween?.kill();
      jumpTo(CONTACT.end);
      journey.outro = 0;
      html.classList.remove("scroll-locked");
      const root = rootRef.current;
      gsap.to(root, {
        opacity: 0,
        duration: 0.4,
        onComplete: () => {
          root.style.visibility = "hidden";
          videoRef.current?.pause();
        },
      });
    };

    const start = () => {
      phaseRef.current = "playing";
      html.classList.add("scroll-locked");
      gsap.killTweensOf(window); // e.g. a nav click flying to #contact
      unlockCard(gsap);
      jumpTo(OUTRO_AT);
      const root = rootRef.current;
      const video = videoRef.current;
      tween = gsap
        .timeline({ onComplete: () => video.play()?.catch(finish) })
        .to(journey, { outro: 1, duration: POSE_SECONDS, ease: "none" })
        .set(root, { visibility: "visible" })
        .to(root, { opacity: 1, duration: FADE_IN_SECONDS, ease: "none" });
    };

    const tick = () => {
      const phase = phaseRef.current;
      if (phase === "waiting" && !isArmed && journey.heroLandedAt && performance.now() > journey.heroLandedAt) {
        setIsArmed(true);
      }
      if (phase === "waiting" && isArmed && journey.value >= OUTRO_AT) start();
    };

    const controller = new AbortController();
    const { signal } = controller;
    const video = videoRef.current;
    if (video) {
      video.addEventListener("ended", finish, { signal });
      // <source> errors don't bubble, so listen in the capture phase.
      video.addEventListener(
        "error",
        () => {
          if (phaseRef.current === "waiting") phaseRef.current = "unavailable";
          else finish();
        },
        { capture: true, signal },
      );
    }
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") finish();
      },
      { signal },
    );

    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      controller.abort();
      tween?.kill();
    };
  }, [isArmed]);

  const name = videoSize();
  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[60] bg-black"
      style={{ opacity: 0, visibility: "hidden" }}
    >
      {isArmed && (
        <video ref={videoRef} muted playsInline preload="auto" aria-hidden="true" className="block h-full w-full object-cover">
          <source src={`/outro/outro_${name}.webm`} type="video/webm" />
          <source src={`/outro/outro_${name}.mp4`} type="video/mp4" />
        </video>
      )}
      <button
        type="button"
        onClick={() => videoRef.current?.dispatchEvent(new Event("ended"))}
        className="absolute right-5 bottom-5 cursor-pointer rounded-full border border-white/20 px-4 py-1.5 text-xs text-white/60 transition-colors hover:border-white/60 hover:text-white"
      >
        Skip
      </button>
    </div>
  );
}
