import { useEffect, useRef } from "react";
import { waitFor } from "./loading";
import { videoSize } from "./videoSize";

// The Blender keyhole intro (public/intro). It ends on pure white, which
// hands off to SpaceApp's white screen → the camera staring into the sun.
// Plays once per browser session; onDone fires when it ends, fails, or is
// skipped, and is what starts the rest of the opening. Check
// sessionStorage "intro-played" === "1" to skip mounting it.
//
// Before playing, it holds on its still first frame until `holdUntil`
// resolves (the 3D code has downloaded), for at least HOLD.minMs so the
// pause reads as a deliberate beat, at most HOLD.maxMs so a slow network
// can't stall the page on a still frame.
const HOLD = { minMs: 1500, maxMs: 6000 };

export default function IntroVideo({ holdUntil, onDone }) {
  const rootRef = useRef(null);
  const videoRef = useRef(null);
  const doneRef = useRef(false);

  useEffect(() => {
    const video = videoRef.current;
    const controller = new AbortController();
    const { signal } = controller;

    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      sessionStorage.setItem("intro-played", "1");
      // Last frame is pure white; swap to the (identical) white layer below.
      if (rootRef.current) rootRef.current.style.display = "none";
      onDone();
    };
    video.addEventListener("ended", finish, { signal });
    // <source> errors don't bubble, so listen in the capture phase.
    video.addEventListener("error", finish, { capture: true, signal });
    window.addEventListener(
      "keydown",
      (e) => {
        if (["Escape", "Enter", " "].includes(e.key)) finish();
      },
      { signal },
    );

    waitFor(holdUntil, HOLD).then(() => {
      if (signal.aborted || doneRef.current) return;
      // Autoplay can be refused (e.g. data saver): don't leave a still frame.
      video.play()?.catch(finish);
    });

    return () => controller.abort();
  }, [holdUntil, onDone]);

  const name = videoSize();
  return (
    <div ref={rootRef} className="fixed inset-0 z-[110] bg-black">
      <video
        ref={videoRef}
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        className="block h-full w-full object-cover"
      >
        <source src={`/intro/intro_${name}.webm`} type="video/webm" />
        <source src={`/intro/intro_${name}.mp4`} type="video/mp4" />
      </video>
      <button
        type="button"
        onClick={() => videoRef.current?.dispatchEvent(new Event("ended"))}
        className="absolute right-5 bottom-5 cursor-pointer rounded-full border border-white/20 px-4 py-1.5 text-xs text-white/60 transition-colors hover:border-white/60 hover:text-white"
      >
        Skip intro
      </button>
    </div>
  );
}
